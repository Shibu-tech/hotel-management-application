'use client';

import { useEffect, useId, useRef, useState } from 'react';
import { useAuth } from '@/lib/authContext';
import {
  actOnRoomService,
  inspectionPhotoUrl,
  listRoomService,
  submitRoomService,
  type RoomServiceAction,
  type RoomServiceRequest,
  type RoomServiceStatus,
} from '@/lib/roomServiceApi';
import {
  matchesRealtimeEvent,
  subscribeGuestFrontDeskStream,
  subscribeHotelFrontDeskStream,
} from '@/lib/frontDeskRequestsApi';

export const roomServiceStatusLabels: Record<RoomServiceStatus, string> = {
  QUEUED: 'Waiting for room service',
  ASSIGNED: 'Assigned',
  IN_PROGRESS: 'In progress',
  ESCALATED: 'Escalated to supervisor',
  UNDER_REVIEW: 'Supervisor reviewing',
  AWAITING_INSPECTION: 'Awaiting inspection',
  COMPLETED: 'Completed',
  CANCELLED: 'Cancelled',
};

const actions: Record<RoomServiceAction, { label: string; note?: string }> = {
  CLAIM: { label: 'Claim request' },
  ASSIGN: { label: 'Assign to staff' },
  START: { label: 'Start work' },
  SUBMIT_REVIEW: { label: 'Submit for review', note: 'Completion message' },
  SUBMIT_INSPECTION: { label: 'Submit for inspection' },
  COMPLETE: { label: 'Approve inspection' },
  RETURN_FOR_REWORK: { label: 'Return for rework', note: 'Rework instructions' },
  ESCALATE: { label: 'Escalate to supervisor', note: 'Reason for escalation' },
  ACKNOWLEDGE: { label: 'Acknowledge escalation' },
  REQUEUE: { label: 'Return to the queue', note: 'Instructions for the next fulfiller' },
  RESOLVE: { label: 'Resolve request', note: 'Resolution notes' },
  CANCEL: { label: 'Cancel request' },
};

export function RequestCard({
  request, submit,
}: {
  request: RoomServiceRequest;
  submit: (request: RoomServiceRequest, action: RoomServiceAction, note: string) => Promise<void>;
}) {
  const [selected, setSelected] = useState<RoomServiceAction | null>(null);
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const noteId = useId();
  const hotelSlug = useAuth().user?.hotelSlug;
  const inspectionIndex = request.history.map(event => event.status).lastIndexOf('AWAITING_INSPECTION');
  const photoCount = request.history[inspectionIndex]?.inspectionPhotoCount ?? 0;
  const blocker = request.history.filter(event => event.status === 'ESCALATED').at(-1)?.note;
  const currentAction = selected && request.availableActions.includes(selected) ? selected : null;

  async function apply(action: RoomServiceAction) {
    setBusy(true);
    setError('');
    try {
      await submit(request, action, note.trim());
      setSelected(null);
      setNote('');
    } catch (error) {
      setError(error instanceof Error ? error.message : 'Unable to update the request.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <article aria-label={request.reference} className="space-y-3 rounded-xl border border-current/15 p-4">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <h3 className="font-semibold">{request.title}</h3>
          <p className="text-xs opacity-80">{request.reference} · Room {request.roomNumber} · {request.requestedFor}{request.quantity > 1 && ` · Quantity: ${request.quantity}`} · {request.departmentName} {request.guestName && '· ' + request.guestName}</p>
          {request.assignee && <p className="text-xs opacity-80">Assigned to {request.assignee}</p>}
        </div>
        <span className="rounded-full border border-current/20 px-2 py-1 text-xs font-semibold" role="status">
          {roomServiceStatusLabels[request.status]}
        </span>
      </div>
      {hotelSlug && photoCount > 0 && <div className="space-y-2">
        <h4 className="text-sm font-semibold">Proof of work</h4>
        <div className="flex flex-wrap gap-2">
          {Array.from({ length: photoCount }, (_, index) => {
            const url = inspectionPhotoUrl(hotelSlug, request.id, inspectionIndex, index);
            return <a key={index} href={url} target="_blank" rel="noopener noreferrer" aria-label={`Open inspection photo ${index + 1} in a new tab`}
              className="grid h-24 w-32 place-items-center overflow-hidden rounded-xl border border-current/20">
              <img src={url} alt={`Inspection photo ${index + 1}`} className="h-full w-full object-contain" />
            </a>;
          })}
        </div>
      </div>}
      {blocker && <p className="break-words text-sm"><strong>Blocker</strong> {blocker}</p>}
      <details className="text-sm">
        <summary className="cursor-pointer font-medium">Request details and history</summary>
        <p className="my-2 whitespace-pre-wrap break-words opacity-85">{request.description}</p>
        <ol className="space-y-2 border-l border-current/20 pl-3">
          {request.history.map((entry, index) => (
            <li key={index} className="text-xs">
              <strong>{roomServiceStatusLabels[entry.status]}</strong>
              {entry.actor && ` · ${entry.actor}`}
              <span className="ml-1 opacity-75">· {new Date(entry.at).toLocaleString()}</span>
              {entry.note && <p className="whitespace-pre-wrap break-words">{entry.note}</p>}
            </li>
          ))}
        </ol>
      </details>
      <div className="flex flex-wrap gap-2">
        {/* Assignment requires a staff picker on the Task tab. */}
        {request.availableActions.filter(action => action !== 'ASSIGN').map((action) => (
          <button
            key={action}
            type="button"
            disabled={busy}
            onClick={() => {
              if (actions[action].note) {
                setSelected(action);
                setNote('');
                setError('');
              } else {
                void apply(action);
              }
            }}
            className="rounded-lg border border-current/25 px-3 py-1.5 text-sm font-semibold hover:bg-current/5 disabled:opacity-50"
          >
            {actions[action].label}
          </button>
        ))}
      </div>
      {currentAction && (
        <form className="space-y-2" onSubmit={(event) => {
          event.preventDefault();
          if (note.trim()) void apply(currentAction);
        }}>
          <label htmlFor={noteId} className="block text-sm font-medium">{actions[currentAction].note}</label>
          <textarea
            id={noteId}
            value={note}
            onChange={(event) => setNote(event.target.value)}
            maxLength={500}
            required
            className="w-full rounded-lg border border-current/25 bg-transparent p-2 text-sm"
          />
          <div className="flex gap-2 text-sm">
            <button type="submit" disabled={busy || !note.trim()} className="rounded-lg border border-current/25 px-3 py-1.5 disabled:opacity-50">
              Confirm
            </button>
            <button type="button" onClick={() => setSelected(null)} disabled={busy}>Back</button>
          </div>
        </form>
      )}
      {error && <p role="alert" className="text-sm text-red-500">{error}</p>}
    </article>
  );
}

export function useRoomServiceSubmission() {
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');
  const attempt = useRef<{ id: string; fingerprint: string; pending: boolean } | null>(null);

  async function send(input: Omit<Parameters<typeof submitRoomService>[0], 'requestId'>) {
    if (attempt.current?.pending) return;
    const fingerprint = JSON.stringify(input);
    if (!crypto.randomUUID) {
      setError('Open the guest portal over HTTPS or localhost to submit a request securely.');
      return;
    }
    const id = attempt.current?.fingerprint === fingerprint ? attempt.current.id : crypto.randomUUID();
    attempt.current = { id, fingerprint, pending: true };
    setSubmitting(true);
    setError('');
    try {
      const response = await submitRoomService({ ...input, requestId: id });
      attempt.current = null;
      return response;
    } catch (error) {
      attempt.current = { id, fingerprint, pending: false };
      setError(error instanceof Error ? error.message : 'Unable to send your room service request.');
    } finally {
      setSubmitting(false);
    }
  }

  return { send, submitting, error };
}

export function useRoomServiceRequests(hotelSlug?: string, enabled = true, stayRef?: string) {
  const [requests, setRequests] = useState<RoomServiceRequest[] | null>(null);
  const [error, setError] = useState('');

  useEffect(() => {
    setRequests(null);
    setError('');
    if (!enabled) return;
    const controller = new AbortController();
    let revision = 0;
    async function refresh() {
      const current = ++revision;
      try {
        const latest = await listRoomService(hotelSlug, controller.signal);
        if (controller.signal.aborted || current !== revision) return;
        setRequests((previous) => {
          const byId = new Map(previous?.map((request) => [request.id, request]));
          return latest.map((request) => {
            const cached = byId.get(request.id);
            return cached && cached.version > request.version ? cached : request;
          });
        });
        setError('');
      } catch (error) {
        if (!controller.signal.aborted && current === revision) {
          setError(error instanceof Error ? error.message : 'Room service requests are unavailable.');
        }
      }
    }
    void refresh();
    const poll = window.setInterval(() => {
      if (!document.hidden) void refresh();
    }, 10000);
    const onVisible = () => {
      if (document.visibilityState === 'visible') {
        void refresh();
      }
    };
    document.addEventListener('visibilitychange', onVisible);
    window.addEventListener('guest-folio-updated', onVisible);
    window.addEventListener('focus', onVisible);
    window.addEventListener('online', onVisible);
    const handleEvent = (ev?: { type?: string }) => {
      if (matchesRealtimeEvent(ev, ['ROOM_SERVICE_', 'CLEANING_', 'TASK_REASSIGNMENT_'])) {
        void refresh();
      }
    };
    const unsubscribe = hotelSlug
      ? subscribeHotelFrontDeskStream(hotelSlug, handleEvent)
      : subscribeGuestFrontDeskStream(handleEvent);
    return () => {
      window.clearInterval(poll);
      controller.abort();
      document.removeEventListener('visibilitychange', onVisible);
      window.removeEventListener('guest-folio-updated', onVisible);
      window.removeEventListener('focus', onVisible);
      window.removeEventListener('online', onVisible);
      unsubscribe();
    };
  }, [enabled, hotelSlug, stayRef]);

  async function submit(request: RoomServiceRequest, action: RoomServiceAction, note: string, assigneeId?: number, inspectionPhotos?: string[]) {
    const updated = await actOnRoomService(request, action, note, hotelSlug, assigneeId, inspectionPhotos);
    setRequests((previous) => previous?.map((item) =>
      item.id === updated.id && item.version <= updated.version ? updated : item) ?? [updated]);
  }

  return { requests, error, submit };
}

export function isActiveRoomService(request: RoomServiceRequest) {
  return request.status !== 'COMPLETED' && request.status !== 'CANCELLED';
}

export function RoomServiceEscalations({ requests, submit }: Pick<ReturnType<typeof useRoomServiceRequests>, 'requests' | 'submit'>) {
  if (!requests?.length) return null;
  return (
    <section aria-label="Room service escalations" className="space-y-3">
      <h2 className="font-semibold">Room service escalations</h2>
      {requests.map(request => <RequestCard key={request.id} request={request} submit={submit} />)}
    </section>
  );
}
