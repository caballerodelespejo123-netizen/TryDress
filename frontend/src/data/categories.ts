import type { BodyShape, GarmentCategory, SkinTone } from '../types';

export interface CategoryMeta {
  id: GarmentCategory | 'all';
  label: string;
  en: string;
  multiAllowed?: boolean;
}

export const GARMENT_CATEGORIES: CategoryMeta[] = [
  { id: 'all', label: '全部', en: 'ALL' },
  { id: 'top', label: '上装', en: 'TOPS' },
  { id: 'bottom', label: '下装', en: 'BOTTOMS' },
  { id: 'onepiece', label: '连体装', en: 'ONE-PIECE' },
  { id: 'dress', label: '裙装', en: 'DRESSES' },
  { id: 'shoes', label: '鞋履', en: 'FOOTWEAR' },
  { id: 'hat', label: '帽饰', en: 'HEADWEAR' },
  { id: 'hair', label: '发型', en: 'HAIR' },
  { id: 'eyewear', label: '眼镜墨镜', en: 'EYEWEAR' },
  { id: 'accessory', label: '配饰包袋', en: 'ACCESSORIES', multiAllowed: true },
];

export const CATEGORY_LABEL_MAP: Record<GarmentCategory, string> = {
  top: '上装',
  bottom: '下装',
  onepiece: '连体装',
  dress: '裙装',
  shoes: '鞋履',
  hat: '帽饰',
  hair: '发型',
  eyewear: '眼镜墨镜',
  accessory: '配饰包袋',
};

export interface LightingPreset {
  id: string;
  name: string;
  en: string;
  desc: string;
  swatch: string;
}

export const LIGHTING_PRESETS: LightingPreset[] = [
  {
    id: 'gallery_soft',
    name: '画廊柔光',
    en: 'Gallery Soft',
    desc: '自然漫射天光，还原面料肌理与克制立体层次',
    swatch: 'linear-gradient(135deg, #FAF8F5 0%, #E7E1D8 100%)',
  },
  {
    id: 'high_key_vogue',
    name: '杂志高调棚光',
    en: 'Vogue High-Key',
    desc: '通透高光柔光箱，清透干净的时尚杂志封面质感',
    swatch: 'linear-gradient(135deg, #FFFFFF 0%, #EFECE8 100%)',
  },
  {
    id: 'warm_champagne',
    name: '香槟暖调轮廓',
    en: 'Champagne Warm',
    desc: '微暖香槟金侧光，烘托羊绒与真丝的轻奢光泽',
    swatch: 'linear-gradient(135deg, #F4E9D7 0%, #D3BC99 100%)',
  },
  {
    id: 'sculpted_chiaroscuro',
    name: '雕塑冷影光',
    en: 'Sculpted Shadow',
    desc: '冷银明暗对比光，凸显西装与建筑剪裁线条',
    swatch: 'linear-gradient(135deg, #D5D6D8 0%, #8C8A87 100%)',
  },
];

export interface ScenePreset {
  id: string;
  name: string;
  en: string;
  desc: string;
  thumb: string;
}

export const SCENE_PRESETS: ScenePreset[] = [
  {
    id: 'paris_cafe',
    name: '巴黎晨光咖啡馆',
    en: 'Parisian Café',
    desc: '清晨暖金自然阳光与石灰岩街角露台',
    thumb: '/assets/scenes/scene_paris_cafe.jpg',
  },
  {
    id: 'milan_street',
    name: '米兰石柱廊街拍',
    en: 'Milan Colonnade',
    desc: '克制漫射自然天光与意大利洞石建筑廊道',
    thumb: '/assets/scenes/scene_milan_street.jpg',
  },
  {
    id: 'art_gallery',
    name: '当代极简美术馆',
    en: 'Minimal Gallery',
    desc: '清水混凝土与顶部漫射天光的静谧展厅',
    thumb: '/assets/scenes/scene_art_gallery.jpg',
  },
  {
    id: 'dusk_terrace',
    name: '暮色都市露台',
    en: 'Amber Dusk Terrace',
    desc: '日落琥珀暮光与柔和远景都市光斑',
    thumb: '/assets/scenes/scene_dusk_terrace.jpg',
  },
];

export const SKIN_TONES: { id: SkinTone; label: string; hex: string }[] = [
  { id: 'porcelain', label: '冷瓷白', hex: '#F3E3D9' },
  { id: 'ivory', label: '象牙白', hex: '#EBD3C1' },
  { id: 'warm_beige', label: '自然暖米', hex: '#DFBEA6' },
  { id: 'olive', label: '高级橄榄', hex: '#C9A489' },
  { id: 'caramel', label: '暖焦糖', hex: '#A97C5E' },
  { id: 'espresso', label: '深棕醇调', hex: '#6E4B3A' },
];

export const BODY_SHAPES: { id: BodyShape; label: string; desc: string }[] = [
  { id: 'hourglass', label: '沙漏 X 型', desc: '肩臀均衡 · 腰线清晰' },
  { id: 'rectangle', label: '直筒 H 型', desc: '利落匀称 · 适配极简廓形' },
  { id: 'pear', label: '梨形 A 型', desc: '上身纤细 · 柔美下摆比例' },
  { id: 'inverted_triangle', label: '倒三角 Y 型', desc: '宽肩挺拔 · 衣架质感' },
  { id: 'athletic', label: '雕塑运动型', desc: '线条紧致 · 立体剪裁感' },
];
