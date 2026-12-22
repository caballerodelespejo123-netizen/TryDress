import React, { useState } from 'react';
import {
  Box,
  Camera,
  Download,
  Heart,
  Layers,
  Shuffle,
  SlidersHorizontal,
  Sparkles,
  Sun,
  Trash2,
  X,
} from 'lucide-react';
import type {
  FramingMode,
  Garment,
  ModelProfile,
  StageViewMode,
  TryOnSession,
} from '../../types';
import { CATEGORY_LABEL_MAP, LIGHTING_PRESETS, SCENE_PRESETS } from '../../data/categories';
import { GlassButton } from '../ui/GlassPrimitives';
import { ThreeDPreview } from './ThreeDPreview';

interface TryOnStageProps {
  profile: ModelProfile | null;
  selectedGarments: Garment[];
  activeSession: TryOnSession | null;
  stageMode: StageViewMode;
  framing: FramingMode;
  lightingPreset: string;
  scenePreset: string;
  generating: boolean;
  onStageModeChange: (mode: StageViewMode) => void;
  onFramingChange: (framing: FramingMode) => void;
  onLightingChange: (id: string) => void;
  onSceneChange: (id: string) => void;
  onRemoveGarment: (id: string) => void;
  onClearGarments: () => void;
  onRandomizeOutfit: () => void;
  onGenerate: (customPrompt?: string) => void;
  onToggleFavorite: (sessionId: string) => void;
}

export const TryOnStage: React.FC<TryOnStageProps> = ({
  profile,
  selectedGarments,
  activeSession,
  stageMode,
  framing,
  lightingPreset,
  scenePreset,
  generating,
  onStageModeChange,
  onFramingChange,
  onLightingChange,
  onSceneChange,
  onRemoveGarment,
  onClearGarments,
  onRandomizeOutfit,
  onGenerate,
  onToggleFavorite,
}) => {
  const [compareOpen, setCompareOpen] = useState(false);
  const [comparePos, setComparePos] = useState(52);
  const [promptOpen, setPromptOpen] = useState(false);
  const [customPrompt, setCustomPrompt] = useState('');

  const previewBaseUrl =
    profile?.full_body_image_url ||
    (profile?.gender === 'male'
      ? '/assets/models/model_male_full.jpg'
      : '/assets/models/model_female_full.jpg');

  const displayImageUrl = activeSession?.result_image_url || previewBaseUrl;
  const compareBaseUrl = activeSession?.comparison_base_url || previewBaseUrl;

  const handleDownload = () => {
    if (!displayImageUrl) return;
    const link = document.createElement('a');
    link.href = displayImageUrl;
    link.download = `atelier-look-${activeSession?.id || 'preview'}.jpg`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  };

  return (
    <div className="flex flex-col h-full gap-3.5">
      {/* Top Floating Mode & Framing Bar */}
      <div className="flex flex-wrap items-center justify-between gap-2.5">
        {/* 3-way Mode Switch (精修棚拍 / 3D 立体预览 / 真实环境) */}
        <div className="glass-pill p-1 rounded-full inline-flex items-center gap-0.5">
          {(
            [
              { id: 'editorial', label: '精修棚拍', icon: Sparkles },
              { id: '3d', label: '3D 预览', icon: Box },
              { id: 'realistic', label: '真实环境', icon: Camera },
            ] as const
          ).map(({ id, label, icon: Icon }) => {
            const active = stageMode === id;
            return (
              <button
                key={id}
                type="button"
                onClick={() => onStageModeChange(id)}
                className={`px-3.5 py-1.5 rounded-full text-xs font-medium inline-flex items-center gap-1.5 transition-all ${
                  active
                    ? 'bg-stone-900 text-ivory shadow-sm'
                    : 'text-stone-600 hover:text-stone-900'
                }`}
              >
                <Icon className="w-3.5 h-3.5" strokeWidth={1.45} />
                {label}
              </button>
            );
          })}
        </div>

        {/* Framing Toggle (全身 / 半身) + Compare */}
        <div className="flex items-center gap-1.5">
          <div className="glass-pill p-1 rounded-full inline-flex items-center">
            {(
              [
                { id: 'full', label: '全身' },
                { id: 'half', label: '半身' },
              ] as const
            ).map((f) => (
              <button
                key={f.id}
                type="button"
                onClick={() => onFramingChange(f.id)}
                className={`px-3 py-1 rounded-full text-[11px] font-medium transition-all ${
                  framing === f.id ? 'bg-stone-900 text-ivory' : 'text-stone-600 hover:text-stone-900'
                }`}
              >
                {f.label}
              </button>
            ))}
          </div>

          {stageMode !== '3d' && activeSession && (
            <GlassButton
              size="sm"
              active={compareOpen}
              onClick={() => setCompareOpen((v) => !v)}
              title="原图对比"
            >
              <SlidersHorizontal className="w-3.5 h-3.5" strokeWidth={1.4} />
              <span className="hidden sm:inline">对比</span>
            </GlassButton>
          )}
        </div>
      </div>

      {/* Main Hero Canvas */}
      <div className="relative flex-1 min-h-[430px] lg:min-h-[520px] rounded-[26px] overflow-hidden bg-[#EFECE6] border border-stone-900/[0.08] shadow-editorial">
        {stageMode === '3d' && profile ? (
          <ThreeDPreview
            profile={profile}
            garments={selectedGarments}
            lightingPreset={lightingPreset}
            framing={framing}
            model3dUrl={activeSession?.model_3d_url}
          />
        ) : (
          <div className="relative w-full h-full flex items-center justify-center bg-[#F2EFE9]">
            {/* Rendered Look or Base Studio Portrait */}
            <img
              src={displayImageUrl}
              alt="AI 试衣效果展示"
              className="w-full h-full object-contain transition-all duration-500"
            />

            {/* Before / After Interactive Comparison Overlay */}
            {compareOpen && activeSession && (
              <div className="absolute inset-0 select-none">
                <div
                  className="absolute inset-0 overflow-hidden"
                  style={{ clipPath: `inset(0 ${100 - comparePos}% 0 0)` }}
                >
                  <img
                    src={compareBaseUrl}
                    alt="原始人像参考"
                    className="w-full h-full object-contain bg-[#F2EFE9]"
                  />
                  <span className="absolute top-4 left-4 glass-pill px-2.5 py-1 rounded-full text-[10px] tracking-[0.14em] uppercase text-stone-700">
                    BEFORE · 原像
                  </span>
                </div>
                <span className="absolute top-4 right-4 glass-dark px-2.5 py-1 rounded-full text-[10px] tracking-[0.14em] uppercase text-ivory">
                  AFTER · AI 试穿
                </span>
                <div
                  className="absolute top-0 bottom-0 w-px bg-white/90 shadow-[0_0_12px_rgba(0,0,0,0.28)] pointer-events-none"
                  style={{ left: `${comparePos}%` }}
                >
                  <div className="absolute top-1/2 -translate-y-1/2 -translate-x-1/2 w-8 h-8 rounded-full glass-pill flex items-center justify-center text-stone-900 text-[10px] font-mono">
                    ↔
                  </div>
                </div>
                <input
                  type="range"
                  min={5}
                  max={95}
                  value={comparePos}
                  onChange={(e) => setComparePos(Number(e.target.value))}
                  aria-label="原图与试穿对比滑块"
                  className="absolute inset-0 w-full h-full opacity-0 cursor-ew-resize"
                />
              </div>
            )}

            {/* Top-left Mode Status Pill (when not comparing) */}
            {!compareOpen && (
              <div className="absolute top-3.5 left-3.5 glass-pill px-3 py-1.5 rounded-full flex items-center gap-2 text-[10px] tracking-[0.15em] uppercase text-stone-700">
                <span className="w-1.5 h-1.5 rounded-full bg-champagne-dark" />
                <span>
                  {activeSession
                    ? activeSession.mode === 'editorial'
                      ? 'EDITORIAL STUDIO · 精修棚拍'
                      : 'REAL ENVIRONMENT · 实景直出'
                    : 'LIVE FITTING STAGE · 待生成'}
                </span>
              </div>
            )}

            {/* Top-right Action Pills on Generated Result */}
            {activeSession && !compareOpen && (
              <div className="absolute top-3.5 right-3.5 flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => onToggleFavorite(activeSession.id)}
                  title="收藏至灵感画册"
                  className={`glass-pill p-2 rounded-full transition-all ${
                    activeSession.is_favorite ? 'text-champagne-dark bg-white/95' : 'text-stone-700 hover:text-stone-900'
                  }`}
                >
                  <Heart
                    className="w-4 h-4"
                    strokeWidth={1.45}
                    fill={activeSession.is_favorite ? 'currentColor' : 'none'}
                  />
                </button>
                <button
                  type="button"
                  onClick={() => onStageModeChange('3d')}
                  title="切换 3D 立体预览"
                  className="glass-pill p-2 rounded-full text-stone-700 hover:text-stone-900 transition-all"
                >
                  <Box className="w-4 h-4" strokeWidth={1.45} />
                </button>
                <button
                  type="button"
                  onClick={handleDownload}
                  title="下载高清成片"
                  className="glass-pill p-2 rounded-full text-stone-700 hover:text-stone-900 transition-all"
                >
                  <Download className="w-4 h-4" strokeWidth={1.45} />
                </button>
              </div>
            )}

            {/* Bottom AI Engine Note */}
            {activeSession?.ai_notes && !compareOpen && (
              <div className="absolute bottom-3.5 left-3.5 right-3.5 pointer-events-none flex justify-center">
                <div className="glass-pill px-3.5 py-1.5 rounded-full text-[11px] text-stone-700 max-w-full truncate">
                  {activeSession.ai_notes}
                </div>
              </div>
            )}
          </div>
        )}

        {/* Editorial Generating Veil */}
        {generating && (
          <div className="absolute inset-0 z-20 bg-ivory/75 backdrop-blur-md flex flex-col items-center justify-center p-6 text-center">
            <div className="w-14 h-14 rounded-full glass-pill flex items-center justify-center mb-4 animate-atelier-shimmer">
              <Sparkles className="w-6 h-6 text-stone-900" strokeWidth={1.3} />
            </div>
            <div className="editorial-kicker mb-1">ATELIER AI FITTING ENGINE</div>
            <h3 className="editorial-title text-2xl text-stone-900">
              {stageMode === 'realistic' ? '正在合成真实环境光影与面料垂坠…' : '正在精修棚拍光影并构建 3D 比例…'}
            </h3>
            <p className="text-xs text-stone-500 mt-1.5 max-w-sm">
              匹配身高 {Math.round(profile?.height_cm || 168)}cm · 体重 {Math.round(profile?.weight_kg || 52)}kg 及所选{' '}
              {selectedGarments.length} 件单品轮廓
            </p>
          </div>
        )}
      </div>

      {/* Contextual Lighting Preset Strip (Editorial / 3D) OR Real-World Scene Strip (Realistic) */}
      <div className="editorial-panel rounded-2xl p-3 space-y-2.5">
        {stageMode === 'realistic' ? (
          <>
            <div className="flex items-center justify-between">
              <div className="editorial-kicker flex items-center gap-1.5">
                <Camera className="w-3 h-3 text-stone-500" strokeWidth={1.4} /> REAL-WORLD SCENE · 真实场景光影
              </div>
              <span className="text-[10px] text-stone-400">
                {SCENE_PRESETS.find((s) => s.id === scenePreset)?.desc}
              </span>
            </div>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
              {SCENE_PRESETS.map((scene) => {
                const active = scenePreset === scene.id;
                return (
                  <button
                    key={scene.id}
                    type="button"
                    onClick={() => onSceneChange(scene.id)}
                    className={`group relative rounded-xl overflow-hidden border text-left transition-all ${
                      active
                        ? 'border-stone-900 ring-1 ring-stone-900/20'
                        : 'border-stone-900/[0.08] hover:border-stone-900/25'
                    }`}
                  >
                    <div className="h-14 relative overflow-hidden">
                      <img
                        src={scene.thumb}
                        alt={scene.name}
                        className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-500"
                      />
                      <div className="absolute inset-0 bg-gradient-to-t from-stone-900/65 via-stone-900/15 to-transparent" />
                      <div className="absolute bottom-1.5 left-2 right-2">
                        <div className="text-[11px] font-medium text-ivory truncate">{scene.name}</div>
                      </div>
                    </div>
                  </button>
                );
              })}
            </div>
          </>
        ) : (
          <>
            <div className="flex items-center justify-between">
              <div className="editorial-kicker flex items-center gap-1.5">
                <Sun className="w-3 h-3 text-stone-500" strokeWidth={1.4} /> STUDIO LIGHTING · 精修棚拍布光
              </div>
              <span className="text-[10px] text-stone-400 hidden sm:inline">
                {LIGHTING_PRESETS.find((l) => l.id === lightingPreset)?.desc}
              </span>
            </div>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
              {LIGHTING_PRESETS.map((light) => {
                const active = lightingPreset === light.id;
                return (
                  <button
                    key={light.id}
                    type="button"
                    onClick={() => onLightingChange(light.id)}
                    className={`flex items-center gap-2 px-2.5 py-2 rounded-xl border text-left transition-all ${
                      active
                        ? 'bg-stone-900 text-ivory border-stone-900'
                        : 'bg-white/65 border-stone-900/[0.08] text-stone-700 hover:border-stone-900/25'
                    }`}
                  >
                    <span
                      className="w-5 h-5 rounded-full shrink-0 border border-stone-900/15"
                      style={{ background: light.swatch }}
                    />
                    <div className="min-w-0">
                      <div className="text-[11px] font-medium truncate">{light.name}</div>
                      <div className={`text-[9px] truncate ${active ? 'text-stone-300' : 'text-stone-400'}`}>
                        {light.en}
                      </div>
                    </div>
                  </button>
                );
              })}
            </div>
          </>
        )}
      </div>

      {/* Active Outfit Stack + Primary Generate Action Bar */}
      <div className="glass-surface rounded-2xl p-3 space-y-2.5">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0">
            <Layers className="w-3.5 h-3.5 text-stone-500 shrink-0" strokeWidth={1.4} />
            <span className="text-xs font-medium text-stone-900">
              当前搭配层 <span className="font-mono text-stone-500">({selectedGarments.length})</span>
            </span>
          </div>
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => setPromptOpen((v) => !v)}
              className="text-[11px] text-stone-500 hover:text-stone-900 px-2 py-1 rounded-full hover:bg-stone-900/[0.04] transition-colors"
            >
              {promptOpen ? '收起微调' : '+ 风格提示'}
            </button>
            <button
              type="button"
              onClick={onRandomizeOutfit}
              className="text-[11px] text-stone-600 hover:text-stone-900 px-2 py-1 rounded-full hover:bg-stone-900/[0.04] inline-flex items-center gap-1 transition-colors"
            >
              <Shuffle className="w-3 h-3" strokeWidth={1.4} /> 灵感随机搭
            </button>
            {selectedGarments.length > 0 && (
              <button
                type="button"
                onClick={onClearGarments}
                className="text-[11px] text-stone-400 hover:text-stone-900 p-1 rounded-full transition-colors"
                title="清空搭配"
              >
                <Trash2 className="w-3.5 h-3.5" strokeWidth={1.4} />
              </button>
            )}
          </div>
        </div>

        {/* Selected Outfit Chips */}
        {selectedGarments.length === 0 ? (
          <div className="text-[11px] text-stone-400 py-1.5">
            从右侧品牌衣橱选择任意上装、下装、连体装、裙装、鞋履、帽饰、发型、眼镜或配饰即可叠穿试衣。
          </div>
        ) : (
          <div className="flex items-center gap-2 overflow-x-auto no-scrollbar py-0.5">
            {selectedGarments.map((g) => (
              <div
                key={g.id}
                className="shrink-0 flex items-center gap-2 pl-1.5 pr-2.5 py-1 rounded-full bg-white/85 border border-stone-900/10"
              >
                <img
                  src={g.image_url}
                  alt={g.name}
                  className="w-6 h-6 rounded-full object-cover bg-alabaster"
                />
                <div className="leading-tight">
                  <div className="text-[10px] font-medium text-stone-900 max-w-[96px] truncate">{g.name}</div>
                  <div className="text-[9px] text-stone-400">{CATEGORY_LABEL_MAP[g.category]}</div>
                </div>
                <button
                  type="button"
                  onClick={() => onRemoveGarment(g.id)}
                  className="text-stone-400 hover:text-stone-900 ml-0.5"
                  aria-label={`移除 ${g.name}`}
                >
                  <X className="w-3 h-3" strokeWidth={1.5} />
                </button>
              </div>
            ))}
          </div>
        )}

        {/* Optional Custom Direction Input */}
        {promptOpen && (
          <input
            type="text"
            value={customPrompt}
            onChange={(e) => setCustomPrompt(e.target.value)}
            placeholder="补充细节方向，如：松弛微风发丝、自然袖口褶皱、35mm胶片颗粒…"
            className="w-full px-3.5 py-2 rounded-xl bg-white/80 border border-stone-900/10 text-xs text-stone-900 placeholder:text-stone-400 focus:outline-none focus:border-stone-900/35"
          />
        )}

        {/* Primary CTA */}
        <div className="flex items-center gap-2 pt-0.5">
          <GlassButton
            variant="obsidian"
            size="lg"
            disabled={generating || selectedGarments.length === 0 || !profile}
            onClick={() => onGenerate(customPrompt)}
            className="flex-1 py-3"
          >
            <Sparkles className="w-4 h-4 text-champagne-light" strokeWidth={1.5} />
            <span>
              {generating
                ? 'AI 试穿生成中…'
                : stageMode === 'realistic'
                  ? `生成真实环境试穿（${selectedGarments.length} 件单品）`
                  : stageMode === '3d'
                    ? `刷新精修图与 3D 造型（${selectedGarments.length} 件单品）`
                    : `生成精修棚拍试穿（${selectedGarments.length} 件单品）`}
            </span>
          </GlassButton>
        </div>
      </div>
    </div>
  );
};
