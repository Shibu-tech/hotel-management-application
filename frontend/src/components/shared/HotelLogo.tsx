'use client';

import React, { useRef, useState } from 'react';
import {
  Crown,
  Hotel,
  ImagePlus,
  Palmtree,
  RotateCcw,
  Sparkles,
  Upload,
  type LucideIcon,
} from 'lucide-react';
import { cn } from '@/lib/utils';

export type HotelLogoPresetId = 'preset:hotel' | 'preset:crown' | 'preset:sparkles' | 'preset:palm';

export interface HotelLogoPreset {
  id: HotelLogoPresetId;
  label: string;
  description: string;
  icon: LucideIcon;
}

export const DEFAULT_HOTEL_LOGO: HotelLogoPresetId = 'preset:hotel';

export const HOTEL_LOGO_PRESETS: HotelLogoPreset[] = [
  {
    id: 'preset:hotel',
    label: 'Classic',
    description: 'Standard hotel building',
    icon: Hotel,
  },
  {
    id: 'preset:crown',
    label: 'Royal',
    description: 'Luxury crown emblem',
    icon: Crown,
  },
  {
    id: 'preset:sparkles',
    label: 'Signature',
    description: 'Boutique star emblem',
    icon: Sparkles,
  },
  {
    id: 'preset:palm',
    label: 'Resort',
    description: 'Coastal & resort palm',
    icon: Palmtree,
  },
];

const PRESET_ICON_MAP: Record<HotelLogoPresetId, LucideIcon> = {
  'preset:hotel': Hotel,
  'preset:crown': Crown,
  'preset:sparkles': Sparkles,
  'preset:palm': Palmtree,
};

const PRESET_SVG_MAP: Record<HotelLogoPresetId, string> = {
  'preset:hotel':
    '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64"><rect width="64" height="64" rx="14" fill="#0f172a"/><g fill="none" stroke="#f59e0b" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"><path d="M18 52V14a2 2 0 0 1 2-2h24a2 2 0 0 1 2 2v38"/><path d="M12 52h40"/><path d="M26 52v-8h12v8"/><path d="M26 22h2M36 22h2M26 30h2M36 30h2M26 38h2M36 38h2"/></g></svg>',
  'preset:crown':
    '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64"><rect width="64" height="64" rx="14" fill="#0f172a"/><path d="M14 44L10 22l12 10 10-16 10 16 12-10-4 22H14zM14 48h36" fill="none" stroke="#f59e0b" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"/></svg>',
  'preset:sparkles':
    '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64"><rect width="64" height="64" rx="14" fill="#0f172a"/><path d="M32 10l4.5 14.5L51 29l-14.5 4.5L32 48l-4.5-14.5L13 29l14.5-4.5L32 10z" fill="none" stroke="#f59e0b" stroke-width="3" stroke-linejoin="round"/><circle cx="48" cy="17" r="2.5" fill="#f59e0b"/><circle cx="17" cy="46" r="2" fill="#f59e0b"/></svg>',
  'preset:palm':
    '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64"><rect width="64" height="64" rx="14" fill="#0f172a"/><g fill="none" stroke="#f59e0b" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"><path d="M32 52c0-10 2-18 2-26"/><path d="M34 26c-6-8-16-8-22-3 7 0 14 2 18 7"/><path d="M34 26c5-8 15-8 21-3-7 0-14 2-17 7"/><path d="M34 24c-2-8 2-14 8-15-2 5-3 9-3 14"/><path d="M22 52h22"/></g></svg>',
};

const MAX_LOGO_FILE_BYTES = 1.5 * 1024 * 1024; // 1.5 MB
const ALLOWED_MIME_TYPES = new Set(['image/png', 'image/svg+xml', 'image/webp']);
const ALLOWED_EXTENSIONS = /\.(png|svg|webp)$/i;

export function isPresetLogo(logo?: string | null): logo is HotelLogoPresetId {
  return Boolean(logo && logo in PRESET_ICON_MAP);
}

export function isCustomImageLogo(logo?: string | null): boolean {
  if (!logo) return false;
  const trimmed = logo.trim();
  return (
    trimmed.startsWith('data:image/png;base64,') ||
    trimmed.startsWith('data:image/webp;base64,') ||
    trimmed.startsWith('data:image/svg+xml;base64,') ||
    trimmed.startsWith('https://') ||
    trimmed.startsWith('/')
  );
}

/**
 * Returns a safe image URL (data URI or path) suitable for <img src={...}> in printable invoices/reports.
 */
export function resolveHotelLogoUrl(logo?: string | null, fallbackOriginUrl?: string): string {
  if (isCustomImageLogo(logo)) {
    return logo!.trim();
  }
  const presetKey: HotelLogoPresetId = isPresetLogo(logo) ? logo : DEFAULT_HOTEL_LOGO;
  if (presetKey === 'preset:hotel' && fallbackOriginUrl) {
    return fallbackOriginUrl;
  }
  const svg = PRESET_SVG_MAP[presetKey];
  return `data:image/svg+xml;utf8,${encodeURIComponent(svg)}`;
}

interface HotelLogoProps {
  logo?: string | null;
  alt?: string;
  className?: string;
  iconClassName?: string;
}

/**
 * Renders either the selected built-in preset icon or the uploaded custom hotel logo
 * centered cleanly with `object-contain` inside the caller's square/rounded badge.
 */
export function HotelLogo({
  logo,
  alt = 'Hotel logo',
  className,
  iconClassName = 'h-5 w-5',
}: HotelLogoProps) {
  if (isCustomImageLogo(logo)) {
    return (
      <img
        src={logo!.trim()}
        alt={alt}
        className={cn('h-full w-full object-contain', className)}
        draggable={false}
      />
    );
  }

  const presetKey: HotelLogoPresetId = isPresetLogo(logo) ? logo : DEFAULT_HOTEL_LOGO;
  const Icon = PRESET_ICON_MAP[presetKey];
  return <Icon className={iconClassName} aria-hidden />;
}

interface HotelLogoPickerProps {
  value: string;
  onChange: (nextLogo: string) => void;
  isLight: boolean;
}

/**
 * Admin portal selector offering 4 built-in hospitality logo presets + custom image upload
 * (PNG with transparent background, SVG, or WebP).
 */
export function HotelLogoPicker({ value, onChange, isLight }: HotelLogoPickerProps) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [uploadError, setUploadError] = useState<string | null>(null);
  const [uploadedFileName, setUploadedFileName] = useState<string | null>(null);

  const normalizedValue = value?.trim() || DEFAULT_HOTEL_LOGO;
  const customActive = isCustomImageLogo(normalizedValue);

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    setUploadError(null);
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    const mimeOk = ALLOWED_MIME_TYPES.has(file.type.toLowerCase());
    const extOk = ALLOWED_EXTENSIONS.test(file.name);
    if (!mimeOk && !extOk) {
      setUploadError('Please select a PNG (transparent), SVG, or WebP image file.');
      return;
    }

    if (file.size > MAX_LOGO_FILE_BYTES) {
      setUploadError('Logo file must be smaller than 1.5 MB.');
      return;
    }

    const isSvg = file.type.toLowerCase() === 'image/svg+xml' || /\.svg$/i.test(file.name);

    const reader = new FileReader();
    reader.onerror = () => setUploadError('Could not read the selected image file.');
    reader.onload = () => {
      const result = typeof reader.result === 'string' ? reader.result : '';
      if (!result) {
        setUploadError('Could not load the selected image.');
        return;
      }

      if (isSvg) {
        const commaIdx = result.indexOf(',');
        const b64 = commaIdx >= 0 ? result.slice(commaIdx + 1) : '';
        try {
          const decoded = atob(b64).toLowerCase();
          if (decoded.includes('<script') || decoded.includes('javascript:') || /\bon[a-z]+\s*=/.test(decoded)) {
            setUploadError('Uploaded SVG contains disallowed scripts or event handlers.');
            return;
          }
        } catch {
          setUploadError('Invalid SVG file encoding.');
          return;
        }
      }

      setUploadedFileName(file.name);
      onChange(result);
    };

    reader.readAsDataURL(file);
  };

  return (
    <div
      className={cn(
        'rounded-2xl border p-3.5 space-y-3',
        isLight ? 'bg-slate-50 border-slate-200 text-slate-900' : 'bg-[#060c18]/80 border-white/10 text-slate-100',
      )}
    >
      <div className="flex items-center justify-between gap-2">
        <div>
          <label className={cn('block text-xs font-semibold', isLight ? 'text-slate-800' : 'text-slate-200')}>
            Hotel Logo
          </label>
          <p className={cn('text-[11px]', isLight ? 'text-slate-500' : 'text-slate-400')}>
            Choose a built-in preset or upload a custom logo.
          </p>
        </div>

        {/* Live Square Preview Badge */}
        <div
          className={cn(
            'h-11 w-11 flex items-center justify-center shrink-0 overflow-hidden',
            customActive
              ? 'bg-transparent border-0 shadow-none'
              : cn(
                  'rounded-xl border shadow-sm',
                  isLight
                    ? 'bg-[#ffffff] border-amber-300 text-amber-700'
                    : 'bg-[#0b1325] border-amber-400/40 text-amber-400',
                ),
          )}
          title="Live logo preview"
        >
          <HotelLogo logo={normalizedValue} alt="Selected hotel logo" iconClassName="h-5 w-5" />
        </div>
      </div>

      {/* 4 Built-In Default Presets */}
      <div className="grid grid-cols-4 gap-2">
        {HOTEL_LOGO_PRESETS.map((preset) => {
          const Icon = preset.icon;
          const selected = !customActive && normalizedValue === preset.id;
          return (
            <button
              key={preset.id}
              type="button"
              onClick={() => {
                setUploadError(null);
                setUploadedFileName(null);
                onChange(preset.id);
              }}
              title={preset.description}
              className={cn(
                'flex flex-col items-center justify-center gap-1 rounded-xl border py-2 px-1 text-[10px] font-semibold transition cursor-pointer',
                selected
                  ? isLight
                    ? 'border-amber-500 bg-amber-50 text-amber-900 ring-2 ring-amber-400/35'
                    : 'border-amber-400 bg-amber-500/20 text-amber-200 ring-2 ring-amber-400/25'
                  : isLight
                    ? 'border-slate-200 bg-[#ffffff] text-slate-700 hover:border-amber-300 hover:bg-amber-50/50 hover:text-slate-900'
                    : 'border-white/10 bg-white/[0.03] text-slate-400 hover:border-white/20 hover:text-white',
              )}
            >
              <Icon className="h-4 w-4" aria-hidden />
              <span>{preset.label}</span>
            </button>
          );
        })}
      </div>

      {/* Custom Upload Row */}
      <div className="flex flex-wrap items-center gap-2">
        <input
          ref={inputRef}
          type="file"
          accept=".png,.svg,.webp,image/png,image/svg+xml,image/webp"
          onChange={handleFileChange}
          className="hidden"
        />
        <button
          type="button"
          onClick={() => inputRef.current?.click()}
          className={cn(
            'inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border text-xs font-semibold transition cursor-pointer',
            customActive
              ? isLight
                ? 'border-amber-500 bg-amber-50 text-amber-800 hover:bg-amber-100'
                : 'border-amber-400/60 bg-amber-500/15 text-amber-300 hover:bg-amber-500/25'
              : isLight
                ? 'border-slate-300 bg-[#ffffff] text-slate-700 hover:bg-slate-100 hover:border-slate-400'
                : 'border-white/15 bg-white/[0.05] text-slate-200 hover:bg-white/10',
          )}
        >
          {customActive ? <ImagePlus className="h-3.5 w-3.5" /> : <Upload className="h-3.5 w-3.5" />}
          <span>{customActive ? 'Change Custom Logo' : 'Upload Custom Logo'}</span>
        </button>

        {customActive && (
          <button
            type="button"
            onClick={() => {
              setUploadError(null);
              setUploadedFileName(null);
              onChange(DEFAULT_HOTEL_LOGO);
            }}
            className={cn(
              'inline-flex items-center gap-1 px-2.5 py-2 rounded-xl border text-[11px] font-medium transition cursor-pointer',
              isLight
                ? 'border-slate-200 bg-[#ffffff] text-slate-600 hover:bg-slate-100 hover:text-slate-900'
                : 'border-white/10 text-slate-400 hover:bg-white/5 hover:text-white',
            )}
          >
            <RotateCcw className="h-3 w-3" />
            <span>Reset</span>
          </button>
        )}

        {uploadedFileName && customActive && (
          <span className={cn('text-[11px] truncate max-w-[160px]', isLight ? 'text-emerald-700' : 'text-emerald-400')}>
            {uploadedFileName}
          </span>
        )}
      </div>

      {uploadError && (
        <p className={cn('text-[11px] font-medium', isLight ? 'text-rose-600' : 'text-rose-400')}>
          {uploadError}
        </p>
      )}

      <p className={cn('text-[10px] leading-snug', isLight ? 'text-slate-500' : 'text-slate-400')}>
        Recommended: square <span className="font-semibold">1:1</span> transparent <span className="font-semibold">PNG</span> or <span className="font-semibold">SVG</span> (also supports WebP, max 1.5 MB). Automatically centered inside the logo badge.
      </p>
    </div>
  );
}
