from __future__ import annotations

import asyncio
import base64
import io
from typing import Any, Dict, List, Optional

import httpx
from PIL import Image

from backend.database import get_raw_settings
from backend.services.gaussian_splat import reconstruct_3dgs_from_image
from backend.services.image_studio import build_tryon_prompt, render_local_tryon_single_view
from backend.services.storage import (
    image_to_base64_jpeg,
    load_image_from_url_or_path,
    save_bytes_file,
    save_pil_image,
)


def _img_to_jpeg_bytes(img: Image.Image, max_dim: int = 1024) -> bytes:
    copy = img.convert("RGB").copy()
    if max(copy.width, copy.height) > max_dim:
        copy.thumbnail((max_dim, max_dim), Image.Resampling.LANCZOS)
    buf = io.BytesIO()
    copy.save(buf, format="JPEG", quality=92)
    return buf.getvalue()


async def _call_gemini_tryon(
    api_key: str,
    model_name: str,
    base_url: str,
    prompt: str,
    profile: Dict[str, Any],
    garments: List[Dict[str, Any]],
) -> Optional[str]:
    """Google Gemini Native Multi-Image Try-On (passes face + body + garments)."""
    endpoint_root = (base_url or "https://generativelanguage.googleapis.com").rstrip("/")
    model_id = model_name or "gemini-2.5-flash-image-preview"
    url = f"{endpoint_root}/v1beta/models/{model_id}:generateContent?key={api_key}"

    parts: List[Dict[str, Any]] = [{"text": prompt}]
    seen_urls = set()
    for img_url in (profile.get("face_image_url"), profile.get("full_body_image_url")):
        if img_url and img_url not in seen_urls:
            seen_urls.add(img_url)
            img = load_image_from_url_or_path(img_url)
            if img is not None:
                parts.append(
                    {
                        "inlineData": {
                            "mimeType": "image/jpeg",
                            "data": image_to_base64_jpeg(img, max_dim=1024),
                        }
                    }
                )

    for g in garments[:5]:
        gimg = load_image_from_url_or_path(g.get("image_url"))
        if gimg is not None:
            parts.append(
                {
                    "inlineData": {
                        "mimeType": "image/jpeg",
                        "data": image_to_base64_jpeg(gimg, max_dim=768),
                    }
                }
            )

    payload = {
        "contents": [{"role": "user", "parts": parts}],
        "generationConfig": {"responseModalities": ["TEXT", "IMAGE"]},
    }

    async with httpx.AsyncClient(timeout=95.0) as client:
        resp = await client.post(url, json=payload)
        resp.raise_for_status()
        data = resp.json()

    for cand in data.get("candidates", []):
        for part in cand.get("content", {}).get("parts", []):
            inline = part.get("inlineData") or part.get("inline_data")
            if inline and inline.get("data"):
                raw = base64.b64decode(inline["data"])
                img = Image.open(io.BytesIO(raw))
                return save_pil_image(img, folder="renders", fmt="JPEG")
    return None


async def _call_openai_tryon(
    api_key: str,
    model_name: str,
    base_url: str,
    prompt: str,
    profile: Dict[str, Any],
    garments: List[Dict[str, Any]],
) -> Optional[str]:
    """OpenAI gpt-image-1 /images/edits multipart endpoint — actually sends person + garment photos!"""
    endpoint_root = (base_url or "https://api.openai.com/v1").rstrip("/")
    url = f"{endpoint_root}/images/edits"
    headers = {"Authorization": f"Bearer {api_key}"}

    files: List[Any] = []
    person_url = profile.get("full_body_image_url") or profile.get("face_image_url")
    person_img = load_image_from_url_or_path(person_url)
    if person_img is not None:
        files.append(("image[]", ("person.jpg", _img_to_jpeg_bytes(person_img, 1024), "image/jpeg")))

    if profile.get("face_image_url") and profile.get("face_image_url") != person_url:
        face_img = load_image_from_url_or_path(profile.get("face_image_url"))
        if face_img is not None:
            files.append(("image[]", ("face.jpg", _img_to_jpeg_bytes(face_img, 768), "image/jpeg")))

    for idx, g in enumerate(garments[:4]):
        gimg = load_image_from_url_or_path(g.get("image_url"))
        if gimg is not None:
            files.append(("image[]", (f"garment_{idx}.jpg", _img_to_jpeg_bytes(gimg, 768), "image/jpeg")))

    data = {
        "model": model_name or "gpt-image-1",
        "prompt": prompt,
        "size": "1024x1536",
    }

    async with httpx.AsyncClient(timeout=110.0) as client:
        resp = await client.post(url, headers=headers, data=data, files=files)
        resp.raise_for_status()
        res_data = resp.json()

    items = res_data.get("data") or []
    if not items:
        return None
    item = items[0]
    if item.get("b64_json"):
        raw = base64.b64decode(item["b64_json"])
        return save_pil_image(Image.open(io.BytesIO(raw)), folder="renders", fmt="JPEG")
    if item.get("url"):
        async with httpx.AsyncClient(timeout=60.0) as client:
            r = await client.get(item["url"])
            r.raise_for_status()
            return save_pil_image(Image.open(io.BytesIO(r.content)), folder="renders", fmt="JPEG")
    return None


async def _call_fashn_vton(
    api_key: str,
    base_url: str,
    profile: Dict[str, Any],
    garments: List[Dict[str, Any]],
) -> Optional[str]:
    """FASHN AI Dedicated Virtual Try-On API (sequentially dresses top/bottom/one-piece with real cloth physics)."""
    root = (base_url or "https://api.fashn.ai/v1").rstrip("/")
    headers = {"Authorization": f"Bearer {api_key}", "Content-Type": "application/json"}

    person_url = profile.get("full_body_image_url") or profile.get("face_image_url")
    person_img = load_image_from_url_or_path(person_url)
    if person_img is None:
        return None

    cat_map = {"top": "tops", "bottom": "bottoms", "dress": "one-pieces", "onepiece": "one-pieces"}
    wearable = [g for g in garments if g.get("category") in cat_map]
    if not wearable:
        return None

    current_model_b64 = f"data:image/jpeg;base64,{image_to_base64_jpeg(person_img, 1024)}"
    final_pil: Optional[Image.Image] = None

    async with httpx.AsyncClient(timeout=90.0) as client:
        for g in wearable[:2]:
            gimg = load_image_from_url_or_path(g.get("image_url"))
            if gimg is None:
                continue
            garment_b64 = f"data:image/jpeg;base64,{image_to_base64_jpeg(gimg, 1024)}"
            run_resp = await client.post(
                f"{root}/run",
                headers=headers,
                json={
                    "model_image": current_model_b64,
                    "garment_image": garment_b64,
                    "category": cat_map[g["category"]],
                    "mode": "quality",
                },
            )
            run_resp.raise_for_status()
            pred_id = run_resp.json().get("id")
            if not pred_id:
                continue

            for _ in range(45):
                await asyncio.sleep(2.0)
                st = await client.get(f"{root}/status/{pred_id}", headers=headers)
                st.raise_for_status()
                sdata = st.json()
                status = sdata.get("status")
                if status == "completed":
                    out = sdata.get("output")
                    out_url = out[0] if isinstance(out, list) and out else out
                    if out_url:
                        img_r = await client.get(out_url)
                        img_r.raise_for_status()
                        final_pil = Image.open(io.BytesIO(img_r.content))
                        current_model_b64 = f"data:image/jpeg;base64,{image_to_base64_jpeg(final_pil, 1024)}"
                    break
                if status in ("failed", "canceled"):
                    raise RuntimeError(f"FASHN VTON 执行失败: {sdata.get('error')}")

    if final_pil is not None:
        return save_pil_image(final_pil, folder="renders", fmt="JPEG")
    return None


async def _call_replicate_vton(
    api_key: str,
    model_name: str,
    base_url: str,
    profile: Dict[str, Any],
    garments: List[Dict[str, Any]],
) -> Optional[str]:
    """Replicate Virtual Try-On (IDM-VTON / CatVTON)."""
    root = (base_url or "https://api.replicate.com/v1").rstrip("/")
    headers = {"Authorization": f"Bearer {api_key}", "Content-Type": "application/json", "Prefer": "wait=55"}

    person_url = profile.get("full_body_image_url") or profile.get("face_image_url")
    person_img = load_image_from_url_or_path(person_url)
    target_g = next((g for g in garments if g.get("category") in ("top", "dress", "onepiece", "bottom")), garments[0])
    gimg = load_image_from_url_or_path(target_g.get("image_url"))
    if person_img is None or gimg is None:
        return None

    cat_map = {"top": "upper_body", "bottom": "lower_body", "dress": "dresses", "onepiece": "dresses"}
    model_slug = (model_name or "cuuupid/idm-vton").strip()

    payload = {
        "input": {
            "human_img": f"data:image/jpeg;base64,{image_to_base64_jpeg(person_img, 1024)}",
            "garm_img": f"data:image/jpeg;base64,{image_to_base64_jpeg(gimg, 1024)}",
            "garment_des": f"{target_g['brand_name']} {target_g['name']} {target_g['material']}",
            "category": cat_map.get(target_g["category"], "upper_body"),
        }
    }

    async with httpx.AsyncClient(timeout=120.0) as client:
        resp = await client.post(f"{root}/models/{model_slug}/predictions", headers=headers, json=payload)
        resp.raise_for_status()
        pdata = resp.json()
        get_url = pdata.get("urls", {}).get("get")

        while pdata.get("status") in ("starting", "processing") and get_url:
            await asyncio.sleep(2.0)
            poll = await client.get(get_url, headers={"Authorization": f"Bearer {api_key}"})
            poll.raise_for_status()
            pdata = poll.json()

        if pdata.get("status") != "succeeded":
            raise RuntimeError(f"Replicate VTON 失败: {pdata.get('error') or pdata.get('status')}")

        out = pdata.get("output")
        out_url = out[0] if isinstance(out, list) and out else out
        if out_url:
            ir = await client.get(out_url)
            ir.raise_for_status()
            return save_pil_image(Image.open(io.BytesIO(ir.content)), folder="renders", fmt="JPEG")
    return None


async def _call_custom_webhook(
    webhook_url: str,
    api_key: str,
    prompt: str,
    profile: Dict[str, Any],
    garments: List[Dict[str, Any]],
    mode: str,
    framing: str,
) -> Optional[str]:
    headers = {"Content-Type": "application/json"}
    if api_key:
        headers["Authorization"] = f"Bearer {api_key}"

    face_img = load_image_from_url_or_path(profile.get("face_image_url"))
    body_img = load_image_from_url_or_path(profile.get("full_body_image_url"))
    payload = {
        "prompt": prompt,
        "mode": mode,
        "framing": framing,
        "profile": {
            "height_cm": profile.get("height_cm"),
            "weight_kg": profile.get("weight_kg"),
            "bust_cm": profile.get("bust_cm"),
            "waist_cm": profile.get("waist_cm"),
            "hip_cm": profile.get("hip_cm"),
            "gender": profile.get("gender"),
        },
        "face_image_b64": image_to_base64_jpeg(face_img) if face_img else None,
        "full_body_image_b64": image_to_base64_jpeg(body_img) if body_img else None,
        "garments": [
            {
                "name": g["name"],
                "category": g["category"],
                "brand_name": g["brand_name"],
                "image_b64": (
                    image_to_base64_jpeg(load_image_from_url_or_path(g.get("image_url")))
                    if load_image_from_url_or_path(g.get("image_url"))
                    else None
                ),
            }
            for g in garments
        ],
    }

    async with httpx.AsyncClient(timeout=120.0) as client:
        resp = await client.post(webhook_url, headers=headers, json=payload)
        resp.raise_for_status()
        data = resp.json()

    b64 = data.get("image_b64") or data.get("result_b64")
    if b64:
        if "," in b64:
            b64 = b64.split(",", 1)[1]
        img = Image.open(io.BytesIO(base64.b64decode(b64)))
        return save_pil_image(img, folder="renders", fmt="JPEG")
    return None


async def _call_cloud_3dgs_adapter(
    provider: str,
    api_key: str,
    base_url: str,
    source_image_url: str,
) -> Optional[Dict[str, Any]]:
    """
    Cloud Neural 3DGS / Image-to-3D Adapter:
    - replicate_lgm: Large Multi-View Gaussian Model (single image -> real 360° 3DGS .ply/.splat)
    - custom_3d: Custom local/cloud 3DGS server returning .splat / .ply / .glb
    """
    img = load_image_from_url_or_path(source_image_url)
    if img is None:
        return None

    if provider == "replicate_lgm" and api_key:
        root = (base_url or "https://api.replicate.com/v1").rstrip("/")
        headers = {"Authorization": f"Bearer {api_key}", "Content-Type": "application/json", "Prefer": "wait=55"}
        async with httpx.AsyncClient(timeout=150.0) as client:
            resp = await client.post(
                f"{root}/models/camenduru/lgm/predictions",
                headers=headers,
                json={"input": {"image": f"data:image/jpeg;base64,{image_to_base64_jpeg(img, 1024)}"}},
            )
            resp.raise_for_status()
            pdata = resp.json()
            get_url = pdata.get("urls", {}).get("get")
            while pdata.get("status") in ("starting", "processing") and get_url:
                await asyncio.sleep(2.5)
                poll = await client.get(get_url, headers={"Authorization": f"Bearer {api_key}"})
                poll.raise_for_status()
                pdata = poll.json()
            if pdata.get("status") == "succeeded":
                out = pdata.get("output")
                candidates = out if isinstance(out, list) else [out]
                for url in candidates:
                    if isinstance(url, str) and (url.endswith(".splat") or url.endswith(".ply") or url.endswith(".glb")):
                        r = await client.get(url)
                        r.raise_for_status()
                        ext = url.rsplit(".", 1)[-1].lower()
                        folder = "splats" if ext in ("splat", "ply") else "models3d"
                        saved = save_bytes_file(r.content, folder=folder, ext=ext)
                        return {"engine": "replicate_lgm", "format": ext, "splat_url": saved, "url": saved}

    if provider == "custom_3d" and base_url:
        headers = {"Content-Type": "application/json"}
        if api_key:
            headers["Authorization"] = f"Bearer {api_key}"
        async with httpx.AsyncClient(timeout=120.0) as client:
            r = await client.post(
                base_url,
                headers=headers,
                json={"image_b64": image_to_base64_jpeg(img, max_dim=1024)},
            )
            r.raise_for_status()
            ct = r.headers.get("content-type", "")
            if r.content[:4] == b"glTF" or "gltf" in ct:
                saved = save_bytes_file(r.content, folder="models3d", ext="glb")
                return {"engine": "custom_3d", "format": "glb", "url": saved}
            if r.content[:3] == b"ply":
                saved = save_bytes_file(r.content, folder="splats", ext="ply")
                return {"engine": "custom_3d", "format": "ply", "splat_url": saved, "url": saved}
            saved = save_bytes_file(r.content, folder="splats", ext="splat")
            return {"engine": "custom_3d", "format": "splat", "splat_url": saved, "url": saved}

    return None


async def generate_tryon(
    profile: Dict[str, Any],
    garments: List[Dict[str, Any]],
    mode: str,
    framing: str,
    lighting_preset: str,
    scene_preset: str,
    generate_3d: bool,
    view_angle: str = "dual",
    custom_prompt: Optional[str] = None,
) -> Dict[str, Any]:
    """
    Dual-View (Front + 90° Side) Photorealistic Try-On + Visual-Hull 3D Gaussian Splatting Orchestrator.
    Always produces consistent Front View & Side View (for inspection and true front+side 3DGS depth fusion!).
    """
    settings = get_raw_settings()
    provider = settings.get("tryon_provider", "local_studio")
    api_key = settings.get("tryon_api_key", "")
    base_url = settings.get("tryon_base_url", "")
    model_name = settings.get("tryon_model", "")
    auto_fallback = settings.get("auto_fallback_demo", "true").lower() == "true"

    prompt_front = build_tryon_prompt(
        profile=profile,
        garments=garments,
        mode=mode,
        framing=framing,
        lighting_preset=lighting_preset,
        scene_preset=scene_preset,
        view_angle="front",
        custom_prompt=custom_prompt,
    )
    prompt_side = build_tryon_prompt(
        profile=profile,
        garments=garments,
        mode=mode,
        framing=framing,
        lighting_preset=lighting_preset,
        scene_preset=scene_preset,
        view_angle="side",
        custom_prompt=custom_prompt,
    )

    # Render Front View & Side View with 3D body-structure deformation + clean studio masks for 3DGS
    front_url, front_studio_url, front_compare_url, front_mask = render_local_tryon_single_view(
        profile=profile,
        garments=garments,
        view="front",
        mode=mode,
        framing=framing,
        lighting_preset=lighting_preset,
        scene_preset=scene_preset,
    )
    side_url, side_studio_url, side_compare_url, side_mask = render_local_tryon_single_view(
        profile=profile,
        garments=garments,
        view="side",
        mode=mode,
        framing=framing,
        lighting_preset=lighting_preset,
        scene_preset=scene_preset,
    )

    result_image_url = front_url
    side_result_image_url = side_url
    splat_front_url = front_studio_url
    splat_side_url = side_studio_url
    splat_front_mask = front_mask
    splat_side_mask = side_mask
    provider_used = "local_studio"
    ai_notes = (
        "已通过人体三维曲面形变与法向重打光生成【正视图 + 90°侧视图】，并融合双视角轮廓完成 3D 高斯泼溅建模（配置 Gemini/FASHN/Replicate Key 可进一步升级神经扩散真实布料物理）。"
        if mode == "editorial"
        else "已生成生活化相机实拍【正视图 + 90°侧视图】（含 Lab 环境色温迁移、双层接触阴影与双视 3DGS 体积重建）。"
    )

    if provider != "local_studio":
        cloud_front_url: Optional[str] = None
        cloud_side_url: Optional[str] = None
        cloud_err: Optional[str] = None
        try:
            if provider == "gemini" and api_key:
                cloud_front_url = await _call_gemini_tryon(
                    api_key=api_key,
                    model_name=model_name,
                    base_url=base_url,
                    prompt=prompt_front,
                    profile=profile,
                    garments=garments,
                )
                if cloud_front_url and view_angle in ("side", "dual"):
                    # Pass generated front look as anchor so the 90° side profile stays 100% consistent!
                    side_prof = dict(profile)
                    side_prof["full_body_image_url"] = cloud_front_url
                    cloud_side_url = await _call_gemini_tryon(
                        api_key=api_key,
                        model_name=model_name,
                        base_url=base_url,
                        prompt=prompt_side,
                        profile=side_prof,
                        garments=garments,
                    )
            elif provider == "openai" and api_key:
                cloud_front_url = await _call_openai_tryon(
                    api_key=api_key,
                    model_name=model_name,
                    base_url=base_url,
                    prompt=prompt_front,
                    profile=profile,
                    garments=garments,
                )
                if cloud_front_url and view_angle in ("side", "dual"):
                    side_prof = dict(profile)
                    side_prof["full_body_image_url"] = cloud_front_url
                    cloud_side_url = await _call_openai_tryon(
                        api_key=api_key,
                        model_name=model_name,
                        base_url=base_url,
                        prompt=prompt_side,
                        profile=side_prof,
                        garments=garments,
                    )
            elif provider == "fashn" and api_key:
                cloud_front_url = await _call_fashn_vton(
                    api_key=api_key,
                    base_url=base_url,
                    profile=profile,
                    garments=garments,
                )
            elif provider == "replicate" and api_key:
                cloud_front_url = await _call_replicate_vton(
                    api_key=api_key,
                    model_name=model_name,
                    base_url=base_url,
                    profile=profile,
                    garments=garments,
                )
            elif provider == "custom_webhook" and base_url:
                cloud_front_url = await _call_custom_webhook(
                    webhook_url=base_url,
                    api_key=api_key,
                    prompt=prompt_front,
                    profile=profile,
                    garments=garments,
                    mode=mode,
                    framing=framing,
                )
            else:
                cloud_err = f"{provider} 尚未填写有效 API Key 或端点"
        except Exception as exc:
            cloud_err = str(exc)

        if cloud_front_url:
            result_image_url = cloud_front_url
            splat_front_url = cloud_front_url
            splat_front_mask = None
            if cloud_side_url:
                side_result_image_url = cloud_side_url
                splat_side_url = cloud_side_url
                splat_side_mask = None
            provider_used = provider
            ai_notes = f"已由云端神经试衣引擎 ({provider}) 生成贴合身型结构的真实着装，并同步融合双视角 3D 高斯泼溅。"
        elif not auto_fallback:
            raise RuntimeError(f"云端试衣生成失败 ({provider}): {cloud_err or '未返回图像'}")
        else:
            ai_notes = f"云端引擎 ({provider}) 暂未就绪（{cloud_err or '未填 Key'}），已回退至本地三维形变正/侧双视 + 3DGS 引擎。"

    # --- Reconstruct Dual-View Visual-Hull 3D Gaussian Splatting (.splat) Model ---
    model_3d_url: Optional[str] = None
    model_3d_meta: Dict[str, Any] = {}

    m3d_provider = settings.get("model3d_provider", "atelier_3dgs")
    m3d_key = settings.get("model3d_api_key", "")
    m3d_url = settings.get("model3d_base_url", "")

    if generate_3d and m3d_provider in ("replicate_lgm", "custom_3d") and (m3d_key or m3d_url):
        try:
            cloud_3d = await _call_cloud_3dgs_adapter(
                provider=m3d_provider,
                api_key=m3d_key,
                base_url=m3d_url,
                source_image_url=splat_front_url,
            )
            if cloud_3d:
                model_3d_url = cloud_3d.get("splat_url") or cloud_3d.get("url")
                model_3d_meta = cloud_3d
        except Exception:
            pass

    if not model_3d_url:
        try:
            gs_meta = reconstruct_3dgs_from_image(
                image_url=splat_front_url,
                profile=profile,
                target_gaussians=66000,
                foreground_mask_override=splat_front_mask,
                side_image_url=splat_side_url,
                side_mask_override=splat_side_mask,
            )
            model_3d_url = gs_meta["splat_url"]
            model_3d_meta = gs_meta
        except Exception as exc:
            model_3d_meta = {"engine": "atelier_3dgs", "error": str(exc)}

    return {
        "result_image_url": result_image_url,
        "side_result_image_url": side_result_image_url,
        "comparison_base_url": front_compare_url,
        "side_comparison_base_url": side_compare_url,
        "model_3d_url": model_3d_url,
        "model_3d_meta": model_3d_meta,
        "provider_used": provider_used,
        "prompt_used": prompt_front,
        "ai_notes": ai_notes,
    }
