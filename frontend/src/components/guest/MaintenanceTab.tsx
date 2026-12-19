'use client';

import { useState, useId, useRef, useEffect } from 'react';
import {
  Wrench,
  Thermometer,
  Droplets,
  Droplet,
  Zap,
  Tv,
  Sofa,
  Armchair,
  BedDouble,
  DoorClosed,
  KeyRound,
  Lock,
  PanelTop,
  AlertTriangle,
  ShieldAlert,
  Camera,
  CheckCircle2,
  Clock,
  X,
  Check,
  Info,
  AlertCircle,
  HelpCircle,
  PhoneCall,
  Snowflake,
  Power,
  Volume2,
  Flame,
  Filter,
  RotateCcw,
  Lightbulb,
  Plug,
  WifiOff,
  Radio,
  Eye,
  Trash2,
  Plus,
} from 'lucide-react';
import { useDemo } from '@/lib/store';
import { fetchGuestSession } from '@/lib/guestAuthApi';
import { createGuestMaintenanceIssue, createHotelMaintenanceIssue } from '@/lib/maintenanceIssuesApi';
import { uploadImageWithDataUrlFallback } from '@/lib/imageUploadApi';
import { GuestSectionHeader } from '@/components/guest/guestUi';
import type { GuestTabProps } from '@/components/guest/types';

// Subcategory with individual icon
interface MaintenanceSubcategory {
  id: string;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
}

// The 6 standard hotel maintenance categories with representative images
interface MaintenanceCategory {
  id: string;
  name: string;
  icon: React.ComponentType<{ className?: string }>;
  image: string;
  subcategories: MaintenanceSubcategory[];
}

const MAINTENANCE_CATEGORIES: MaintenanceCategory[] = [
  {
    id: 'mc1',
    name: 'AC',
    icon: Thermometer,
    image: '',
    subcategories: [
      { id: 'ac-not-cooling', label: 'Not cooling', icon: Snowflake },
      { id: 'ac-not-switching-on', label: 'Not switching on', icon: Power },
      { id: 'ac-remote-issue', label: 'Remote issue', icon: Tv },
      { id: 'ac-unusual-noise', label: 'Unusual noise', icon: Volume2 },
      { id: 'ac-water-leakage', label: 'Water leakage', icon: Droplets },
    ],
  },
  {
    id: 'mc2',
    name: 'Plumbing',
    icon: Droplets,
    image: '',
    subcategories: [
      { id: 'plumb-tap-leakage', label: 'Tap leakage', icon: Droplets },
      { id: 'plumb-shower-issue', label: 'Shower issue', icon: Droplet },
      { id: 'plumb-drain-blockage', label: 'Drain blockage', icon: Filter },
      { id: 'plumb-no-hot-water', label: 'No hot water', icon: Flame },
      { id: 'plumb-toilet-issue', label: 'Toilet issue', icon: RotateCcw },
    ],
  },
  {
    id: 'mc3',
    name: 'Electrical',
    icon: Zap,
    image: '',
    subcategories: [
      { id: 'elec-light', label: 'Light not working', icon: Lightbulb },
      { id: 'elec-power', label: 'Power issue', icon: Zap },
      { id: 'elec-socket', label: 'Switch/socket issue', icon: Plug },
    ],
  },
  {
    id: 'mc4',
    name: 'TV',
    icon: Tv,
    image: '',
    subcategories: [
      { id: 'tv-not-working', label: 'TV not working', icon: Tv },
      { id: 'tv-remote', label: 'Remote issue', icon: Radio },
      { id: 'tv-no-signal', label: 'No signal', icon: WifiOff },
    ],
  },
  {
    id: 'mc5',
    name: 'Furniture',
    icon: Sofa,
    image: '',
    subcategories: [
      { id: 'furn-broken-chair', label: 'Broken chair', icon: Armchair },
      { id: 'furn-bed-issue', label: 'Bed issue', icon: BedDouble },
      { id: 'furn-wardrobe-issue', label: 'Wardrobe issue', icon: DoorClosed },
      { id: 'furn-door-lock-issue', label: 'Door/lock issue', icon: KeyRound },
    ],
  },
  {
    id: 'mc6',
    name: 'Others',
    icon: Wrench,
    image: '',
    subcategories: [],
  },
];

function toDateInputValue(date: Date): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function toTimeInputValue(date: Date): string {
  const h = String(date.getHours()).padStart(2, '0');
  const m = String(date.getMinutes()).padStart(2, '0');
  return `${h}:${m}`;
}

function parseCheckoutBound(raw?: string | null): { dateStr: string; timeStr: string } | null {
  if (!raw || !raw.trim()) return null;
  const trimmed = raw.trim();
  const isoMatch = trimmed.match(/^(\d{4}-\d{2}-\d{2})(?:[T\s](\d{2}:\d{2}))?/);
  if (isoMatch) {
    return { dateStr: isoMatch[1], timeStr: isoMatch[2] || '11:00' };
  }
  const parsed = new Date(trimmed);
  if (Number.isNaN(parsed.getTime())) return null;
  const hasTime = /\d{1,2}:\d{2}/.test(trimmed);
  return {
    dateStr: toDateInputValue(parsed),
    timeStr: hasTime ? toTimeInputValue(parsed) : '11:00',
  };
}

function formatScheduledLabel(dateStr: string, timeStr: string): string {
  const [y, m, d] = dateStr.split('-').map(Number);
  const [hh, mm] = timeStr.split(':').map(Number);
  if (!y || !m || !d || Number.isNaN(hh) || Number.isNaN(mm)) {
    return `${dateStr} ${timeStr}`;
  }
  const dt = new Date(y, m - 1, d, hh, mm);
  const datePart = dt.toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
  const timePart = dt.toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' });
  return `${datePart}, ${timePart}`;
}

export function MaintenanceTab({ room, isAuthenticatedGuest, onNavigate }: GuestTabProps) {
  const { state, currentHotelSlug, submitGuestRequest, notify } = useDemo();
  const [submitError, setSubmitError] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const fileInputId = useId();

  // 1. Category & Subcategory selection
  const [selectedCatId, setSelectedCatId] = useState<string | null>(null);
  const [selectedSubcategory, setSelectedSubcategory] = useState<string | null>(null);

  // 2. Issue Description (min 5, max 500)
  const [description, setDescription] = useState('');
  const [descTouched, setDescTouched] = useState(false);

  // 3. Priority Level (Minor, Urgent)
  const [priority, setPriority] = useState<'normal' | 'urgent'>('normal');

  // 4. Real Photo Attachments (up to 3 files)
  const [photos, setPhotos] = useState<string[]>([]);
  const [photoError, setPhotoError] = useState<string | null>(null);
  const [previewPhotoIndex, setPreviewPhotoIndex] = useState<number | null>(null);

  // 5. Preferred Visit Time (bounded by current timestamp & guest checkout)
  const [visitType, setVisitType] = useState<'asap' | 'scheduled'>('asap');
  const [timePickerOpen, setTimePickerOpen] = useState(false);
  const [scheduledDateStr, setScheduledDateStr] = useState<string>(() => toDateInputValue(new Date()));
  const [scheduledTimeStr, setScheduledTimeStr] = useState<string>(() => {
    const soon = new Date(Date.now() + 30 * 60 * 1000);
    return toTimeInputValue(soon);
  });
  const [draftDateStr, setDraftDateStr] = useState<string>(() => toDateInputValue(new Date()));
  const [draftTimeStr, setDraftTimeStr] = useState<string>(() => {
    const soon = new Date(Date.now() + 30 * 60 * 1000);
    return toTimeInputValue(soon);
  });
  const [timePickerError, setTimePickerError] = useState<string | null>(null);
  const [checkoutRaw, setCheckoutRaw] = useState<string | null>(null);

  // 6. Room Access Permission (deliberate choice, not assumed by default)
  const [roomAccess, setRoomAccess] = useState<'yes' | 'no' | null>(null);
  const [roomAccessTouched, setRoomAccessTouched] = useState(false);

  // 7. Submission status & Confirmation
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [confirmedRef, setConfirmedRef] = useState<string | null>(null);

  const selectedCategory = MAINTENANCE_CATEGORIES.find((c) => c.id === selectedCatId);

  useEffect(() => {
    if (isAuthenticatedGuest) {
      let active = true;
      fetchGuestSession()
        .then((res) => {
          if (active && res.status === 'active' && res.session.checkOutDate) {
            setCheckoutRaw(res.session.checkOutDate);
          }
        })
        .catch(() => {
          // fallback handled below
        });
      return () => {
        active = false;
      };
    }
    const matchingStay = (state.frontDesk?.stays ?? []).find(
      (st) => st.room === room && st.status === 'in_house',
    );
    const fallback = matchingStay?.departureDate || matchingStay?.departure || null;
    if (fallback) setCheckoutRaw(fallback);
  }, [isAuthenticatedGuest, room, state.frontDesk?.stays]);

  const nowDate = new Date();
  const todayStr = toDateInputValue(nowDate);
  const nowTimeStr = toTimeInputValue(nowDate);
  const checkoutBound = parseCheckoutBound(checkoutRaw);
  const maxDateStr =
    checkoutBound && checkoutBound.dateStr >= todayStr ? checkoutBound.dateStr : undefined;
  const draftMinTime = draftDateStr === todayStr ? nowTimeStr : undefined;
  const draftMaxTime =
    checkoutBound && draftDateStr === checkoutBound.dateStr ? checkoutBound.timeStr : undefined;

  function openTimePicker() {
    const initialDate =
      visitType === 'scheduled' && scheduledDateStr >= todayStr ? scheduledDateStr : todayStr;
    const clampedDate = maxDateStr && initialDate > maxDateStr ? maxDateStr : initialDate;
    let initialTime =
      visitType === 'scheduled'
        ? scheduledTimeStr
        : toTimeInputValue(new Date(Date.now() + 30 * 60 * 1000));
    if (clampedDate === todayStr && initialTime < nowTimeStr) {
      initialTime = nowTimeStr;
    }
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
        setTimePickerError(`Please pick a time before checkout (${formatScheduledLabel(checkoutBound.dateStr, checkoutBound.timeStr)}).`);
        return;
      }
    }
    setScheduledDateStr(draftDateStr);
    setScheduledTimeStr(draftTimeStr);
    setVisitType('scheduled');
    setTimePickerError(null);
    setTimePickerOpen(false);
  }

  // Handle ESC key to close photo preview / time picker modal
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        if (previewPhotoIndex !== null) setPreviewPhotoIndex(null);
        if (timePickerOpen) setTimePickerOpen(false);
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [previewPhotoIndex, timePickerOpen]);

  // Validations
  const isDescValid = description.trim().length >= 5 && description.length <= 500;
  const isRoomAccessChosen = roomAccess !== null;
  const canSubmit = Boolean(selectedCategory) && isDescValid && isRoomAccessChosen && !isSubmitting;

  // Handle Photo File Upload / Capture
  function handlePhotoUpload(e: React.ChangeEvent<HTMLInputElement>) {
    setPhotoError(null);
    const files = e.target.files;
    if (!files || files.length === 0) return;

    if (photos.length + files.length > 3) {
      setPhotoError('You can attach a maximum of 3 photos.');
      return;
    }

    const readers: Promise<string>[] = [];

    for (let i = 0; i < files.length; i++) {
      const file = files[i];

      // Validate file type
      if (!file.type.startsWith('image/')) {
        setPhotoError('Only image files (PNG, JPG, HEIC, WebP) are allowed.');
        return;
      }

      // Validate file size (max 10MB for GridFS)
      if (file.size > 10 * 1024 * 1024) {
        setPhotoError('File size exceeds 10MB limit.');
        return;
      }

      readers.push(uploadImageWithDataUrlFallback(file, 'maintenance'));
    }

    Promise.all(readers)
      .then((newPhotos) => {
        setPhotos((prev) => [...prev, ...newPhotos].slice(0, 3));
      })
      .catch(() => {
        setPhotoError('Error reading selected image files. Please try again.');
      });

    // Reset file input value so same file can be re-selected if desired
    if (fileInputRef.current) fileInputRef.current.value = '';
  }

  function handleRemovePhoto(index: number) {
    setPhotos((prev) => prev.filter((_, i) => i !== index));
    if (previewPhotoIndex === index) {
      setPreviewPhotoIndex(null);
    } else if (previewPhotoIndex !== null && previewPhotoIndex > index) {
      setPreviewPhotoIndex(previewPhotoIndex - 1);
    }
    setPhotoError(null);
  }

  // Visit time display string
  const visitTimeDisplay =
    visitType === 'asap'
      ? 'As soon as possible'
      : formatScheduledLabel(scheduledDateStr, scheduledTimeStr);

  // Room access display string
  const roomAccessDisplay =
    roomAccess === 'yes'
      ? 'Yes, authorized team may enter with master key if guest is away'
      : roomAccess === 'no'
        ? 'No, staff must contact guest before entering room'
        : 'Not specified';

  // Submit Handler
  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setSubmitError(null);
    if (!canSubmit || !selectedCategory) {
      setDescTouched(true);
      setRoomAccessTouched(true);
      return;
    }

    setIsSubmitting(true);

    const fullTitle =
      selectedCategory.id === 'mc6'
        ? `Others · ${description.trim().slice(0, 35)}`
        : selectedSubcategory
          ? `${selectedCategory.name} · ${selectedSubcategory}`
          : `${selectedCategory.name} issue`;

    const descriptionSections: string[] = [
      `Issue: ${description.trim()}`,
      `Preferred Visit Time: ${visitTimeDisplay}`,
      `Room Access Permission: ${roomAccessDisplay}`,
      photos.length > 0 ? `Attached Evidence: ${photos.length} photo(s) attached` : '',
    ].filter(Boolean);

    // Store GridFS image URL (or offload base64 on backend if present)
    const firstPhoto = photos[0];
    const safePhotoUrl = firstPhoto || undefined;

    const payload = {
      roomNumber: room,
      category: selectedCategory.name,
      subcategory: selectedSubcategory || undefined,
      title: fullTitle,
      description: descriptionSections.join('\n\n'),
      priority,
      photoUrl: safePhotoUrl,
    };

    let result = await createGuestMaintenanceIssue(payload);
    if (!result.issue && result.status === 401 && currentHotelSlug) {
      const staffFallback = await createHotelMaintenanceIssue(currentHotelSlug, payload);
      if (staffFallback.issue) {
        result = staffFallback;
      }
    }

    if (!result.issue) {
      const msg = result.error || 'Unable to submit maintenance issue to the database. Please ensure you are logged in to your active room stay.';
      setSubmitError(msg);
      notify(`Failed to submit maintenance issue: ${msg}`);
      setIsSubmitting(false);
      return;
    }

    const ref = submitGuestRequest({
      room,
      title: fullTitle,
      meta: `Maintenance · Room ${room} · ${priority.toUpperCase()}`,
      category: 'maintenance',
      description: descriptionSections.join('\n\n'),
      priority,
      photoAttached: photos.length > 0,
      photoUrl: safePhotoUrl,
      tone: priority === 'urgent' ? 'warning' : 'info',
    });

    setConfirmedRef(result.issue.issueRef || ref);
    setIsSubmitting(false);

    // Reset form
    setSelectedCatId(null);
    setSelectedSubcategory(null);
    setDescription('');
    setDescTouched(false);
    setPriority('normal');
    setPhotos([]);
    setVisitType('asap');
    setRoomAccess(null);
    setRoomAccessTouched(false);
  }

  return (
    <div className="space-y-6 sm:space-y-8 pb-28 max-w-7xl mx-auto w-full">
      {/* SUCCESS CONFIRMATION BANNER */}
      {confirmedRef && (
        <div className="guest-card p-4 border-cyan-400/50 bg-cyan-400/10 flex flex-col sm:flex-row sm:items-center justify-between gap-3 shadow-lg animate-in fade-in duration-300">
          <div className="flex items-start gap-3">
            <span className="grid h-9 w-9 place-items-center rounded-xl bg-cyan-400/20 text-cyan-300 shrink-0 mt-0.5">
              <CheckCircle2 className="h-5 w-5" />
            </span>
            <div className="space-y-0.5">
              <p className="text-xs font-bold text-white flex items-center gap-1.5">
                <span>Maintenance Ticket Confirmed</span>
                <span className="font-mono text-cyan-300 font-black">[{confirmedRef}]</span>
              </p>
              <p className="text-[11px] text-cyan-200">
                Dispatched to our Engineering team for Room {room}. Track live progress under Requests.
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 self-end sm:self-center">
            <button
              type="button"
              onClick={() => onNavigate('activity')}
              className="px-3 py-1.5 rounded-xl bg-cyan-400 text-ink-950 text-xs font-bold hover:bg-cyan-300 shadow-sm transition-colors"
            >
              View Ticket
            </button>
            <button
              type="button"
              onClick={() => setConfirmedRef(null)}
              className="p-1.5 text-mist-400 hover:text-white"
              title="Dismiss"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>
      )}

      {/* 1. COMPACT STATUS INDICATOR */}

      <form onSubmit={handleSubmit} className="space-y-6 sm:space-y-7">
        {submitError && (
          <div className="rounded-xl border border-rose-500/40 bg-rose-500/10 p-3.5 text-xs text-rose-200 flex items-start gap-2.5">
            <AlertCircle className="h-4 w-4 text-rose-400 shrink-0 mt-0.5" />
            <div>
              <p className="font-bold text-rose-300">Could not save maintenance request</p>
              <p className="mt-0.5">{submitError}</p>
            </div>
          </div>
        )}
        {/* 2. MINIMAL TEXT-ONLY CATEGORY BOXES */}
        <div className="space-y-2.5">
          <GuestSectionHeader title="1. What needs attention?" />

          <div className="grid grid-cols-3 sm:grid-cols-6 gap-2 sm:gap-2.5">
            {MAINTENANCE_CATEGORIES.map((c) => {
              const isSelected = selectedCatId === c.id;

              return (
                <button
                  key={c.id}
                  type="button"
                  aria-pressed={isSelected}
                  onClick={() => {
                    setSelectedCatId(c.id);
                    setSelectedSubcategory(null);
                  }}
                  className={`px-3 py-2.5 rounded-xl border text-center text-xs sm:text-sm font-bold transition-all cursor-pointer truncate ${isSelected
                      ? 'border-cyan-400 bg-cyan-400/15 text-white ring-2 ring-cyan-400/30 shadow-[0_0_12px_rgba(34,211,238,0.18)]'
                      : 'border-white/10 bg-ink-900/80 text-mist-300 hover:text-white hover:border-white/20 hover:bg-white/[0.04]'
                    }`}
                >
                  {c.name}
                </button>
              );
            })}
          </div>
        </div>

        {/* 3. VISUAL SUBCATEGORY SELECTION (Hidden for 'Other') */}
        {selectedCategory && selectedCategory.subcategories.length > 0 && (
          <div className="space-y-2.5 p-4 rounded-2xl bg-cyan-400/[0.05] border border-cyan-400/20 animate-in fade-in duration-200">
            <div className="flex items-center justify-between">
              <label className="text-xs font-bold text-white flex items-center gap-2">
                <span className="grid h-5 w-5 place-items-center rounded bg-cyan-400/20 text-cyan-300">
                  <selectedCategory.icon className="h-3 w-3" />
                </span>
                <span>Common {selectedCategory.name} Issues:</span>
              </label>
              <span className="text-[10px] text-cyan-300">Tap to select or specify below</span>
            </div>

            <div className="flex flex-wrap gap-2">
              {selectedCategory.subcategories.map((sub) => {
                const SubIcon = sub.icon;
                const isSelected = selectedSubcategory === sub.label;
                return (
                  <button
                    key={sub.id}
                    type="button"
                    onClick={() => {
                      const next = isSelected ? null : sub.label;
                      setSelectedSubcategory(next);
                      if (next && (!description.trim() || description === selectedSubcategory)) {
                        setDescription(next);
                      }
                    }}
                    className={`flex items-center gap-2 px-3 sm:px-3.5 py-2 sm:py-2.5 rounded-xl text-xs sm:text-sm font-semibold transition-all ${isSelected
                        ? 'bg-cyan-400 text-ink-950 font-bold shadow-md ring-1 ring-cyan-300 scale-[1.02]'
                        : 'bg-white/5 text-mist-300 hover:text-white hover:bg-white/10 border border-white/10'
                      }`}
                  >
                    <SubIcon className={`h-3.5 w-3.5 sm:h-4 sm:w-4 ${isSelected ? 'text-ink-950' : 'text-cyan-300'}`} />
                    <span>{sub.label}</span>
                  </button>
                );
              })}
            </div>
          </div>
        )}

        {/* 4. ISSUE DESCRIPTION */}
        <div className="space-y-1.5 sm:space-y-2">
          <div className="flex items-center justify-between">
            <GuestSectionHeader title="2. Describe the issue" />
            <span
              className={`text-[11px] sm:text-xs font-mono font-semibold ${description.length > 500
                  ? 'text-rose-400'
                  : isDescValid
                    ? 'text-emerald-400'
                    : 'text-mist-400'
                }`}
            >
              {description.length} / 500
            </span>
          </div>

          <textarea
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            onBlur={() => setDescTouched(true)}
            rows={3}
            maxLength={500}
            placeholder="Briefly describe what needs attention..."
            className={`guest-field w-full px-3.5 sm:px-4 py-2.5 sm:py-3 text-xs sm:text-sm text-white rounded-xl bg-ink-950/80 border placeholder-mist-500 focus:outline-none transition-colors ${descTouched && !isDescValid
                ? 'border-rose-500 focus:border-rose-400'
                : 'border-white/10 focus:border-cyan-400/50'
              }`}
          />

          {descTouched && !isDescValid && (
            <p className="text-rose-400 flex items-center gap-1 text-[11px] font-medium">
              <AlertCircle className="h-3.5 w-3.5 shrink-0" />
              <span>
                {description.trim().length === 0
                  ? 'Please provide a brief description of the issue.'
                  : `Minimum 5 characters (${description.trim().length}/5).`}
              </span>
            </p>
          )}
        </div>

        {/* 5. PRIORITY SELECTION (Minor & Urgent only) */}
        <div className="space-y-2">
          <GuestSectionHeader title="3. Priority" />

          <div className="grid grid-cols-2 gap-2.5">
            <button
              type="button"
              aria-pressed={priority === 'normal'}
              onClick={() => setPriority('normal')}
              className={`py-2.5 px-3 rounded-xl border text-center text-xs sm:text-sm font-bold transition-all cursor-pointer ${priority === 'normal'
                  ? 'border-cyan-400 bg-cyan-400/15 text-white ring-2 ring-cyan-400/30 shadow-md'
                  : 'border-white/10 bg-ink-900/80 text-mist-300 hover:text-white hover:border-white/20'
                }`}
            >
              Minor
            </button>

            <button
              type="button"
              aria-pressed={priority === 'urgent'}
              onClick={() => setPriority('urgent')}
              className={`py-2.5 px-3 rounded-xl border text-center text-xs sm:text-sm font-bold transition-all cursor-pointer ${priority === 'urgent'
                  ? 'border-cyan-400 bg-cyan-400/15 text-amber-300 ring-2 ring-cyan-400/30 shadow-md'
                  : 'border-white/10 bg-ink-900/80 text-mist-300 hover:text-white hover:border-white/20'
                }`}
            >
              Urgent
            </button>
          </div>
        </div>

        {/* 6. COMPACT PHOTO ATTACHMENT BAR */}
        <div className="space-y-2">
          <GuestSectionHeader title="4. Photo attachment" />

          <input
            id={fileInputId}
            ref={fileInputRef}
            type="file"
            accept="image/*"
            multiple
            capture="environment"
            onChange={handlePhotoUpload}
            className="hidden"
          />

          <div className="space-y-2">
            <div className="flex items-center gap-2 flex-wrap">
              {photos.length < 3 && (
                <label
                  htmlFor={fileInputId}
                  className="inline-flex items-center gap-2 rounded-xl border border-dashed border-cyan-400/40 bg-cyan-400/[0.06] hover:bg-cyan-400/[0.12] px-3.5 py-2 text-xs font-semibold text-cyan-300 cursor-pointer transition-colors"
                >
                  <Camera className="h-4 w-4 shrink-0" />
                  <span>{photos.length === 0 ? 'Attach photo' : 'Add photo'}</span>
                  <span className="font-mono text-[10px] text-mist-400">{photos.length}/3</span>
                </label>
              )}

              {photos.map((src, idx) => (
                <div
                  key={idx}
                  onClick={() => setPreviewPhotoIndex(idx)}
                  className="relative h-12 w-12 rounded-xl overflow-hidden border border-white/20 bg-ink-950 cursor-pointer shrink-0 group"
                  title="Preview photo"
                >
                  <img
                    src={src}
                    alt={`Attached ${idx + 1}`}
                    className="h-full w-full object-cover"
                  />
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      handleRemovePhoto(idx);
                    }}
                    className="absolute -top-1 -right-1 grid h-4.5 w-4.5 place-items-center rounded-full bg-ink-950/90 border border-white/20 text-white hover:bg-rose-500 transition-colors"
                    title="Remove photo"
                  >
                    <X className="h-2.5 w-2.5" />
                  </button>
                </div>
              ))}
            </div>

            {photoError && (
              <p className="text-xs text-rose-400 flex items-center gap-1">
                <AlertCircle className="h-3.5 w-3.5 shrink-0" />
                <span>{photoError}</span>
              </p>
            )}
          </div>
        </div>

        {/* 7. PREFERRED MAINTENANCE VISIT TIME (Checkout-Bounded Popover) */}
        <div className="space-y-2">
          <GuestSectionHeader title="5. Preferred visit time" />

          <div className="grid grid-cols-2 gap-2.5">
            <button
              type="button"
              onClick={() => setVisitType('asap')}
              className={`p-3 rounded-xl border text-center transition-all cursor-pointer ${visitType === 'asap'
                  ? 'border-cyan-400 bg-cyan-400/15 text-white font-bold ring-2 ring-cyan-400/30'
                  : 'border-white/10 bg-ink-900/80 text-mist-300 hover:text-white hover:border-white/20'
                }`}
            >
              <p className="text-xs sm:text-sm font-bold">As soon as possible</p>
            </button>

            <button
              type="button"
              onClick={openTimePicker}
              className={`p-3 rounded-xl border text-center transition-all cursor-pointer ${visitType === 'scheduled'
                  ? 'border-cyan-400 bg-cyan-400/15 text-white font-bold ring-2 ring-cyan-400/30'
                  : 'border-white/10 bg-ink-900/80 text-mist-300 hover:text-white hover:border-white/20'
                }`}
            >
              <p className="text-xs sm:text-sm font-bold truncate">
                {visitType === 'scheduled'
                  ? formatScheduledLabel(scheduledDateStr, scheduledTimeStr)
                  : 'Choose a time'}
              </p>
            </button>
          </div>
        </div>

        {/* 8. ROOM ACCESS PERMISSION */}
        <div className="space-y-2.5 sm:space-y-3">
          <div className="flex items-center justify-between">
            <GuestSectionHeader
              title="6. Can our maintenance team enter your room if you are away?"
              hint="Please select your suite entry preference"
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 sm:gap-3.5">
            <button
              type="button"
              aria-pressed={roomAccess === 'yes'}
              onClick={() => {
                setRoomAccess('yes');
                setRoomAccessTouched(true);
              }}
              className={`p-3.5 sm:p-4 md:p-4.5 rounded-2xl border text-left flex items-start justify-between gap-3 transition-all ${roomAccess === 'yes'
                  ? 'border-emerald-400 bg-emerald-400/15 text-white ring-2 ring-emerald-400/30 shadow-md'
                  : 'border-white/10 bg-ink-900/80 text-mist-300 hover:text-white hover:border-white/20'
                }`}
            >
              <div className="space-y-0.5">
                <p className="text-xs sm:text-sm font-bold text-white flex items-center gap-1.5">
                  <KeyRound className="h-3.5 w-3.5 sm:h-4 sm:w-4 text-emerald-400" />
                  <span>Yes, I give permission</span>
                </p>
                <p className="text-[11px] sm:text-xs text-mist-400 leading-snug">
                  Authorized engineering staff may enter with master key if you are away.
                </p>
              </div>
              <div
                className={`h-4 w-4 sm:h-5 sm:w-5 rounded-full border grid place-items-center shrink-0 mt-0.5 ${roomAccess === 'yes'
                    ? 'border-emerald-400 bg-emerald-400 text-ink-950'
                    : 'border-white/20'
                  }`}
              >
                {roomAccess === 'yes' && <Check className="h-3 w-3 sm:h-3.5 sm:w-3.5 stroke-[3]" />}
              </div>
            </button>

            <button
              type="button"
              aria-pressed={roomAccess === 'no'}
              onClick={() => {
                setRoomAccess('no');
                setRoomAccessTouched(true);
              }}
              className={`p-3.5 sm:p-4 md:p-4.5 rounded-2xl border text-left flex items-start justify-between gap-3 transition-all ${roomAccess === 'no'
                  ? 'border-amber-400 bg-amber-400/15 text-white ring-2 ring-amber-400/30 shadow-md'
                  : 'border-white/10 bg-ink-900/80 text-mist-300 hover:text-white hover:border-white/20'
                }`}
            >
              <div className="space-y-0.5">
                <p className="text-xs sm:text-sm font-bold text-white flex items-center gap-1.5">
                  <PhoneCall className="h-3.5 w-3.5 sm:h-4 sm:w-4 text-amber-400" />
                  <span>No, please contact me first</span>
                </p>
                <p className="text-[11px] sm:text-xs text-mist-400 leading-snug">
                  Staff must contact your suite phone or mobile before entering.
                </p>
              </div>
              <div
                className={`h-4 w-4 sm:h-5 sm:w-5 rounded-full border grid place-items-center shrink-0 mt-0.5 ${roomAccess === 'no'
                    ? 'border-amber-400 bg-amber-400 text-ink-950'
                    : 'border-white/20'
                  }`}
              >
                {roomAccess === 'no' && <Check className="h-3 w-3 sm:h-3.5 sm:w-3.5 stroke-[3]" />}
              </div>
            </button>
          </div>

          {roomAccessTouched && roomAccess === null && (
            <p className="text-xs text-rose-400 flex items-center gap-1">
              <AlertCircle className="h-3.5 w-3.5" />
              <span>Please select whether staff has permission to enter if you are away.</span>
            </p>
          )}
        </div>

        {/* 10. SUBMIT MAINTENANCE REQUEST BUTTON */}
        <div className="space-y-2">
          <button
            type="submit"
            disabled={!canSubmit}
            className="w-full py-3.5 sm:py-4 rounded-2xl bg-cyan-400 text-ink-950 font-black text-sm sm:text-base hover:bg-cyan-300 active:scale-[0.99] transition-all shadow-xl disabled:opacity-40 disabled:cursor-not-allowed flex items-center justify-center gap-2 cursor-pointer"
          >
            {isSubmitting ? (
              <span className="flex items-center gap-2">
                <span className="h-4 w-4 border-2 border-ink-950 border-t-transparent rounded-full animate-spin" />
                <span>Logging Ticket...</span>
              </span>
            ) : (
              <>
                <Wrench className="h-4 w-4" />
                <span>Submit Maintenance</span>
              </>
            )}
          </button>
        </div>
      </form>

      {/* CHECKOUT-BOUNDED DATE & TIME POPUP */}
      {timePickerOpen && (
        <div
          className="fixed inset-0 z-50 bg-black/75 backdrop-blur-md flex items-center justify-center p-4 animate-in fade-in duration-150"
          onClick={() => setTimePickerOpen(false)}
          role="dialog"
          aria-modal="true"
          aria-label="Choose preferred visit date and time"
        >
          <div
            className="w-full max-w-sm rounded-3xl border border-white/15 bg-ink-900 p-5 shadow-2xl space-y-4"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between pb-2 border-b border-white/10">
              <div className="flex items-center gap-2">
                <Clock className="h-4 w-4 text-cyan-400" />
                <span className="text-sm font-bold text-white">Choose Visit Time</span>
              </div>
              <button
                type="button"
                onClick={() => setTimePickerOpen(false)}
                className="p-1 rounded-lg text-mist-400 hover:text-white hover:bg-white/10 cursor-pointer"
                aria-label="Close"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="space-y-3">
              <div>
                <label className="block text-[11px] font-bold uppercase tracking-wider text-mist-400 mb-1">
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
                  className="guest-field w-full rounded-xl border border-white/10 bg-ink-950/80 px-3 py-2 text-sm text-white focus:border-cyan-400/50 focus:outline-none"
                />
              </div>

              <div>
                <label className="block text-[11px] font-bold uppercase tracking-wider text-mist-400 mb-1">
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
                  className="guest-field w-full rounded-xl border border-white/10 bg-ink-950/80 px-3 py-2 text-sm text-white focus:border-cyan-400/50 focus:outline-none"
                />
              </div>

              {checkoutBound && (
                <p className="text-[11px] text-mist-400">
                  Available until checkout ({formatScheduledLabel(checkoutBound.dateStr, checkoutBound.timeStr)}).
                </p>
              )}

              {timePickerError && (
                <p className="text-xs text-rose-400 flex items-center gap-1">
                  <AlertCircle className="h-3.5 w-3.5 shrink-0" />
                  <span>{timePickerError}</span>
                </p>
              )}
            </div>

            <div className="flex items-center justify-end gap-2 pt-2 border-t border-white/10">
              <button
                type="button"
                onClick={() => setTimePickerOpen(false)}
                className="px-3.5 py-2 rounded-xl border border-white/10 text-xs font-semibold text-mist-300 hover:text-white cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={confirmScheduledTime}
                className="px-4 py-2 rounded-xl bg-cyan-400 hover:bg-cyan-300 text-ink-950 text-xs font-black cursor-pointer"
              >
                Confirm Time
              </button>
            </div>
          </div>
        </div>
      )}

      {/* PHOTO PREVIEW LIGHTBOX MODAL */}
      {previewPhotoIndex !== null && photos[previewPhotoIndex] && (
        <div
          className="fixed inset-0 z-50 bg-black/80 backdrop-blur-md flex items-center justify-center p-4 animate-in fade-in duration-200"
          onClick={() => setPreviewPhotoIndex(null)}
          role="dialog"
          aria-modal="true"
          aria-label="Attached Photo Preview"
        >
          <div
            className="relative max-w-lg w-full bg-ink-900 border border-white/15 rounded-3xl p-4 sm:p-5 shadow-2xl space-y-4"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between pb-3 border-b border-white/10">
              <div className="flex items-center gap-2">
                <Camera className="h-4 w-4 text-cyan-400" />
                <span className="text-xs font-bold text-white">
                  Photo Preview ({previewPhotoIndex + 1} of {photos.length})
                </span>
              </div>
              <button
                type="button"
                onClick={() => setPreviewPhotoIndex(null)}
                className="p-1 rounded-lg text-mist-400 hover:text-white hover:bg-white/10 transition-colors"
                title="Close"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="relative rounded-2xl overflow-hidden bg-black max-h-[60vh] flex items-center justify-center">
              <img
                src={photos[previewPhotoIndex]}
                alt={`Attached issue photo ${previewPhotoIndex + 1}`}
                className="max-h-[60vh] w-auto max-w-full object-contain"
              />
            </div>

            <div className="flex items-center justify-between pt-1">
              <button
                type="button"
                onClick={() => handleRemovePhoto(previewPhotoIndex)}
                className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-rose-500/15 text-rose-300 hover:bg-rose-500/25 border border-rose-500/30 text-xs font-bold transition-colors"
              >
                <Trash2 className="h-3.5 w-3.5" />
                <span>Remove Photo</span>
              </button>

              <button
                type="button"
                onClick={() => setPreviewPhotoIndex(null)}
                className="px-4 py-1.5 rounded-xl bg-cyan-400 text-ink-950 text-xs font-bold hover:bg-cyan-300 transition-colors"
              >
                Done
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
