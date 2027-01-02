import { apiFetch, getApiBaseUrl, parseApiJson } from '@/lib/authApi';

export interface HotelNotificationSoundDto {
  hotelId: number;
  hotelSlug: string;
  soundId: 'chime' | 'bell' | 'urgent' | 'gentle' | 'custom' | string;
  customSoundUrl?: string | null;
  customSoundName?: string | null;
}

export const MAX_CUSTOM_SOUND_BYTES = 2 * 1024 * 1024; // 2 MB

export const BUILT_IN_NOTIFICATION_SOUNDS: Array<{
  id: 'chime' | 'bell' | 'urgent' | 'gentle';
  label: string;
  description: string;
}> = [
  {
    id: 'chime',
    label: 'Concierge Chime',
    description: 'Warm three-note hotel desk chime (Default)',
  },
  {
    id: 'bell',
    label: 'Classic Bell',
    description: 'Crisp traditional reception bell tone',
  },
  {
    id: 'urgent',
    label: 'Urgent Alert',
    description: 'High-attention tone for priority guest messages & SLAs',
  },
  {
    id: 'gentle',
    label: 'Soft Pulse',
    description: 'Calm low-intrusiveness chime for quiet lobbies',
  },
];

export function validateCustomAudioFile(file: File | null | undefined): string | null {
  if (!file) {
    return 'Please choose an MP3 or WAV audio file.';
  }
  const name = file.name.trim().toLowerCase();
  const hasValidExt = name.endsWith('.mp3') || name.endsWith('.wav');
  if (!hasValidExt) {
    return 'Unsupported format. Please upload an .mp3 or .wav file.';
  }
  const type = (file.type || '').toLowerCase().trim();
  const allowedMimeTypes = new Set([
    '',
    'audio/mpeg',
    'audio/mp3',
    'audio/x-mpeg',
    'audio/wav',
    'audio/wave',
    'audio/x-wav',
    'audio/vnd.wave',
    'application/octet-stream',
  ]);
  if (!allowedMimeTypes.has(type)) {
    return `Invalid audio MIME type (${type}). Only MP3 and WAV files are allowed.`;
  }
  if (file.size <= 0) {
    return 'The selected audio file is empty.';
  }
  if (file.size > MAX_CUSTOM_SOUND_BYTES) {
    const sizeMb = (file.size / (1024 * 1024)).toFixed(2);
    return `File is too large (${sizeMb} MB). Maximum allowed size is 2 MB.`;
  }
  return null;
}

export function resolveNotificationAudioUrl(customSoundUrl?: string | null): string | null {
  const raw = (customSoundUrl || '').trim();
  if (!raw) return null;
  if (/^https?:\/\//i.test(raw) || raw.startsWith('blob:') || raw.startsWith('data:')) {
    return raw;
  }
  const apiBase = getApiBaseUrl().replace(/\/+$/, '');
  if (raw.startsWith('/api/')) {
    if (apiBase === '/api') {
      return raw;
    }
    return `${apiBase}${raw.slice(4)}`;
  }
  return raw;
}

export async function fetchHotelNotificationSound(
  slug: string,
): Promise<HotelNotificationSoundDto> {
  const res = await apiFetch(
    `/hotels/${encodeURIComponent(slug)}/notification-sound`,
    { method: 'GET' },
  );
  return parseApiJson<HotelNotificationSoundDto>(res);
}

export async function adminFetchHotelNotificationSound(
  hotelId: number,
): Promise<HotelNotificationSoundDto> {
  const res = await apiFetch(`/admin/hotels/${hotelId}/notification-sound`, {
    method: 'GET',
  });
  return parseApiJson<HotelNotificationSoundDto>(res);
}

export async function adminSaveHotelNotificationSound(
  hotelId: number,
  soundId: string,
): Promise<HotelNotificationSoundDto> {
  const res = await apiFetch(`/admin/hotels/${hotelId}/notification-sound`, {
    method: 'PUT',
    body: JSON.stringify({ soundId }),
  });
  return parseApiJson<HotelNotificationSoundDto>(res);
}

export async function adminUploadHotelCustomSound(
  hotelId: number,
  file: File,
): Promise<HotelNotificationSoundDto> {
  const formData = new FormData();
  formData.append('file', file);
  const res = await apiFetch(`/admin/hotels/${hotelId}/notification-sound/upload`, {
    method: 'POST',
    body: formData,
  });
  return parseApiJson<HotelNotificationSoundDto>(res);
}

export async function adminResetHotelNotificationSound(
  hotelId: number,
): Promise<HotelNotificationSoundDto> {
  const res = await apiFetch(`/admin/hotels/${hotelId}/notification-sound/reset`, {
    method: 'POST',
  });
  return parseApiJson<HotelNotificationSoundDto>(res);
}
