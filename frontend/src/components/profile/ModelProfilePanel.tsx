import React, { useRef, useState } from 'react';
import { Camera, Check, Plus, Trash2, Upload, User } from 'lucide-react';
import type { BodyShape, Gender, ModelProfile, SkinTone } from '../../types';
import { BODY_SHAPES, SKIN_TONES } from '../../data/categories';
import { api, fileToDataUrl } from '../../api/client';
import { GlassButton, GlassSlider } from '../ui/GlassPrimitives';
import { BodySilhouetteSvg } from './BodySilhouetteSvg';

interface ModelProfilePanelProps {
  profiles: ModelProfile[];
  activeProfile: ModelProfile | null;
  onSelectProfile: (profile: ModelProfile) => void;
  onProfileChange: (updated: ModelProfile) => void;
  onProfileCreated: (created: ModelProfile) => void;
}

export const ModelProfilePanel: React.FC<ModelProfilePanelProps> = ({
  profiles,
  activeProfile,
  onSelectProfile,
  onProfileChange,
  onProfileCreated,
}) => {
  const faceInputRef = useRef<HTMLInputElement>(null);
  const bodyInputRef = useRef<HTMLInputElement>(null);
  const saveTimerRef = useRef<number | null>(null);

  const [uploading, setUploading] = useState<'face' | 'body' | null>(null);
  const [syncState, setSyncState] = useState<'idle' | 'saving' | 'saved'>('idle');
  const [creating, setCreating] = useState(false);

  if (!activeProfile) return null;

  const schedulePatch = (patch: Partial<ModelProfile>) => {
    const optimistic = { ...activeProfile, ...patch };
    onProfileChange(optimistic);
    setSyncState('saving');

    if (saveTimerRef.current) window.clearTimeout(saveTimerRef.current);
    saveTimerRef.current = window.setTimeout(async () => {
      try {
        const saved = await api.updateProfile(activeProfile.id, patch);
        onProfileChange(saved);
        setSyncState('saved');
        window.setTimeout(() => setSyncState('idle'), 1600);
      } catch {
        setSyncState('idle');
      }
    }, 350);
  };

  const handlePhotoUpload = async (file: File | undefined, kind: 'face' | 'body') => {
    if (!file) return;
    setUploading(kind);
    try {
      const dataUrl = await fileToDataUrl(file);
      const uploaded = await api.uploadImage(dataUrl, kind === 'face' ? 'faces' : 'bodies');
      const patch =
        kind === 'face' ? { face_image_url: uploaded.url } : { full_body_image_url: uploaded.url };
      const saved = await api.updateProfile(activeProfile.id, patch);
      onProfileChange(saved);
      setSyncState('saved');
      window.setTimeout(() => setSyncState('idle'), 1600);
    } catch (err) {
      alert(err instanceof Error ? err.message : '照片上传失败');
    } finally {
      setUploading(null);
    }
  };

  const handleClearBodyPhoto = async () => {
    try {
      const saved = await api.updateProfile(activeProfile.id, { full_body_image_url: '' as unknown as null });
      onProfileChange(saved);
    } catch {
      // ignore
    }
  };

  const handleCreateCustomProfile = async () => {
    setCreating(true);
    try {
      const created = await api.createProfile({
        name: `我的专属档案 ${profiles.length + 1}`,
        gender: activeProfile.gender,
        height_cm: activeProfile.height_cm,
        weight_kg: activeProfile.weight_kg,
        bust_cm: activeProfile.bust_cm,
        waist_cm: activeProfile.waist_cm,
        hip_cm: activeProfile.hip_cm,
        shoulder_cm: activeProfile.shoulder_cm,
        shoe_size_eu: activeProfile.shoe_size_eu,
        skin_tone: activeProfile.skin_tone,
        body_shape: activeProfile.body_shape,
      });
      onProfileCreated(created);
    } catch (err) {
      alert(err instanceof Error ? err.message : '创建档案失败');
    } finally {
      setCreating(false);
    }
  };

  return (
    <div className="space-y-6 pb-8">
      {/* Header & Profile Switcher */}
      <div className="space-y-3">
        <div className="flex items-center justify-between">
          <div>
            <div className="editorial-kicker">MODEL IDENTITY</div>
            <h2 className="editorial-title text-xl text-stone-900 mt-0.5">身型与人像档案</h2>
          </div>
          <div className="flex items-center gap-2">
            {syncState === 'saved' && (
              <span className="inline-flex items-center gap-1 text-[10px] tracking-wider uppercase text-stone-500">
                <Check className="w-3 h-3 text-champagne-dark" strokeWidth={1.6} /> 已同步
              </span>
            )}
            <GlassButton size="xs" onClick={handleCreateCustomProfile} disabled={creating}>
              <Plus className="w-3 h-3" strokeWidth={1.5} /> 新建档案
            </GlassButton>
          </div>
        </div>

        <div className="flex gap-1.5 overflow-x-auto no-scrollbar pb-0.5">
          {profiles.map((p) => {
            const active = p.id === activeProfile.id;
            return (
              <button
                key={p.id}
                type="button"
                onClick={() => onSelectProfile(p)}
                className={`shrink-0 px-3 py-1.5 rounded-full text-[11px] transition-all border ${
                  active
                    ? 'bg-stone-900 text-ivory border-stone-900'
                    : 'bg-white/60 text-stone-600 border-stone-900/10 hover:border-stone-900/25 hover:text-stone-900'
                }`}
              >
                {p.name}
              </button>
            );
          })}
        </div>
      </div>

      {/* Photo Import Cards: Face (Required/Primary) + Full Body (Optional) */}
      <div className="grid grid-cols-2 gap-3">
        {/* Face Photo */}
        <div className="group relative rounded-2xl p-2.5 bg-white/65 border border-stone-900/[0.08] hover:border-stone-900/20 transition-all">
          <div className="flex items-center justify-between mb-2">
            <span className="text-[10px] tracking-[0.14em] uppercase text-stone-500">面部人像</span>
            <span className="text-[9px] px-1.5 py-0.5 rounded-full bg-champagne/18 text-stone-700">核心</span>
          </div>
          <button
            type="button"
            onClick={() => faceInputRef.current?.click()}
            className="relative w-full aspect-[4/5] rounded-xl overflow-hidden bg-alabaster flex items-center justify-center border border-dashed border-stone-300/80 hover:border-stone-500 transition-colors"
          >
            {activeProfile.face_image_url ? (
              <>
                <img
                  src={activeProfile.face_image_url}
                  alt="用户面部人像"
                  className="w-full h-full object-cover object-top"
                />
                <div className="absolute inset-0 bg-stone-900/0 group-hover:bg-stone-900/25 transition-colors flex items-end justify-center pb-2.5">
                  <span className="glass-pill px-2.5 py-1 rounded-full text-[10px] text-stone-900 opacity-0 group-hover:opacity-100 transition-opacity inline-flex items-center gap-1">
                    <Camera className="w-3 h-3" strokeWidth={1.4} /> 更换正脸照
                  </span>
                </div>
              </>
            ) : (
              <div className="text-center px-2">
                <User className="w-6 h-6 mx-auto text-stone-400 mb-1.5" strokeWidth={1.25} />
                <div className="text-[11px] text-stone-600">导入清晰正面照</div>
              </div>
            )}
            {uploading === 'face' && (
              <div className="absolute inset-0 bg-white/75 backdrop-blur-sm flex items-center justify-center text-[11px] text-stone-700">
                上传中…
              </div>
            )}
          </button>
          <input
            ref={faceInputRef}
            type="file"
            accept="image/*"
            className="hidden"
            onChange={(e) => handlePhotoUpload(e.target.files?.[0], 'face')}
          />
        </div>

        {/* Full Body Photo (Optional) */}
        <div className="group relative rounded-2xl p-2.5 bg-white/65 border border-stone-900/[0.08] hover:border-stone-900/20 transition-all">
          <div className="flex items-center justify-between mb-2">
            <span className="text-[10px] tracking-[0.14em] uppercase text-stone-500">全身参考</span>
            <span className="text-[9px] px-1.5 py-0.5 rounded-full bg-stone-200/70 text-stone-600">可选</span>
          </div>
          <button
            type="button"
            onClick={() => bodyInputRef.current?.click()}
            className="relative w-full aspect-[4/5] rounded-xl overflow-hidden bg-alabaster flex items-center justify-center border border-dashed border-stone-300/80 hover:border-stone-500 transition-colors"
          >
            {activeProfile.full_body_image_url ? (
              <>
                <img
                  src={activeProfile.full_body_image_url}
                  alt="全身参考照"
                  className="w-full h-full object-cover object-top"
                />
                <div className="absolute inset-0 bg-stone-900/0 group-hover:bg-stone-900/25 transition-colors flex items-end justify-center pb-2.5">
                  <span className="glass-pill px-2.5 py-1 rounded-full text-[10px] text-stone-900 opacity-0 group-hover:opacity-100 transition-opacity inline-flex items-center gap-1">
                    <Upload className="w-3 h-3" strokeWidth={1.4} /> 更换全身照
                  </span>
                </div>
              </>
            ) : (
              <div className="text-center px-2">
                <Upload className="w-5 h-5 mx-auto text-stone-400 mb-1.5" strokeWidth={1.25} />
                <div className="text-[11px] text-stone-600">导入全身照</div>
                <div className="text-[10px] text-stone-400 mt-0.5">不传则按参数建模</div>
              </div>
            )}
            {uploading === 'body' && (
              <div className="absolute inset-0 bg-white/75 backdrop-blur-sm flex items-center justify-center text-[11px] text-stone-700">
                上传中…
              </div>
            )}
          </button>
          {activeProfile.full_body_image_url && (
            <button
              type="button"
              onClick={handleClearBodyPhoto}
              title="清除全身照（仅用面部+参数生成）"
              className="absolute top-9 right-4 glass-pill p-1 rounded-full text-stone-600 hover:text-stone-900 opacity-0 group-hover:opacity-100 transition-opacity"
            >
              <Trash2 className="w-3 h-3" strokeWidth={1.4} />
            </button>
          )}
          <input
            ref={bodyInputRef}
            type="file"
            accept="image/*"
            className="hidden"
            onChange={(e) => handlePhotoUpload(e.target.files?.[0], 'body')}
          />
        </div>
      </div>

      {/* Live Architectural Proportion Visualizer */}
      <BodySilhouetteSvg
        heightCm={activeProfile.height_cm}
        weightKg={activeProfile.weight_kg}
        bustCm={activeProfile.bust_cm}
        waistCm={activeProfile.waist_cm}
        hipCm={activeProfile.hip_cm}
        shoulderCm={activeProfile.shoulder_cm}
        gender={activeProfile.gender}
      />

      {/* Gender / Silhouette Basis */}
      <div className="space-y-2">
        <div className="editorial-kicker">SILHOUETTE BASE</div>
        <div className="grid grid-cols-3 gap-1.5 p-1 rounded-full bg-stone-900/[0.04] border border-stone-900/[0.06]">
          {(
            [
              { id: 'female', label: '女装身型' },
              { id: 'male', label: '男装身型' },
              { id: 'neutral', label: '无性别' },
            ] as { id: Gender; label: string }[]
          ).map((g) => (
            <button
              key={g.id}
              type="button"
              onClick={() => schedulePatch({ gender: g.id })}
              className={`py-1.5 rounded-full text-[11px] font-medium transition-all ${
                activeProfile.gender === g.id
                  ? 'glass-pill text-stone-900 shadow-sm'
                  : 'text-stone-500 hover:text-stone-800'
              }`}
            >
              {g.label}
            </button>
          ))}
        </div>
      </div>

      {/* Body Measurement Sliders */}
      <div className="space-y-4 pt-1">
        <div className="editorial-kicker">MEASUREMENTS · 精细参数</div>
        <GlassSlider
          label="身高 Height"
          value={Math.round(activeProfile.height_cm)}
          min={145}
          max={205}
          unit="cm"
          onChange={(v) => schedulePatch({ height_cm: v })}
        />
        <GlassSlider
          label="体重 Weight"
          value={Math.round(activeProfile.weight_kg)}
          min={38}
          max={120}
          unit="kg"
          onChange={(v) => schedulePatch({ weight_kg: v })}
        />
        <div className="grid grid-cols-2 gap-x-4 gap-y-3.5 pt-1">
          <GlassSlider
            label="胸围"
            value={Math.round(activeProfile.bust_cm)}
            min={70}
            max={125}
            unit="cm"
            onChange={(v) => schedulePatch({ bust_cm: v })}
          />
          <GlassSlider
            label="腰围"
            value={Math.round(activeProfile.waist_cm)}
            min={52}
            max={110}
            unit="cm"
            onChange={(v) => schedulePatch({ waist_cm: v })}
          />
          <GlassSlider
            label="臀围"
            value={Math.round(activeProfile.hip_cm)}
            min={74}
            max={130}
            unit="cm"
            onChange={(v) => schedulePatch({ hip_cm: v })}
          />
          <GlassSlider
            label="肩宽"
            value={Math.round(activeProfile.shoulder_cm)}
            min={33}
            max={56}
            unit="cm"
            onChange={(v) => schedulePatch({ shoulder_cm: v })}
          />
        </div>
        <GlassSlider
          label="鞋码 EU"
          value={Math.round(activeProfile.shoe_size_eu)}
          min={35}
          max={46}
          unit="码"
          onChange={(v) => schedulePatch({ shoe_size_eu: v })}
        />
      </div>

      {/* Skin Tone & Body Shape */}
      <div className="space-y-3 pt-1">
        <div className="editorial-kicker">SKIN TONE · 肤色基调</div>
        <div className="flex items-center justify-between gap-2">
          {SKIN_TONES.map((tone) => {
            const selected = activeProfile.skin_tone === tone.id;
            return (
              <button
                key={tone.id}
                type="button"
                title={tone.label}
                onClick={() => schedulePatch({ skin_tone: tone.id as SkinTone })}
                className={`group flex flex-col items-center gap-1 transition-transform ${
                  selected ? 'scale-105' : 'opacity-80 hover:opacity-100'
                }`}
              >
                <span
                  className={`w-7 h-7 rounded-full border transition-all ${
                    selected
                      ? 'ring-2 ring-stone-900 ring-offset-2 ring-offset-ivory border-white'
                      : 'border-stone-900/15'
                  }`}
                  style={{ backgroundColor: tone.hex }}
                />
                <span className="text-[9px] text-stone-500">{tone.label.slice(0, 2)}</span>
              </button>
            );
          })}
        </div>
      </div>

      <div className="space-y-2.5">
        <div className="editorial-kicker">BODY ARCHITECTURE · 体型特征</div>
        <div className="flex flex-wrap gap-1.5">
          {BODY_SHAPES.map((shape) => {
            const active = activeProfile.body_shape === shape.id;
            return (
              <button
                key={shape.id}
                type="button"
                title={shape.desc}
                onClick={() => schedulePatch({ body_shape: shape.id as BodyShape })}
                className={`px-2.5 py-1 rounded-full text-[11px] border transition-all ${
                  active
                    ? 'bg-stone-900 text-ivory border-stone-900'
                    : 'bg-white/60 text-stone-600 border-stone-900/10 hover:border-stone-900/25'
                }`}
              >
                {shape.label}
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );
};
