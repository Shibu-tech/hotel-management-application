'use client';

import { useEffect, useId, useRef, useState } from 'react';
import { useAuth } from '@/lib/authContext';
import {
  actOnRoomService,
  listRoomService,
  submitRoomService,
  type RoomServiceAction,
  type RoomServiceRequest,
  type RoomServiceStatus,
} from '@/lib/roomServiceApi';

export const roomServiceStatusLabels: Record<RoomServiceStatus, string> = {
  QUEUED: 'Waiting for room service',
  ASSIGNED: 'Assigned',
  IN_PROGRESS: 'In progress',
  ESCALATED: 'Escalated to supervisor',
  UNDER_REVIEW: 'Supervisor reviewing',
  COMPLETED: 'Completed',
  CANCELLED: 'Cancelled',
};

const actions: Record<RoomServiceAction, { label: string; note?: string }> = {
  CLAIM: { label: 'Claim request' },
  ASSIGN: { label: 'Assign to staff' },
  START: { label: 'Start work' },
  COMPLETE: { label: 'Complete request' },
  ESCALATE: { label: 'Escalate to supervisor', note: 'Reason for escalation' },
  ACKNOWLEDGE: { label: 'Acknowledge escalation' },
  REQUEUE: { label: 'Return to the queue', note: 'Instructions for the next fulfiller' },
  RESOLVE: { label: 'Resolve request', note: 'Resolution notes' },
  CANCEL: { label: 'Cancel request' },
};

function RequestCard({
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
          <p className="text-xs opacity-80">{request.reference} · Room {request.roomNumber} · {request.requestedFor}</p>
          {request.assignee && <p className="text-xs opacity-80">Assigned to {request.assignee}</p>}
        </div>
        <span className="rounded-full border border-current/20 px-2 py-1 text-xs font-semibold" role="status">
          {roomServiceStatusLabels[request.status]}
        </span>
      </div>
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
        {request.availableActions.map((action) => (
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
    let timer: number | undefined;
    async function refresh() {
      try {
        const latest = await listRoomService(hotelSlug, controller.signal);
        if (controller.signal.aborted) return;
        setRequests((previous) => {
          const byId = new Map(previous?.map((request) => [request.id, request]));
          return latest.map((request) => {
            const cached = byId.get(request.id);
            return cached && cached.version > request.version ? cached : request;
          });
        });
        setError('');
      } catch (error) {
        if (!controller.signal.aborted) {
          setError(error instanceof Error ? error.message : 'Room service requests are unavailable.');
        }
      } finally {
        if (!controller.signal.aborted) timer = window.setTimeout(refresh, 3000);
      }
    }
    void refresh();
    return () => {
      controller.abort();
      window.clearTimeout(timer);
    };
  }, [enabled, hotelSlug, stayRef]);

  async function submit(request: RoomServiceRequest, action: RoomServiceAction, note: string) {
    const updated = await actOnRoomService(request, action, note, hotelSlug);
    setRequests((previous) => previous?.map((item) =>
      item.id === updated.id && item.version <= updated.version ? updated : item) ?? [updated]);
  }

  return { requests, error, submit };
}

export function isActiveRoomService(request: RoomServiceRequest) {
  return request.status !== 'COMPLETED' && request.status !== 'CANCELLED';
}

export function StaffRoomServiceRequests({ escalationsOnly = false }: { escalationsOnly?: boolean }) {
  const { user } = useAuth();
  const hotelSlug = user?.hotelSlug ?? undefined;
  const workflow = useRoomServiceRequests(hotelSlug, Boolean(hotelSlug));
  return hotelSlug ? <RoomServiceRequestList workflow={workflow} escalationsOnly={escalationsOnly} /> : null;
}

export function RoomServiceRequestList({
  workflow, escalationsOnly = false, activeOnly = false,
}: {
  workflow: ReturnType<typeof useRoomServiceRequests>;
  escalationsOnly?: boolean;
  activeOnly?: boolean;
}) {
  const { requests, error, submit } = workflow;
  const headingId = useId();
  const visible = requests?.filter((request) =>
    (!escalationsOnly || request.history.some((entry) => entry.status === 'ESCALATED'))
    && (!activeOnly || isActiveRoomService(request)));

  return (
    <section aria-labelledby={headingId} className="space-y-3 rounded-2xl border border-current/15 p-4">
      <h2 id={headingId} className="text-base font-semibold">
        {escalationsOnly ? 'Room service escalations' : 'Room service requests'}
      </h2>
      {error && <p role="alert" className="text-sm">{error}</p>}
      {!visible && !error && <p className="text-sm opacity-80">Loading requests…</p>}
      {visible?.length === 0 && <p className="text-sm opacity-80">No requests to show.</p>}
      {visible?.map((request) => <RequestCard key={request.id} request={request} submit={submit} />)}
    </section>
  );
}
