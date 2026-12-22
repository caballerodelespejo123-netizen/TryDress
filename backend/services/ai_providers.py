from __future__ import annotations

import base64
import io
from typing import Any, Dict, List, Optional, Tuple

import httpx
from PIL import Image

from backend.database import get_raw_settings
from backend.services.image_studio import build_tryon_prompt, render_local_tryon
from backend.services.storage import (
    image_to_base64_jpeg,
    load_image_from_url_or_path,
    save_bytes_file,
    save_pil_image,
)


async def _call_gemini_tryon(
    api_key: str,
    model_name: str,
    base_url: str,
    prompt: str,
    profile: Dict[str, Any],
    garments: List[Dict[str, Any]],
) -> Optional[str]:
    """Call Google Gemini image generation API with face, full-body, and garment references."""
    endpoint_root = (base_url or "https://generativelanguage.googleapis.com").rstrip("/")
    model_id = model_name or "gemini-2.5-flash-image-preview"
    url = f"{endpoint_root}/v1beta/models/{model_id}:generateContent?key={api_key}"

    parts: List[Dict[str, Any]] = [{"text": prompt}]

    # Attach subject face & optional full-body images
    for img_url in (profile.get("face_image_url"), profile.get("full_body_image_url")):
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

    # Attach up to 5 garment reference photos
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

    async with httpx.AsyncClient(timeout=90.0) as client:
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
) -> Optional[str]:
    endpoint_root = (base_url or "https://api.openai.com/v1").rstrip("/")
    url = f"{endpoint_root}/images/generations"
    headers = {"Authorization": f"Bearer {api_key}", "Content-Type": "application/json"}
    payload = {
        "model": model_name or "gpt-image-1",
        "prompt": prompt,
        "size": "1024x1536",
    }
    async with httpx.AsyncClient(timeout=90.0) as client:
        resp = await client.post(url, headers=headers, json=payload)
        resp.raise_for_status()
        data = resp.json()

    items = data.get("data") or []
    if not items:
        return None
    item = items[0]
    if item.get("b64_json"):
        raw = base64.b64decode(item["b64_json"])
        img = Image.open(io.BytesIO(raw))
        return save_pil_image(img, folder="renders", fmt="JPEG")
    if item.get("url"):
        async with httpx.AsyncClient(timeout=60.0) as client:
            r = await client.get(item["url"])
            r.raise_for_status()
            img = Image.open(io.BytesIO(r.content))
            return save_pil_image(img, folder="renders", fmt="JPEG")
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


async def _call_cloud_3d_adapter(
    provider: str,
    api_key: str,
    base_url: str,
    source_image_url: str,
) -> Optional[str]:
    """Optional external Image-to-3D GLB generator adapter (Tripo3D / Meshy / Custom)."""
    if provider == "custom_3d" and base_url:
        img = load_image_from_url_or_path(source_image_url)
        if not img:
            return None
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
            if r.headers.get("content-type", "").startswith("model/") or r.content[:4] == b"glTF":
                return save_bytes_file(r.content, folder="models3d", ext="glb")
    return None


async def generate_tryon(
    profile: Dict[str, Any],
    garments: List[Dict[str, Any]],
    mode: str,
    framing: str,
    lighting_preset: str,
    scene_preset: str,
    generate_3d: bool,
    custom_prompt: Optional[str] = None,
) -> Dict[str, Any]:
    """
    Hybrid orchestrator:
    - Uses configured cloud AI provider when active & API key present
    - Automatically falls back to local Atelier Hybrid Studio Renderer when no key or fallback enabled
    - Always produces parametric 3D model metadata (and optionally fetches cloud GLB)
    """
    settings = get_raw_settings()
    provider = settings.get("tryon_provider", "local_studio")
    api_key = settings.get("tryon_api_key", "")
    base_url = settings.get("tryon_base_url", "")
    model_name = settings.get("tryon_model", "")
    auto_fallback = settings.get("auto_fallback_demo", "true").lower() == "true"

    prompt = build_tryon_prompt(
        profile=profile,
        garments=garments,
        mode=mode,
        framing=framing,
        lighting_preset=lighting_preset,
        scene_preset=scene_preset,
        custom_prompt=custom_prompt,
    )

    # Always prepare local comparison base & parametric 3D metadata
    local_result_url, comparison_base_url, model_3d_meta = render_local_tryon(
        profile=profile,
        garments=garments,
        mode=mode,
        framing=framing,
        lighting_preset=lighting_preset,
        scene_preset=scene_preset,
    )

    result_image_url = local_result_url
    provider_used = "local_studio"
    ai_notes = (
        "Atelier 本地混合光影渲染引擎已生成精修棚拍试衣效果（支持 3D 实时人台预览；可在设置中填入 Gemini / OpenAI / 自定义试衣 API Key 启用云端大模型直出）。"
        if mode == "editorial"
        else "Atelier 本地真实场景光影合成引擎已匹配环境色温、地面投影与景深（可在设置中填入云端 AI Key 启用端到端照片级实景生成）。"
    )

    if provider != "local_studio":
        cloud_img_url: Optional[str] = None
        cloud_err: Optional[str] = None
        try:
            if provider == "gemini" and api_key:
                cloud_img_url = await _call_gemini_tryon(
                    api_key=api_key,
                    model_name=model_name,
                    base_url=base_url,
                    prompt=prompt,
                    profile=profile,
                    garments=garments,
                )
            elif provider == "openai" and api_key:
                cloud_img_url = await _call_openai_tryon(
                    api_key=api_key,
                    model_name=model_name,
                    base_url=base_url,
                    prompt=prompt,
                )
            elif provider == "custom_webhook" and base_url:
                cloud_img_url = await _call_custom_webhook(
                    webhook_url=base_url,
                    api_key=api_key,
                    prompt=prompt,
                    profile=profile,
                    garments=garments,
                    mode=mode,
                    framing=framing,
                )
            else:
                cloud_err = f"{provider} 尚未配置有效 API Key 或端点地址"
        except Exception as exc:
            cloud_err = str(exc)

        if cloud_img_url:
            result_image_url = cloud_img_url
            provider_used = provider
            ai_notes = f"已由云端引擎 ({provider}) 根据身型参数与单品参考图完成 AI 生成。"
        elif not auto_fallback:
            raise RuntimeError(f"云端试衣生成失败 ({provider}): {cloud_err or '未返回图像'}")
        else:
            ai_notes = (
                f"云端接口 ({provider}) 暂未就绪（{cloud_err or '未填写 Key'}），已自动平滑回退至 Atelier 本地混合渲染引擎。"
            )

    # Optional external GLB 3D generation
    model_3d_url: Optional[str] = None
    m3d_provider = settings.get("model3d_provider", "parametric_3d")
    m3d_key = settings.get("model3d_api_key", "")
    m3d_url = settings.get("model3d_base_url", "")
    if generate_3d and m3d_provider != "parametric_3d" and (m3d_key or m3d_url):
        try:
            model_3d_url = await _call_cloud_3d_adapter(
                provider=m3d_provider,
                api_key=m3d_key,
                base_url=m3d_url,
                source_image_url=result_image_url,
            )
            if model_3d_url:
                model_3d_meta["engine"] = m3d_provider
                model_3d_meta["glb_url"] = model_3d_url
        except Exception:
            pass

    return {
        "result_image_url": result_image_url,
        "comparison_base_url": comparison_base_url,
        "model_3d_url": model_3d_url,
        "model_3d_meta": model_3d_meta,
        "provider_used": provider_used,
        "prompt_used": prompt,
        "ai_notes": ai_notes,
    }
