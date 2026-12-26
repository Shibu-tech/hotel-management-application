import { describe, it, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  buildSlaCsv,
  fetchHotelSla,
  formatSlaDuration,
  formatSlaPercent,
  recomputeLiveSlaItem,
  recomputeSlaMetrics,
  updateHotelSlaTargets,
} from '../src/lib/slaApi.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const FRONTEND_SRC = path.resolve(__dirname, '../src');

function makeItem(id, received, ack, delivered) {
  const base = '2026-12-23T';
  return {
    id,
    sourceType: 'ROOM_SERVICE',
    reference: `RS-${id}`,
    roomNumber: '204',
    title: 'Fresh towels',
    category: 'Housekeeping',
    departmentKey: 'housekeeping',
    departmentName: 'Housekeeping',
    assigneeId: ack ? 1 : null,
    assigneeName: ack ? 'Staff A' : null,
    workflowStatus: delivered ? 'COMPLETED' : ack ? 'IN_PROGRESS' : 'QUEUED',
    escalated: false,
    onHold: false,
    delivered: Boolean(delivered),
    receivedAt: `${base}${received}:00Z`,
    acknowledgedAt: ack ? `${base}${ack}:00Z` : null,
    deliveredAt: delivered ? `${base}${delivered}:00Z` : null,
    responseDueAt: `${base}${received}:00Z`,
    fulfilmentDueAt: `${base}${received}:00Z`,
    responseTargetSeconds: 120,
    fulfilmentTargetSeconds: 600,
    responseElapsedSeconds: ack ? (Date.parse(`${base}${ack}:00Z`) - Date.parse(`${base}${received}:00Z`)) / 1000 : 0,
    responsePending: !ack,
    responseStatus: ack
      ? (Date.parse(`${base}${ack}:00Z`) - Date.parse(`${base}${received}:00Z`)) / 1000 <= 120
        ? 'MET'
        : 'MISSED'
      : 'PENDING',
    fulfilmentElapsedSeconds: delivered
      ? (Date.parse(`${base}${delivered}:00Z`) - Date.parse(`${base}${received}:00Z`)) / 1000
      : 0,
    fulfilmentStatus: delivered
      ? (Date.parse(`${base}${delivered}:00Z`) - Date.parse(`${base}${received}:00Z`)) / 1000 <= 600
        ? 'MET'
        : 'MISSED'
      : 'PENDING',
    overrunSeconds:
      delivered &&
      (Date.parse(`${base}${delivered}:00Z`) - Date.parse(`${base}${received}:00Z`)) / 1000 > 600
        ? (Date.parse(`${base}${delivered}:00Z`) - Date.parse(`${base}${received}:00Z`)) / 1000 - 600
        : null,
    timeBalanceSeconds: 0,
    breached:
      (ack
        ? (Date.parse(`${base}${ack}:00Z`) - Date.parse(`${base}${received}:00Z`)) / 1000 > 120
        : false) ||
      (delivered
        ? (Date.parse(`${base}${delivered}:00Z`) - Date.parse(`${base}${received}:00Z`)) / 1000 > 600
        : false),
    operationalStatus: 'ON_TRACK',
  };
}

describe('SLA Monitor API, Worked-Example Calculations & GM/Fulfiller Wiring', () => {
  const origFetch = globalThis.fetch;
  const origDocument = globalThis.document;

  beforeEach(() => {
    globalThis.document = { cookie: 'XSRF-TOKEN=xsrf-sla-123' };
  });

  afterEach(() => {
    globalThis.fetch = origFetch;
    globalThis.document = origDocument;
  });

  it('recomputes all 5 metrics matching the PDF worked example at 10:20 and 10:21', () => {
    const raw = [
      makeItem('A', '10:00', '10:01', '10:13'),
      makeItem('B', '10:02', '10:05', '10:10'),
      makeItem('C', '10:04', '10:06', '10:14'),
      makeItem('D', '10:06', null, null),
      makeItem('E', '10:14', '10:15', null),
      makeItem('F', '10:19', null, null),
    ];

    const at1020 = raw.map((i) => recomputeLiveSlaItem(i, Date.parse('2026-12-23T10:20:00Z')));
    const m = recomputeSlaMetrics(at1020, 95);

    assert.equal(formatSlaPercent(m.responseSlaPercent), '60%');
    assert.equal(formatSlaPercent(m.fulfilmentSlaPercent), '50%');
    assert.equal(formatSlaDuration(m.avgResponseSeconds), '1m 45s');
    assert.equal(formatSlaDuration(m.avgFulfilmentSeconds), '10m 20s');
    assert.equal(formatSlaDuration(m.avgOverrunSeconds), '3m 30s');
    assert.equal(m.breachCount, 3); // A, B, D (D counted once!)

    // Move clock forward 1 minute to 10:21 -> D is 5 min overdue, avg overrun rises to 4 min
    const at1021 = raw.map((i) => recomputeLiveSlaItem(i, Date.parse('2026-12-23T10:21:00Z')));
    const m2 = recomputeSlaMetrics(at1021, 95);
    assert.equal(formatSlaDuration(m2.avgOverrunSeconds), '4m');

    // Formatting null values renders a dash
    assert.equal(formatSlaPercent(null), '—');
    assert.equal(formatSlaDuration(null), '—');

    // PDF larger sample display checks
    assert.equal(formatSlaPercent((129 / 164) * 100), '78.7%');
    assert.equal(formatSlaPercent((119 / 136) * 100), '87.5%');
    assert.equal(formatSlaDuration(129), '2m 9s');
    assert.equal(formatSlaDuration((1924 * 60) / 130), '14m 48s');
    assert.equal(formatSlaDuration((118 * 60) / 17), '6m 56s');
  });

  it('calls hotel-scoped SLA endpoints with credentials and X-XSRF-TOKEN', async () => {
    const calls = [];
    globalThis.fetch = async (url, init) => {
      calls.push({ url, init });
      return new Response(JSON.stringify(init.method === 'PUT' ? [] : { requests: [], targets: [], teams: [] }), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      });
    };

    await fetchHotelSla('palm-court', { range: 'today', department: 'housekeeping', scope: 'mine' });
    await updateHotelSlaTargets('palm-court', [
      { departmentKey: 'housekeeping', responseTargetSeconds: 120, fulfilmentTargetSeconds: 600, goalPercent: 95 },
    ]);

    assert.equal(calls.length, 2);
    assert.match(calls[0].url, /\/api\/hotels\/palm-court\/sla\?range=today&department=housekeeping&scope=mine$/);
    assert.equal(calls[0].init.credentials, 'include');
    assert.match(calls[1].url, /\/api\/hotels\/palm-court\/sla\/targets$/);
    assert.equal(calls[1].init.method, 'PUT');
    assert.equal(calls[1].init.headers.get('X-XSRF-TOKEN'), 'xsrf-sla-123');
  });

  it('exports escaped CSV rows and wires SlaMonitorView into both GM and Fulfiller consoles', () => {
    const csv = buildSlaCsv([
      recomputeLiveSlaItem(makeItem('A', '10:00', '10:01', '10:13'), Date.parse('2026-12-23T10:20:00Z')),
    ]);
    assert.match(csv, /"Reference","Room","Request"/);
    assert.match(csv, /"RS-A","204","Fresh towels"/);

    const execSrc = fs.readFileSync(path.join(FRONTEND_SRC, 'components/executive/ExecutiveConsole.tsx'), 'utf8');
    const fulfSrc = fs.readFileSync(path.join(FRONTEND_SRC, 'components/staff/fulfiller/FulfillerApp.tsx'), 'utf8');
    const viewSrc = fs.readFileSync(path.join(FRONTEND_SRC, 'components/shared/SlaMonitorView.tsx'), 'utf8');

    assert.match(execSrc, /SlaMonitorView/);
    assert.match(execSrc, /mode="gm"/);
    assert.match(execSrc, /id: 'sla-monitor'/);
    assert.match(fulfSrc, /SlaMonitorView/);
    assert.match(fulfSrc, /mode="fulfiller"/);
    assert.match(fulfSrc, /setActiveTab\('sla'\)/);
    assert.match(viewSrc, /Response SLA/);
    assert.match(viewSrc, /Fulfilment SLA/);
    assert.match(viewSrc, /Avg\. response/);
    assert.match(viewSrc, /Avg\. fulfilment/);
    assert.match(viewSrc, /Avg\. overrun/);
    assert.match(viewSrc, /Automatic routing does not count as a response/);
  });
});
