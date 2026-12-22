import React, { useMemo, useState } from 'react';
import { Check, Plus, Search, Sparkles, Trash2, Upload } from 'lucide-react';
import type { Brand, Garment, GarmentCategory } from '../../types';
import { CATEGORY_LABEL_MAP, GARMENT_CATEGORIES } from '../../data/categories';
import { GlassButton } from '../ui/GlassPrimitives';

interface BrandLibraryPanelProps {
  brands: Brand[];
  garments: Garment[];
  selectedGarmentIds: string[];
  onToggleGarment: (garment: Garment) => void;
  onOpenImportGarment: (brandId?: string) => void;
  onOpenCreateBrand: () => void;
  onDeleteCustomGarment: (garmentId: string) => void;
  onDeleteCustomBrand: (brandId: string) => void;
}

export const BrandLibraryPanel: React.FC<BrandLibraryPanelProps> = ({
  brands,
  garments,
  selectedGarmentIds,
  onToggleGarment,
  onOpenImportGarment,
  onOpenCreateBrand,
  onDeleteCustomGarment,
  onDeleteCustomBrand,
}) => {
  const [sourceFilter, setSourceFilter] = useState<'all' | 'curated' | 'custom'>('all');
  const [selectedBrandId, setSelectedBrandId] = useState<string>('all');
  const [selectedCategory, setSelectedCategory] = useState<GarmentCategory | 'all'>('all');
  const [search, setSearch] = useState('');

  const visibleBrands = useMemo(() => {
    if (sourceFilter === 'curated') return brands.filter((b) => !b.is_custom);
    if (sourceFilter === 'custom') return brands.filter((b) => b.is_custom);
    return brands;
  }, [brands, sourceFilter]);

  const filteredGarments = useMemo(() => {
    const q = search.trim().toLowerCase();
    return garments.filter((g) => {
      const brand = brands.find((b) => b.id === g.brand_id);
      if (sourceFilter === 'curated' && (g.is_custom || brand?.is_custom)) return false;
      if (sourceFilter === 'custom' && !g.is_custom && !brand?.is_custom) return false;
      if (selectedBrandId !== 'all' && g.brand_id !== selectedBrandId) return false;
      if (selectedCategory !== 'all' && g.category !== selectedCategory) return false;
      if (q) {
        const hay = `${g.name} ${g.brand_name} ${g.material} ${g.color_name} ${g.style_tags.join(' ')}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [garments, brands, sourceFilter, selectedBrandId, selectedCategory, search]);

  const activeBrand = brands.find((b) => b.id === selectedBrandId);

  return (
    <div className="flex flex-col h-full">
      {/* Header & Quick Actions */}
      <div className="space-y-3.5 pb-4 hairline-b">
        <div className="flex items-start justify-between gap-2">
          <div>
            <div className="editorial-kicker">CURATED ARCHIVE</div>
            <h2 className="editorial-title text-xl text-stone-900 mt-0.5">品牌库与单品选搭</h2>
          </div>
          <div className="flex items-center gap-1.5">
            <GlassButton size="xs" onClick={onOpenCreateBrand}>
              <Plus className="w-3 h-3" strokeWidth={1.5} /> 自建品牌
            </GlassButton>
            <GlassButton
              size="xs"
              variant="obsidian"
              onClick={() => onOpenImportGarment(selectedBrandId)}
            >
              <Upload className="w-3 h-3" strokeWidth={1.5} /> 导入单品
            </GlassButton>
          </div>
        </div>

        {/* Source tabs + Search */}
        <div className="flex items-center gap-2">
          <div className="flex p-0.5 rounded-full bg-stone-900/[0.04] border border-stone-900/[0.06] shrink-0">
            {(
              [
                { id: 'all', label: '全部' },
                { id: 'curated', label: '热门品牌' },
                { id: 'custom', label: '我的品牌库' },
              ] as const
            ).map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => {
                  setSourceFilter(tab.id);
                  setSelectedBrandId('all');
                }}
                className={`px-2.5 py-1 rounded-full text-[11px] transition-all ${
                  sourceFilter === tab.id
                    ? 'glass-pill text-stone-900 font-medium'
                    : 'text-stone-500 hover:text-stone-800'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>

          <div className="relative flex-1 min-w-0">
            <Search
              className="w-3.5 h-3.5 text-stone-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
              strokeWidth={1.4}
            />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="搜品牌、面料或单品…"
              className="w-full pl-8 pr-3 py-1.5 rounded-full bg-white/70 border border-stone-900/10 text-[11px] text-stone-900 placeholder:text-stone-400 focus:outline-none focus:border-stone-900/30"
            />
          </div>
        </div>

        {/* Brand Rail */}
        <div className="flex gap-2 overflow-x-auto no-scrollbar py-0.5">
          <button
            type="button"
            onClick={() => setSelectedBrandId('all')}
            className={`shrink-0 px-3 py-2 rounded-xl border text-left transition-all ${
              selectedBrandId === 'all'
                ? 'bg-stone-900 text-ivory border-stone-900'
                : 'bg-white/65 border-stone-900/[0.08] text-stone-700 hover:border-stone-900/20'
            }`}
          >
            <div className="text-[11px] font-medium tracking-wider">ALL MAISONS</div>
            <div
              className={`text-[9px] mt-0.5 ${
                selectedBrandId === 'all' ? 'text-stone-300' : 'text-stone-400'
              }`}
            >
              {garments.length} 件单品
            </div>
          </button>

          {visibleBrands.map((brand) => {
            const active = selectedBrandId === brand.id;
            return (
              <button
                key={brand.id}
                type="button"
                onClick={() => setSelectedBrandId(brand.id)}
                className={`shrink-0 px-3 py-2 rounded-xl border text-left transition-all flex items-center gap-2.5 ${
                  active
                    ? 'bg-stone-900 text-ivory border-stone-900 shadow-sm'
                    : 'bg-white/65 border-stone-900/[0.08] text-stone-800 hover:border-stone-900/20'
                }`}
              >
                <span
                  className="w-7 h-7 rounded-full flex items-center justify-center text-[10px] font-serif tracking-wider shrink-0 border"
                  style={{
                    backgroundColor: active ? 'rgba(255,255,255,0.12)' : `${brand.accent_color}1A`,
                    borderColor: active ? 'rgba(255,255,255,0.22)' : `${brand.accent_color}45`,
                    color: active ? '#FAF9F7' : '#141312',
                  }}
                >
                  {brand.monogram}
                </span>
                <div className="min-w-0">
                  <div className="text-[11px] font-medium tracking-wider truncate max-w-[110px]">
                    {brand.name}
                  </div>
                  <div
                    className={`text-[9px] truncate ${
                      active ? 'text-stone-300' : 'text-stone-400'
                    }`}
                  >
                    {brand.category_tag} · {brand.item_count}
                  </div>
                </div>
              </button>
            );
          })}
        </div>

        {/* Active brand editorial caption */}
        {activeBrand && (
          <div className="flex items-center justify-between gap-2 px-3 py-2 rounded-xl bg-alabaster/80 border border-stone-900/[0.06]">
            <div className="min-w-0">
              <div className="text-[10px] tracking-[0.14em] uppercase text-stone-500">
                {activeBrand.origin} · {activeBrand.category_tag}
              </div>
              {activeBrand.description && (
                <p className="text-[11px] text-stone-600 mt-0.5 line-clamp-1">{activeBrand.description}</p>
              )}
            </div>
            {activeBrand.is_custom && activeBrand.id !== 'brand-custom-maison' && (
              <button
                type="button"
                onClick={() => {
                  if (confirm(`确定删除自定义品牌「${activeBrand.name}」及其下属单品？`)) {
                    onDeleteCustomBrand(activeBrand.id);
                    setSelectedBrandId('all');
                  }
                }}
                className="p-1.5 rounded-full text-stone-400 hover:text-stone-900 hover:bg-white/70 transition-colors"
                title="删除自建品牌"
              >
                <Trash2 className="w-3.5 h-3.5" strokeWidth={1.4} />
              </button>
            )}
          </div>
        )}

        {/* 9-Category Styling Filter Pills */}
        <div className="flex gap-1.5 overflow-x-auto no-scrollbar pt-0.5">
          {GARMENT_CATEGORIES.map((cat) => {
            const active = selectedCategory === cat.id;
            return (
              <button
                key={cat.id}
                type="button"
                onClick={() => setSelectedCategory(cat.id)}
                className={`shrink-0 px-2.5 py-1 rounded-full text-[11px] transition-all border ${
                  active
                    ? 'bg-stone-900 text-ivory border-stone-900'
                    : 'bg-white/55 text-stone-600 border-stone-900/[0.08] hover:border-stone-900/25 hover:text-stone-900'
                }`}
              >
                {cat.label}
              </button>
            );
          })}
        </div>
      </div>

      {/* Editorial Garment Grid */}
      <div className="flex-1 overflow-y-auto atelier-scroll pt-4 pb-8">
        {filteredGarments.length === 0 ? (
          <div className="py-12 px-4 text-center rounded-2xl border border-dashed border-stone-300/80 bg-white/40">
            <Sparkles className="w-5 h-5 mx-auto text-stone-400 mb-2" strokeWidth={1.3} />
            <div className="text-xs text-stone-700 font-medium">暂无匹配单品</div>
            <p className="text-[11px] text-stone-500 mt-1 mb-3">
              切换筛选条件，或导入你自己的单品图片至品牌库
            </p>
            <GlassButton size="sm" onClick={() => onOpenImportGarment(selectedBrandId)}>
              <Upload className="w-3.5 h-3.5" strokeWidth={1.4} /> 导入第一件单品
            </GlassButton>
          </div>
        ) : (
          <div className="grid grid-cols-2 gap-3">
            {filteredGarments.map((item) => {
              const selected = selectedGarmentIds.includes(item.id);
              return (
                <div
                  key={item.id}
                  onClick={() => onToggleGarment(item)}
                  role="button"
                  tabIndex={0}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === ' ') {
                      e.preventDefault();
                      onToggleGarment(item);
                    }
                  }}
                  className={`group relative rounded-2xl overflow-hidden transition-all duration-200 cursor-pointer border ${
                    selected
                      ? 'bg-white border-stone-900 shadow-editorial ring-1 ring-stone-900/15'
                      : 'bg-white/75 border-stone-900/[0.07] hover:border-stone-900/22 hover:bg-white'
                  }`}
                >
                  {/* Image container */}
                  <div className="relative aspect-[3/4] bg-[#F3F0EB] overflow-hidden">
                    <img
                      src={item.image_url}
                      alt={item.name}
                      loading="lazy"
                      className="w-full h-full object-cover transition-transform duration-500 group-hover:scale-[1.03]"
                    />

                    {/* Subtle floating glass category tag */}
                    <span className="absolute top-2 left-2 glass-pill px-2 py-0.5 rounded-full text-[9px] tracking-wider text-stone-700">
                      {CATEGORY_LABEL_MAP[item.category]}
                    </span>

                    {/* Selected state indicator */}
                    <span
                      className={`absolute top-2 right-2 w-6 h-6 rounded-full flex items-center justify-center transition-all ${
                        selected
                          ? 'bg-stone-900 text-ivory shadow-md scale-100'
                          : 'glass-pill text-stone-700 opacity-0 group-hover:opacity-100 scale-95'
                      }`}
                    >
                      {selected ? (
                        <Check className="w-3.5 h-3.5" strokeWidth={1.8} />
                      ) : (
                        <Plus className="w-3.5 h-3.5" strokeWidth={1.6} />
                      )}
                    </span>

                    {/* Delete custom item button */}
                    {item.is_custom && (
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          if (confirm(`移除自导入单品「${item.name}」？`)) {
                            onDeleteCustomGarment(item.id);
                          }
                        }}
                        className="absolute bottom-2 right-2 glass-pill p-1.5 rounded-full text-stone-500 hover:text-stone-900 opacity-0 group-hover:opacity-100 transition-opacity"
                        title="删除自导入单品"
                      >
                        <Trash2 className="w-3 h-3" strokeWidth={1.4} />
                      </button>
                    )}
                  </div>

                  {/* Editorial Card Caption */}
                  <div className="p-2.5 space-y-1">
                    <div className="flex items-center justify-between gap-1">
                      <span className="text-[9px] font-medium tracking-[0.16em] uppercase text-stone-500 truncate">
                        {item.brand_name}
                      </span>
                      <span
                        className="w-2.5 h-2.5 rounded-full border border-stone-900/15 shrink-0"
                        style={{ backgroundColor: item.color_hex }}
                        title={item.color_name}
                      />
                    </div>
                    <h3 className="text-[11.5px] font-medium text-stone-900 leading-snug line-clamp-2 min-h-[2.1em]">
                      {item.name}
                    </h3>
                    <div className="flex items-center justify-between text-[10px] text-stone-400 pt-0.5">
                      <span className="truncate max-w-[62%]">{item.material}</span>
                      <span className="font-mono text-[10px] text-stone-600">{item.price_display}</span>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
};
