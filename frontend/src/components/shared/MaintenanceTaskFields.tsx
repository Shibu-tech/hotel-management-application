'use client';

import { useEffect, useId, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  AlertCircle,
  Camera,
  Check,
  Clock,
  KeyRound,
  PhoneCall,
  Plus,
  Trash2,
  X,
} from 'lucide-react';
import { uploadImageWithDataUrlFallback } from '@/lib/imageUploadApi';
import {
  MAINTENANCE_CATEGORIES,
  formatScheduledLabel,
  getMaintenanceCategoryById,
  parseCheckoutBound,
  toDateInputValue,
  toTimeInputValue,
  type MaintenanceTaskFormValue,
} from '@/lib/maintenanceForm';
import { cn } from '@/lib/utils';

interface MaintenanceTaskFieldsProps {
  value: MaintenanceTaskFormValue;
  onChange: (next: MaintenanceTaskFormValue) => void;
  isLight: boolean;
  checkoutRaw?: string | null;
  showErrors?: boolean;
  compact?: boolean;
  categoryOptions?: Array<{ id: string; name: string }>;
  onOpenManageCategories?: () => void;
}

export function MaintenanceTaskFields({
  value,
  onChange,
  isLight,
  checkoutRaw,
  showErrors = false,
  compact = false,
  categoryOptions,
  onOpenManageCategories,
}: MaintenanceTaskFieldsProps) {
  const fileInputRef = useRef<HTMLInputElement>(null);
  const fileInputId = useId();
  const [descTouched, setDescTouched] = useState(false);
  const [photoError, setPhotoError] = useState<string | null>(null);
  const [uploadingPhoto, setUploadingPhoto] = useState(false);
  const [previewPhotoIndex, setPreviewPhotoIndex] = useState<number | null>(null);
  const [timePickerOpen, setTimePickerOpen] = useState(false);
  const [draftDateStr, setDraftDateStr] = useState<string>(() => value.scheduledDateStr || toDateInputValue(new Date()));
  const [draftTimeStr, setDraftTimeStr] = useState<string>(() => value.scheduledTimeStr || toTimeInputValue(new Date(Date.now() + 30 * 60 * 1000)));
  const [timePickerError, setTimePickerError] = useState<string | null>(null);
  const [mounted, setMounted] = useState(false);

  useEffect(() => {
    setMounted(true);
  }, []);

  const selectedCategory = getMaintenanceCategoryById(value.categoryId);
  const isDescValid = value.description.trim().length >= 5 && value.description.length <= 500;
  const showDescError = (descTouched || showErrors) && !isDescValid;
  const showCatError = showErrors && !value.categoryId;
  const showAccessError = showErrors && value.roomAccess === null;

  const nowDate = new Date();
  const todayStr = toDateInputValue(nowDate);
  const nowTimeStr = toTimeInputValue(nowDate);
  const checkoutBound = parseCheckoutBound(checkoutRaw);
  const maxDateStr =
    checkoutBound && checkoutBound.dateStr >= todayStr ? checkoutBound.dateStr : undefined;
  const draftMinTime = draftDateStr === todayStr ? nowTimeStr : undefined;
  const draftMaxTime =
    checkoutBound && draftDateStr === checkoutBound.dateStr ? checkoutBound.timeStr : undefined;

  useEffect(() => {
    if (previewPhotoIndex === null && !timePickerOpen) return;
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        if (previewPhotoIndex !== null) setPreviewPhotoIndex(null);
        else if (timePickerOpen) setTimePickerOpen(false);
      }
    };
    window.addEventListener('keydown', handleKey, true);
    return () => window.removeEventListener('keydown', handleKey, true);
  }, [previewPhotoIndex, timePickerOpen]);

  function openTimePicker() {
    const initialDate =
      value.visitType === 'scheduled' && value.scheduledDateStr >= todayStr
        ? value.scheduledDateStr
        : todayStr;
    const clampedDate = maxDateStr && initialDate > maxDateStr ? maxDateStr : initialDate;
    let initialTime =
      value.visitType === 'scheduled'
        ? value.scheduledTimeStr
        : toTimeInputValue(new Date(Date.now() + 30 * 60 * 1000));
    if (clampedDate === todayStr && initialTime < nowTimeStr) initialTime = nowTimeStr;
    if (checkoutBound && clampedDate === checkoutBound.dateStr && initialTime > checkoutBound.timeStr) {
      initialTime = checkoutBound.timeStr;
    }
    setDraftDateStr(clampedDate);
    setDraftTimeStr(initialTime);
    setTimePickerError(null);
    setTimePickerOpen(true);
  }

  function confirmScheduledTime() {
    if (!draftDateStr || !draftTimeStr) {
      setTimePickerError('Please select both a date and time.');
      return;
    }
    const selectedDt = new Date(`${draftDateStr}T${draftTimeStr}:00`);
    const currentDt = new Date();
    currentDt.setSeconds(0, 0);
    if (Number.isNaN(selectedDt.getTime())) {
      setTimePickerError('Please choose a valid date and time.');
      return;
    }
    if (selectedDt < currentDt) {
      setTimePickerError('Please pick a time from now onwards.');
      return;
    }
    if (checkoutBound) {
      const maxDt = new Date(`${checkoutBound.dateStr}T${checkoutBound.timeStr}:00`);
      if (!Number.isNaN(maxDt.getTime()) && selectedDt > maxDt) {
        setTimePickerError(
          `Please pick a time before checkout (${formatScheduledLabel(checkoutBound.dateStr, checkoutBound.timeStr)}).`,
        );
        return;
      }
    }
    onChange({
      ...value,
      visitType: 'scheduled',
      scheduledDateStr: draftDateStr,
      scheduledTimeStr: draftTimeStr,
    });
    setTimePickerError(null);
    setTimePickerOpen(false);
  }

  function handlePhotoUpload(e: React.ChangeEvent<HTMLInputElement>) {
    setPhotoError(null);
    const files = e.target.files;
    if (!files || files.length === 0) return;
    if (value.photos.length + files.length > 3) {
      setPhotoError('You can attach a maximum of 3 photos.');
      return;
    }
    const readers: Promise<string>[] = [];
    for (let i = 0; i < files.length; i++) {
      const file = files[i];
      if (!file.type.startsWith('image/')) {
        setPhotoError('Only image files (PNG, JPG, HEIC, WebP) are allowed.');
        return;
      }
      if (file.size > 10 * 1024 * 1024) {
        setPhotoError('File size exceeds 10MB limit.');
        return;
      }
      readers.push(uploadImageWithDataUrlFallback(file, 'maintenance'));
    }
    setUploadingPhoto(true);
    Promise.all(readers)
      .then((newPhotos) => {
        onChange({ ...value, photos: [...value.photos, ...newPhotos].slice(0, 3) });
      })
      .catch(() => {
        setPhotoError('Error reading selected image files. Please try again.');
      })
      .finally(() => {
        setUploadingPhoto(false);
      });
    if (fileInputRef.current) fileInputRef.current.value = '';
  }

  function handleRemovePhoto(index: number) {
    onChange({ ...value, photos: value.photos.filter((_, i) => i !== index) });
    if (previewPhotoIndex === index) setPreviewPhotoIndex(null);
    else if (previewPhotoIndex !== null && previewPhotoIndex > index) setPreviewPhotoIndex(previewPhotoIndex - 1);
    setPhotoError(null);
  }

  const labelClass = cn(
    'text-[11px] font-bold tracking-wide',
    isLight ? 'text-slate-700' : 'text-mist-200',
  );
  const idleButtonClass = isLight
    ? 'border-slate-200 bg-[#ffffff] text-slate-700 hover:border-slate-300 hover:bg-slate-50'
    : 'border-white/10 bg-ink-950/60 text-mist-300 hover:text-[#ffffff] hover:border-white/20 hover:bg-white/[0.04]';
  const activeCyanClass = isLight
    ? 'border-cyan-600 bg-cyan-50 text-cyan-900 ring-1 ring-cyan-500/30'
    : 'border-cyan-400 bg-cyan-400/15 text-[#ffffff] ring-1 ring-cyan-400/30';
  const inputSurfaceClass = isLight
    ? 'border-slate-300 bg-[#ffffff] text-slate-900 placeholder:text-slate-400 focus:border-cyan-600'
    : 'border-white/10 bg-ink-950/80 text-[#ffffff] placeholder:text-mist-500 focus:border-cyan-400/60';

  return (
    <div className={cn(compact ? 'space-y-3.5' : 'space-y-4')}>
      {/* 1. What Needs Attention */}
      <div className="space-y-1.5">
        <div className="flex items-center justify-between gap-2">
          <span className={labelClass}>1. What needs attention?</span>
          {showCatError && (
            <span className="text-[10px] font-semibold text-rose-500 dark:text-rose-400">Required</span>
          )}
        </div>
        <div className="flex flex-wrap gap-1.5">
          {(categoryOptions && categoryOptions.length > 0
            ? categoryOptions
            : MAINTENANCE_CATEGORIES.map((c) => ({ id: c.id, name: c.name }))
          ).map((c) => {
            const builtIn = MAINTENANCE_CATEGORIES.find(
              (m) => m.name.toLowerCase() === c.name.toLowerCase() || m.id === c.id,
            );
            const optionId = builtIn ? builtIn.id : c.id;
            const isSelected = value.categoryId === optionId || value.categoryId === c.name;
            return (
              <button
                key={c.id}
                type="button"
                aria-pressed={isSelected}
                onClick={() =>
                  onChange({
                    ...value,
                    categoryId: optionId,
                    subcategory: null,
                  })
                }
                className={cn(
                  'px-3 py-2 rounded-xl border text-center text-[11px] font-bold transition-all cursor-pointer truncate',
                  isSelected ? activeCyanClass : idleButtonClass,
                )}
              >
                {c.name}
              </button>
            );
          })}
          {onOpenManageCategories && (
            <button
              type="button"
              onClick={onOpenManageCategories}
              className={cn(
                'inline-flex items-center gap-1 px-3 py-2 rounded-xl border border-dashed text-[11px] font-bold transition-all cursor-pointer shrink-0',
                isLight
                  ? 'border-cyan-500/60 bg-cyan-50 text-cyan-700 hover:bg-cyan-100'
                  : 'border-cyan-400/50 bg-cyan-400/10 text-cyan-300 hover:bg-cyan-400/20',
              )}
              title="Add or delete maintenance categories"
            >
              <Plus className="h-3.5 w-3.5" />
              <span>Add</span>
            </button>
          )}
        </div>

        {/* Subcategory chips */}
        {selectedCategory && selectedCategory.subcategories.length > 0 && (
          <div
            className={cn(
              'mt-2 rounded-xl border p-2.5 space-y-2',
              isLight
                ? 'border-cyan-200 bg-cyan-50/60'
                : 'border-cyan-400/20 bg-cyan-400/[0.05]',
            )}
          >
            <div className="flex items-center justify-between gap-2">
              <span
                className={cn(
                  'text-[11px] font-bold flex items-center gap-1.5',
                  isLight ? 'text-slate-800' : 'text-[#ffffff]',
                )}
              >
                <selectedCategory.icon className={cn('h-3.5 w-3.5', isLight ? 'text-cyan-700' : 'text-cyan-300')} />
                <span>Common {selectedCategory.name} Issues</span>
              </span>
              <span className={cn('text-[10px]', isLight ? 'text-cyan-700' : 'text-cyan-300')}>
                Optional quick pick
              </span>
            </div>
            <div className="flex flex-wrap gap-1.5">
              {selectedCategory.subcategories.map((sub) => {
                const SubIcon = sub.icon;
                const isSelected = value.subcategory === sub.label;
                return (
                  <button
                    key={sub.id}
                    type="button"
                    aria-pressed={isSelected}
                    onClick={() => {
                      const nextSub = isSelected ? null : sub.label;
                      const shouldAutofill =
                        Boolean(nextSub) &&
                        (!value.description.trim() || value.description === value.subcategory);
                      onChange({
                        ...value,
                        subcategory: nextSub,
                        description: shouldAutofill && nextSub ? nextSub : value.description,
                      });
                    }}
                    className={cn(
                      'inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border text-[11px] font-semibold transition-all cursor-pointer',
                      isSelected
                        ? isLight
                          ? 'border-cyan-600 bg-cyan-600 text-[#ffffff] shadow-sm'
                          : 'border-cyan-300 bg-cyan-400 text-[#040d1a] font-bold'
                        : isLight
                          ? 'border-slate-200 bg-[#ffffff] text-slate-700 hover:border-cyan-400'
                          : 'border-white/10 bg-white/5 text-mist-200 hover:bg-white/10',
                    )}
                  >
                    <SubIcon
                      className={cn(
                        'h-3 w-3 shrink-0',
                        isSelected
                          ? isLight
                            ? 'text-[#ffffff]'
                            : 'text-[#040d1a]'
                          : isLight
                            ? 'text-cyan-700'
                            : 'text-cyan-300',
                      )}
                    />
                    <span>{sub.label}</span>
                  </button>
                );
              })}
            </div>
          </div>
        )}
      </div>

      {/* 2. Describe the Issue */}
      <div className="space-y-1.5">
        <div className="flex items-center justify-between gap-2">
          <span className={labelClass}>2. Describe the issue</span>
          <span
            className={cn(
              'text-[10px] font-mono font-semibold',
              value.description.length > 500
                ? 'text-rose-500'
                : isDescValid
                  ? isLight
                    ? 'text-emerald-600'
                    : 'text-emerald-400'
                  : isLight
                    ? 'text-slate-400'
                    : 'text-mist-400',
            )}
          >
            {value.description.length} / 500
          </span>
        </div>
        <textarea
          value={value.description}
          onChange={(e) => onChange({ ...value, description: e.target.value })}
          onBlur={() => setDescTouched(true)}
          rows={compact ? 2 : 3}
          maxLength={500}
          placeholder="Briefly describe what needs attention..."
          className={cn(
            'w-full rounded-xl border px-3 py-2 text-xs focus:outline-none transition-colors resize-none',
            inputSurfaceClass,
            showDescError && (isLight ? 'border-rose-500 focus:border-rose-600' : 'border-rose-500 focus:border-rose-400'),
          )}
        />
        {showDescError && (
          <p className="flex items-center gap-1 text-[10px] font-medium text-rose-500 dark:text-rose-400">
            <AlertCircle className="h-3 w-3 shrink-0" />
            <span>
              {value.description.trim().length === 0
                ? 'Please provide a brief description of the issue.'
                : `Minimum 5 characters (${value.description.trim().length}/5).`}
            </span>
          </p>
        )}
      </div>

      {/* 3. Priority (Normal or Urgent) */}
      <div className="space-y-1.5">
        <span className={labelClass}>3. Priority</span>
        <div className="grid grid-cols-2 gap-2">
          <button
            type="button"
            aria-pressed={value.priority === 'normal'}
            onClick={() => onChange({ ...value, priority: 'normal' })}
            className={cn(
              'py-2 px-3 rounded-xl border text-center text-xs font-bold transition-all cursor-pointer',
              value.priority === 'normal' ? activeCyanClass : idleButtonClass,
            )}
          >
            Normal
          </button>
          <button
            type="button"
            aria-pressed={value.priority === 'urgent'}
            onClick={() => onChange({ ...value, priority: 'urgent' })}
            className={cn(
              'py-2 px-3 rounded-xl border text-center text-xs font-bold transition-all cursor-pointer',
              value.priority === 'urgent'
                ? isLight
                  ? 'border-amber-500 bg-amber-50 text-amber-900 ring-1 ring-amber-400/40'
                  : 'border-amber-400 bg-amber-400/15 text-amber-200 ring-1 ring-amber-400/30'
                : idleButtonClass,
            )}
          >
            Urgent
          </button>
        </div>
      </div>

      {/* 4. Photo Attachment */}
      <div className="space-y-1.5">
        <span className={labelClass}>4. Photo attachment</span>
        <input
          id={fileInputId}
          ref={fileInputRef}
          type="file"
          accept="image/*"
          multiple
          onChange={handlePhotoUpload}
          className="hidden"
        />
        <div className="flex items-center gap-2 flex-wrap">
          {value.photos.length < 3 && (
            <label
              htmlFor={fileInputId}
              className={cn(
                'inline-flex items-center gap-2 rounded-xl border border-dashed px-3 py-1.5 text-[11px] font-semibold cursor-pointer transition-colors',
                isLight
                  ? 'border-cyan-500/60 bg-cyan-50/70 text-cyan-800 hover:bg-cyan-100/70'
                  : 'border-cyan-400/40 bg-cyan-400/[0.06] text-cyan-300 hover:bg-cyan-400/[0.12]',
                uploadingPhoto && 'opacity-60 pointer-events-none',
              )}
            >
              <Camera className="h-3.5 w-3.5 shrink-0" />
              <span>
                {uploadingPhoto
                  ? 'Uploading...'
                  : value.photos.length === 0
                    ? 'Attach photo'
                    : 'Add photo'}
              </span>
              <span className={cn('font-mono text-[10px]', isLight ? 'text-slate-500' : 'text-mist-400')}>
                {value.photos.length}/3
              </span>
            </label>
          )}
          {value.photos.map((src, idx) => (
            <div
              key={`${idx}-${src.slice(0, 16)}`}
              onClick={() => setPreviewPhotoIndex(idx)}
              className={cn(
                'relative h-11 w-11 rounded-xl overflow-hidden border cursor-pointer shrink-0',
                isLight ? 'border-slate-300 bg-slate-100' : 'border-white/20 bg-ink-950',
              )}
              title="Preview photo"
            >
              <img src={src} alt={`Attached ${idx + 1}`} className="h-full w-full object-cover" />
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  handleRemovePhoto(idx);
                }}
                className="absolute top-0.5 right-0.5 grid h-4 w-4 place-items-center rounded-full bg-slate-900/85 text-[#ffffff] hover:bg-rose-600 transition-colors cursor-pointer"
                title="Remove photo"
              >
                <X className="h-2.5 w-2.5" />
              </button>
            </div>
          ))}
        </div>
        {photoError && (
          <p className="flex items-center gap-1 text-[10px] font-medium text-rose-500 dark:text-rose-400">
            <AlertCircle className="h-3 w-3 shrink-0" />
            <span>{photoError}</span>
          </p>
        )}
      </div>

      {/* 5. Preferred Visit Time */}
      <div className="space-y-1.5">
        <span className={labelClass}>5. Preferred visit time</span>
        <div className="grid grid-cols-2 gap-2">
          <button
            type="button"
            aria-pressed={value.visitType === 'asap'}
            onClick={() => onChange({ ...value, visitType: 'asap' })}
            className={cn(
              'py-2 px-3 rounded-xl border text-center text-xs font-bold transition-all cursor-pointer',
              value.visitType === 'asap' ? activeCyanClass : idleButtonClass,
            )}
          >
            As soon as possible
          </button>
          <button
            type="button"
            aria-pressed={value.visitType === 'scheduled'}
            onClick={openTimePicker}
            className={cn(
              'py-2 px-3 rounded-xl border text-center text-xs font-bold transition-all cursor-pointer truncate',
              value.visitType === 'scheduled' ? activeCyanClass : idleButtonClass,
            )}
          >
            {value.visitType === 'scheduled'
              ? formatScheduledLabel(value.scheduledDateStr, value.scheduledTimeStr)
              : 'Choose a time'}
          </button>
        </div>
      </div>

      {/* 6. Please Select Your Preference */}
      <div className="space-y-1.5">
        <div className="flex items-center justify-between gap-2">
          <span className={labelClass}>6. Please select your preference</span>
          {showAccessError && (
            <span className="text-[10px] font-semibold text-rose-500 dark:text-rose-400">Required</span>
          )}
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
          <button
            type="button"
            aria-pressed={value.roomAccess === 'yes'}
            onClick={() => onChange({ ...value, roomAccess: 'yes' })}
            className={cn(
              'p-2.5 sm:p-3 rounded-xl border text-left flex items-center justify-between gap-2.5 transition-all cursor-pointer',
              value.roomAccess === 'yes'
                ? isLight
                  ? 'border-emerald-600 bg-emerald-50 text-emerald-900 ring-1 ring-emerald-500/30'
                  : 'border-emerald-400 bg-emerald-400/15 text-[#ffffff] ring-1 ring-emerald-400/30'
                : idleButtonClass,
            )}
          >
            <span className="text-xs font-bold flex items-center gap-1.5 min-w-0">
              <KeyRound className={cn('h-3.5 w-3.5 shrink-0', isLight ? 'text-emerald-600' : 'text-emerald-400')} />
              <span className="truncate">Yes, I give permission</span>
            </span>
            <span
              className={cn(
                'h-4 w-4 rounded-full border grid place-items-center shrink-0',
                value.roomAccess === 'yes'
                  ? 'border-emerald-500 bg-emerald-500 text-[#ffffff]'
                  : isLight
                    ? 'border-slate-300'
                    : 'border-white/25',
              )}
            >
              {value.roomAccess === 'yes' && <Check className="h-2.5 w-2.5 stroke-[3]" />}
            </span>
          </button>

          <button
            type="button"
            aria-pressed={value.roomAccess === 'no'}
            onClick={() => onChange({ ...value, roomAccess: 'no' })}
            className={cn(
              'p-2.5 sm:p-3 rounded-xl border text-left flex items-center justify-between gap-2.5 transition-all cursor-pointer',
              value.roomAccess === 'no'
                ? isLight
                  ? 'border-amber-500 bg-amber-50 text-amber-900 ring-1 ring-amber-400/40'
                  : 'border-amber-400 bg-amber-400/15 text-[#ffffff] ring-1 ring-amber-400/30'
                : idleButtonClass,
            )}
          >
            <span className="text-xs font-bold flex items-center gap-1.5 min-w-0">
              <PhoneCall className={cn('h-3.5 w-3.5 shrink-0', isLight ? 'text-amber-600' : 'text-amber-400')} />
              <span className="truncate">No, please contact me first</span>
            </span>
            <span
              className={cn(
                'h-4 w-4 rounded-full border grid place-items-center shrink-0',
                value.roomAccess === 'no'
                  ? 'border-amber-500 bg-amber-500 text-[#ffffff]'
                  : isLight
                    ? 'border-slate-300'
                    : 'border-white/25',
              )}
            >
              {value.roomAccess === 'no' && <Check className="h-2.5 w-2.5 stroke-[3]" />}
            </span>
          </button>
        </div>
        {showAccessError && (
          <p className="flex items-center gap-1 text-[10px] font-medium text-rose-500 dark:text-rose-400">
            <AlertCircle className="h-3 w-3 shrink-0" />
            <span>Please select whether staff has permission to enter if guest is away.</span>
          </p>
        )}
      </div>

      {/* Portaled Visit Date & Time Picker */}
      {mounted &&
        timePickerOpen &&
        createPortal(
          <div
            className="fixed inset-0 z-[1300] h-screen w-screen bg-black/65 backdrop-blur-md flex items-center justify-center p-4"
            onClick={() => setTimePickerOpen(false)}
            role="dialog"
            aria-modal="true"
            aria-label="Choose preferred visit date and time"
          >
            <div
              onClick={(e) => e.stopPropagation()}
              className={cn(
                'w-full max-w-sm rounded-2xl border p-5 shadow-2xl space-y-4',
                isLight
                  ? 'border-slate-200 bg-[#ffffff] text-slate-900'
                  : 'border-white/15 bg-ink-900 text-[#ffffff]',
              )}
            >
              <div
                className={cn(
                  'flex items-center justify-between pb-2.5 border-b',
                  isLight ? 'border-slate-200' : 'border-white/10',
                )}
              >
                <div className="flex items-center gap-2">
                  <Clock className={cn('h-4 w-4', isLight ? 'text-cyan-600' : 'text-cyan-400')} />
                  <span className="text-sm font-bold">Choose Visit Time</span>
                </div>
                <button
                  type="button"
                  onClick={() => setTimePickerOpen(false)}
                  className={cn(
                    'p-1 rounded-lg cursor-pointer',
                    isLight
                      ? 'text-slate-500 hover:text-slate-900 hover:bg-slate-100'
                      : 'text-mist-400 hover:text-[#ffffff] hover:bg-white/10',
                  )}
                  aria-label="Close"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
              <div className="space-y-3">
                <div>
                  <label
                    className={cn(
                      'block text-[11px] font-bold uppercase tracking-wider mb-1',
                      isLight ? 'text-slate-500' : 'text-mist-400',
                    )}
                  >
                    Date
                  </label>
                  <input
                    type="date"
                    value={draftDateStr}
                    min={todayStr}
                    max={maxDateStr}
                    onChange={(e) => {
                      setDraftDateStr(e.target.value);
                      setTimePickerError(null);
                    }}
                    className={cn(
                      'w-full rounded-xl border px-3 py-2 text-sm focus:outline-none',
                      inputSurfaceClass,
                    )}
                    style={{ colorScheme: isLight ? 'light' : 'dark' }}
                  />
                </div>
                <div>
                  <label
                    className={cn(
                      'block text-[11px] font-bold uppercase tracking-wider mb-1',
                      isLight ? 'text-slate-500' : 'text-mist-400',
                    )}
                  >
                    Time
                  </label>
                  <input
                    type="time"
                    value={draftTimeStr}
                    min={draftMinTime}
                    max={draftMaxTime}
                    onChange={(e) => {
                      setDraftTimeStr(e.target.value);
                      setTimePickerError(null);
                    }}
                    className={cn(
                      'w-full rounded-xl border px-3 py-2 text-sm focus:outline-none',
                      inputSurfaceClass,
                    )}
                    style={{ colorScheme: isLight ? 'light' : 'dark' }}
                  />
                </div>
                {checkoutBound && (
                  <p className={cn('text-[11px]', isLight ? 'text-slate-500' : 'text-mist-400')}>
                    Available until checkout ({formatScheduledLabel(checkoutBound.dateStr, checkoutBound.timeStr)}).
                  </p>
                )}
                {timePickerError && (
                  <p className="flex items-center gap-1 text-xs text-rose-500 dark:text-rose-400">
                    <AlertCircle className="h-3.5 w-3.5 shrink-0" />
                    <span>{timePickerError}</span>
                  </p>
                )}
              </div>
              <div
                className={cn(
                  'flex items-center justify-end gap-2 pt-2.5 border-t',
                  isLight ? 'border-slate-200' : 'border-white/10',
                )}
              >
                <button
                  type="button"
                  onClick={() => setTimePickerOpen(false)}
                  className={cn(
                    'px-3.5 py-2 rounded-xl border text-xs font-semibold cursor-pointer',
                    isLight
                      ? 'border-slate-200 text-slate-600 hover:bg-slate-50'
                      : 'border-white/10 text-mist-300 hover:text-[#ffffff]',
                  )}
                >
                  Cancel
                </button>
                <button
                  type="button"
                  onClick={confirmScheduledTime}
                  className="px-4 py-2 rounded-xl bg-cyan-500 hover:bg-cyan-400 text-[#ffffff] text-xs font-bold cursor-pointer"
                >
                  Confirm Time
                </button>
              </div>
            </div>
          </div>,
          document.body,
        )}

      {/* Portaled Photo Lightbox */}
      {mounted &&
        previewPhotoIndex !== null &&
        value.photos[previewPhotoIndex] &&
        createPortal(
          <div
            className="fixed inset-0 z-[1300] h-screen w-screen bg-black/80 backdrop-blur-md flex items-center justify-center p-4"
            onClick={() => setPreviewPhotoIndex(null)}
            role="dialog"
            aria-modal="true"
            aria-label="Attached Photo Preview"
          >
            <div
              onClick={(e) => e.stopPropagation()}
              className={cn(
                'w-full max-w-lg rounded-2xl border p-4 shadow-2xl space-y-3',
                isLight
                  ? 'border-slate-200 bg-[#ffffff] text-slate-900'
                  : 'border-white/15 bg-ink-900 text-[#ffffff]',
              )}
            >
              <div
                className={cn(
                  'flex items-center justify-between pb-2 border-b',
                  isLight ? 'border-slate-200' : 'border-white/10',
                )}
              >
                <div className="flex items-center gap-2">
                  <Camera className={cn('h-4 w-4', isLight ? 'text-cyan-600' : 'text-cyan-400')} />
                  <span className="text-xs font-bold">
                    Photo Preview ({previewPhotoIndex + 1} of {value.photos.length})
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() => setPreviewPhotoIndex(null)}
                  className={cn(
                    'p-1 rounded-lg cursor-pointer',
                    isLight
                      ? 'text-slate-500 hover:bg-slate-100'
                      : 'text-mist-400 hover:bg-white/10 hover:text-[#ffffff]',
                  )}
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
              <div className="rounded-xl overflow-hidden bg-black max-h-[60vh] flex items-center justify-center">
                <img
                  src={value.photos[previewPhotoIndex]}
                  alt={`Attached issue photo ${previewPhotoIndex + 1}`}
                  className="max-h-[60vh] w-auto max-w-full object-contain"
                />
              </div>
              <div className="flex items-center justify-between">
                <button
                  type="button"
                  onClick={() => handleRemovePhoto(previewPhotoIndex)}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-rose-500/30 bg-rose-500/10 text-rose-600 dark:text-rose-300 text-xs font-bold hover:bg-rose-500/20 cursor-pointer"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                  <span>Remove</span>
                </button>
                <button
                  type="button"
                  onClick={() => setPreviewPhotoIndex(null)}
                  className="px-4 py-1.5 rounded-xl bg-cyan-500 hover:bg-cyan-400 text-[#ffffff] text-xs font-bold cursor-pointer"
                >
                  Done
                </button>
              </div>
            </div>
          </div>,
          document.body,
        )}
    </div>
  );
}
