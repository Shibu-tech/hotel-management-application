import { isDesktopNotificationsMuted } from '@/lib/desktopNotifications';

export type AlarmToneId = string;

export const ALARM_TONES: Array<{ id: AlarmToneId; label: string }> = [
  { id: 'chime', label: 'Concierge Chime' },
  { id: 'bell', label: 'Classic Bell' },
  { id: 'urgent', label: 'Urgent Alert' },
  { id: 'gentle', label: 'Soft Pulse' },
];

/** A Front Desk-uploaded alarm sound (frontend-only, stored as a data URL in localStorage). */
export interface CustomAlarmTone {
  id: string;
  label: string;
  dataUrl: string;
}

const CUSTOM_TONES_KEY = 'fd_custom_alarm_tones_v1';
const HIDDEN_DEFAULT_TONES_KEY = 'fd_hidden_default_alarm_tones_v1';

export function loadHiddenDefaultToneIds(): string[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = window.localStorage.getItem(HIDDEN_DEFAULT_TONES_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.filter((id): id is string => typeof id === 'string') : [];
  } catch {
    return [];
  }
}

export function getVisibleDefaultTones(): Array<{ id: AlarmToneId; label: string }> {
  const hidden = new Set(loadHiddenDefaultToneIds());
  return ALARM_TONES.filter((t) => !hidden.has(t.id));
}

export function hideDefaultTone(id: string): Array<{ id: AlarmToneId; label: string }> {
  const hidden = new Set(loadHiddenDefaultToneIds());
  hidden.add(id);
  if (typeof window !== 'undefined') {
    try {
      window.localStorage.setItem(HIDDEN_DEFAULT_TONES_KEY, JSON.stringify(Array.from(hidden)));
    } catch {
      // Ignore storage errors
    }
  }
  return ALARM_TONES.filter((t) => !hidden.has(t.id));
}

export function loadCustomTones(): CustomAlarmTone[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = window.localStorage.getItem(CUSTOM_TONES_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed)
      ? parsed.filter((t): t is CustomAlarmTone => Boolean(t && t.id && t.dataUrl))
      : [];
  } catch {
    return [];
  }
}

function saveCustomTones(list: CustomAlarmTone[]): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(CUSTOM_TONES_KEY, JSON.stringify(list));
  } catch {
    // Storage full or blocked; the in-memory selection still works for this session.
  }
}

export function addCustomTone(label: string, dataUrl: string): CustomAlarmTone[] {
  const next = [...loadCustomTones(), { id: `custom-${Date.now()}`, label: label.trim() || 'Custom Sound', dataUrl }];
  saveCustomTones(next);
  return next;
}

export function deleteCustomTone(id: string): CustomAlarmTone[] {
  const next = loadCustomTones().filter((t) => t.id !== id);
  saveCustomTones(next);
  return next;
}

type NoteSpec = {
  freq: number;
  start: number;
  duration: number;
  type: OscillatorType;
  gain: number;
};

const TONE_PATTERNS: Record<AlarmToneId, NoteSpec[]> = {
  chime: [
    { freq: 659.25, start: 0, duration: 0.22, type: 'sine', gain: 0.18 },
    { freq: 830.61, start: 0.18, duration: 0.22, type: 'sine', gain: 0.18 },
    { freq: 987.77, start: 0.36, duration: 0.38, type: 'triangle', gain: 0.2 },
  ],
  bell: [
    { freq: 880, start: 0, duration: 0.18, type: 'triangle', gain: 0.22 },
    { freq: 659.25, start: 0.2, duration: 0.18, type: 'triangle', gain: 0.2 },
    { freq: 880, start: 0.4, duration: 0.35, type: 'triangle', gain: 0.22 },
  ],
  urgent: [
    { freq: 1046.5, start: 0, duration: 0.12, type: 'square', gain: 0.1 },
    { freq: 1046.5, start: 0.16, duration: 0.12, type: 'square', gain: 0.1 },
    { freq: 1318.5, start: 0.32, duration: 0.22, type: 'square', gain: 0.12 },
  ],
  gentle: [
    { freq: 587.33, start: 0, duration: 0.3, type: 'sine', gain: 0.14 },
    { freq: 880, start: 0.26, duration: 0.42, type: 'sine', gain: 0.14 },
  ],
};

let sharedAudioCtx: AudioContext | null = null;
const activeAudioElements = new Set<HTMLAudioElement>();

/**
 * Immediately stops any currently playing notification audio elements and suspends
 * the shared Web Audio context (used when muted from the system tray or in-app).
 */
export function stopActiveNotificationAudio(): void {
  for (const audio of Array.from(activeAudioElements)) {
    try {
      audio.pause();
      audio.currentTime = 0;
    } catch {
      // Ignore media pause errors
    }
    activeAudioElements.delete(audio);
  }
  try {
    if (sharedAudioCtx && sharedAudioCtx.state === 'running') {
      void sharedAudioCtx.suspend().catch(() => {});
    }
  } catch {
    // Ignore audio context suspend errors
  }
}

function trackAudioElement(audio: HTMLAudioElement): void {
  activeAudioElements.add(audio);
  const cleanup = () => {
    activeAudioElements.delete(audio);
  };
  audio.addEventListener('ended', cleanup, { once: true });
  audio.addEventListener('error', cleanup, { once: true });
}

function getAudioContext(): AudioContext | null {
  if (typeof window === 'undefined') return null;
  const AudioCtx =
    window.AudioContext ||
    (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!AudioCtx) return null;
  if (!sharedAudioCtx || sharedAudioCtx.state === 'closed') {
    sharedAudioCtx = new AudioCtx();
  }
  return sharedAudioCtx;
}

export function isAlarmAudioUnlocked(): boolean {
  return Boolean(sharedAudioCtx && sharedAudioCtx.state === 'running');
}

export function unlockAlarmAudio(): void {
  try {
    const ctx = getAudioContext();
    if (ctx && ctx.state === 'suspended') {
      void ctx.resume();
    }
  } catch {
    // Ignore autoplay restriction errors
  }
}

export function playAlarmTone(tone: AlarmToneId = 'chime'): void {
  if (!tone) return;
  if (isDesktopNotificationsMuted()) {
    stopActiveNotificationAudio();
    return;
  }
  if (tone.startsWith('custom-')) {
    const custom = loadCustomTones().find((t) => t.id === tone);
    if (custom) {
      try {
        const audio = new Audio(custom.dataUrl);
        trackAudioElement(audio);
        void audio.play();
      } catch {
        // Ignore playback errors (e.g. blocked by browser autoplay policy)
      }
      return;
    }
  }
  try {
    const ctx = getAudioContext();
    if (!ctx) return;
    if (ctx.state === 'suspended') {
      void ctx.resume();
    }

    const pattern = TONE_PATTERNS[tone] ?? TONE_PATTERNS.chime;
    const now = ctx.currentTime;

    for (const note of pattern) {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = note.type;
      osc.frequency.setValueAtTime(note.freq, now + note.start);

      gain.gain.setValueAtTime(0.0001, now + note.start);
      gain.gain.exponentialRampToValueAtTime(note.gain, now + note.start + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + note.start + note.duration);

      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now + note.start);
      osc.stop(now + note.start + note.duration + 0.02);
    }
  } catch {
    // Ignore audio errors if blocked by browser autoplay policy
  }
}

/**
 * Plays either an Admin-configured custom audio URL (MP3/WAV) or a built-in WebAudio tone.
 * Returns `true` if audio playback started in the browser/WebView, or `false` if blocked/unavailable.
 */
export async function playConfiguredNotificationSound(
  soundId: string,
  customAudioUrl?: string | null,
): Promise<boolean> {
  if (typeof window === 'undefined') return false;
  if (isDesktopNotificationsMuted()) {
    stopActiveNotificationAudio();
    return false;
  }

  if (soundId === 'custom' && customAudioUrl) {
    try {
      const audio = new Audio(customAudioUrl);
      audio.volume = 0.9;
      trackAudioElement(audio);
      await audio.play();
      if (isDesktopNotificationsMuted()) {
        stopActiveNotificationAudio();
        return false;
      }
      return true;
    } catch {
      // Fall back to default built-in chime below if custom audio playback fails
    }
  }

  if (isDesktopNotificationsMuted()) {
    stopActiveNotificationAudio();
    return false;
  }

  const effectiveId = soundId === 'custom' ? 'chime' : soundId || 'chime';
  if (effectiveId.startsWith('custom-')) {
    const custom = loadCustomTones().find((t) => t.id === effectiveId);
    if (custom) {
      try {
        const audio = new Audio(custom.dataUrl);
        trackAudioElement(audio);
        await audio.play();
        if (isDesktopNotificationsMuted()) {
          stopActiveNotificationAudio();
          return false;
        }
        return true;
      } catch {
        return false;
      }
    }
  }

  try {
    const ctx = getAudioContext();
    if (!ctx) return false;
    if (ctx.state === 'suspended') {
      await ctx.resume().catch(() => {});
    }
    if (isDesktopNotificationsMuted()) {
      stopActiveNotificationAudio();
      return false;
    }
    if (ctx.state !== 'running') {
      return false;
    }
    playAlarmTone(effectiveId);
    return true;
  } catch {
    return false;
  }
}

export function parseTimeTo24Hour(raw?: string): { hour: number; minute: number } | null {
  if (!raw) return null;
  const match = raw.match(/(\d{1,2}):(\d{2})\s*(AM|PM)?/i);
  if (!match) return null;
  let hour = parseInt(match[1], 10);
  const minute = parseInt(match[2], 10);
  const period = match[3]?.toUpperCase();
  if (period === 'PM' && hour < 12) hour += 12;
  if (period === 'AM' && hour === 12) hour = 0;
  if (isNaN(hour) || isNaN(minute) || hour < 0 || hour > 23 || minute < 0 || minute > 59) {
    return null;
  }
  return { hour, minute };
}

export function inferSmartDayForTime(rawTime: string, nowMs = Date.now()): 'Today' | 'Tomorrow' {
  const parsed = parseTimeTo24Hour(rawTime);
  if (!parsed) return 'Tomorrow';
  const now = new Date(nowMs);
  const candidate = new Date(now);
  candidate.setHours(parsed.hour, parsed.minute, 0, 0);
  return candidate.getTime() > nowMs ? 'Today' : 'Tomorrow';
}

export function computeReminderTimers(
  dueDate: string | undefined,
  rawTime: string | undefined,
  leadMinutes = 15,
  nowMs = Date.now(),
): {
  dueDate: string;
  requestedAtMs?: number;
  alertAtMs?: number;
  leadMinutes: number;
} {
  const lead = Math.max(0, leadMinutes);
  const parsed = parseTimeTo24Hour(rawTime);
  const cleanDay = dueDate?.trim() || inferSmartDayForTime(rawTime || '', nowMs);

  if (!parsed) {
    return { dueDate: cleanDay, leadMinutes: lead };
  }

  const target = new Date(nowMs);
  if (cleanDay.toLowerCase() === 'tomorrow') {
    target.setDate(target.getDate() + 1);
  }
  target.setHours(parsed.hour, parsed.minute, 0, 0);

  const requestedAtMs = target.getTime();
  const alertAtMs = requestedAtMs - lead * 60_000;
  return {
    dueDate: cleanDay,
    requestedAtMs,
    alertAtMs,
    leadMinutes: lead,
  };
}

export function formatTimeFromMs(epochMs?: number): string | null {
  if (!epochMs || !Number.isFinite(epochMs)) return null;
  const d = new Date(epochMs);
  return d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
}
