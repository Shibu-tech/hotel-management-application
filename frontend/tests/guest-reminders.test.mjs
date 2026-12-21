import { describe, it, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  fetchMyGuestReminders,
  createMyGuestReminder,
  updateMyGuestReminderStatus,
  deleteMyGuestReminder,
  fetchHotelReminders,
  createHotelReminder,
  updateHotelReminder,
  updateHotelReminderStatus,
  deleteHotelReminder,
} from '../src/lib/guestRemindersApi.ts';
import { computeReminderTimers, inferSmartDayForTime } from '../src/lib/alarmTone.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const FRONTEND_SRC = path.resolve(__dirname, '../src');

describe('Guest Reminders API & Guest Portal -> Front Desk Wiring', () => {
  const origFetch = globalThis.fetch;
  const origDocument = globalThis.document;

  beforeEach(() => {
    globalThis.document = { cookie: 'XSRF-TOKEN=xsrf-rem-123' };
  });

  afterEach(() => {
    globalThis.fetch = origFetch;
    globalThis.document = origDocument;
  });

  it('guestRemindersApi.ts sends guest reminder requests with credentials and X-XSRF-TOKEN', async () => {
    const calls = [];
    globalThis.fetch = async (url, init) => {
      calls.push({ url, init });
      if (init.method === 'DELETE') {
        return new Response(null, { status: 204 });
      }
      if (init.method === 'GET') {
        return new Response(JSON.stringify([{ id: '1', room: '402', title: 'Wake-up Call' }]), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        });
      }
      return new Response(JSON.stringify({ id: '1', room: '402', title: 'Wake-up Call', status: 'pending' }), {
        status: init.method === 'POST' ? 201 : 200,
        headers: { 'Content-Type': 'application/json' },
      });
    };

    const list = await fetchMyGuestReminders();
    assert.equal(list.length, 1);
    assert.equal(list[0].room, '402');

    const created = await createMyGuestReminder({ title: 'Wake-up Call', dueDateTime: 'Tomorrow, 07:00 AM' });
    assert.equal(created.id, '1');

    await updateMyGuestReminderStatus('1', 'completed');
    await deleteMyGuestReminder('1');

    assert.equal(calls.length, 4);
    assert.match(calls[0].url, /\/api\/guest-reminders$/);
    assert.equal(calls[0].init.credentials, 'include');

    assert.match(calls[1].url, /\/api\/guest-reminders$/);
    assert.equal(calls[1].init.method, 'POST');
    assert.equal(calls[1].init.headers.get('X-XSRF-TOKEN'), 'xsrf-rem-123');

    assert.match(calls[2].url, /\/api\/guest-reminders\/1\/status$/);
    assert.equal(calls[2].init.method, 'PATCH');
    assert.equal(calls[2].init.headers.get('X-XSRF-TOKEN'), 'xsrf-rem-123');

    assert.match(calls[3].url, /\/api\/guest-reminders\/1$/);
    assert.equal(calls[3].init.method, 'DELETE');
    assert.equal(calls[3].init.headers.get('X-XSRF-TOKEN'), 'xsrf-rem-123');
  });

  it('guestRemindersApi.ts calls hotel-scoped Front Desk reminder endpoints with CSRF & credentials', async () => {
    const calls = [];
    globalThis.fetch = async (url, init) => {
      calls.push({ url, init });
      if (init.method === 'DELETE') {
        return new Response(null, { status: 204 });
      }
      if (init.method === 'GET') {
        return new Response(JSON.stringify([{ id: '10', room: '402', title: 'Airport Taxi' }]), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        });
      }
      return new Response(JSON.stringify({ id: '10', room: '402', title: 'Airport Taxi', status: 'completed' }), {
        status: init.method === 'POST' ? 201 : 200,
        headers: { 'Content-Type': 'application/json' },
      });
    };

    const list = await fetchHotelReminders('grand-adp');
    assert.equal(list.length, 1);

    await createHotelReminder('grand-adp', { room: '402', guestName: 'Anya', title: 'Airport Taxi' });
    await updateHotelReminder('grand-adp', '10', { dueTime: '08:30' });
    await updateHotelReminderStatus('grand-adp', '10', 'completed');
    await deleteHotelReminder('grand-adp', '10');

    assert.equal(calls.length, 5);
    assert.match(calls[0].url, /\/api\/hotels\/grand-adp\/reminders$/);
    assert.match(calls[1].url, /\/api\/hotels\/grand-adp\/reminders$/);
    assert.match(calls[2].url, /\/api\/hotels\/grand-adp\/reminders\/10$/);
    assert.match(calls[3].url, /\/api\/hotels\/grand-adp\/reminders\/10\/status$/);
    assert.match(calls[4].url, /\/api\/hotels\/grand-adp\/reminders\/10$/);
    for (const c of calls.slice(1)) {
      assert.equal(c.init.credentials, 'include');
      assert.equal(c.init.headers.get('X-XSRF-TOKEN'), 'xsrf-rem-123');
    }
  });

  it('GuestPortalPreview and FrontDeskConsole sync reminders from backend', () => {
    const guestPreviewSrc = fs.readFileSync(
      path.join(FRONTEND_SRC, 'components/shared/GuestPortalPreview.tsx'),
      'utf8',
    );
    const frontDeskSrc = fs.readFileSync(
      path.join(FRONTEND_SRC, 'components/frontdesk/FrontDeskConsole.tsx'),
      'utf8',
    );
    const panelSrc = fs.readFileSync(
      path.join(FRONTEND_SRC, 'components/frontdesk/GuestRemindersPanel.tsx'),
      'utf8',
    );

    assert.match(guestPreviewSrc, /syncGuestReminders\(['"]guest['"]\)/);
    assert.match(frontDeskSrc, /syncGuestReminders\(['"]staff['"]/);
    assert.match(panelSrc, /remindersBackendConnected/);
  });

  it('GuestAlarmTimePicker remains scrollable and the guest reminder form bounds local date/time inputs', () => {
    const pickerSrc = fs.readFileSync(
      path.join(FRONTEND_SRC, 'components/guest/GuestAlarmTimePicker.tsx'),
      'utf8',
    );
    const subtabSrc = fs.readFileSync(
      path.join(FRONTEND_SRC, 'components/guest/RemindersSubtab.tsx'),
      'utf8',
    );

    assert.match(pickerSrc, /onScroll=\{handleHourScroll\}/);
    assert.match(pickerSrc, /onScroll=\{handleMinuteScroll\}/);
    assert.match(pickerSrc, /createPortal\(modalNode,\s*document\.body\)/);
    assert.match(subtabSrc, /type="date"[\s\S]*?min=\{minDate\}[\s\S]*?max=\{maxDate\}/);
    assert.match(subtabSrc, /type="time"[\s\S]*?min=\{minTime\}[\s\S]*?max=\{maxTime\}/);
    assert.match(subtabSrc, /function openNewReminder\(\)[\s\S]*?setDueDate\(toDateInputValue\(initial\)\)[\s\S]*?setDueTime\(toTimeInputValue\(initial\)\)/);
  });

  it('Front Desk Set Time modal preserves edits, configures alarm tones, and removes Test Alarm', () => {
    const panelSrc = fs.readFileSync(
      path.join(FRONTEND_SRC, 'components/frontdesk/GuestRemindersPanel.tsx'),
      'utf8',
    );
    const modalSrc = fs.readFileSync(
      path.join(FRONTEND_SRC, 'components/frontdesk/MaterialTimePickerModal.tsx'),
      'utf8',
    );
    const toneSrc = fs.readFileSync(
      path.join(FRONTEND_SRC, 'lib/alarmTone.ts'),
      'utf8',
    );

    assert.doesNotMatch(panelSrc, /Test Alarm/);
    assert.match(panelSrc, /ALARM_TONES/);
    assert.match(panelSrc, /playAlarmTone/);
    assert.match(panelSrc, /modalInitialData/);
    assert.match(modalSrc, /wasOpenRef/);
    assert.match(modalSrc, /parseInt\(hourText,\s*10\)/);
    assert.match(modalSrc, /parseInt\(minuteText,\s*10\)/);
    assert.match(toneSrc, /AudioContext/);
  });

  it('Manual Front Desk alarm timer fires exact alertAtMs and renders global portal popup across all Front Desk pages', () => {
    const fixedNow = new Date(2026, 11, 14, 12, 0, 0, 0).getTime(); // 12:00 PM local
    assert.equal(inferSmartDayForTime('12:30 PM', fixedNow), 'Today');
    assert.equal(inferSmartDayForTime('07:00 AM', fixedNow), 'Tomorrow');

    // Manual alarm set by Front Desk at 12:30 PM fires at 12:30 PM (0 lead offset)
    const manualTimers = computeReminderTimers('Today', '12:30', 0, fixedNow);
    assert.equal(manualTimers.leadMinutes, 0);
    assert.equal(manualTimers.alertAtMs, manualTimers.requestedAtMs);
    assert.equal(new Date(manualTimers.alertAtMs).getHours(), 12);
    assert.equal(new Date(manualTimers.alertAtMs).getMinutes(), 30);

    const subtabSrc = fs.readFileSync(
      path.join(FRONTEND_SRC, 'components/guest/RemindersSubtab.tsx'),
      'utf8',
    );
    const homeSrc = fs.readFileSync(
      path.join(FRONTEND_SRC, 'components/guest/HomeDashboard.tsx'),
      'utf8',
    );
    const storeSrc = fs.readFileSync(path.join(FRONTEND_SRC, 'lib/store.tsx'), 'utf8');
    const panelSrc = fs.readFileSync(
      path.join(FRONTEND_SRC, 'components/frontdesk/GuestRemindersPanel.tsx'),
      'utf8',
    );
    const consoleSrc = fs.readFileSync(
      path.join(FRONTEND_SRC, 'components/frontdesk/FrontDeskConsole.tsx'),
      'utf8',
    );

    // Guest portal submissions do not automatically schedule an alarm timer
    assert.match(subtabSrc, /alarm:\s*\{\s*state:\s*'unscheduled'\s*\}/);
    assert.match(homeSrc, /alarm:\s*\{\s*state:\s*'unscheduled'\s*\}/);
    assert.doesNotMatch(subtabSrc, /alertAtMs:\s*timers\.alertAtMs/);
    assert.doesNotMatch(homeSrc, /alertAtMs:\s*timers\.alertAtMs/);
    assert.doesNotMatch(storeSrc, /leadMinutes:\s*input\.leadMinutes\s*\?\?\s*15/);

    // Front Desk schedules exact manual alarm (0 offset) and displays clean combined portal popup everywhere
    assert.match(panelSrc, /computeReminderTimers\(alarmDay,\s*newTime,\s*0\)/);
    assert.doesNotMatch(panelSrc, /let alertAtMs = rem\.alertAtMs;\s*if \(alertAtMs == null/);
    assert.match(consoleSrc, /playAlarmTone\(alarmTone\)/);
    assert.match(consoleSrc, /role="dialog"/);
    assert.match(consoleSrc, /Rooms Reminder Alert/);
    assert.match(consoleSrc, /dueIds\.push\(rem\.id\)/);
    assert.match(consoleSrc, /createPortal\(/);
    assert.match(consoleSrc, /rem\.alarm\?\.state === 'unscheduled'/);
    assert.match(consoleSrc, /nowMs >= alertAtMs/);

    // Completed reminders stay persisted and are grouped in a deletable History tab
    assert.match(storeSrc, /updateHotelReminderStatus\(currentHotelSlugRef\.current,\s*id,\s*nextStatus\)/);
    assert.match(storeSrc, /guestReminders:\s*fetched/);
    assert.match(panelSrc, /export type ReminderTab = 'all' \| 'upcoming' \| 'overdue' \| 'history'/);
    assert.match(panelSrc, /activeTab === 'history'[\s\S]*?rem\.status === 'completed'/);
    assert.match(panelSrc, /setPendingDeleteReminder\(rem\)/);
    assert.match(panelSrc, /bg-black\/50[\s\S]*?backdrop-blur-sm/);
    assert.match(panelSrc, /deleteGuestReminder\(pendingDeleteReminder\.id\)/);
    assert.match(storeSrc, /deleteHotelReminder\(currentHotelSlugRef\.current,\s*id\)/);

    // Guest reminder notifications carry hotel-scoped VIP metadata and refresh the live unread stream
    const serviceSrc = fs.readFileSync(path.resolve(__dirname, '../../backend/src/main/java/com/hotel/backend/service/GuestReminderService.java'), 'utf8');
    const notifPanelSrc = fs.readFileSync(path.join(FRONTEND_SRC, 'components/frontdesk/NotificationsPanel.tsx'), 'utf8');
    assert.match(serviceSrc, /notificationService\.createNotification\([\s\S]*?vipGuest \? "GUEST_REMINDER_VIP"/);
    assert.match(serviceSrc, /publishHotelEventAfterCommit\(hotel\.getId\(\), "NOTIFICATIONS_UPDATED"/);
    assert.match(notifPanelSrc, /sortNotifications\(list\)/);
    assert.match(notifPanelSrc, /GUEST_REMINDER_VIP/);
  });
});
