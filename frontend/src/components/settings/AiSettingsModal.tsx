import React, { useEffect, useState } from 'react';
import { Check, Cpu, KeyRound, ShieldCheck } from 'lucide-react';
import type { AiSettings } from '../../types';
import { api } from '../../api/client';
import { GlassButton, GlassModal, GlassSwitch } from '../ui/GlassPrimitives';

interface AiSettingsModalProps {
  open: boolean;
  onClose: () => void;
  settings: AiSettings | null;
  onSaved: (settings: AiSettings) => void;
}

export const AiSettingsModal: React.FC<AiSettingsModalProps> = ({
  open,
  onClose,
  settings,
  onSaved,
}) => {
  const [tryonProvider, setTryonProvider] = useState<AiSettings['tryon_provider']>('local_studio');
  const [tryonApiKey, setTryonApiKey] = useState('');
  const [tryonBaseUrl, setTryonBaseUrl] = useState('');
  const [tryonModel, setTryonModel] = useState('gemini-2.5-flash-image-preview');

  const [model3dProvider, setModel3dProvider] = useState<AiSettings['model3d_provider']>('atelier_3dgs');
  const [model3dApiKey, setModel3dApiKey] = useState('');
  const [model3dBaseUrl, setModel3dBaseUrl] = useState('');
  const [autoFallback, setAutoFallback] = useState(true);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!settings) return;
    setTryonProvider(settings.tryon_provider);
    setTryonApiKey('');
    setTryonBaseUrl(settings.tryon_base_url || '');
    setTryonModel(settings.tryon_model || 'gemini-2.5-flash-image-preview');
    setModel3dProvider(settings.model3d_provider);
    setModel3dApiKey('');
    setModel3dBaseUrl(settings.model3d_base_url || '');
    setAutoFallback(settings.auto_fallback_demo);
  }, [settings, open]);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      const updated = await api.updateSettings({
        tryon_provider: tryonProvider,
        tryon_api_key: tryonApiKey.trim() || undefined,
        tryon_base_url: tryonBaseUrl.trim(),
        tryon_model: tryonModel.trim(),
        model3d_provider: model3dProvider,
        model3d_api_key: model3dApiKey.trim() || undefined,
        model3d_base_url: model3dBaseUrl.trim(),
        auto_fallback_demo: autoFallback,
      });
      onSaved(updated);
      onClose();
    } catch (err) {
      alert(err instanceof Error ? err.message : '保存设置失败');
    } finally {
      setSaving(false);
    }
  };

  return (
    <GlassModal
      open={open}
      onClose={onClose}
      kicker="HYBRID AI & 3D ENGINE"
      title="AI 试衣与 3D 引擎配置"
      subtitle="默认内置零密钥本地混合渲染与实时 3D 人台预览；填入云端 API Key 即可解锁端到端多图大模型试衣与云端 GLB 建模。"
      maxWidth="max-w-xl"
    >
      <form onSubmit={handleSave} className="space-y-5">
        {/* Try-On Engine Section */}
        <div className="space-y-3 p-4 rounded-2xl bg-white/60 border border-stone-900/[0.08]">
          <div className="flex items-center gap-2">
            <Cpu className="w-4 h-4 text-stone-700" strokeWidth={1.4} />
            <span className="text-xs font-medium text-stone-900">AI 虚拟试衣生成引擎</span>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
            {(
              [
                { id: 'local_studio', label: '本机轮廓贴合', sub: '无 GPU 零 Key 运行' },
                { id: 'gemini', label: 'Google Gemini', sub: '多图+生活实拍直出' },
                { id: 'fashn', label: 'FASHN AI VTON', sub: '专业服装物理试穿' },
                { id: 'replicate', label: 'Replicate VTON', sub: 'IDM-VTON / CatVTON' },
                { id: 'openai', label: 'OpenAI Edits', sub: 'gpt-image-1 传图试穿' },
                { id: 'custom_webhook', label: 'ComfyUI / Webhook', sub: '本地或自建 GPU 节点' },
              ] as const
            ).map((opt) => (
              <button
                key={opt.id}
                type="button"
                onClick={() => {
                  setTryonProvider(opt.id);
                  if (opt.id === 'gemini') setTryonModel('gemini-2.5-flash-image-preview');
                  if (opt.id === 'openai') setTryonModel('gpt-image-1');
                  if (opt.id === 'replicate') setTryonModel('cuuupid/idm-vton');
                }}
                className={`p-2.5 rounded-xl border text-left transition-all ${
                  tryonProvider === opt.id
                    ? 'bg-stone-900 text-ivory border-stone-900'
                    : 'bg-white/75 border-stone-900/10 text-stone-700 hover:border-stone-900/25'
                }`}
              >
                <div className="text-xs font-medium">{opt.label}</div>
                <div className={`text-[10px] mt-0.5 ${tryonProvider === opt.id ? 'text-stone-300' : 'text-stone-400'}`}>
                  {opt.sub}
                </div>
              </button>
            ))}
          </div>

          {tryonProvider !== 'local_studio' && (
            <div className="space-y-3 pt-1">
              <div>
                <label className="flex items-center justify-between text-[11px] text-stone-600 mb-1">
                  <span className="inline-flex items-center gap-1">
                    <KeyRound className="w-3 h-3" strokeWidth={1.4} /> API Key
                  </span>
                  {settings?.has_tryon_key && (
                    <span className="text-[10px] text-champagne-dark inline-flex items-center gap-1">
                      <Check className="w-3 h-3" strokeWidth={1.8} /> 已保存 ({settings.tryon_key_masked})
                    </span>
                  )}
                </label>
                <input
                  type="password"
                  value={tryonApiKey}
                  onChange={(e) => setTryonApiKey(e.target.value)}
                  placeholder={settings?.has_tryon_key ? '留空保持当前已保存密钥，或输入新密钥覆盖' : 'sk-... / AIza...'}
                  className="w-full px-3 py-2 rounded-xl bg-white/85 border border-stone-900/12 text-xs text-stone-900 focus:outline-none focus:border-stone-900/40"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                <div>
                  <label className="block text-[11px] text-stone-600 mb-1">模型 ID</label>
                  <input
                    type="text"
                    value={tryonModel}
                    onChange={(e) => setTryonModel(e.target.value)}
                    placeholder="gemini-2.5-flash-image-preview"
                    className="w-full px-3 py-2 rounded-xl bg-white/85 border border-stone-900/12 text-xs text-stone-900 focus:outline-none"
                  />
                </div>
                <div>
                  <label className="block text-[11px] text-stone-600 mb-1">自定义 API Base URL（可选）</label>
                  <input
                    type="url"
                    value={tryonBaseUrl}
                    onChange={(e) => setTryonBaseUrl(e.target.value)}
                    placeholder={
                      tryonProvider === 'custom_webhook'
                        ? 'http://127.0.0.1:8188/tryon'
                        : '留空使用官方默认地址'
                    }
                    className="w-full px-3 py-2 rounded-xl bg-white/85 border border-stone-900/12 text-xs text-stone-900 focus:outline-none"
                  />
                </div>
              </div>
            </div>
          )}
        </div>

        {/* 3D Gaussian Splatting Engine Section */}
        <div className="space-y-3 p-4 rounded-2xl bg-white/60 border border-stone-900/[0.08]">
          <div className="text-xs font-medium text-stone-900">3D 高斯泼溅（3DGS）人物重建引擎</div>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
            {(
              [
                { id: 'atelier_3dgs', label: '本机 3DGS 重建', sub: '60k 写实人物高斯核' },
                { id: 'replicate_lgm', label: 'Replicate LGM', sub: '单图多视角神经 3DGS' },
                { id: 'custom_3d', label: '自定义 3DGS 节点', sub: '支持 .splat / .ply' },
              ] as const
            ).map((opt) => (
              <button
                key={opt.id}
                type="button"
                onClick={() => setModel3dProvider(opt.id)}
                className={`p-2.5 rounded-xl border text-left transition-all ${
                  model3dProvider === opt.id
                    ? 'bg-stone-900 text-ivory border-stone-900'
                    : 'bg-white/75 border-stone-900/10 text-stone-700 hover:border-stone-900/25'
                }`}
              >
                <div className="text-xs font-medium">{opt.label}</div>
                <div className={`text-[10px] mt-0.5 ${model3dProvider === opt.id ? 'text-stone-300' : 'text-stone-400'}`}>
                  {opt.sub}
                </div>
              </button>
            ))}
          </div>

          {model3dProvider !== 'atelier_3dgs' && (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 pt-1">
              <input
                type="url"
                value={model3dBaseUrl}
                onChange={(e) => setModel3dBaseUrl(e.target.value)}
                placeholder={
                  model3dProvider === 'replicate_lgm'
                    ? '留空使用 Replicate 官方端点'
                    : '3DGS 服务端点 (返回 .splat / .ply)'
                }
                className="w-full px-3 py-2 rounded-xl bg-white/85 border border-stone-900/12 text-xs text-stone-900 focus:outline-none"
              />
              <input
                type="password"
                value={model3dApiKey}
                onChange={(e) => setModel3dApiKey(e.target.value)}
                placeholder={settings?.has_model3d_key ? '已保存密钥（留空不变）' : 'Replicate / 3DGS API Key'}
                className="w-full px-3 py-2 rounded-xl bg-white/85 border border-stone-900/12 text-xs text-stone-900 focus:outline-none"
              />
            </div>
          )}
        </div>

        {/* Fallback Toggle */}
        <div className="px-1">
          <GlassSwitch
            checked={autoFallback}
            onChange={setAutoFallback}
            label="云端不可用时平滑回退至本地混合渲染"
            description="当 API 密钥未配置、网络受限或配额不足时，自动切换至本地棚拍/实景渲染，确保试衣体验不中断。"
          />
        </div>

        <div className="flex items-center justify-between pt-2 hairline-t">
          <span className="inline-flex items-center gap-1.5 text-[11px] text-stone-500">
            <ShieldCheck className="w-3.5 h-3.5 text-champagne-dark" strokeWidth={1.4} /> 密钥仅加密保存于本地 SQLite
          </span>
          <div className="flex gap-2">
            <GlassButton type="button" variant="ghost" onClick={onClose}>
              取消
            </GlassButton>
            <GlassButton type="submit" variant="obsidian" disabled={saving}>
              {saving ? '保存中…' : '保存配置'}
            </GlassButton>
          </div>
        </div>
      </form>
    </GlassModal>
  );
};
