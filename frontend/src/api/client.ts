import type {
  AiSettings,
  Brand,
  FramingMode,
  Garment,
  GarmentCategory,
  ModelProfile,
  TryOnMode,
  TryOnSession,
  ViewAngle,
} from '../types';

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  const res = await fetch(path, {
    headers: {
      'Content-Type': 'application/json',
      ...(init?.headers || {}),
    },
    ...init,
  });
  if (!res.ok) {
    let message = `请求失败 (${res.status})`;
    try {
      const data = await res.json();
      if (data?.detail) message = typeof data.detail === 'string' ? data.detail : JSON.stringify(data.detail);
    } catch {
      // ignore
    }
    throw new Error(message);
  }
  return res.json() as Promise<T>;
}

export const api = {
  // Profiles
  listProfiles: () => request<ModelProfile[]>('/api/profiles'),
  createProfile: (payload: Partial<ModelProfile>) =>
    request<ModelProfile>('/api/profiles', { method: 'POST', body: JSON.stringify(payload) }),
  updateProfile: (id: string, payload: Partial<ModelProfile>) =>
    request<ModelProfile>(`/api/profiles/${id}`, { method: 'PATCH', body: JSON.stringify(payload) }),

  // Brands
  listBrands: () => request<Brand[]>('/api/brands'),
  createBrand: (payload: {
    name: string;
    origin?: string;
    category_tag?: string;
    description?: string;
    monogram?: string;
    accent_color?: string;
    website_url?: string;
  }) => request<Brand>('/api/brands', { method: 'POST', body: JSON.stringify(payload) }),
  deleteBrand: (id: string) => request<{ deleted: boolean }>(`/api/brands/${id}`, { method: 'DELETE' }),

  // Garments
  listGarments: (params?: { category?: string; brand_id?: string; search?: string; custom_only?: boolean }) => {
    const qs = new URLSearchParams();
    if (params?.category && params.category !== 'all') qs.set('category', params.category);
    if (params?.brand_id && params.brand_id !== 'all') qs.set('brand_id', params.brand_id);
    if (params?.search) qs.set('search', params.search);
    if (params?.custom_only) qs.set('custom_only', 'true');
    const suffix = qs.toString() ? `?${qs.toString()}` : '';
    return request<Garment[]>(`/api/garments${suffix}`);
  },
  createGarment: (payload: {
    name: string;
    brand_id: string;
    category: GarmentCategory;
    sub_category?: string;
    color_name?: string;
    color_hex?: string;
    material?: string;
    season?: string;
    price_display?: string;
    image_url?: string;
    image_data?: string;
    style_tags?: string[];
    fit_notes?: string;
  }) => request<Garment>('/api/garments', { method: 'POST', body: JSON.stringify(payload) }),
  deleteGarment: (id: string) => request<{ deleted: boolean }>(`/api/garments/${id}`, { method: 'DELETE' }),

  // Media Upload & Remote URL
  uploadImage: (image_data: string, folder: 'faces' | 'bodies' | 'garments') =>
    request<{ url: string; width: number; height: number; format: string }>('/api/upload', {
      method: 'POST',
      body: JSON.stringify({ image_data, folder }),
    }),
  importImageUrl: (url: string) =>
    request<{ url: string; width: number; height: number }>('/api/import-url', {
      method: 'POST',
      body: JSON.stringify({ url, folder: 'garments' }),
    }),

  // Try-On
  generateTryOn: (payload: {
    profile_id: string;
    garment_ids: string[];
    mode: TryOnMode;
    framing: FramingMode;
    view_angle: ViewAngle;
    lighting_preset: string;
    scene_preset: string;
    generate_3d: boolean;
    custom_prompt?: string;
  }) => request<TryOnSession>('/api/tryon', { method: 'POST', body: JSON.stringify(payload) }),
  listSessions: () => request<TryOnSession[]>('/api/tryon/sessions'),
  toggleFavorite: (id: string) =>
    request<TryOnSession>(`/api/tryon/sessions/${id}/favorite`, { method: 'POST' }),
  deleteSession: (id: string) =>
    request<{ deleted: boolean }>(`/api/tryon/sessions/${id}`, { method: 'DELETE' }),

  // 3D Gaussian Splatting on-demand reconstruction
  reconstruct3dgs: (payload: {
    profile_id: string;
    image_url?: string;
    side_image_url?: string;
    garment_ids?: string[];
  }) =>
    request<{
      splat_url: string;
      gaussian_count: number;
      file_size_kb?: number;
      engine: string;
      multiview_fused?: boolean;
    }>('/api/reconstruct-3dgs', { method: 'POST', body: JSON.stringify(payload) }),

  // Settings
  getSettings: () => request<AiSettings>('/api/settings'),
  updateSettings: (payload: Record<string, unknown>) =>
    request<AiSettings>('/api/settings', { method: 'PUT', body: JSON.stringify(payload) }),
};

export function fileToDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(new Error('文件读取失败'));
    reader.readAsDataURL(file);
  });
}
