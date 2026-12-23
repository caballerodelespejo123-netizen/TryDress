from __future__ import annotations

import io
from pathlib import Path
from typing import Any, Dict, List, Optional

import httpx
from fastapi import FastAPI, HTTPException, Query
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse
from fastapi.staticfiles import StaticFiles
from PIL import Image, ImageOps
from pydantic import BaseModel

from backend import database as db
from backend.models import (
    AiSettingsPublic,
    AiSettingsUpdate,
    Brand,
    BrandCreate,
    Garment,
    GarmentCreate,
    ModelProfile,
    ModelProfileCreate,
    ModelProfileUpdate,
    TryOnRequest,
    TryOnSession,
    UploadImageRequest,
    UploadImageResponse,
)
from backend.services.ai_providers import generate_tryon
from backend.services.gaussian_splat import reconstruct_3dgs_from_image
from backend.services.storage import (
    FRONTEND_DIST_DIR,
    UPLOADS_DIR,
    ensure_upload_dirs,
    save_base64_image,
    save_pil_image,
)

app = FastAPI(
    title="ATELIER TryDress API",
    version="1.0.0",
    description="Luxury Editorial AI Virtual Try-On Backend",
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)


@app.on_event("startup")
def on_startup() -> None:
    ensure_upload_dirs()
    db.init_db()


# Mount uploaded/generated media
ensure_upload_dirs()
app.mount("/media", StaticFiles(directory=str(UPLOADS_DIR)), name="media")


@app.get("/api/health")
def health() -> Dict[str, Any]:
    return {"status": "ok", "service": "atelier-trydress", "version": "1.0.0"}


# --- Profiles ---
@app.get("/api/profiles", response_model=List[ModelProfile])
def api_list_profiles() -> List[Dict[str, Any]]:
    return db.list_profiles()


@app.post("/api/profiles", response_model=ModelProfile)
def api_create_profile(payload: ModelProfileCreate) -> Dict[str, Any]:
    return db.create_profile(payload.model_dump())


@app.patch("/api/profiles/{profile_id}", response_model=ModelProfile)
def api_update_profile(profile_id: str, payload: ModelProfileUpdate) -> Dict[str, Any]:
    updated = db.update_profile(profile_id, payload.model_dump(exclude_unset=True))
    if not updated:
        raise HTTPException(status_code=404, detail="身型档案不存在")
    return updated


# --- Brands ---
@app.get("/api/brands", response_model=List[Brand])
def api_list_brands() -> List[Dict[str, Any]]:
    return db.list_brands()


@app.post("/api/brands", response_model=Brand)
def api_create_brand(payload: BrandCreate) -> Dict[str, Any]:
    return db.create_brand(payload.model_dump())


@app.delete("/api/brands/{brand_id}")
def api_delete_brand(brand_id: str) -> Dict[str, Any]:
    ok = db.delete_brand(brand_id)
    if not ok:
        raise HTTPException(status_code=400, detail="仅可删除自定义品牌，或该品牌不存在")
    return {"deleted": True, "id": brand_id}


# --- Garments ---
@app.get("/api/garments", response_model=List[Garment])
def api_list_garments(
    category: Optional[str] = Query(default=None),
    brand_id: Optional[str] = Query(default=None),
    search: Optional[str] = Query(default=None),
    custom_only: bool = Query(default=False),
) -> List[Dict[str, Any]]:
    return db.list_garments(
        category=category,
        brand_id=brand_id,
        search=search,
        custom_only=custom_only,
    )


@app.post("/api/garments", response_model=Garment)
def api_create_garment(payload: GarmentCreate) -> Dict[str, Any]:
    data = payload.model_dump()
    if data.get("image_data"):
        url, _, _, _ = save_base64_image(data["image_data"], folder="garments")
        data["image_url"] = url
    if not data.get("image_url"):
        raise HTTPException(status_code=400, detail="请上传单品图片或提供图片链接")
    return db.create_garment(data)


@app.delete("/api/garments/{garment_id}")
def api_delete_garment(garment_id: str) -> Dict[str, Any]:
    ok = db.delete_garment(garment_id)
    if not ok:
        raise HTTPException(status_code=400, detail="仅可删除自导入单品，或该单品不存在")
    return {"deleted": True, "id": garment_id}


# --- Media Upload & Remote URL Import ---
@app.post("/api/upload", response_model=UploadImageResponse)
def api_upload_image(payload: UploadImageRequest) -> Dict[str, Any]:
    try:
        url, w, h, fmt = save_base64_image(payload.image_data, folder=payload.folder)
        return {"url": url, "width": w, "height": h, "format": fmt}
    except Exception as exc:
        raise HTTPException(status_code=400, detail=f"图片解析失败: {exc}")


class ImportUrlRequest(BaseModel):
    url: str
    folder: str = "garments"


@app.post("/api/import-url")
async def api_import_url(payload: ImportUrlRequest) -> Dict[str, Any]:
    target = payload.url.strip()
    if not (target.startswith("http://") or target.startswith("https://")):
        raise HTTPException(status_code=400, detail="请输入有效的 http/https 图片链接")
    try:
        async with httpx.AsyncClient(timeout=20.0, follow_redirects=True) as client:
            resp = await client.get(target, headers={"User-Agent": "AtelierTryDress/1.0"})
            resp.raise_for_status()
            img = Image.open(io.BytesIO(resp.content))
            img = ImageOps.exif_transpose(img)
            if max(img.width, img.height) > 1600:
                img.thumbnail((1600, 1600), Image.Resampling.LANCZOS)
            fmt = "PNG" if img.mode in ("RGBA", "LA") else "JPEG"
            saved_url = save_pil_image(img, folder="garments", fmt=fmt)
            return {"url": saved_url, "width": img.width, "height": img.height}
    except Exception as exc:
        raise HTTPException(status_code=400, detail=f"远程图片拉取失败: {exc}")


# --- Try-On Generation ---
@app.post("/api/tryon", response_model=TryOnSession)
async def api_generate_tryon(payload: TryOnRequest) -> Dict[str, Any]:
    profile = db.get_profile(payload.profile_id)
    if not profile:
        raise HTTPException(status_code=404, detail="未找到对应的模特身型档案")

    garments = db.get_garments_by_ids(payload.garment_ids)
    if not garments:
        raise HTTPException(status_code=400, detail="请至少选择一件单品进行试穿")

    try:
        gen = await generate_tryon(
            profile=profile,
            garments=garments,
            mode=payload.mode,
            framing=payload.framing,
            lighting_preset=payload.lighting_preset,
            scene_preset=payload.scene_preset,
            generate_3d=payload.generate_3d,
            view_angle=payload.view_angle,
            custom_prompt=payload.custom_prompt,
        )
    except Exception as exc:
        raise HTTPException(status_code=500, detail=str(exc))

    session = db.create_tryon_session(
        {
            "profile_id": payload.profile_id,
            "mode": payload.mode,
            "framing": payload.framing,
            "view_angle": payload.view_angle,
            "lighting_preset": payload.lighting_preset,
            "scene_preset": payload.scene_preset,
            "garment_ids": [g["id"] for g in garments],
            "garments_snapshot": [
                {
                    "id": g["id"],
                    "name": g["name"],
                    "brand_name": g["brand_name"],
                    "category": g["category"],
                    "color_name": g["color_name"],
                    "color_hex": g["color_hex"],
                    "image_url": g["image_url"],
                    "price_display": g["price_display"],
                }
                for g in garments
            ],
            "result_image_url": gen["result_image_url"],
            "side_result_image_url": gen.get("side_result_image_url"),
            "comparison_base_url": gen["comparison_base_url"],
            "side_comparison_base_url": gen.get("side_comparison_base_url"),
            "model_3d_url": gen["model_3d_url"],
            "model_3d_meta": gen["model_3d_meta"],
            "provider_used": gen["provider_used"],
            "prompt_used": gen["prompt_used"],
            "ai_notes": gen["ai_notes"],
        }
    )
    return session


@app.get("/api/tryon/sessions", response_model=List[TryOnSession])
def api_list_sessions(limit: int = Query(default=30, ge=1, le=100)) -> List[Dict[str, Any]]:
    return db.list_tryon_sessions(limit=limit)


@app.post("/api/tryon/sessions/{session_id}/favorite", response_model=TryOnSession)
def api_toggle_favorite(session_id: str) -> Dict[str, Any]:
    updated = db.toggle_session_favorite(session_id)
    if not updated:
        raise HTTPException(status_code=404, detail="Lookbook 记录不存在")
    return updated


@app.delete("/api/tryon/sessions/{session_id}")
def api_delete_session(session_id: str) -> Dict[str, Any]:
    ok = db.delete_tryon_session(session_id)
    if not ok:
        raise HTTPException(status_code=404, detail="Lookbook 记录不存在")
    return {"deleted": True, "id": session_id}


class Reconstruct3DGSRequest(BaseModel):
    profile_id: str
    image_url: Optional[str] = None
    side_image_url: Optional[str] = None
    garment_ids: List[str] = []


@app.post("/api/reconstruct-3dgs")
def api_reconstruct_3dgs(payload: Reconstruct3DGSRequest) -> Dict[str, Any]:
    profile = db.get_profile(payload.profile_id)
    if not profile:
        raise HTTPException(status_code=404, detail="未找到模特档案")

    source_url = payload.image_url
    side_url = payload.side_image_url
    front_mask = None
    side_mask = None
    if not source_url and payload.garment_ids:
        from backend.services.image_studio import render_local_tryon_single_view

        garments = db.get_garments_by_ids(payload.garment_ids)
        if garments:
            _, front_studio, _, front_mask = render_local_tryon_single_view(
                profile=profile, garments=garments, view="front", mode="editorial", framing="full", lighting_preset="gallery_soft"
            )
            _, side_studio, _, side_mask = render_local_tryon_single_view(
                profile=profile, garments=garments, view="side", mode="editorial", framing="full", lighting_preset="gallery_soft"
            )
            source_url = front_studio
            side_url = side_studio

    if not source_url:
        is_male = profile.get("gender") == "male"
        source_url = (
            profile.get("full_body_image_url")
            or profile.get("face_image_url")
            or ("/assets/models/model_male_full.jpg" if is_male else "/assets/models/model_female_full.jpg")
        )
        side_url = side_url or profile.get("side_body_image_url") or (
            "/assets/models/model_male_side.jpg" if is_male else "/assets/models/model_female_side.jpg"
        )

    try:
        return reconstruct_3dgs_from_image(
            image_url=source_url,
            profile=profile,
            target_gaussians=66000,
            foreground_mask_override=front_mask,
            side_image_url=side_url,
            side_mask_override=side_mask,
        )
    except Exception as exc:
        raise HTTPException(status_code=500, detail=f"3D 高斯泼溅重建失败: {exc}")


# --- AI Settings ---
@app.get("/api/settings", response_model=AiSettingsPublic)
def api_get_settings() -> Dict[str, Any]:
    return db.get_public_settings()


@app.put("/api/settings", response_model=AiSettingsPublic)
def api_update_settings(payload: AiSettingsUpdate) -> Dict[str, Any]:
    return db.update_settings(payload.model_dump(exclude_unset=True))


# --- Optional production SPA static serving ---
if FRONTEND_DIST_DIR.exists():
    assets_dir = FRONTEND_DIST_DIR / "assets"
    if assets_dir.exists():
        app.mount("/assets", StaticFiles(directory=str(assets_dir)), name="frontend-assets")

    @app.get("/{full_path:path}")
    def serve_spa(full_path: str) -> Any:
        if full_path.startswith("api/") or full_path.startswith("media/"):
            raise HTTPException(status_code=404, detail="Not Found")
        candidate = (FRONTEND_DIST_DIR / full_path).resolve()
        if str(candidate).startswith(str(FRONTEND_DIST_DIR.resolve())) and candidate.is_file():
            return FileResponse(str(candidate))
        index_file = FRONTEND_DIST_DIR / "index.html"
        if index_file.exists():
            return FileResponse(str(index_file))
        raise HTTPException(status_code=404, detail="Frontend build not found")
