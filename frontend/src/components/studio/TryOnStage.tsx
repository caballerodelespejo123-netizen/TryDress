import React, { useState } from 'react';
import {
  Box,
  Camera,
  Columns2,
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
  ViewAngle,
} from '../../types';
import { CATEGORY_LABEL_MAP, LIGHTING_PRESETS, SCENE_PRESETS } from '../../data/categories';
import { GlassButton } from '../ui/GlassPrimitives';
import { GaussianSplatViewer } from './GaussianSplatViewer';

interface TryOnStageProps {
  profile: ModelProfile | null;
  selectedGarments: Garment[];
  activeSession: TryOnSession | null;
  stageMode: StageViewMode;
  framing: FramingMode;
  viewAngle: ViewAngle;
  lightingPreset: string;
  scenePreset: string;
  generating: boolean;
  onStageModeChange: (mode: StageViewMode) => void;
  onFramingChange: (framing: FramingMode) => void;
  onViewAngleChange: (angle: ViewAngle) => void;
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
  viewAngle,
  lightingPreset,
  scenePreset,
  generating,
  onStageModeChange,
  onFramingChange,
  onViewAngleChange,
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

  const isMale = profile?.gender === 'male';
  const defaultFrontBase =
    profile?.full_body_image_url ||
    (isMale ? '/assets/models/model_male_full.jpg' : '/assets/models/model_female_full.jpg');
  const defaultSideBase =
    profile?.side_body_image_url ||
    (isMale ? '/assets/models/model_male_side.jpg' : '/assets/models/model_female_side.jpg');

  const frontImageUrl = activeSession?.result_image_url || defaultFrontBase;
  const sideImageUrl = activeSession?.side_result_image_url || defaultSideBase;
  const frontCompareUrl = activeSession?.comparison_base_url || defaultFrontBase;
  const sideCompareUrl = activeSession?.side_comparison_base_url || defaultSideBase;

  const currentSingleImage = viewAngle === 'side' ? sideImageUrl : frontImageUrl;
  const currentSingleCompare = viewAngle === 'side' ? sideCompareUrl : frontCompareUrl;

  const sessionMatchesOutfit =
    Boolean(activeSession) &&
    activeSession!.garment_ids.join(',') === selectedGarments.map((g) => g.id).join(',');

  const handleDownload = (url: string, tag: string) => {
    if (!url) return;
    const link = document.createElement('a');
    link.href = url;
    link.download = `atelier-${tag}-${activeSession?.id || 'preview'}.jpg`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  };

  return (
    <div className="flex flex-col h-full gap-3">
      {/* Top Floating Mode, View Angle (正视/侧视/双视), and Framing Bar */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        {/* 3-way Mode Switch */}
        <div className="glass-pill p-1 rounded-full inline-flex items-center gap-0.5">
          {(
            [
              { id: 'editorial', label: '精修棚拍', icon: Sparkles },
              { id: '3d', label: '3D 高斯重建', icon: Box },
              { id: 'realistic', label: '生活实拍', icon: Camera },
            ] as const
          ).map(({ id, label, icon: Icon }) => {
            const active = stageMode === id;
            return (
              <button
                key={id}
                type="button"
                onClick={() => onStageModeChange(id)}
                className={`px-3 py-1.5 rounded-full text-xs font-medium inline-flex items-center gap-1.5 transition-all ${
                  active ? 'bg-stone-900 text-ivory shadow-sm' : 'text-stone-600 hover:text-stone-900'
                }`}
              >
                <Icon className="w-3.5 h-3.5" strokeWidth={1.45} />
                {label}
              </button>
            );
          })}
        </div>

        {/* View Angle Selector (正视 / 侧视 / 双视) + Framing (全身 / 半身) + Compare */}
        <div className="flex flex-wrap items-center gap-1.5">
          {stageMode !== '3d' && (
            <div className="glass-pill p-1 rounded-full inline-flex items-center">
              {(
                [
                  { id: 'front', label: '正视图' },
                  { id: 'side', label: '侧视图' },
                  { id: 'dual', label: '正侧双视' },
                ] as const
              ).map((v) => (
                <button
                  key={v.id}
                  type="button"
                  onClick={() => {
                    onViewAngleChange(v.id);
                    if (v.id === 'dual') setCompareOpen(false);
                  }}
                  className={`px-2.5 py-1 rounded-full text-[11px] font-medium transition-all inline-flex items-center gap-1 ${
                    viewAngle === v.id
                      ? 'bg-stone-900 text-ivory'
                      : 'text-stone-600 hover:text-stone-900'
                  }`}
                >
                  {v.id === 'dual' && <Columns2 className="w-3 h-3" strokeWidth={1.4} />}
                  {v.label}
                </button>
              ))}
            </div>
          )}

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
                className={`px-2.5 py-1 rounded-full text-[11px] font-medium transition-all ${
                  framing === f.id ? 'bg-stone-900 text-ivory' : 'text-stone-600 hover:text-stone-900'
                }`}
              >
                {f.label}
              </button>
            ))}
          </div>

          {stageMode !== '3d' && activeSession && viewAngle !== 'dual' && (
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
      <div className="relative flex-1 min-h-[430px] lg:min-h-[510px] rounded-[26px] overflow-hidden bg-[#EFECE6] border border-stone-900/[0.08] shadow-editorial">
        {stageMode === '3d' && profile ? (
          <GaussianSplatViewer
            profile={profile}
            garments={selectedGarments}
            lightingPreset={lightingPreset}
            framing={framing}
            splatUrl={
              sessionMatchesOutfit
                ? activeSession?.model_3d_url || activeSession?.model_3d_meta?.splat_url
                : null
            }
            sourceImageUrl={
              sessionMatchesOutfit && activeSession?.mode === 'editorial'
                ? activeSession.result_image_url
                : null
            }
            sideImageUrl={
              sessionMatchesOutfit && activeSession?.mode === 'editorial'
                ? activeSession.side_result_image_url
                : null
            }
            gaussianCount={activeSession?.model_3d_meta?.gaussian_count}
            multiviewFused={activeSession?.model_3d_meta?.multiview_fused}
          />
        ) : viewAngle === 'dual' ? (
          /* DUAL-VIEW TURNAROUND DIPTYCH: FRONT + 90° SIDE PROFILE */
          <div className="relative w-full h-full grid grid-cols-2 divide-x divide-stone-900/[0.08] bg-[#F2EFE9]">
            {/* Front Panel */}
            <div
              className="relative w-full h-full overflow-hidden flex items-center justify-center group cursor-pointer"
              onClick={() => onViewAngleChange('front')}
              title="点击放大查看正视图"
            >
              <img
                src={frontImageUrl}
                alt="正视图试穿效果"
                className="w-full h-full object-contain transition-transform duration-500 group-hover:scale-[1.015]"
              />
              <div className="absolute top-3 left-3 glass-pill px-2.5 py-1 rounded-full text-[10px] tracking-[0.14em] uppercase text-stone-700">
                FRONT · 正视图
              </div>
              {activeSession && (
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    handleDownload(frontImageUrl, 'front');
                  }}
                  className="absolute bottom-12 right-3 glass-pill p-1.5 rounded-full text-stone-700 hover:text-stone-900 opacity-0 group-hover:opacity-100 transition-opacity"
                  title="下载正视图"
                >
                  <Download className="w-3.5 h-3.5" strokeWidth={1.45} />
                </button>
              )}
            </div>

            {/* Side Panel */}
            <div
              className="relative w-full h-full overflow-hidden flex items-center justify-center group cursor-pointer"
              onClick={() => onViewAngleChange('side')}
              title="点击放大查看 90° 侧视图"
            >
              <img
                src={sideImageUrl}
                alt="90° 侧视图试穿效果"
                className="w-full h-full object-contain transition-transform duration-500 group-hover:scale-[1.015]"
              />
              <div className="absolute top-3 left-3 glass-pill px-2.5 py-1 rounded-full text-[10px] tracking-[0.14em] uppercase text-stone-700">
                SIDE 90° · 侧视图
              </div>
              {activeSession && (
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    handleDownload(sideImageUrl, 'side');
                  }}
                  className="absolute bottom-12 right-3 glass-pill p-1.5 rounded-full text-stone-700 hover:text-stone-900 opacity-0 group-hover:opacity-100 transition-opacity"
                  title="下载侧视图"
                >
                  <Download className="w-3.5 h-3.5" strokeWidth={1.45} />
                </button>
              )}
            </div>

            {/* Shared Top-right Favorite & 3DGS Pills */}
            {activeSession && (
              <div className="absolute top-3 right-3 flex items-center gap-1.5 z-10">
                <button
                  type="button"
                  onClick={() => onToggleFavorite(activeSession.id)}
                  title="收藏至灵感画册"
                  className={`glass-pill p-2 rounded-full transition-all ${
                    activeSession.is_favorite ? 'text-champagne-dark bg-white/95' : 'text-stone-700 hover:text-stone-900'
                  }`}
                >
                  <Heart
                    className="w-3.5 h-3.5"
                    strokeWidth={1.45}
                    fill={activeSession.is_favorite ? 'currentColor' : 'none'}
                  />
                </button>
                <button
                  type="button"
                  onClick={() => onStageModeChange('3d')}
                  title="进入双视角 3D 高斯重建"
                  className="glass-pill p-2 rounded-full text-stone-700 hover:text-stone-900 transition-all"
                >
                  <Box className="w-3.5 h-3.5" strokeWidth={1.45} />
                </button>
              </div>
            )}

            {activeSession?.ai_notes && (
              <div className="absolute bottom-3 left-3 right-3 pointer-events-none flex justify-center">
                <div className="glass-pill px-3.5 py-1 rounded-full text-[10.5px] text-stone-700 max-w-full truncate">
                  {activeSession.ai_notes}
                </div>
              </div>
            )}
          </div>
        ) : (
          /* SINGLE-VIEW STAGE (FRONT OR 90° SIDE) WITH BEFORE/AFTER COMPARE */
          <div className="relative w-full h-full flex items-center justify-center bg-[#F2EFE9]">
            <img
              src={currentSingleImage}
              alt={viewAngle === 'side' ? '90° 侧视图试穿效果' : '正视图试穿效果'}
              className="w-full h-full object-contain transition-all duration-500"
            />

            {compareOpen && activeSession && (
              <div className="absolute inset-0 select-none">
                <div
                  className="absolute inset-0 overflow-hidden"
                  style={{ clipPath: `inset(0 ${100 - comparePos}% 0 0)` }}
                >
                  <img
                    src={currentSingleCompare}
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

            {!compareOpen && (
              <div className="absolute top-3.5 left-3.5 glass-pill px-3 py-1.5 rounded-full flex items-center gap-2 text-[10px] tracking-[0.15em] uppercase text-stone-700">
                <span className="w-1.5 h-1.5 rounded-full bg-champagne-dark" />
                <span>
                  {viewAngle === 'side' ? 'SIDE 90° · 侧视图' : 'FRONT · 正视图'}
                  {activeSession
                    ? activeSession.mode === 'editorial'
                      ? ' · 精修棚拍'
                      : ' · 生活实拍'
                    : ' · 待生成'}
                </span>
              </div>
            )}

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
                  title="切换 3D 高斯重建"
                  className="glass-pill p-2 rounded-full text-stone-700 hover:text-stone-900 transition-all"
                >
                  <Box className="w-4 h-4" strokeWidth={1.45} />
                </button>
                <button
                  type="button"
                  onClick={() => handleDownload(currentSingleImage, viewAngle)}
                  title="下载高清成片"
                  className="glass-pill p-2 rounded-full text-stone-700 hover:text-stone-900 transition-all"
                >
                  <Download className="w-4 h-4" strokeWidth={1.45} />
                </button>
              </div>
            )}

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
            <div className="editorial-kicker mb-1">ATELIER ANATOMICAL FITTING + 3DGS</div>
            <h3 className="editorial-title text-2xl text-stone-900">
              {stageMode === 'realistic'
                ? '正在合成生活实拍正/侧双视与环境光影…'
                : '正在按身型曲面形变生成正/侧双视与 3D 高斯模型…'}
            </h3>
            <p className="text-xs text-stone-500 mt-1.5 max-w-sm">
              匹配身高 {Math.round(profile?.height_cm || 168)}cm · 胸腰臀 {Math.round(profile?.bust_cm || 84)}/
              {Math.round(profile?.waist_cm || 64)}/{Math.round(profile?.hip_cm || 90)}cm
            </p>
          </div>
        )}
      </div>

      {/* Contextual Lighting Preset Strip OR Real-Life Camera Scene Strip */}
      <div className="editorial-panel rounded-2xl p-3 space-y-2">
        {stageMode === 'realistic' ? (
          <>
            <div className="flex items-center justify-between">
              <div className="editorial-kicker flex items-center gap-1.5">
                <Camera className="w-3 h-3 text-stone-500" strokeWidth={1.4} /> REAL-LIFE CAMERA · 生活实拍环境
              </div>
              <span className="text-[10px] text-stone-400 hidden sm:inline">
                {SCENE_PRESETS.find((s) => s.id === scenePreset)?.desc}
              </span>
            </div>
            <div className="grid grid-cols-3 sm:grid-cols-6 gap-2">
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
                    <div className="h-12 relative overflow-hidden">
                      <img
                        src={scene.thumb}
                        alt={scene.name}
                        className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-500"
                      />
                      <div className="absolute inset-0 bg-gradient-to-t from-stone-900/70 via-stone-900/15 to-transparent" />
                      <div className="absolute bottom-1 left-1.5 right-1.5">
                        <div className="text-[10px] font-medium text-ivory truncate">{scene.name}</div>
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

        {selectedGarments.length === 0 ? (
          <div className="text-[11px] text-stone-400 py-1.5">
            从品牌衣橱选择单品即可生成合体正/侧双视试穿与 3D 高斯模型。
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

        {promptOpen && (
          <input
            type="text"
            value={customPrompt}
            onChange={(e) => setCustomPrompt(e.target.value)}
            placeholder="补充细节方向，如：自然微风衣摆、袖口微卷、手机日常抓拍质感…"
            className="w-full px-3.5 py-2 rounded-xl bg-white/80 border border-stone-900/10 text-xs text-stone-900 placeholder:text-stone-400 focus:outline-none focus:border-stone-900/35"
          />
        )}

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
                ? '正/侧双视与 3DGS 生成中…'
                : stageMode === 'realistic'
                  ? `生成生活实拍正/侧双视（${selectedGarments.length} 件单品）`
                  : stageMode === '3d'
                    ? `刷新正/侧双视与 3D 高斯模型（${selectedGarments.length} 件单品）`
                    : `生成精修棚拍正/侧双视（${selectedGarments.length} 件单品）`}
            </span>
          </GlassButton>
        </div>
      </div>
    </div>
  );
};
