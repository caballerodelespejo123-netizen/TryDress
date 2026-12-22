import React, { useState } from 'react';
import type { Brand } from '../../types';
import { api } from '../../api/client';
import { GlassButton, GlassModal } from '../ui/GlassPrimitives';

interface CreateBrandModalProps {
  open: boolean;
  onClose: () => void;
  onCreated: (brand: Brand) => void;
}

const ACCENT_PALETTE = ['#C2A882', '#141312', '#8C857B', '#A69888', '#9BA2AB', '#6E5B4B'];

export const CreateBrandModal: React.FC<CreateBrandModalProps> = ({ open, onClose, onCreated }) => {
  const [name, setName] = useState('');
  const [monogram, setMonogram] = useState('');
  const [origin, setOrigin] = useState('Shanghai · Studio');
  const [categoryTag, setCategoryTag] = useState('静奢极简');
  const [description, setDescription] = useState('');
  const [accentColor, setAccentColor] = useState('#C2A882');
  const [websiteUrl, setWebsiteUrl] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) return;
    setSubmitting(true);
    try {
      const created = await api.createBrand({
        name: name.trim(),
        monogram: (monogram.trim() || name.trim().slice(0, 2)).toUpperCase(),
        origin: origin.trim() || 'Private Atelier',
        category_tag: categoryTag.trim() || '自建品牌',
        description: description.trim(),
        accent_color: accentColor,
        website_url: websiteUrl.trim() || undefined,
      });
      onCreated(created);
      setName('');
      setMonogram('');
      setDescription('');
      setWebsiteUrl('');
      onClose();
    } catch (err) {
      alert(err instanceof Error ? err.message : '创建品牌失败');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <GlassModal
      open={open}
      onClose={onClose}
      kicker="CUSTOM BRAND ARCHIVE"
      title="创建自定义品牌库"
      subtitle="建立专属设计师品牌、私人买手店或个人胶囊衣橱分区。"
    >
      <form onSubmit={handleSubmit} className="space-y-4">
        <div className="grid grid-cols-3 gap-3">
          <div className="col-span-2">
            <label className="block text-[11px] text-stone-600 mb-1.5">品牌名称 *</label>
            <input
              type="text"
              required
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="例如：MAISON LUMIÈRE"
              className="w-full px-3.5 py-2.5 rounded-xl bg-white/75 border border-stone-900/12 text-xs text-stone-900 placeholder:text-stone-400 focus:outline-none focus:border-stone-900/40"
            />
          </div>
          <div>
            <label className="block text-[11px] text-stone-600 mb-1.5">缩写徽标</label>
            <input
              type="text"
              maxLength={4}
              value={monogram}
              onChange={(e) => setMonogram(e.target.value.toUpperCase())}
              placeholder="ML"
              className="w-full px-3.5 py-2.5 rounded-xl bg-white/75 border border-stone-900/12 text-xs font-serif uppercase tracking-widest text-center text-stone-900 placeholder:text-stone-400 focus:outline-none focus:border-stone-900/40"
            />
          </div>
        </div>

        <div className="grid grid-cols-2 gap-3">
          <div>
            <label className="block text-[11px] text-stone-600 mb-1.5">发源地 / 标注</label>
            <input
              type="text"
              value={origin}
              onChange={(e) => setOrigin(e.target.value)}
              placeholder="Paris · Atelier"
              className="w-full px-3.5 py-2.5 rounded-xl bg-white/75 border border-stone-900/12 text-xs text-stone-900 focus:outline-none focus:border-stone-900/40"
            />
          </div>
          <div>
            <label className="block text-[11px] text-stone-600 mb-1.5">风格标签</label>
            <input
              type="text"
              value={categoryTag}
              onChange={(e) => setCategoryTag(e.target.value)}
              placeholder="轻奢 / 极简 / 度假"
              className="w-full px-3.5 py-2.5 rounded-xl bg-white/75 border border-stone-900/12 text-xs text-stone-900 focus:outline-none focus:border-stone-900/40"
            />
          </div>
        </div>

        <div>
          <label className="block text-[11px] text-stone-600 mb-1.5">品牌代表色调</label>
          <div className="flex items-center gap-2.5">
            {ACCENT_PALETTE.map((hex) => (
              <button
                key={hex}
                type="button"
                onClick={() => setAccentColor(hex)}
                className={`w-7 h-7 rounded-full border transition-transform ${
                  accentColor === hex
                    ? 'scale-110 ring-2 ring-stone-900 ring-offset-2 ring-offset-ivory border-white'
                    : 'border-stone-900/15'
                }`}
                style={{ backgroundColor: hex }}
              />
            ))}
          </div>
        </div>

        <div>
          <label className="block text-[11px] text-stone-600 mb-1.5">品牌简介（可选）</label>
          <textarea
            rows={2}
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            placeholder="记录该品牌的剪裁特点、面料偏好或个人选购清单…"
            className="w-full px-3.5 py-2.5 rounded-xl bg-white/75 border border-stone-900/12 text-xs text-stone-900 placeholder:text-stone-400 focus:outline-none focus:border-stone-900/40 resize-none"
          />
        </div>

        <div>
          <label className="block text-[11px] text-stone-600 mb-1.5">官网或线上商品库链接（可选）</label>
          <input
            type="url"
            value={websiteUrl}
            onChange={(e) => setWebsiteUrl(e.target.value)}
            placeholder="https://..."
            className="w-full px-3.5 py-2.5 rounded-xl bg-white/75 border border-stone-900/12 text-xs text-stone-900 placeholder:text-stone-400 focus:outline-none focus:border-stone-900/40"
          />
        </div>

        <div className="flex justify-end gap-2.5 pt-2">
          <GlassButton type="button" variant="ghost" onClick={onClose}>
            取消
          </GlassButton>
          <GlassButton type="submit" variant="obsidian" disabled={submitting || !name.trim()}>
            {submitting ? '创建中…' : '保存品牌库'}
          </GlassButton>
        </div>
      </form>
    </GlassModal>
  );
};
