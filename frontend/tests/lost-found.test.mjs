import { describe, it, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  fetchMyGuestLostFound,
  claimMyGuestFoundItem,
  createMyGuestLostReport,
  fetchHotelLostFound,
  createHotelFoundItem,
  updateHotelFoundItemStatus,
  deleteHotelFoundItem,
  releaseHotelLostFoundClaim,
  updateHotelGuestLostReport,
} from '../src/lib/lostFoundApi.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const FRONTEND_SRC = path.resolve(__dirname, '../src');

describe('Lost & Found Backend API & Guest Portal <-> Front Desk Wiring', () => {
  const origFetch = globalThis.fetch;
  const origDocument = globalThis.document;

  beforeEach(() => {
    globalThis.document = { cookie: 'XSRF-TOKEN=xsrf-lf-456' };
  });

  afterEach(() => {
    globalThis.fetch = origFetch;
    globalThis.document = origDocument;
  });

  it('lostFoundApi.ts calls Guest Portal endpoints with credentials and X-XSRF-TOKEN', async () => {
    const calls = [];
    globalThis.fetch = async (url, init) => {
      calls.push({ url, init });
      if (init.method === 'GET') {
        return new Response(
          JSON.stringify({
            foundItems: [{ id: '1', name: 'Black Umbrella', sensitive: false }],
            claims: [],
            lostReports: [],
            restrictedCount: 2,
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } },
        );
      }
      return new Response(JSON.stringify({ id: '9', status: 'Reported', room: '402' }), {
        status: 201,
        headers: { 'Content-Type': 'application/json' },
      });
    };

    const overview = await fetchMyGuestLostFound();
    assert.equal(overview.foundItems.length, 1);
    assert.equal(overview.restrictedCount, 2);

    await claimMyGuestFoundItem('1', 'Has red tag');
    await createMyGuestLostReport({
      itemName: 'AirPods',
      description: 'Left in lobby',
      lastLocation: 'Lobby',
    });

    assert.equal(calls.length, 3);
    assert.match(calls[0].url, /\/api\/guest-lost-found$/);
    assert.equal(calls[0].init.credentials, 'include');

    assert.match(calls[1].url, /\/api\/guest-lost-found\/items\/1\/claim$/);
    assert.equal(calls[1].init.method, 'POST');
    assert.equal(calls[1].init.headers.get('X-XSRF-TOKEN'), 'xsrf-lf-456');

    assert.match(calls[2].url, /\/api\/guest-lost-found\/reports$/);
    assert.equal(calls[2].init.method, 'POST');
    assert.equal(calls[2].init.headers.get('X-XSRF-TOKEN'), 'xsrf-lf-456');
  });

  it('lostFoundApi.ts calls hotel-scoped Front Desk Lost & Found endpoints with CSRF & credentials', async () => {
    const calls = [];
    globalThis.fetch = async (url, init) => {
      calls.push({ url, init });
      if (init.method === 'DELETE') {
        return new Response(null, { status: 204 });
      }
      if (init.method === 'GET') {
        return new Response(
          JSON.stringify({ foundItems: [], claims: [], lostReports: [], restrictedCount: 0 }),
          { status: 200, headers: { 'Content-Type': 'application/json' } },
        );
      }
      return new Response(JSON.stringify({ id: '5', status: 'released' }), {
        status: init.method === 'POST' && !url.includes('/release') ? 201 : 200,
        headers: { 'Content-Type': 'application/json' },
      });
    };

    await fetchHotelLostFound('grand-adp');
    await createHotelFoundItem('grand-adp', {
      name: 'Room Key Wallet',
      foundLocation: 'Poolside',
      sensitive: false,
    });
    await updateHotelFoundItemStatus('grand-adp', '5', 'Archived');
    await releaseHotelLostFoundClaim('grand-adp', '12');
    await updateHotelGuestLostReport('grand-adp', '8', {
      status: 'Item Found',
      staffNotes: 'Held at reception',
    });
    await deleteHotelFoundItem('grand-adp', '5');

    assert.equal(calls.length, 6);
    assert.match(calls[0].url, /\/api\/hotels\/grand-adp\/lost-found$/);
    assert.match(calls[1].url, /\/api\/hotels\/grand-adp\/lost-found\/items$/);
    assert.match(calls[2].url, /\/api\/hotels\/grand-adp\/lost-found\/items\/5\/status$/);
    assert.match(calls[3].url, /\/api\/hotels\/grand-adp\/lost-found\/claims\/12\/release$/);
    assert.match(calls[4].url, /\/api\/hotels\/grand-adp\/lost-found\/reports\/8$/);
    assert.match(calls[5].url, /\/api\/hotels\/grand-adp\/lost-found\/items\/5$/);

    for (const c of calls.slice(1)) {
      assert.equal(c.init.credentials, 'include');
      assert.equal(c.init.headers.get('X-XSRF-TOKEN'), 'xsrf-lf-456');
    }
  });

  it('GuestPortalPreview, FrontDeskConsole, FrontDeskLostFoundPanel, and LostFoundSection are wired to Lost & Found sync', () => {
    const guestPreviewSrc = fs.readFileSync(
      path.join(FRONTEND_SRC, 'components/shared/GuestPortalPreview.tsx'),
      'utf8',
    );
    const consoleSrc = fs.readFileSync(
      path.join(FRONTEND_SRC, 'components/frontdesk/FrontDeskConsole.tsx'),
      'utf8',
    );
    const panelSrc = fs.readFileSync(
      path.join(FRONTEND_SRC, 'components/frontdesk/FrontDeskLostFoundPanel.tsx'),
      'utf8',
    );
    const sectionSrc = fs.readFileSync(
      path.join(FRONTEND_SRC, 'components/guest/LostFoundSection.tsx'),
      'utf8',
    );
    const storeSrc = fs.readFileSync(path.join(FRONTEND_SRC, 'lib/store.tsx'), 'utf8');

    assert.match(guestPreviewSrc, /syncLostFound\(['"]guest['"]\)/);
    assert.match(consoleSrc, /syncLostFound\(['"]staff['"]/);
    assert.match(panelSrc, /lostFoundBackendConnected/);
    assert.match(panelSrc, /Missing Reports/);
    assert.match(panelSrc, /'Searching'/);
    assert.match(panelSrc, /'Item Found'/);
    assert.match(panelSrc, /'Not Found'/);
    assert.match(panelSrc, /updateGuestLostReportStatus/);
    assert.match(panelSrc, /isResolved \? \(\s*<span/);
    assert.match(panelSrc, /setIsPublishModalOpen\(true\)/);
    assert.doesNotMatch(panelSrc, /Publish Item \(New Lost Item to be Added\)/);
    assert.doesNotMatch(panelSrc, /Items Stored at Front Desk/);
    assert.doesNotMatch(panelSrc, /Turned-In Property Inventory/);
    assert.doesNotMatch(panelSrc, /Sensitive Vault/);
    assert.doesNotMatch(panelSrc, />\s*Electronics\s*</);
    assert.doesNotMatch(panelSrc, />\s*Valuables\s*</);
    assert.match(panelSrc, /label:\s*'Active'/);
    assert.match(panelSrc, /label:\s*'Completed'/);
    assert.match(panelSrc, /<option value="Unclaimed">Unclaimed<\/option>/);
    assert.match(panelSrc, /<option value="Claimed">Claimed<\/option>/);
    assert.match(panelSrc, /getEffectiveItemStatus/);
    assert.match(panelSrc, /Found:\s*\{item\.foundLocation\}/);
    assert.match(panelSrc, /Needs action/);
    assert.match(panelSrc, /label:\s*'Done'/);
    assert.match(panelSrc, /handleApproveClaim/);
    assert.match(sectionSrc, /lostFoundBackendConnected/);
    assert.match(sectionSrc, /Claim Approved/);
    assert.match(sectionSrc, /Status Timeline/);
    assert.match(sectionSrc, /buildReportTimelineSteps/);
    assert.match(sectionSrc, /label: 'Reported'/);
    assert.match(sectionSrc, /label: 'Searching'/);
    assert.match(sectionSrc, /label: 'Item Found'/);
    assert.match(sectionSrc, /label: 'Not Found'/);
    assert.match(sectionSrc, /Front Desk Update/);
    assert.match(sectionSrc, /report\.lastLocation/);
    assert.match(sectionSrc, /report\.timeLost/);
    assert.match(sectionSrc, /report\.photoUrl/);
    assert.doesNotMatch(sectionSrc, /Lodge a formal lost property ticket/);
    assert.doesNotMatch(sectionSrc, /Your submitted lost item reports and Front Desk updates/);
    assert.match(storeSrc, /createHotelFoundItem/);
    assert.match(storeSrc, /claimMyGuestFoundItem/);
    assert.match(storeSrc, /createMyGuestLostReport/);
  });
});
