import React, { useEffect } from 'react';
import { X } from 'lucide-react';

interface GlassButtonProps extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: 'glass' | 'obsidian' | 'ghost' | 'champagne';
  size?: 'xs' | 'sm' | 'md' | 'lg';
  active?: boolean;
}

export const GlassButton: React.FC<GlassButtonProps> = ({
  variant = 'glass',
  size = 'md',
  active = false,
  className = '',
  children,
  disabled,
  ...rest
}) => {
  const sizes = {
    xs: 'px-2.5 py-1 text-[11px] gap-1 rounded-full',
    sm: 'px-3.5 py-1.5 text-xs gap-1.5 rounded-full',
    md: 'px-4 py-2 text-xs gap-2 rounded-full',
    lg: 'px-6 py-3 text-[13px] gap-2 rounded-full',
  };

  const variants = {
    glass: active
      ? 'bg-stone-900 text-ivory border border-stone-900 shadow-glass-dark'
      : 'glass-pill text-stone-800 hover:bg-white/90 hover:border-stone-300/80 hover:shadow-glass-hover active:scale-[0.985]',
    obsidian:
      'glass-dark text-ivory hover:bg-stone-900/95 hover:border-champagne/40 active:scale-[0.985]',
    ghost: active
      ? 'bg-stone-900/[0.06] text-stone-900 border border-stone-900/15'
      : 'bg-transparent text-stone-600 border border-transparent hover:bg-stone-900/[0.04] hover:text-stone-900 active:scale-[0.985]',
    champagne:
      'bg-champagne/18 backdrop-blur-md text-stone-900 border border-champagne/45 hover:bg-champagne/28 hover:border-champagne/70 active:scale-[0.985]',
  };

  return (
    <button
      disabled={disabled}
      className={`inline-flex items-center justify-center font-medium tracking-wide transition-all duration-200 select-none ${sizes[size]} ${variants[variant]} ${
        disabled ? 'opacity-40 pointer-events-none' : ''
      } ${className}`}
      {...rest}
    >
      {children}
    </button>
  );
};

interface GlassSliderProps {
  label: string;
  value: number;
  min: number;
  max: number;
  step?: number;
  unit?: string;
  onChange: (val: number) => void;
}

export const GlassSlider: React.FC<GlassSliderProps> = ({
  label,
  value,
  min,
  max,
  step = 1,
  unit = '',
  onChange,
}) => {
  const pct = Math.max(0, Math.min(100, ((value - min) / Math.max(1, max - min)) * 100));
  return (
    <div className="space-y-1.5">
      <div className="flex items-baseline justify-between text-xs">
        <span className="text-stone-600 font-normal tracking-wide">{label}</span>
        <span className="font-mono text-[12px] text-stone-900 tabular-nums">
          {value}
          <span className="text-stone-400 text-[10px] ml-0.5">{unit}</span>
        </span>
      </div>
      <input
        type="range"
        min={min}
        max={max}
        step={step}
        value={value}
        onChange={(e) => onChange(Number(e.target.value))}
        style={{ ['--slider-progress' as string]: `${pct}%` }}
        className="atelier-slider"
      />
    </div>
  );
};

interface GlassSwitchProps {
  checked: boolean;
  onChange: (checked: boolean) => void;
  label?: string;
  description?: string;
  disabled?: boolean;
}

export const GlassSwitch: React.FC<GlassSwitchProps> = ({
  checked,
  onChange,
  label,
  description,
  disabled = false,
}) => (
  <button
    type="button"
    role="switch"
    aria-checked={checked}
    disabled={disabled}
    onClick={() => onChange(!checked)}
    className={`w-full flex items-center justify-between gap-3 text-left group ${
      disabled ? 'opacity-40 pointer-events-none' : 'cursor-pointer'
    }`}
  >
    {(label || description) && (
      <div className="min-w-0">
        {label && <div className="text-xs font-medium text-stone-800">{label}</div>}
        {description && <div className="text-[11px] text-stone-500 mt-0.5 leading-relaxed">{description}</div>}
      </div>
    )}
    <span
      className={`relative inline-flex h-6 w-11 shrink-0 items-center rounded-full border transition-all duration-200 ${
        checked
          ? 'bg-stone-900 border-stone-900 shadow-inner'
          : 'bg-white/65 backdrop-blur-md border-stone-300/80 group-hover:border-stone-400'
      }`}
    >
      <span
        className={`inline-block h-4 w-4 transform rounded-full transition-all duration-200 shadow-sm ${
          checked ? 'translate-x-5 bg-ivory' : 'translate-x-1 bg-stone-500/85'
        }`}
      />
    </span>
  </button>
);

interface GlassModalProps {
  open: boolean;
  onClose: () => void;
  kicker?: string;
  title: string;
  subtitle?: string;
  maxWidth?: string;
  children: React.ReactNode;
}

export const GlassModal: React.FC<GlassModalProps> = ({
  open,
  onClose,
  kicker,
  title,
  subtitle,
  maxWidth = 'max-w-lg',
  children,
}) => {
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center p-0 sm:p-6 bg-stone-900/25 backdrop-blur-[6px] animate-fadeIn"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        className={`glass-surface w-full ${maxWidth} rounded-t-3xl sm:rounded-2xl max-h-[90dvh] flex flex-col overflow-hidden border border-white/80`}
      >
        <div className="flex items-start justify-between gap-4 px-6 pt-6 pb-4 hairline-b">
          <div>
            {kicker && <div className="editorial-kicker mb-1">{kicker}</div>}
            <h3 className="editorial-title text-xl sm:text-2xl font-medium text-stone-900">{title}</h3>
            {subtitle && <p className="text-xs text-stone-500 mt-1 leading-relaxed">{subtitle}</p>}
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="关闭弹窗"
            className="glass-pill p-2 rounded-full text-stone-600 hover:text-stone-900 hover:bg-white/90 transition-colors"
          >
            <X className="w-4 h-4" strokeWidth={1.4} />
          </button>
        </div>
        <div className="px-6 py-5 overflow-y-auto atelier-scroll">{children}</div>
      </div>
    </div>
  );
};
