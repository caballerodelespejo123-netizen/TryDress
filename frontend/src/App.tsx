import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  BookImage,
  Cpu,
  Shirt,
  Sliders,
  Sparkles,
  User,
} from 'lucide-react';
import type {
  AiSettings,
  Brand,
  FramingMode,
  Garment,
  ModelProfile,
  StageViewMode,
  TryOnSession,
  ViewAngle,
} from './types';
import { api } from './api/client';
import { GlassButton } from './components/ui/GlassPrimitives';
import { ModelProfilePanel } from './components/profile/ModelProfilePanel';
import { BrandLibraryPanel } from './components/wardrobe/BrandLibraryPanel';
import { CreateBrandModal } from './components/wardrobe/CreateBrandModal';
import { ImportGarmentModal } from './components/wardrobe/ImportGarmentModal';
import { TryOnStage } from './components/studio/TryOnStage';
import { LookbookDrawer } from './components/studio/LookbookDrawer';
import { AiSettingsModal } from './components/settings/AiSettingsModal';

type MobileTab = 'studio' | 'wardrobe' | 'profile' | 'lookbook';

export function App() {
  const [profiles, setProfiles] = useState<ModelProfile[]>([]);
  const [activeProfile, setActiveProfile] = useState<ModelProfile | null>(null);
  const [brands, setBrands] = useState<Brand[]>([]);
  const [garments, setGarments] = useState<Garment[]>([]);
  const [sessions, setSessions] = useState<TryOnSession[]>([]);
  const [settings, setSettings] = useState<AiSettings | null>(null);

  const [selectedGarmentIds, setSelectedGarmentIds] = useState<string[]>([
    'g-camel-coat',
    'g-wide-trousers',
    'g-noir-loafers',
    'g-sunglasses',
  ]);
  const [activeSession, setActiveSession] = useState<TryOnSession | null>(null);

  const [stageMode, setStageMode] = useState<StageViewMode>('editorial');
  const [framing, setFraming] = useState<FramingMode>('full');
  const [viewAngle, setViewAngle] = useState<ViewAngle>('dual');
  const [lightingPreset, setLightingPreset] = useState('gallery_soft');
  const [scenePreset, setScenePreset] = useState('home_bedroom');

  const [loading, setLoading] = useState(true);
  const [generating, setGenerating] = useState(false);
  const [toast, setToast] = useState<string | null>(null);

  const [mobileTab, setMobileTab] = useState<MobileTab>('studio');
  const [lookbookOpen, setLookbookOpen] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [createBrandOpen, setCreateBrandOpen] = useState(false);
  const [importGarmentOpen, setImportGarmentOpen] = useState(false);
  const [importDefaultBrandId, setImportDefaultBrandId] = useState<string | undefined>(undefined);

  const showToast = useCallback((msg: string) => {
    setToast(msg);
    window.setTimeout(() => setToast((prev) => (prev === msg ? null : prev)), 3200);
  }, []);

  const bootstrap = useCallback(async () => {
    try {
      const [pList, bList, gList, sList, aiCfg] = await Promise.all([
        api.listProfiles(),
        api.listBrands(),
        api.listGarments(),
        api.listSessions(),
        api.getSettings(),
      ]);
      setProfiles(pList);
      setActiveProfile(pList[0] || null);
      setBrands(bList);
      setGarments(gList);
      setSessions(sList);
      setSettings(aiCfg);
      if (sList.length > 0) {
        setActiveSession(sList[0]);
      }
      // Ensure starter selected IDs exist in loaded catalog
      setSelectedGarmentIds((prev) => {
        const valid = prev.filter((id) => gList.some((g) => g.id === id));
        return valid.length > 0 ? valid : gList.slice(0, 3).map((g) => g.id);
      });
    } catch (err) {
      showToast(err instanceof Error ? err.message : '数据初始化失败，请确认后端服务已启动');
    } finally {
      setLoading(false);
    }
  }, [showToast]);

  useEffect(() => {
    bootstrap();
  }, [bootstrap]);

  const selectedGarments = useMemo(
    () =>
      selectedGarmentIds
        .map((id) => garments.find((g) => g.id === id))
        .filter((g): g is Garment => Boolean(g)),
    [selectedGarmentIds, garments]
  );

  const handleToggleGarment = useCallback(
    (garment: Garment) => {
      setSelectedGarmentIds((prev) => {
        if (prev.includes(garment.id)) {
          return prev.filter((id) => id !== garment.id);
        }

        const currentObjs = prev
          .map((id) => garments.find((g) => g.id === id))
          .filter((g): g is Garment => Boolean(g));

        // Accessories allow up to 2 layered items (e.g., jewelry + handbag)
        if (garment.category === 'accessory') {
          const existingAcc = currentObjs.filter((g) => g.category === 'accessory');
          const withoutOldest =
            existingAcc.length >= 2 ? prev.filter((id) => id !== existingAcc[0].id) : prev;
          return [...withoutOldest, garment.id];
        }

        // Smart slot conflict resolution for full-look harmony
        const next = currentObjs.filter((existing) => {
          if (existing.category === garment.category) return false;
          if (garment.category === 'onepiece' && ['top', 'bottom', 'dress'].includes(existing.category)) {
            return false;
          }
          if (existing.category === 'onepiece' && ['top', 'bottom', 'dress'].includes(garment.category)) {
            return false;
          }
          if (garment.category === 'dress' && existing.category === 'bottom') {
            return false;
          }
          if (garment.category === 'bottom' && existing.category === 'dress') {
            return false;
          }
          return true;
        });

        return [...next.map((g) => g.id), garment.id];
      });
    },
    [garments]
  );

  const handleRandomizeOutfit = useCallback(() => {
    const pick = (cat: string) => {
      const pool = garments.filter((g) => g.category === cat);
      return pool.length ? pool[Math.floor(Math.random() * pool.length)] : null;
    };
    const useDressOrOnepiece = Math.random() > 0.55;
    const chosen: Garment[] = [];

    if (useDressOrOnepiece) {
      const main = Math.random() > 0.5 ? pick('dress') : pick('onepiece');
      if (main) chosen.push(main);
      if (main?.category === 'dress' && Math.random() > 0.45) {
        const outer = pick('top');
        if (outer) chosen.push(outer);
      }
    } else {
      const top = pick('top');
      const bottom = pick('bottom');
      if (top) chosen.push(top);
      if (bottom) chosen.push(bottom);
    }

    const shoes = pick('shoes');
    if (shoes) chosen.push(shoes);

    const extras = ['hat', 'eyewear', 'accessory', 'hair']
      .sort(() => Math.random() - 0.5)
      .slice(0, 2);
    extras.forEach((cat) => {
      const item = pick(cat);
      if (item) chosen.push(item);
    });

    setSelectedGarmentIds(chosen.map((g) => g.id));
    showToast(`已生成灵感全套搭配（${chosen.length} 件单品）`);
  }, [garments, showToast]);

  const handleGenerate = async (customPrompt?: string) => {
    if (!activeProfile || selectedGarmentIds.length === 0) return;
    setGenerating(true);
    try {
      const apiMode = stageMode === 'realistic' ? 'realistic' : 'editorial';
      const session = await api.generateTryOn({
        profile_id: activeProfile.id,
        garment_ids: selectedGarmentIds,
        mode: apiMode,
        framing,
        view_angle: viewAngle,
        lighting_preset: lightingPreset,
        scene_preset: scenePreset,
        generate_3d: stageMode === '3d' || apiMode === 'editorial',
        custom_prompt: customPrompt,
      });
      setActiveSession(session);
      setSessions((prev) => [session, ...prev]);
      showToast(apiMode === 'editorial' ? '精修棚拍与 3D 造型已生成' : '真实场景试穿成片已生成');
    } catch (err) {
      showToast(err instanceof Error ? err.message : '生成失败，请检查配置');
    } finally {
      setGenerating(false);
    }
  };

  const handleToggleFavorite = async (sessionId: string) => {
    try {
      const updated = await api.toggleFavorite(sessionId);
      setSessions((prev) => prev.map((s) => (s.id === updated.id ? updated : s)));
      setActiveSession((prev) => (prev?.id === updated.id ? updated : prev));
    } catch {
      // ignore
    }
  };

  const handleDeleteSession = async (sessionId: string) => {
    try {
      await api.deleteSession(sessionId);
      setSessions((prev) => prev.filter((s) => s.id !== sessionId));
      setActiveSession((prev) => (prev?.id === sessionId ? null : prev));
    } catch {
      // ignore
    }
  };

  const handleSelectSession = (session: TryOnSession) => {
    setActiveSession(session);
    setStageMode(session.mode);
    setFraming(session.framing);
    setLightingPreset(session.lighting_preset);
    setScenePreset(session.scene_preset);
    if (session.garment_ids.length > 0) {
      setSelectedGarmentIds(session.garment_ids);
    }
    setMobileTab('studio');
  };

  const handleBrandCreated = (brand: Brand) => {
    setBrands((prev) => [...prev, brand]);
    showToast(`已创建自定义品牌「${brand.name}」`);
  };

  const handleBrandDeleted = async (brandId: string) => {
    try {
      await api.deleteBrand(brandId);
      setBrands((prev) => prev.filter((b) => b.id !== brandId));
      setGarments((prev) => prev.filter((g) => g.brand_id !== brandId));
      showToast('已删除自定义品牌');
    } catch (err) {
      showToast(err instanceof Error ? err.message : '删除失败');
    }
  };

  const handleGarmentCreated = (garment: Garment) => {
    setGarments((prev) => [garment, ...prev]);
    setBrands((prev) =>
      prev.map((b) => (b.id === garment.brand_id ? { ...b, item_count: b.item_count + 1 } : b))
    );
    handleToggleGarment(garment);
    showToast(`已导入「${garment.name}」并加入当前试穿`);
  };

  const handleGarmentDeleted = async (garmentId: string) => {
    try {
      const target = garments.find((g) => g.id === garmentId);
      await api.deleteGarment(garmentId);
      setGarments((prev) => prev.filter((g) => g.id !== garmentId));
      setSelectedGarmentIds((prev) => prev.filter((id) => id !== garmentId));
      if (target) {
        setBrands((prev) =>
          prev.map((b) =>
            b.id === target.brand_id ? { ...b, item_count: Math.max(0, b.item_count - 1) } : b
          )
        );
      }
    } catch (err) {
      showToast(err instanceof Error ? err.message : '删除失败');
    }
  };

  const providerBadge =
    settings?.tryon_provider === 'local_studio' || !settings
      ? 'Atelier 混合引擎'
      : settings.tryon_provider.toUpperCase();

  return (
    <div className="min-h-dvh flex flex-col">
      {/* Top Floating Luxury Editorial Navigation Bar */}
      <header className="sticky top-0 z-30 px-3 sm:px-6 pt-3 pb-2">
        <div className="max-w-[1640px] mx-auto glass-surface rounded-full px-4 sm:px-6 h-14 flex items-center justify-between gap-3">
          {/* Brand Signature */}
          <div className="flex items-center gap-3 min-w-0">
            <div className="flex items-baseline gap-2.5">
              <span className="editorial-title text-[22px] sm:text-2xl font-medium tracking-[0.14em] text-stone-900">
                ATELIER
              </span>
              <span className="hidden sm:inline-block w-px h-4 bg-stone-900/15" />
              <span className="hidden sm:inline text-[10px] tracking-[0.22em] uppercase text-stone-500">
                TRYDRESS · 虚拟试衣间
              </span>
            </div>
          </div>

          {/* Center Live Profile Telemetry (Desktop) */}
          {activeProfile && (
            <div className="hidden lg:flex items-center gap-4 text-[11px] text-stone-500">
              <div className="flex items-center gap-2">
                {activeProfile.face_image_url && (
                  <img
                    src={activeProfile.face_image_url}
                    alt={activeProfile.name}
                    className="w-6 h-6 rounded-full object-cover object-top border border-stone-900/15"
                  />
                )}
                <span className="text-stone-800 font-medium">{activeProfile.name}</span>
              </div>
              <span className="w-px h-3 bg-stone-900/12" />
              <span className="font-mono text-stone-700">
                {Math.round(activeProfile.height_cm)}cm · {Math.round(activeProfile.weight_kg)}kg
              </span>
              <span className="w-px h-3 bg-stone-900/12" />
              <span>
                已选 <strong className="text-stone-900 font-medium">{selectedGarments.length}</strong> 件单品
              </span>
            </div>
          )}

          {/* Right Action Pills */}
          <div className="flex items-center gap-2">
            <GlassButton
              size="sm"
              onClick={() => setLookbookOpen(true)}
              className="hidden sm:inline-flex"
            >
              <BookImage className="w-3.5 h-3.5" strokeWidth={1.4} />
              <span>灵感画册</span>
              {sessions.length > 0 && (
                <span className="px-1.5 py-0.2 rounded-full bg-stone-900/10 text-[10px] font-mono text-stone-800">
                  {sessions.length}
                </span>
              )}
            </GlassButton>

            <GlassButton size="sm" onClick={() => setSettingsOpen(true)}>
              <Cpu className="w-3.5 h-3.5 text-champagne-dark" strokeWidth={1.45} />
              <span className="hidden md:inline">{providerBadge}</span>
              <Sliders className="w-3 h-3 text-stone-400" strokeWidth={1.4} />
            </GlassButton>
          </div>
        </div>
      </header>

      {/* Main Content Area */}
      {loading ? (
        <div className="flex-1 flex flex-col items-center justify-center p-12 text-center">
          <div className="editorial-title text-3xl tracking-[0.18em] text-stone-900 mb-2">ATELIER</div>
          <div className="text-xs tracking-[0.2em] uppercase text-stone-400">正在载入品牌库与试衣空间…</div>
        </div>
      ) : (
        <>
          {/* DESKTOP EDITORIAL 3-COLUMN STUDIO (lg+) */}
          <main className="hidden lg:grid flex-1 max-w-[1640px] w-full mx-auto px-6 pb-6 pt-2 grid-cols-[296px_minmax(0,1fr)_358px] xl:grid-cols-[324px_minmax(0,1fr)_396px] gap-5 items-stretch">
            {/* Left Column: Model Profile & Body Parameters */}
            <section className="editorial-panel rounded-[26px] p-5 overflow-y-auto atelier-scroll max-h-[calc(100dvh-96px)]">
              <ModelProfilePanel
                profiles={profiles}
                activeProfile={activeProfile}
                onSelectProfile={setActiveProfile}
                onProfileChange={(updated) => {
                  setActiveProfile(updated);
                  setProfiles((prev) => prev.map((p) => (p.id === updated.id ? updated : p)));
                }}
                onProfileCreated={(created) => {
                  setProfiles((prev) => [created, ...prev]);
                  setActiveProfile(created);
                  showToast(`已创建新身型档案「${created.name}」`);
                }}
              />
            </section>

            {/* Center Column: Hero Try-On Stage */}
            <section className="flex flex-col min-w-0 max-h-[calc(100dvh-96px)]">
              <TryOnStage
                profile={activeProfile}
                selectedGarments={selectedGarments}
                activeSession={activeSession}
                stageMode={stageMode}
                framing={framing}
                viewAngle={viewAngle}
                lightingPreset={lightingPreset}
                scenePreset={scenePreset}
                generating={generating}
                onStageModeChange={setStageMode}
                onFramingChange={setFraming}
                onViewAngleChange={setViewAngle}
                onLightingChange={setLightingPreset}
                onSceneChange={setScenePreset}
                onRemoveGarment={(id) => setSelectedGarmentIds((prev) => prev.filter((x) => x !== id))}
                onClearGarments={() => setSelectedGarmentIds([])}
                onRandomizeOutfit={handleRandomizeOutfit}
                onGenerate={handleGenerate}
                onToggleFavorite={handleToggleFavorite}
              />
            </section>

            {/* Right Column: Curated & Custom Brand Wardrobe */}
            <section className="editorial-panel rounded-[26px] p-5 overflow-hidden flex flex-col max-h-[calc(100dvh-96px)]">
              <BrandLibraryPanel
                brands={brands}
                garments={garments}
                selectedGarmentIds={selectedGarmentIds}
                onToggleGarment={handleToggleGarment}
                onOpenImportGarment={(brandId) => {
                  setImportDefaultBrandId(brandId);
                  setImportGarmentOpen(true);
                }}
                onOpenCreateBrand={() => setCreateBrandOpen(true)}
                onDeleteCustomGarment={handleGarmentDeleted}
                onDeleteCustomBrand={handleBrandDeleted}
              />
            </section>
          </main>

          {/* MOBILE / TABLET ADAPTIVE EXPERIENCE (< lg) */}
          <main className="lg:hidden flex-1 px-3.5 pt-1 pb-24 max-w-2xl w-full mx-auto">
            {mobileTab === 'studio' && (
              <TryOnStage
                profile={activeProfile}
                selectedGarments={selectedGarments}
                activeSession={activeSession}
                stageMode={stageMode}
                framing={framing}
                viewAngle={viewAngle}
                lightingPreset={lightingPreset}
                scenePreset={scenePreset}
                generating={generating}
                onStageModeChange={setStageMode}
                onFramingChange={setFraming}
                onViewAngleChange={setViewAngle}
                onLightingChange={setLightingPreset}
                onSceneChange={setScenePreset}
                onRemoveGarment={(id) => setSelectedGarmentIds((prev) => prev.filter((x) => x !== id))}
                onClearGarments={() => setSelectedGarmentIds([])}
                onRandomizeOutfit={handleRandomizeOutfit}
                onGenerate={handleGenerate}
                onToggleFavorite={handleToggleFavorite}
              />
            )}

            {mobileTab === 'wardrobe' && (
              <div className="editorial-panel rounded-[24px] p-4 min-h-[72dvh] relative">
                <BrandLibraryPanel
                  brands={brands}
                  garments={garments}
                  selectedGarmentIds={selectedGarmentIds}
                  onToggleGarment={handleToggleGarment}
                  onOpenImportGarment={(brandId) => {
                    setImportDefaultBrandId(brandId);
                    setImportGarmentOpen(true);
                  }}
                  onOpenCreateBrand={() => setCreateBrandOpen(true)}
                  onDeleteCustomGarment={handleGarmentDeleted}
                  onDeleteCustomBrand={handleBrandDeleted}
                />
                {selectedGarments.length > 0 && (
                  <div className="sticky bottom-20 mt-3 flex justify-center">
                    <GlassButton
                      variant="obsidian"
                      size="md"
                      onClick={() => setMobileTab('studio')}
                      className="shadow-glass-dark"
                    >
                      <Sparkles className="w-3.5 h-3.5 text-champagne-light" strokeWidth={1.5} />
                      已选 {selectedGarments.length} 件 · 前往试衣间生成
                    </GlassButton>
                  </div>
                )}
              </div>
            )}

            {mobileTab === 'profile' && (
              <div className="editorial-panel rounded-[24px] p-4">
                <ModelProfilePanel
                  profiles={profiles}
                  activeProfile={activeProfile}
                  onSelectProfile={setActiveProfile}
                  onProfileChange={(updated) => {
                    setActiveProfile(updated);
                    setProfiles((prev) => prev.map((p) => (p.id === updated.id ? updated : p)));
                  }}
                  onProfileCreated={(created) => {
                    setProfiles((prev) => [created, ...prev]);
                    setActiveProfile(created);
                    showToast(`已创建新档案「${created.name}」`);
                  }}
                />
              </div>
            )}

            {mobileTab === 'lookbook' && (
              <div className="editorial-panel rounded-[24px] p-4">
                <LookbookDrawer
                  embedded
                  sessions={sessions}
                  activeSessionId={activeSession?.id}
                  onSelectSession={handleSelectSession}
                  onToggleFavorite={handleToggleFavorite}
                  onDeleteSession={handleDeleteSession}
                />
              </div>
            )}
          </main>

          {/* Floating Mobile Frosted-Glass Bottom Dock (< lg) */}
          <nav
            aria-label="移动端主导航"
            className="lg:hidden fixed bottom-3 inset-x-3.5 z-40 max-w-md mx-auto"
          >
            <div className="glass-surface rounded-full px-2 py-1.5 grid grid-cols-4 gap-1 border border-white/85">
              {(
                [
                  { id: 'studio', label: '试衣间', icon: Sparkles },
                  { id: 'wardrobe', label: '品牌库', icon: Shirt, badge: selectedGarments.length },
                  { id: 'profile', label: '身型', icon: User },
                  { id: 'lookbook', label: '画册', icon: BookImage, badge: sessions.length || undefined },
                ] as const
              ).map((tab) => {
                const Icon = tab.icon;
                const active = mobileTab === tab.id;
                return (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => setMobileTab(tab.id)}
                    className={`relative flex flex-col items-center justify-center py-1.5 rounded-full transition-all ${
                      active ? 'bg-stone-900 text-ivory' : 'text-stone-600 hover:text-stone-900'
                    }`}
                  >
                    <Icon className="w-4 h-4" strokeWidth={1.45} />
                    <span className="text-[10px] mt-0.5 tracking-wide">{tab.label}</span>
                    {'badge' in tab && tab.badge ? (
                      <span
                        className={`absolute top-1 right-3.5 min-w-[15px] h-[15px] px-1 rounded-full text-[9px] font-mono flex items-center justify-center ${
                          active ? 'bg-champagne text-stone-900' : 'bg-stone-900 text-ivory'
                        }`}
                      >
                        {tab.badge}
                      </span>
                    ) : null}
                  </button>
                );
              })}
            </div>
          </nav>
        </>
      )}

      {/* Modals */}
      <LookbookDrawer
        open={lookbookOpen}
        onClose={() => setLookbookOpen(false)}
        sessions={sessions}
        activeSessionId={activeSession?.id}
        onSelectSession={handleSelectSession}
        onToggleFavorite={handleToggleFavorite}
        onDeleteSession={handleDeleteSession}
      />

      <CreateBrandModal
        open={createBrandOpen}
        onClose={() => setCreateBrandOpen(false)}
        onCreated={handleBrandCreated}
      />

      <ImportGarmentModal
        open={importGarmentOpen}
        onClose={() => setImportGarmentOpen(false)}
        brands={brands}
        defaultBrandId={importDefaultBrandId}
        onCreated={handleGarmentCreated}
      />

      <AiSettingsModal
        open={settingsOpen}
        onClose={() => setSettingsOpen(false)}
        settings={settings}
        onSaved={(updated) => {
          setSettings(updated);
          showToast('AI 引擎配置已保存');
        }}
      />

      {/* Minimalist Floating Editorial Toast */}
      {toast && (
        <div className="fixed top-20 left-1/2 -translate-x-1/2 z-50 glass-dark text-ivory px-4 py-2 rounded-full text-xs tracking-wide shadow-glass-dark pointer-events-none">
          {toast}
        </div>
      )}
    </div>
  );
}

export default App;
