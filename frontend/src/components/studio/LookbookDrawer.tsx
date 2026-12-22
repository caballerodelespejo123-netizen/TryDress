import React, { useState } from 'react';
import { Box, Download, Heart, Sparkles, Trash2 } from 'lucide-react';
import type { TryOnSession } from '../../types';
import { GlassModal } from '../ui/GlassPrimitives';

interface LookbookDrawerProps {
  open?: boolean;
  onClose?: () => void;
  embedded?: boolean;
  sessions: TryOnSession[];
  activeSessionId?: string | null;
  onSelectSession: (session: TryOnSession) => void;
  onToggleFavorite: (sessionId: string) => void;
  onDeleteSession: (sessionId: string) => void;
}

export const LookbookDrawer: React.FC<LookbookDrawerProps> = ({
  open = false,
  onClose,
  embedded = false,
  sessions,
  activeSessionId,
  onSelectSession,
  onToggleFavorite,
  onDeleteSession,
}) => {
  const [favOnly, setFavOnly] = useState(false);
  const filtered = favOnly ? sessions.filter((s) => s.is_favorite) : sessions;

  const content = (
    <div className="space-y-4">
      <div className="flex items-center justify-between gap-2">
        <div className="text-xs text-stone-500">共保存 {sessions.length} 组试衣造型</div>
        <div className="flex gap-1 p-0.5 rounded-full bg-stone-900/[0.04] border border-stone-900/[0.06]">
          <button
            type="button"
            onClick={() => setFavOnly(false)}
            className={`px-3 py-1 rounded-full text-[11px] transition-all ${
              !favOnly ? 'glass-pill text-stone-900 font-medium' : 'text-stone-500'
            }`}
          >
            全部
          </button>
          <button
            type="button"
            onClick={() => setFavOnly(true)}
            className={`px-3 py-1 rounded-full text-[11px] transition-all ${
              favOnly ? 'glass-pill text-stone-900 font-medium' : 'text-stone-500'
            }`}
          >
            仅看收藏
          </button>
        </div>
      </div>

      {filtered.length === 0 ? (
        <div className="py-14 text-center rounded-2xl border border-dashed border-stone-300/80 bg-white/45">
          <Sparkles className="w-5 h-5 mx-auto text-stone-400 mb-2" strokeWidth={1.3} />
          <div className="text-xs text-stone-700 font-medium">暂无试衣画册记录</div>
          <p className="text-[11px] text-stone-500 mt-1">在试衣间生成你的第一组精修或实景造型后会自动归档于此</p>
        </div>
      ) : (
        <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
          {filtered.map((session) => {
            const isCurrent = session.id === activeSessionId;
            return (
              <div
                key={session.id}
                onClick={() => {
                  onSelectSession(session);
                  onClose?.();
                }}
                role="button"
                tabIndex={0}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    onSelectSession(session);
                    onClose?.();
                  }
                }}
                className={`group relative rounded-2xl overflow-hidden border cursor-pointer transition-all ${
                  isCurrent
                    ? 'border-stone-900 ring-1 ring-stone-900/20 bg-white'
                    : 'border-stone-900/[0.08] bg-white/80 hover:border-stone-900/25'
                }`}
              >
                <div className="relative aspect-[3/4] bg-alabaster overflow-hidden">
                  <img
                    src={session.result_image_url}
                    alt="Lookbook 造型"
                    className="w-full h-full object-cover group-hover:scale-[1.03] transition-transform duration-500"
                  />
                  <span className="absolute top-2 left-2 glass-pill px-2 py-0.5 rounded-full text-[9px] uppercase tracking-wider text-stone-700">
                    {session.mode === 'editorial' ? '精修' : '实景'} · {session.framing === 'full' ? '全身' : '半身'}
                  </span>
                  <div className="absolute top-2 right-2 flex gap-1">
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        onToggleFavorite(session.id);
                      }}
                      className={`glass-pill p-1.5 rounded-full ${
                        session.is_favorite ? 'text-champagne-dark' : 'text-stone-600'
                      }`}
                    >
                      <Heart
                        className="w-3 h-3"
                        strokeWidth={1.5}
                        fill={session.is_favorite ? 'currentColor' : 'none'}
                      />
                    </button>
                  </div>
                </div>

                <div className="p-2.5 space-y-1">
                  <div className="text-[11px] font-medium text-stone-900 line-clamp-1">
                    {session.garments_snapshot.map((g) => g.name).join(' · ') || 'Atelier Look'}
                  </div>
                  <div className="flex items-center justify-between text-[10px] text-stone-400">
                    <span className="inline-flex items-center gap-1">
                      <Box className="w-3 h-3" strokeWidth={1.3} /> {session.garments_snapshot.length} 件单品
                    </span>
                    <div className="flex items-center gap-1.5">
                      <a
                        href={session.result_image_url}
                        download={`atelier-${session.id}.jpg`}
                        onClick={(e) => e.stopPropagation()}
                        className="hover:text-stone-900"
                        title="下载成片"
                      >
                        <Download className="w-3 h-3" strokeWidth={1.4} />
                      </a>
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          onDeleteSession(session.id);
                        }}
                        className="hover:text-stone-900"
                        title="删除记录"
                      >
                        <Trash2 className="w-3 h-3" strokeWidth={1.4} />
                      </button>
                    </div>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );

  if (embedded) {
    return (
      <div className="space-y-4 pb-8">
        <div>
          <div className="editorial-kicker">PERSONAL LOOKBOOK</div>
          <h2 className="editorial-title text-xl text-stone-900 mt-0.5">灵感试衣画册</h2>
        </div>
        {content}
      </div>
    );
  }

  return (
    <GlassModal
      open={open}
      onClose={() => onClose?.()}
      kicker="PERSONAL LOOKBOOK"
      title="灵感试衣画册"
      subtitle="回顾每一次精修棚拍与真实场景试穿，点击即可回载至舞台或切换 3D 检视。"
      maxWidth="max-w-3xl"
    >
      {content}
    </GlassModal>
  );
};
