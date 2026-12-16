import { apiFetch, parseApiJson } from './authApi.ts';
import type { GuestReminder, GuestReminderPriority } from '../types/demo.ts';

export interface CreateGuestReminderPayload {
  room?: string;
  guestName?: string;
  title: string;
  text?: string;
  notes?: string;
  specialInstructions?: string;
  dueDateTime?: string;
  dueDate?: string;
  dueTime?: string;
  priority?: GuestReminderPriority;
  category?: string;
  assignedTo?: string;
  leadMinutes?: number | null;
  requestedAtMs?: number;
  alertAtMs?: number;
  caseRef?: string;
}

export interface UpdateGuestReminderPayload {
  title?: string;
  text?: string;
  room?: string;
  guestName?: string;
  assignedTo?: string;
  dueTime?: string;
  dueDate?: string;
  dueDateTime?: string;
  priority?: GuestReminderPriority;
  status?: 'pending' | 'completed' | 'dismissed';
  leadMinutes?: number | null;
  requestedAtMs?: number;
  alertAtMs?: number;
  specialInstructions?: string;
  alarmState?: 'unscheduled' | 'scheduled' | 'ringing' | 'snoozed' | 'acknowledged' | 'completed';
  alarmFiredAtMs?: number;
  snoozeCount?: number;
}

// ---------------------------------------------------------------------------
// Guest Portal API (authenticated via HttpOnly hotel_guest_token cookie)
// ---------------------------------------------------------------------------

export async function fetchMyGuestReminders(): Promise<GuestReminder[] | null> {
  try {
    const res = await apiFetch('/guest-reminders', { method: 'GET' });
    if (!res.ok) {
      return null;
    }
    return await parseApiJson<GuestReminder[]>(res);
  } catch {
    return null;
  }
}

export async function createMyGuestReminder(
  payload: CreateGuestReminderPayload,
): Promise<GuestReminder> {
  const res = await apiFetch('/guest-reminders', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
  return parseApiJson<GuestReminder>(res);
}

export async function updateMyGuestReminderStatus(
  id: string,
  status: 'pending' | 'completed' | 'dismissed',
): Promise<GuestReminder> {
  const res = await apiFetch(`/guest-reminders/${encodeURIComponent(id)}/status`, {
    method: 'PATCH',
    body: JSON.stringify({ status }),
  });
  return parseApiJson<GuestReminder>(res);
}

export async function deleteMyGuestReminder(id: string): Promise<void> {
  const res = await apiFetch(`/guest-reminders/${encodeURIComponent(id)}`, {
    method: 'DELETE',
  });
  if (!res.ok) {
    await parseApiJson(res);
  }
}

// ---------------------------------------------------------------------------
// Front Desk / Hotel Staff API (authenticated via HttpOnly hotel_auth_token)
// ---------------------------------------------------------------------------

export async function fetchHotelReminders(slug: string): Promise<GuestReminder[] | null> {
  try {
    const res = await apiFetch(`/hotels/${encodeURIComponent(slug)}/reminders`, {
      method: 'GET',
    });
    if (!res.ok) {
      return null;
    }
    return await parseApiJson<GuestReminder[]>(res);
  } catch {
    return null;
  }
}

export async function createHotelReminder(
  slug: string,
  payload: CreateGuestReminderPayload,
): Promise<GuestReminder> {
  const res = await apiFetch(`/hotels/${encodeURIComponent(slug)}/reminders`, {
    method: 'POST',
    body: JSON.stringify(payload),
  });
  return parseApiJson<GuestReminder>(res);
}

export async function updateHotelReminder(
  slug: string,
  id: string,
  payload: UpdateGuestReminderPayload,
): Promise<GuestReminder> {
  const res = await apiFetch(
    `/hotels/${encodeURIComponent(slug)}/reminders/${encodeURIComponent(id)}`,
    {
      method: 'PATCH',
      body: JSON.stringify(payload),
    },
  );
  return parseApiJson<GuestReminder>(res);
}

export async function updateHotelReminderStatus(
  slug: string,
  id: string,
  status: 'pending' | 'completed' | 'dismissed',
): Promise<GuestReminder> {
  const res = await apiFetch(
    `/hotels/${encodeURIComponent(slug)}/reminders/${encodeURIComponent(id)}/status`,
    {
      method: 'PATCH',
      body: JSON.stringify({ status }),
    },
  );
  return parseApiJson<GuestReminder>(res);
}

export async function deleteHotelReminder(slug: string, id: string): Promise<void> {
  const res = await apiFetch(
    `/hotels/${encodeURIComponent(slug)}/reminders/${encodeURIComponent(id)}`,
    {
      method: 'DELETE',
    },
  );
  if (!res.ok) {
    await parseApiJson(res);
  }
}
