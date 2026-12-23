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
    id: 'home_bedroom',
    name: '居家卧室 · 窗光',
    en: 'Home Bedroom',
    desc: '自然窗边日光与原木地板，手机日常 OOTD 实拍质感',
    thumb: '/assets/scenes/scene_home_bedroom.jpg',
  },
  {
    id: 'living_room',
    name: '午后客厅 · 居家',
    en: 'Sunlit Living Room',
    desc: '午后斜射阳光与自然客厅环境，真实居家试穿观感',
    thumb: '/assets/scenes/scene_living_room.jpg',
  },
  {
    id: 'daily_street',
    name: '日常街角 · 实拍',
    en: 'Everyday Street',
    desc: '树影与邻里街角自然光，真实手机 35mm 随手拍视角',
    thumb: '/assets/scenes/scene_daily_street.jpg',
  },
  {
    id: 'boutique_mall',
    name: '商场买手店',
    en: 'Boutique Mall',
    desc: '温暖商场顶灯与水磨石地面，还原线下逛街试衣光影',
    thumb: '/assets/scenes/scene_boutique_mall.jpg',
  },
  {
    id: 'daily_office',
    name: '咖啡办公区',
    en: 'Office & Café',
    desc: '现代工作室与社区咖啡馆日间自然光，通勤实穿参考',
    thumb: '/assets/scenes/scene_daily_office.jpg',
  },
  {
    id: 'evening_street',
    name: '傍晚生活街区',
    en: 'Evening Street',
    desc: '入夜橱窗暖光与路灯夜景，自然手机夜拍曝光氛围',
    thumb: '/assets/scenes/scene_evening_street.jpg',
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
