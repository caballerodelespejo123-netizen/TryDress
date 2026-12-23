from __future__ import annotations

from typing import Any, Dict, List, Literal, Optional
from pydantic import BaseModel, Field


GarmentCategory = Literal[
    "top",
    "bottom",
    "onepiece",
    "dress",
    "shoes",
    "hat",
    "hair",
    "eyewear",
    "accessory",
]


class ModelProfileBase(BaseModel):
    name: str = Field(default="我的专属身型", max_length=80)
    gender: Literal["female", "male", "neutral"] = "female"
    height_cm: float = Field(default=168.0, ge=130.0, le=220.0)
    weight_kg: float = Field(default=52.0, ge=30.0, le=180.0)
    bust_cm: float = Field(default=84.0, ge=60.0, le=150.0)
    waist_cm: float = Field(default=64.0, ge=45.0, le=140.0)
    hip_cm: float = Field(default=90.0, ge=65.0, le=160.0)
    shoulder_cm: float = Field(default=39.0, ge=30.0, le=65.0)
    shoe_size_eu: float = Field(default=38.0, ge=33.0, le=48.0)
    skin_tone: Literal["porcelain", "ivory", "warm_beige", "olive", "caramel", "espresso"] = "ivory"
    body_shape: Literal["hourglass", "pear", "rectangle", "inverted_triangle", "athletic"] = "rectangle"
    face_image_url: Optional[str] = None
    full_body_image_url: Optional[str] = None
    side_body_image_url: Optional[str] = None


class ModelProfileCreate(ModelProfileBase):
    pass


class ModelProfileUpdate(BaseModel):
    name: Optional[str] = None
    gender: Optional[Literal["female", "male", "neutral"]] = None
    height_cm: Optional[float] = Field(default=None, ge=130.0, le=220.0)
    weight_kg: Optional[float] = Field(default=None, ge=30.0, le=180.0)
    bust_cm: Optional[float] = Field(default=None, ge=60.0, le=150.0)
    waist_cm: Optional[float] = Field(default=None, ge=45.0, le=140.0)
    hip_cm: Optional[float] = Field(default=None, ge=65.0, le=160.0)
    shoulder_cm: Optional[float] = Field(default=None, ge=30.0, le=65.0)
    shoe_size_eu: Optional[float] = Field(default=None, ge=33.0, le=48.0)
    skin_tone: Optional[Literal["porcelain", "ivory", "warm_beige", "olive", "caramel", "espresso"]] = None
    body_shape: Optional[Literal["hourglass", "pear", "rectangle", "inverted_triangle", "athletic"]] = None
    face_image_url: Optional[str] = None
    full_body_image_url: Optional[str] = None
    side_body_image_url: Optional[str] = None


class ModelProfile(ModelProfileBase):
    id: str
    is_default: bool = False
    created_at: str
    updated_at: str


class BrandCreate(BaseModel):
    name: str = Field(..., min_length=1, max_length=80)
    origin: str = Field(default="Custom Atelier", max_length=80)
    category_tag: str = Field(default="极简轻奢", max_length=50)
    description: str = Field(default="", max_length=400)
    monogram: str = Field(default="AT", max_length=6)
    accent_color: str = Field(default="#C2A882", max_length=20)
    website_url: Optional[str] = None


class Brand(BrandCreate):
    id: str
    is_custom: bool = True
    item_count: int = 0
    created_at: str


class GarmentCreate(BaseModel):
    name: str = Field(..., min_length=1, max_length=120)
    brand_id: str
    category: GarmentCategory
    sub_category: str = Field(default="成衣", max_length=60)
    color_name: str = Field(default="暖灰", max_length=40)
    color_hex: str = Field(default="#8C857B", max_length=20)
    material: str = Field(default="天然混纺面料", max_length=80)
    season: str = Field(default="FW 26", max_length=30)
    price_display: str = Field(default="Private Collection", max_length=40)
    image_url: Optional[str] = None
    image_data: Optional[str] = None
    style_tags: List[str] = Field(default_factory=list)
    fit_notes: str = Field(default="标准剪裁", max_length=160)


class Garment(BaseModel):
    id: str
    name: str
    brand_id: str
    brand_name: str
    category: GarmentCategory
    sub_category: str
    color_name: str
    color_hex: str
    material: str
    season: str
    price_display: str
    image_url: str
    style_tags: List[str]
    is_custom: bool
    fit_notes: str
    created_at: str


class UploadImageRequest(BaseModel):
    image_data: str = Field(..., description="Base64 data URL or raw base64 image")
    folder: Literal["faces", "bodies", "garments"] = "garments"
    filename: Optional[str] = None


class UploadImageResponse(BaseModel):
    url: str
    width: int
    height: int
    format: str


class TryOnRequest(BaseModel):
    profile_id: str
    garment_ids: List[str] = Field(..., min_length=1)
    mode: Literal["editorial", "realistic"] = "editorial"
    framing: Literal["full", "half"] = "full"
    view_angle: Literal["front", "side", "dual"] = "dual"
    lighting_preset: str = "gallery_soft"
    scene_preset: str = "home_bedroom"
    generate_3d: bool = False
    custom_prompt: Optional[str] = None


class TryOnSession(BaseModel):
    id: str
    profile_id: str
    mode: Literal["editorial", "realistic"]
    framing: Literal["full", "half"]
    view_angle: Literal["front", "side", "dual"] = "dual"
    lighting_preset: str
    scene_preset: str
    garment_ids: List[str]
    garments_snapshot: List[Dict[str, Any]]
    result_image_url: str
    side_result_image_url: Optional[str] = None
    comparison_base_url: str
    side_comparison_base_url: Optional[str] = None
    model_3d_url: Optional[str] = None
    model_3d_meta: Dict[str, Any] = Field(default_factory=dict)
    provider_used: str
    prompt_used: str
    ai_notes: str
    is_favorite: bool = False
    created_at: str


class AiSettingsUpdate(BaseModel):
    tryon_provider: Literal["local_studio", "gemini", "openai", "fashn", "replicate", "custom_webhook"] = "local_studio"
    tryon_api_key: Optional[str] = None
    tryon_base_url: Optional[str] = None
    tryon_model: Optional[str] = None
    model3d_provider: Literal["atelier_3dgs", "replicate_lgm", "tripo3d", "custom_3d"] = "atelier_3dgs"
    model3d_api_key: Optional[str] = None
    model3d_base_url: Optional[str] = None
    auto_fallback_demo: bool = True


class AiSettingsPublic(BaseModel):
    tryon_provider: str
    has_tryon_key: bool
    tryon_key_masked: str
    tryon_base_url: str
    tryon_model: str
    model3d_provider: str
    has_model3d_key: bool
    model3d_key_masked: str
    model3d_base_url: str
    auto_fallback_demo: bool
