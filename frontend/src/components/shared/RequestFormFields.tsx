'use client';

import { useRef, useState } from 'react';
import { Calendar, Camera, Clock, FileText, Paperclip, Upload, X, Zap } from 'lucide-react';
import type { FrontDeskAttachment } from '@/lib/frontDeskRequestsApi';
import { cn } from '@/lib/utils';

const MAX_ENCODED_DATA_URL_LENGTH = 2_400_000;

function readFileAsDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ''));
    reader.onerror = () => reject(new Error(`Unable to read ${file.name}`));
    reader.readAsDataURL(file);
  });
}

async function compressImageIfNeeded(file: File, rawDataUrl: string): Promise<{ url: string; sizeKb: number }> {
  if (!file.type.startsWith('image/') || rawDataUrl.length <= 600_000) {
    return { url: rawDataUrl, sizeKb: Math.max(1, Math.round(file.size / 1024)) };
  }
  return new Promise((resolve) => {
    const img = new Image();
    img.onload = () => {
      const maxDim = 1280;
      const scale = Math.min(1, maxDim / Math.max(img.width || 1, img.height || 1));
      const canvas = document.createElement('canvas');
      canvas.width = Math.max(1, Math.round(img.width * scale));
      canvas.height = Math.max(1, Math.round(img.height * scale));
      const ctx = canvas.getContext('2d');
      if (!ctx) {
        resolve({ url: rawDataUrl, sizeKb: Math.max(1, Math.round(file.size / 1024)) });
        return;
      }
      ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
      const compressed = canvas.toDataURL('image/jpeg', 0.8);
      const approxKb = Math.max(1, Math.round((compressed.length * 3) / 4 / 1024));
      resolve({ url: compressed, sizeKb: approxKb });
    };
    img.onerror = () => resolve({ url: rawDataUrl, sizeKb: Math.max(1, Math.round(file.size / 1024)) });
    img.src = rawDataUrl;
  });
}

export function RequestAttachmentUploader({
  attachments,
  onChange,
  maxFiles = 4,
}: {
  attachments: FrontDeskAttachment[];
  onChange: (attachments: FrontDeskAttachment[]) => void;
  maxFiles?: number;
}) {
  const fileInputRef = useRef<HTMLInputElement>(null);
  const cameraInputRef = useRef<HTMLInputElement>(null);
  const [error, setError] = useState<string | null>(null);

  async function handleFiles(files: FileList | null) {
    if (!files || files.length === 0) return;
    setError(null);

    const remainingSlots = maxFiles - attachments.length;
    if (remainingSlots <= 0) {
      setError(`You can only attach up to ${maxFiles} files.`);
      return;
    }
    if (files.length > remainingSlots) {
      setError(`Only ${remainingSlots} more attachment${remainingSlots === 1 ? '' : 's'} allowed (max ${maxFiles}).`);
    }

    const filesToProcess = Array.from(files).slice(0, remainingSlots);
    const added: FrontDeskAttachment[] = [];

    for (const file of filesToProcess) {
      if (file.size > 10 * 1024 * 1024) {
        setError(`File "${file.name}" exceeds the 10 MB limit.`);
        continue;
      }
      try {
        const rawUrl = await readFileAsDataUrl(file);
        const processed = await compressImageIfNeeded(file, rawUrl);
        if (processed.url.length > MAX_ENCODED_DATA_URL_LENGTH) {
          setError(`File "${file.name}" is too large to upload. Try a file under 1.5 MB.`);
          continue;
        }
        const sizeLabel =
          processed.sizeKb >= 1024
            ? `${(processed.sizeKb / 1024).toFixed(1)} MB`
            : `${processed.sizeKb} KB`;
        added.push({
          id: `att-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
          name: file.name,
          size: sizeLabel,
          sizeKb: processed.sizeKb,
          type: file.type || 'application/octet-stream',
          url: processed.url,
        });
      } catch (err) {
        setError(err instanceof Error ? err.message : `Unable to attach ${file.name}`);
      }
    }

    if (added.length > 0) {
      onChange([...attachments, ...added]);
    }
  }

  return (
    <div className="space-y-2 min-w-0">
      <div className="flex items-center justify-between gap-2 text-xs">
        <label className="font-semibold text-mist-300 flex items-center gap-1.5 min-w-0">
          <Paperclip className="h-3.5 w-3.5 text-cyan-400 shrink-0" />
          <span className="truncate">Photo &amp; Document Attachments</span>
          <span className="text-[10px] text-mist-400 font-normal shrink-0">
            ({attachments.length}/{maxFiles})
          </span>
        </label>
        <span className="text-[10px] text-mist-400 shrink-0 hidden sm:inline">JPG, PNG, PDF</span>
      </div>

      {error && (
        <p className="text-[11px] text-rose-300 font-medium bg-rose-500/10 p-2 rounded-lg border border-rose-500/20">
          {error}
        </p>
      )}

      <div className="grid grid-cols-2 sm:flex sm:items-center gap-2">
        <input
          ref={fileInputRef}
          type="file"
          accept="image/*,application/pdf,.doc,.docx"
          multiple
          className="hidden"
          onChange={(e) => {
            void handleFiles(e.target.files);
            e.target.value = '';
          }}
        />
        <input
          ref={cameraInputRef}
          type="file"
          accept="image/*"
          capture="environment"
          className="hidden"
          onChange={(e) => {
            void handleFiles(e.target.files);
            e.target.value = '';
          }}
        />

        <button
          type="button"
          disabled={attachments.length >= maxFiles}
          onClick={() => fileInputRef.current?.click()}
          className="min-h-[38px] px-3 py-2 rounded-xl border border-white/10 hover:border-cyan-400/40 bg-white/5 hover:bg-white/10 text-xs text-mist-200 hover:text-white flex items-center justify-center gap-1.5 transition-all disabled:opacity-40 cursor-pointer"
        >
          <Upload className="h-3.5 w-3.5 text-cyan-400 shrink-0" />
          <span>Upload File</span>
        </button>

        <button
          type="button"
          disabled={attachments.length >= maxFiles}
          onClick={() => cameraInputRef.current?.click()}
          className="min-h-[38px] px-3 py-2 rounded-xl border border-white/10 hover:border-amber-400/40 bg-white/5 hover:bg-white/10 text-xs text-mist-200 hover:text-white flex items-center justify-center gap-1.5 transition-all disabled:opacity-40 cursor-pointer"
        >
          <Camera className="h-3.5 w-3.5 text-amber-400 shrink-0" />
          <span>Take Photo</span>
        </button>
      </div>

      {attachments.length > 0 && (
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 pt-1">
          {attachments.map((att, idx) => {
            const isImage = att.type.startsWith('image/');
            return (
              <div
                key={att.id || `${att.name}-${idx}`}
                className="flex items-center justify-between gap-2 p-2 rounded-xl bg-white/[0.04] border border-white/10 text-xs min-w-0"
              >
                <div className="flex items-center gap-2 min-w-0 flex-1">
                  {isImage && att.url ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img
                      src={att.url}
                      alt={att.name}
                      className="h-10 w-10 rounded-lg object-cover border border-white/10 shrink-0"
                    />
                  ) : (
                    <span className="grid h-10 w-10 place-items-center rounded-lg bg-sky-500/20 text-sky-300 border border-sky-400/30 shrink-0">
                      <FileText className="h-5 w-5" />
                    </span>
                  )}
                  <div className="min-w-0 flex-1">
                    <p className="text-white font-medium truncate text-xs">{att.name}</p>
                    <p className="text-[10px] text-mist-400">{att.size}</p>
                  </div>
                </div>

                <button
                  type="button"
                  onClick={() => onChange(attachments.filter((_, i) => i !== idx))}
                  className="p-1.5 rounded-lg hover:bg-rose-500/20 text-mist-400 hover:text-rose-300 transition-colors shrink-0 cursor-pointer"
                  title="Remove attachment"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}

/**
 * Shared Preferred Date & Time control supporting "Immediately" or a chosen Date + Time.
 */
export function PreferredDateTimeField({
  id,
  value,
  onChange,
  variant = 'guest',
}: {
  id: string;
  value: string;
  onChange: (next: string) => void;
  variant?: 'guest' | 'staff';
}) {
  const todayIso = new Date().toISOString().slice(0, 10);
  const isImmediate = !value || value.toLowerCase() === 'immediately';
  const [datePart, setDatePart] = useState<string>(() => {
    const m = value.match(/(\d{4}-\d{2}-\d{2})/);
    return m ? m[1] : todayIso;
  });
  const [timePart, setTimePart] = useState<string>(() => {
    const m = value.match(/(\d{2}:\d{2})$/);
    return m ? m[1] : '14:00';
  });

  function updateScheduled(nextDate: string, nextTime: string) {
    setDatePart(nextDate);
    setTimePart(nextTime);
    const d = nextDate || todayIso;
    const t = nextTime || '14:00';
    onChange(`${d} · ${format12Hour(t)}`);
  }

  const inputClass =
    variant === 'guest'
      ? 'guest-field min-h-[40px] px-2.5 py-2 text-xs text-white'
      : 'field min-h-[40px] px-2.5 py-2 text-xs';

  return (
    <div className="space-y-1.5 min-w-0">
      <div className="flex flex-wrap items-center justify-between gap-1.5">
        <label htmlFor={id} className="block text-xs font-semibold text-mist-300">
          Preferred Date &amp; Time
        </label>
        <div className="flex items-center gap-1 rounded-lg border border-white/10 bg-black/20 p-0.5 text-[11px]">
          <button
            type="button"
            onClick={() => onChange('Immediately')}
            className={cn(
              'px-2 py-0.5 rounded-md font-semibold flex items-center gap-1 transition cursor-pointer',
              isImmediate ? 'bg-cyan-500/20 text-cyan-300' : 'text-mist-400 hover:text-white',
            )}
          >
            <Zap className="h-3 w-3" />
            <span>Immediately</span>
          </button>
          <button
            type="button"
            onClick={() => updateScheduled(datePart || todayIso, timePart || '14:00')}
            className={cn(
              'px-2 py-0.5 rounded-md font-semibold flex items-center gap-1 transition cursor-pointer',
              !isImmediate ? 'bg-amber-400/20 text-amber-300' : 'text-mist-400 hover:text-white',
            )}
          >
            <Calendar className="h-3 w-3" />
            <span>Schedule</span>
          </button>
        </div>
      </div>

      {isImmediate ? (
        <div
          id={id}
          className={cn(inputClass, 'w-full flex items-center justify-between gap-2 text-cyan-300 font-semibold')}
        >
          <span className="flex items-center gap-1.5 truncate">
            <Zap className="h-3.5 w-3.5 shrink-0" />
            <span className="truncate">Immediately</span>
          </span>
          <button
            type="button"
            onClick={() => updateScheduled(datePart || todayIso, timePart || '14:00')}
            className="text-[11px] font-medium text-mist-400 hover:text-white underline shrink-0 cursor-pointer"
          >
            Pick time
          </button>
        </div>
      ) : (
        <div id={id} className="grid grid-cols-1 xs:grid-cols-2 sm:grid-cols-2 gap-2">
          <input
            type="date"
            value={datePart}
            min={todayIso}
            onChange={(e) => updateScheduled(e.target.value, timePart)}
            className={cn(inputClass, 'w-full min-w-0')}
            aria-label="Preferred Date"
          />
          <div className="relative flex items-center min-w-0">
            <Clock className="pointer-events-none absolute left-2.5 h-3.5 w-3.5 text-mist-400" />
            <input
              type="time"
              value={timePart}
              onChange={(e) => updateScheduled(datePart, e.target.value)}
              className={cn(inputClass, 'w-full min-w-0 pl-8')}
              aria-label="Preferred Time"
            />
          </div>
        </div>
      )}
    </div>
  );
}

function format12Hour(hhmm: string): string {
  const [hStr, mStr] = hhmm.split(':');
  const h = Number(hStr);
  const m = Number(mStr);
  if (!Number.isFinite(h) || !Number.isFinite(m)) return hhmm;
  const suffix = h >= 12 ? 'PM' : 'AM';
  const h12 = h % 12 === 0 ? 12 : h % 12;
  return `${String(h12).padStart(2, '0')}:${String(m).padStart(2, '0')} ${suffix}`;
}
