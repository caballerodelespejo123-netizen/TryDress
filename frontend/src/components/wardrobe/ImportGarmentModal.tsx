import React, { useRef, useState } from 'react';
import { Link2, Upload } from 'lucide-react';
import type { Brand, Garment, GarmentCategory } from '../../types';
import { GARMENT_CATEGORIES } from '../../data/categories';
import { api, fileToDataUrl } from '../../api/client';
import { GlassButton, GlassModal } from '../ui/GlassPrimitives';

interface ImportGarmentModalProps {
  open: boolean;
  onClose: () => void;
  brands: Brand[];
  defaultBrandId?: string;
  onCreated: (garment: Garment) => void;
}

const SWATCH_PRESETS = [
  { name: '雾面黑', hex: '#1A1918' },
  { name: '象牙白', hex: '#F1EEE8' },
  { name: '暖驼色', hex: '#BA9672' },
  { name: '暖灰褐', hex: '#8A8177' },
  { name: '香槟金', hex: '#CBB18A' },
  { name: '冷银灰', hex: '#BCC1C7' },
  { name: '深炭灰', hex: '#3D3B39' },
  { name: '深橄榄', hex: '#595C4C' },
];

export const ImportGarmentModal: React.FC<ImportGarmentModalProps> = ({
  open,
  onClose,
  brands,
  defaultBrandId,
  onCreated,
}) => {
  const fileRef = useRef<HTMLInputElement>(null);
  const customDefault =
    defaultBrandId && defaultBrandId !== 'all'
      ? defaultBrandId
      : brands.find((b) => b.is_custom)?.id || brands[0]?.id || 'brand-custom-maison';

  const [sourceMode, setSourceMode] = useState<'upload' | 'url'>('upload');
  const [imagePreview, setImagePreview] = useState<string>('');
  const [imageData, setImageData] = useState<string>('');
  const [remoteUrl, setRemoteUrl] = useState('');
  const [fetchingUrl, setFetchingUrl] = useState(false);

  const [name, setName] = useState('');
  const [brandId, setBrandId] = useState(customDefault);
  const [category, setCategory] = useState<GarmentCategory>('top');
  const [colorName, setColorName] = useState('暖灰褐');
  const [colorHex, setColorHex] = useState('#8A8177');
  const [material, setMaterial] = useState('天然羊绒 / 真丝混纺');
  const [priceDisplay, setPriceDisplay] = useState('Private Archive');
  const [submitting, setSubmitting] = useState(false);

  const handleFilePick = async (file: File | undefined) => {
    if (!file) return;
    const dataUrl = await fileToDataUrl(file);
    setImageData(dataUrl);
    setImagePreview(dataUrl);
    if (!name) {
      const clean = file.name.replace(/\.[^/.]+$/, '').replace(/[_-]+/g, ' ');
      setName(clean);
    }
  };

  const handleFetchRemote = async () => {
    if (!remoteUrl.trim()) return;
    setFetchingUrl(true);
    try {
      const res = await api.importImageUrl(remoteUrl.trim());
      setImagePreview(res.url);
      setImageData('');
    } catch (err) {
      alert(err instanceof Error ? err.message : '链接拉取失败，请检查图片地址或直接本地上传');
    } finally {
      setFetchingUrl(false);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim() || (!imageData && !imagePreview)) {
      alert('请上传单品图片并填写名称');
      return;
    }
    setSubmitting(true);
    try {
      const created = await api.createGarment({
        name: name.trim(),
        brand_id: brandId || customDefault,
        category,
        sub_category: GARMENT_CATEGORIES.find((c) => c.id === category)?.label || '精选单品',
        color_name: colorName,
        color_hex: colorHex,
        material: material.trim() || '精选面料',
        price_display: priceDisplay.trim() || 'Private Collection',
        image_data: imageData || undefined,
        image_url: !imageData ? imagePreview : undefined,
        style_tags: ['自导入', colorName],
      });
      onCreated(created);
      setName('');
      setImagePreview('');
      setImageData('');
      setRemoteUrl('');
      onClose();
    } catch (err) {
      alert(err instanceof Error ? err.message : '导入单品失败');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <GlassModal
      open={open}
      onClose={onClose}
      kicker="IMPORT GARMENT"
      title="导入服装 / 配饰单品"
      subtitle="支持上传本地服饰平铺图、官网商品图或在线图片链接，自动归档至你的品牌库。"
      maxWidth="max-w-xl"
    >
      <form onSubmit={handleSubmit} className="space-y-4">
        {/* Source mode toggle */}
        <div className="flex gap-2 p-1 rounded-full bg-stone-900/[0.04] border border-stone-900/[0.06] w-fit">
          <button
            type="button"
            onClick={() => setSourceMode('upload')}
            className={`px-3.5 py-1.5 rounded-full text-xs inline-flex items-center gap-1.5 transition-all ${
              sourceMode === 'upload' ? 'glass-pill text-stone-900' : 'text-stone-500'
            }`}
          >
            <Upload className="w-3.5 h-3.5" strokeWidth={1.4} /> 本地上传图片
          </button>
          <button
            type="button"
            onClick={() => setSourceMode('url')}
            className={`px-3.5 py-1.5 rounded-full text-xs inline-flex items-center gap-1.5 transition-all ${
              sourceMode === 'url' ? 'glass-pill text-stone-900' : 'text-stone-500'
            }`}
          >
            <Link2 className="w-3.5 h-3.5" strokeWidth={1.4} /> 在线图片链接
          </button>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-5 gap-4">
          {/* Image drop/preview */}
          <div className="sm:col-span-2">
            {sourceMode === 'upload' ? (
              <button
                type="button"
                onClick={() => fileRef.current?.click()}
                className="w-full aspect-[3/4] rounded-2xl bg-alabaster border border-dashed border-stone-300 hover:border-stone-500 transition-colors overflow-hidden flex flex-col items-center justify-center p-3 text-center"
              >
                {imagePreview ? (
                  <img src={imagePreview} alt="单品预览" className="w-full h-full object-contain" />
                ) : (
                  <>
                    <Upload className="w-6 h-6 text-stone-400 mb-2" strokeWidth={1.25} />
                    <span className="text-xs text-stone-700 font-medium">选择单品图片</span>
                    <span className="text-[10px] text-stone-400 mt-1">建议纯色背景平铺/白底图</span>
                  </>
                )}
              </button>
            ) : (
              <div className="space-y-2.5">
                <div className="w-full aspect-[3/4] rounded-2xl bg-alabaster border border-stone-900/10 overflow-hidden flex items-center justify-center p-2">
                  {imagePreview ? (
                    <img src={imagePreview} alt="单品预览" className="w-full h-full object-contain" />
                  ) : (
                    <span className="text-[11px] text-stone-400 text-center px-3">
                      输入链接后点击拉取预览
                    </span>
                  )}
                </div>
                <div className="flex gap-1.5">
                  <input
                    type="url"
                    value={remoteUrl}
                    onChange={(e) => setRemoteUrl(e.target.value)}
                    placeholder="https://.../item.jpg"
                    className="flex-1 min-w-0 px-2.5 py-1.5 rounded-lg bg-white/80 border border-stone-900/12 text-[11px] focus:outline-none"
                  />
                  <GlassButton type="button" size="xs" onClick={handleFetchRemote} disabled={fetchingUrl}>
                    {fetchingUrl ? '拉取中' : '拉取'}
                  </GlassButton>
                </div>
              </div>
            )}
            <input
              ref={fileRef}
              type="file"
              accept="image/*"
              className="hidden"
              onChange={(e) => handleFilePick(e.target.files?.[0])}
            />
          </div>

          {/* Metadata Fields */}
          <div className="sm:col-span-3 space-y-3">
            <div>
              <label className="block text-[11px] text-stone-600 mb-1">单品名称 *</label>
              <input
                type="text"
                required
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="例如：极简双排扣羊毛大衣 / 细框钛金墨镜"
                className="w-full px-3 py-2 rounded-xl bg-white/80 border border-stone-900/12 text-xs text-stone-900 focus:outline-none focus:border-stone-900/40"
              />
            </div>

            <div className="grid grid-cols-2 gap-2.5">
              <div>
                <label className="block text-[11px] text-stone-600 mb-1">穿搭品类 *</label>
                <select
                  value={category}
                  onChange={(e) => setCategory(e.target.value as GarmentCategory)}
                  className="w-full px-3 py-2 rounded-xl bg-white/80 border border-stone-900/12 text-xs text-stone-900 focus:outline-none"
                >
                  {GARMENT_CATEGORIES.filter((c) => c.id !== 'all').map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.label} · {c.en}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-[11px] text-stone-600 mb-1">归属品牌库</label>
                <select
                  value={brandId}
                  onChange={(e) => setBrandId(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl bg-white/80 border border-stone-900/12 text-xs text-stone-900 focus:outline-none"
                >
                  {brands.map((b) => (
                    <option key={b.id} value={b.id}>
                      {b.name} {b.is_custom ? '(自建)' : ''}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div>
              <label className="block text-[11px] text-stone-600 mb-1.5">主色调（用于 3D 质感与搭配映射）</label>
              <div className="flex flex-wrap items-center gap-2">
                {SWATCH_PRESETS.map((s) => (
                  <button
                    key={s.hex}
                    type="button"
                    title={s.name}
                    onClick={() => {
                      setColorName(s.name);
                      setColorHex(s.hex);
                    }}
                    className={`w-6 h-6 rounded-full border transition-transform ${
                      colorHex === s.hex
                        ? 'scale-110 ring-2 ring-stone-900 ring-offset-1 border-white'
                        : 'border-stone-900/15'
                    }`}
                    style={{ backgroundColor: s.hex }}
                  />
                ))}
                <span className="text-[11px] text-stone-500 ml-1">{colorName}</span>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-2.5">
              <div>
                <label className="block text-[11px] text-stone-600 mb-1">材质描述</label>
                <input
                  type="text"
                  value={material}
                  onChange={(e) => setMaterial(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl bg-white/80 border border-stone-900/12 text-xs text-stone-900 focus:outline-none"
                />
              </div>
              <div>
                <label className="block text-[11px] text-stone-600 mb-1">价格 / 备注</label>
                <input
                  type="text"
                  value={priceDisplay}
                  onChange={(e) => setPriceDisplay(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl bg-white/80 border border-stone-900/12 text-xs text-stone-900 focus:outline-none"
                />
              </div>
            </div>
          </div>
        </div>

        <div className="flex justify-end gap-2.5 pt-2">
          <GlassButton type="button" variant="ghost" onClick={onClose}>
            取消
          </GlassButton>
          <GlassButton type="submit" variant="obsidian" disabled={submitting}>
            {submitting ? '导入中…' : '加入衣橱并试穿'}
          </GlassButton>
        </div>
      </form>
    </GlassModal>
  );
};
