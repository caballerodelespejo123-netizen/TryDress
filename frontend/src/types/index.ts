export type GarmentCategory =
  | 'top'
  | 'bottom'
  | 'onepiece'
  | 'dress'
  | 'shoes'
  | 'hat'
  | 'hair'
  | 'eyewear'
  | 'accessory';

export type SkinTone = 'porcelain' | 'ivory' | 'warm_beige' | 'olive' | 'caramel' | 'espresso';
export type BodyShape = 'hourglass' | 'pear' | 'rectangle' | 'inverted_triangle' | 'athletic';
export type Gender = 'female' | 'male' | 'neutral';

export interface ModelProfile {
  id: string;
  name: string;
  gender: Gender;
  height_cm: number;
  weight_kg: number;
  bust_cm: number;
  waist_cm: number;
  hip_cm: number;
  shoulder_cm: number;
  shoe_size_eu: number;
  skin_tone: SkinTone;
  body_shape: BodyShape;
  face_image_url: string | null;
  full_body_image_url: string | null;
  side_body_image_url: string | null;
  is_default: boolean;
  created_at: string;
  updated_at: string;
}

export interface Brand {
  id: string;
  name: string;
  origin: string;
  category_tag: string;
  description: string;
  monogram: string;
  accent_color: string;
  website_url?: string | null;
  is_custom: boolean;
  item_count: number;
  created_at: string;
}

export interface Garment {
  id: string;
  name: string;
  brand_id: string;
  brand_name: string;
  category: GarmentCategory;
  sub_category: string;
  color_name: string;
  color_hex: string;
  material: string;
  season: string;
  price_display: string;
  image_url: string;
  style_tags: string[];
  is_custom: boolean;
  fit_notes: string;
  created_at: string;
}

export type TryOnMode = 'editorial' | 'realistic';
export type StageViewMode = 'editorial' | '3d' | 'realistic';
export type FramingMode = 'full' | 'half';
export type ViewAngle = 'front' | 'side' | 'dual';

export interface GarmentSnapshot {
  id: string;
  name: string;
  brand_name: string;
  category: GarmentCategory;
  color_name: string;
  color_hex: string;
  image_url: string;
  price_display: string;
}

export interface Model3DLayer {
  id: string;
  name: string;
  brand_name: string;
  category: GarmentCategory;
  sub_category: string;
  color_hex: string;
  image_url: string;
  material: string;
}

export interface Model3DMeta {
  engine?: string;
  format?: string;
  multiview_fused?: boolean;
  splat_url?: string;
  glb_url?: string;
  gaussian_count?: number;
  file_size_kb?: number;
  height_m?: number;
  error?: string;
}

export interface TryOnSession {
  id: string;
  profile_id: string;
  mode: TryOnMode;
  framing: FramingMode;
  view_angle: ViewAngle;
  lighting_preset: string;
  scene_preset: string;
  garment_ids: string[];
  garments_snapshot: GarmentSnapshot[];
  result_image_url: string;
  side_result_image_url?: string | null;
  comparison_base_url: string;
  side_comparison_base_url?: string | null;
  model_3d_url: string | null;
  model_3d_meta: Model3DMeta;
  provider_used: string;
  prompt_used: string;
  ai_notes: string;
  is_favorite: boolean;
  created_at: string;
}

export interface AiSettings {
  tryon_provider: 'local_studio' | 'gemini' | 'openai' | 'fashn' | 'replicate' | 'custom_webhook';
  has_tryon_key: boolean;
  tryon_key_masked: string;
  tryon_base_url: string;
  tryon_model: string;
  model3d_provider: 'atelier_3dgs' | 'replicate_lgm' | 'tripo3d' | 'custom_3d';
  has_model3d_key: boolean;
  model3d_key_masked: string;
  model3d_base_url: string;
  auto_fallback_demo: boolean;
}
