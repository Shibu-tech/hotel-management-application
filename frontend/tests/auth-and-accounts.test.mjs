import { describe, it, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { edgeGesture } from '../src/components/executive/gmGesture.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const FRONTEND_SRC = path.resolve(__dirname, '../src');

// Mirror of core authApi.ts runtime behavior & direct source contract verification
// plus live fetch/cookie/CSRF unit tests against authApi.ts & hotelEmployeesApi.ts

describe('1. Quick Access Feature Flag & Live Rollout Kill-Switch', () => {
  const origNodeEnv = process.env.NODE_ENV;
  const origFlag = process.env.NEXT_PUBLIC_DEV_QUICK_ACCESS;

  afterEach(() => {
    process.env.NODE_ENV = origNodeEnv;
    if (origFlag === undefined) {
      delete process.env.NEXT_PUBLIC_DEV_QUICK_ACCESS;
    } else {
      process.env.NEXT_PUBLIC_DEV_QUICK_ACCESS = origFlag;
    }
  });

  function evaluateDevQuickAccessFlag(flagValue) {
    return flagValue !== 'false';
  }

  it('is disabled when NEXT_PUBLIC_DEV_QUICK_ACCESS=false (live hotel rollout switch)', () => {
    assert.equal(evaluateDevQuickAccessFlag('false'), false);
  });

  it('is enabled by default for local & staging/demo testing unless disabled via NEXT_PUBLIC_DEV_QUICK_ACCESS=false', () => {
    assert.equal(evaluateDevQuickAccessFlag('true'), true);
    assert.equal(evaluateDevQuickAccessFlag(undefined), true);
  });

  it('authApi.ts checks NEXT_PUBLIC_DEV_QUICK_ACCESS kill-switch and never stores tokens in localStorage', () => {
    const authApiSrc = fs.readFileSync(path.join(FRONTEND_SRC, 'lib/authApi.ts'), 'utf8');
    assert.match(authApiSrc, /return process\.env\.NEXT_PUBLIC_DEV_QUICK_ACCESS !== ['"]false['"];/);
    assert.match(authApiSrc, /credentials:\s*['"]include['"]/);
    assert.match(authApiSrc, /X-XSRF-TOKEN/);
    assert.doesNotMatch(authApiSrc, /localStorage\.(getItem|setItem|removeItem|clear)/);
    assert.doesNotMatch(authApiSrc, /sessionStorage\.(getItem|setItem|removeItem|clear)/);
  });

  it('authContext.tsx persists devQuickAccessEntries in localStorage for dev testing across page refreshes', () => {
    const authCtxSrc = fs.readFileSync(path.join(FRONTEND_SRC, 'lib/authContext.tsx'), 'utf8');
    assert.match(authCtxSrc, /hotel_dev_quick_access_accounts_v1/);
    assert.match(authCtxSrc, /localStorage\.getItem/);
    assert.match(authCtxSrc, /localStorage\.setItem/);
    assert.match(authCtxSrc, /devQuickAccessEntries:\s*devEnabled\s*\?\s*devEntries\s*:\s*\[\]/);
  });
});

describe('2. Login Page Security, Autofill & No Offline Auth Bypass', () => {
  const loginSrc = fs.readFileSync(
    path.join(FRONTEND_SRC, 'components/login/PortalLoginView.tsx'),
    'utf8',
  );

  it('removes offline auth bypass, substring role inference, and localStorage token storage, and strips baseline entries when NEXT_PUBLIC_DEV_QUICK_ACCESS=false', () => {
    assert.doesNotMatch(loginSrc, /handleOfflineFallback/);
    assert.doesNotMatch(loginSrc, /localStorage\.setItem\(['"]authToken/);
    assert.doesNotMatch(loginSrc, /cleanEmail\.includes\(['"]admin['"]\)/);
    assert.match(loginSrc, /process\.env\.NEXT_PUBLIC_DEV_QUICK_ACCESS === 'false'\s*\n?\s*\?\s*\[\]/);
    assert.match(loginSrc, /'mb-6 text-center'/);
    assert.match(loginSrc, /\{devQuickAccessEnabled && \(\s*\n?\s*<div className="flex flex-col/);
  });

  it('DEV QUICK ACCESS autofills email & password ONLY and never auto-submits', () => {
    assert.match(loginSrc, /devQuickAccessEnabled\s*&&\s*\(/);
    assert.match(loginSrc, /Quick Access \(Dev\)/);
    const autofillMatch = loginSrc.match(/const handleQuickFill[\s\S]*?\n  \};/);
    assert.ok(autofillMatch, 'handleQuickFill handler must exist');
    assert.match(autofillMatch[0], /setEmail\(item\.email\)/);
    assert.match(autofillMatch[0], /setPassword\(hasPass \? item\.pass : ''\)/);
    assert.doesNotMatch(autofillMatch[0], /login\(/);
    assert.doesNotMatch(autofillMatch[0], /router\.push/);
  });

  it('redirects strictly using backend-supplied redirectUrl with router.replace and fails closed when backend is unreachable', () => {
    assert.match(loginSrc, /authUser\.redirectUrl/);
    assert.match(loginSrc, /router\.replace\(targetUrl\)/);
    assert.doesNotMatch(loginSrc, /router\.push\(targetUrl\)/);
    assert.match(loginSrc, /Authentication server is unreachable/);
  });
});

describe('3. Backend Login, Role Redirect & GM Employee API Integration (Mocked Fetch)', () => {
  const origFetch = globalThis.fetch;
  const origDocument = globalThis.document;

  beforeEach(() => {
    globalThis.document = { cookie: 'XSRF-TOKEN=test-csrf-token-123' };
  });

  afterEach(() => {
    globalThis.fetch = origFetch;
    globalThis.document = origDocument;
  });

  it('sends credentials: include on POST /api/auth/login and resolves backend redirectUrl', async () => {
    const calls = [];
    globalThis.fetch = async (url, init) => {
      calls.push({ url, init });
      return new Response(
        JSON.stringify({
          userId: 10,
          email: 'gm@meridian.test',
          fullName: 'Clara GM',
          role: 'GENERAL_MANAGER',
          hotelId: 2,
          hotelSlug: 'grand-meridian',
          hotelName: 'Grand Meridian',
          mustChangePassword: true,
          redirectUrl: '/hotel/grand-meridian/gm',
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } },
      );
    };

    const { loginWithBackend } = await import('../src/lib/authApi.ts');
    const session = await loginWithBackend('GM@Meridian.TEST', 'TempPass#99');

    assert.equal(calls.length, 1);
    assert.match(calls[0].url, /\/auth\/login$/);
    assert.equal(calls[0].init.credentials, 'include');
    assert.equal(session.role, 'GENERAL_MANAGER');
    assert.equal(session.redirectUrl, '/hotel/grand-meridian/gm');
    assert.equal(session.mustChangePassword, true);
  });

  it('propagates backend 401 failure without bypassing authentication', async () => {
    globalThis.fetch = async () =>
      new Response(JSON.stringify({ message: 'Invalid email or password.' }), {
        status: 401,
        headers: { 'Content-Type': 'application/json' },
      });

    const { loginWithBackend, ApiError } = await import('../src/lib/authApi.ts');
    await assert.rejects(
      () => loginWithBackend('bad@meridian.test', 'WrongPass'),
      (err) => err instanceof ApiError && err.status === 401 && err.message === 'Invalid email or password.',
    );
  });

  it('attaches X-XSRF-TOKEN and credentials: include when GM creates department & employee', async () => {
    const calls = [];
    globalThis.fetch = async (url, init) => {
      calls.push({ url, init });
      if (String(url).endsWith('/departments')) {
        return new Response(
          JSON.stringify({ id: 5, hotelId: 2, name: 'Housekeeping', active: true }),
          { status: 201, headers: { 'Content-Type': 'application/json' } },
        );
      }
      return new Response(
        JSON.stringify({
          employee: {
            id: 42,
            employeeCode: 'SUP-1042',
            fullName: 'Meera Sup',
            email: 'meera.sup@meridian.test',
            role: 'SUPERVISOR',
            hotelId: 2,
            hotelSlug: 'grand-meridian',
            departmentId: 5,
            departmentName: 'Housekeeping',
            active: true,
            mustChangePassword: true,
          },
          temporaryPassword: 'Generated#Temp99',
        }),
        { status: 201, headers: { 'Content-Type': 'application/json' } },
      );
    };

    const { apiFetch, parseApiJson } = await import('../src/lib/authApi.ts');

    const deptRes = await apiFetch('/hotels/grand-meridian/departments', {
      method: 'POST',
      body: JSON.stringify({ name: 'Housekeeping' }),
    });
    const dept = await parseApiJson(deptRes);
    assert.equal(dept.id, 5);
    assert.equal(calls[0].init.credentials, 'include');
    assert.equal(calls[0].init.headers.get('X-XSRF-TOKEN'), 'test-csrf-token-123');

    const empRes = await apiFetch('/hotels/grand-meridian/employees', {
      method: 'POST',
      body: JSON.stringify({
        fullName: 'Meera Sup',
        email: 'meera.sup@meridian.test',
        role: 'SUPERVISOR',
        departmentId: 5,
      }),
    });
    const created = await parseApiJson(empRes);
    assert.equal(created.employee.role, 'SUPERVISOR');
    assert.equal(created.employee.departmentName, 'Housekeeping');
    assert.equal(created.temporaryPassword, 'Generated#Temp99');
    assert.equal(calls[1].init.headers.get('X-XSRF-TOKEN'), 'test-csrf-token-123');

    // Verify hotelEmployeesApi.ts delegates to apiFetch for all department & employee operations
    const empApiSrc = fs.readFileSync(path.join(FRONTEND_SRC, 'lib/hotelEmployeesApi.ts'), 'utf8');
    assert.match(empApiSrc, /apiFetch\(`\/hotels\/\$\{encodeURIComponent\(slug\)\}\/departments`/);
    assert.match(empApiSrc, /apiFetch\(`\/hotels\/\$\{encodeURIComponent\(slug\)\}\/employees`/);
    assert.match(empApiSrc, /reset-password/);
  });
});

describe('4. StaffRosterTab & Admin Dashboard Real API Wiring & Route Protection', () => {
  it('StaffRosterTab uses real backend APIs and removes localStorage addStaffAccount', () => {
    const staffSrc = fs.readFileSync(
      path.join(FRONTEND_SRC, 'components/executive/StaffRosterTab.tsx'),
      'utf8',
    );
    assert.match(staffSrc, /createHotelEmployee/);
    assert.match(staffSrc, /createHotelDepartment/);
    assert.match(staffSrc, /resetHotelEmployeePassword/);
    assert.doesNotMatch(staffSrc, /addStaffAccount/);
    assert.doesNotMatch(staffSrc, /updateStaffRole/);
    assert.doesNotMatch(staffSrc, /toggleStaffStatus/);
    // GM UI only permits FRONT_DESK, SUPERVISOR, FULFILLER assignment
    assert.match(staffSrc, /type AssignableRole = 'FRONT_DESK' \| 'SUPERVISOR' \| 'FULFILLER'/);
  });

  it('Admin Dashboard and RoleDashboard are wrapped in ProtectedRoute with zero localStorage fallback', () => {
    const adminSrc = fs.readFileSync(
      path.join(FRONTEND_SRC, 'app/admin/dashboard/page.tsx'),
      'utf8',
    );
    assert.match(adminSrc, /<ProtectedRoute allowedRoles=\{\['ADMIN'\]\}>/);
    assert.doesNotMatch(adminSrc, /admin_cached_hotels/);
    assert.doesNotMatch(adminSrc, /DEFAULT_HOTELS/);
    assert.doesNotMatch(adminSrc, /useState\('gm123'\)/);

    const roleDashSrc = fs.readFileSync(
      path.join(FRONTEND_SRC, 'components/staff/RoleDashboard.tsx'),
      'utf8',
    );
    assert.match(roleDashSrc, /<ProtectedRoute allowedRoles=\{allowedBackendRolesFor\(roleId\)\} requiredHotelSlug=\{hotelSlug\}>/);

    const legacyStaffSrc = fs.readFileSync(
      path.join(FRONTEND_SRC, 'app/staff/[role]/page.tsx'),
      'utf8',
    );
    assert.match(legacyStaffSrc, /redirect\(['"]\/login['"]\)/);
  });
});

describe('5. Production API URL Normalization & Same-Origin Vercel Rewrite Proxy', () => {
  const origApiUrl = process.env.NEXT_PUBLIC_API_URL;
  const origWindow = globalThis.window;

  afterEach(() => {
    if (origApiUrl === undefined) {
      delete process.env.NEXT_PUBLIC_API_URL;
    } else {
      process.env.NEXT_PUBLIC_API_URL = origApiUrl;
    }
    if (origWindow === undefined) {
      delete globalThis.window;
    } else {
      globalThis.window = origWindow;
    }
  });

  it('normalizes NEXT_PUBLIC_API_URL to always include /api without duplication', async () => {
    const { normalizeApiBaseUrl } = await import('../src/lib/authApi.ts');
    assert.equal(
      normalizeApiBaseUrl('https://hotel-management-application-4v49.onrender.com'),
      'https://hotel-management-application-4v49.onrender.com/api',
    );
    assert.equal(
      normalizeApiBaseUrl('https://hotel-management-application-4v49.onrender.com/'),
      'https://hotel-management-application-4v49.onrender.com/api',
    );
    assert.equal(
      normalizeApiBaseUrl('https://hotel-management-application-4v49.onrender.com/api/'),
      'https://hotel-management-application-4v49.onrender.com/api',
    );
    assert.equal(normalizeApiBaseUrl('/api'), '/api');
    assert.equal(normalizeApiBaseUrl(''), 'http://localhost:8080/api');
  });

  it('uses same-origin /api proxy for cross-origin API URLs (Vercel -> Render and localhost -> Render) and keeps direct same-origin URL', async () => {
    const { getApiBaseUrl } = await import('../src/lib/authApi.ts');

    process.env.NEXT_PUBLIC_API_URL = 'https://hotel-management-application-4v49.onrender.com';
    globalThis.window = {
      location: {
        protocol: 'https:',
        origin: 'https://hotel-management-application-seven.vercel.app',
      },
    };
    assert.equal(getApiBaseUrl(), '/api');

    globalThis.window = {
      location: {
        protocol: 'http:',
        origin: 'http://localhost:3000',
      },
    };
    assert.equal(getApiBaseUrl(), '/api');

    process.env.NEXT_PUBLIC_API_URL = 'http://localhost:3000/api';
    assert.equal(getApiBaseUrl(), 'http://localhost:3000/api');
  });

  it('defines Next.js /api/[...path]/route.ts proxy for production cookie & CSRF compatibility', () => {
    const routePath = path.join(FRONTEND_SRC, 'app/api/[...path]/route.ts');
    assert.ok(fs.existsSync(routePath));
  });
});

describe('6. Browser Back/Forward Navigation, Logout Revocation & bfcache Hardening', () => {
  it('PortalLoginView blocks already-authenticated users from landing on /login and replaces history on login', () => {
    const loginSrc = fs.readFileSync(
      path.join(FRONTEND_SRC, 'components/login/PortalLoginView.tsx'),
      'utf8',
    );
    assert.match(loginSrc, /user:\s*authenticatedUser/);
    assert.match(loginSrc, /if\s*\(!authLoading\s*&&\s*authenticatedUser\s*&&\s*!isSubmitting\)/);
    assert.match(loginSrc, /router\.replace\(target\)/);
    assert.match(loginSrc, /router\.replace\(targetUrl\)/);
  });

  it('FulfillerApp navbar revokes backend session via await logout() and uses router.replace(/login)', () => {
    const fulfillerSrc = fs.readFileSync(
      path.join(FRONTEND_SRC, 'components/staff/fulfiller/FulfillerApp.tsx'),
      'utf8',
    );
    assert.match(fulfillerSrc, /const\s*\{[^}]*\blogout\b[^}]*\}\s*=\s*useAuth\(\)/);
    assert.match(fulfillerSrc, /await logout\(\)/);
    assert.match(fulfillerSrc, /router\.replace\(['"]\/login['"]\)/);
    assert.doesNotMatch(fulfillerSrc, /router\.push\(['"]\/login['"]\)/);
  });

  it('AuthProvider revalidates sessions on bfcache pageshow/popstate and syncs logout across tabs', () => {
    const authCtxSrc = fs.readFileSync(path.join(FRONTEND_SRC, 'lib/authContext.tsx'), 'utf8');
    assert.match(authCtxSrc, /window\.addEventListener\(['"]pageshow['"]/);
    assert.match(authCtxSrc, /event\.persisted/);
    assert.match(authCtxSrc, /window\.addEventListener\(['"]popstate['"]/);
    assert.match(authCtxSrc, /BroadcastChannel/);
    assert.match(authCtxSrc, /broadcastAuthEvent\(['"]LOGOUT['"]\)/);
  });

  it('next.config.mjs sends Cache-Control: no-store headers on protected routes and /login', () => {
    const nextConfigSrc = fs.readFileSync(path.resolve(__dirname, '../next.config.mjs'), 'utf8');
    assert.match(nextConfigSrc, /async headers\(\)/);
    assert.match(nextConfigSrc, /no-store, no-cache, must-revalidate, private/);
    assert.match(nextConfigSrc, /source:\s*['"]\/admin\/:path\*['"]/);
    assert.match(nextConfigSrc, /source:\s*['"]\/hotel\/:path\*['"]/);
  });
});


describe('7. Front Desk Stay Contact, Passwordless Guest QR Login & Auto-Revocation', () => {
  const origFetch = globalThis.fetch;
  const origDocument = globalThis.document;

  beforeEach(() => {
    globalThis.document = { cookie: 'XSRF-TOKEN=guest-csrf-token-789' };
  });

  afterEach(() => {
    globalThis.fetch = origFetch;
    globalThis.document = origDocument;
  });

  it('guestAuthApi.ts performs passwordless email/phone login, session check, checkout & logout', async () => {
    const calls = [];
    globalThis.fetch = async (url, init) => {
      calls.push({ url, method: init?.method, body: init?.body, headers: init?.headers, credentials: init?.credentials });
      const target = String(url);
      if (target.endsWith('/guest-auth/login')) {
        return new Response(
          JSON.stringify({
            hotelId: 1,
            hotelName: 'The Grand ADP',
            hotelSlug: 'grand-adp',
            roomNumber: '305',
            guestName: 'Riku',
            guestPhone: '+91 98765 43210',
            redirectUrl: '/hotel/grand-adp/guest?room=305',
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } },
        );
      }
      if (target.endsWith('/guest-auth/session')) {
        return new Response(
          JSON.stringify({ message: 'Your stay has ended. Room portal access has been revoked.' }),
          { status: 401, headers: { 'Content-Type': 'application/json' } },
        );
      }
      return new Response(JSON.stringify({ message: 'OK' }), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      });
    };

    const {
      loginGuestWithIdentifier,
      fetchGuestSession,
      checkoutGuestPortalSession,
      logoutGuestPortalSession,
    } = await import('../src/lib/guestAuthApi.ts');

    const session = await loginGuestWithIdentifier(1, '  +91 98765 43210  ');
    assert.equal(session.roomNumber, '305');
    assert.equal(session.redirectUrl, '/hotel/grand-adp/guest?room=305');

    const loginBody = JSON.parse(calls[0].body);
    assert.deepEqual(loginBody, { hotelId: 1, identifier: '+91 98765 43210' });
    assert.equal('password' in loginBody, false);

    const check = await fetchGuestSession();
    assert.equal(check.status, 'revoked');
    assert.match(check.message, /revoked/i);

    await checkoutGuestPortalSession();
    assert.match(String(calls[2].url), /\/guest-auth\/checkout$/);
    assert.equal(calls[2].headers.get('X-XSRF-TOKEN'), 'guest-csrf-token-789');

    await logoutGuestPortalSession();
    assert.match(String(calls[3].url), /\/guest-auth\/logout$/);
    assert.equal(calls[3].credentials, 'include');
  });

  it('hotelStaysApi.ts syncs add-stay, check-in, checkout, and room moves to backend', async () => {
    const calls = [];
    globalThis.fetch = async (url, init) => {
      calls.push({ url: String(url), method: init?.method, body: init?.body });
      return new Response(JSON.stringify({ no: '305' }), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      });
    };

    const {
      syncHotelStay,
      checkInHotelStay,
      checkOutHotelStay,
      moveHotelStay,
    } = await import('../src/lib/hotelStaysApi.ts');

    await syncHotelStay('grand-adp', {
      roomNumber: '305',
      guestName: 'Phone Only Guest',
      guestPhone: '+91 9876543210',
      category: 'in_house',
    });
    await checkInHotelStay('grand-adp', '305');
    await checkOutHotelStay('grand-adp', '305');
    await moveHotelStay('grand-adp', { fromRoomNumber: '305', toRoomNumber: '402' });

    assert.match(calls[0].url, /\/hotels\/grand-adp\/stays$/);
    assert.equal(JSON.parse(calls[0].body).guestPhone, '+91 9876543210');
    assert.match(calls[1].url, /\/hotels\/grand-adp\/stays\/305\/check-in$/);
    assert.match(calls[2].url, /\/hotels\/grand-adp\/stays\/305\/check-out$/);
    assert.match(calls[3].url, /\/hotels\/grand-adp\/stays\/move$/);
  });

  it('Front Desk Add Stay enforces compulsory email-or-phone and syncs lifecycle transitions', () => {
    const frontDeskSrc = fs.readFileSync(path.join(FRONTEND_SRC, 'lib/frontDesk.ts'), 'utf8');
    const staysPanelSrc = fs.readFileSync(path.join(FRONTEND_SRC, 'components/frontdesk/StaysPanel.tsx'), 'utf8');

    assert.match(frontDeskSrc, /export function validateStayContact\(/);
    assert.match(frontDeskSrc, /if \(!email && !phone\)/);
    assert.match(frontDeskSrc, /const contact = validateStayContact\(input\.guestEmail, input\.guestPhone\)/);
    assert.match(frontDeskSrc, /stayEmailsMatch\(st\.guestEmail, contact\.email\)/);
    assert.match(frontDeskSrc, /stayPhonesMatch\(st\.guestPhone, contact\.phone\)/);
    assert.match(frontDeskSrc, /guestEmail: undefined, guestPhone: undefined, accessPin: undefined/);

    assert.match(staysPanelSrc, /validateStayContact\(guestEmail, guestPhone\)/);
    assert.match(staysPanelSrc, /syncHotelStay\(/);
    assert.match(staysPanelSrc, /checkInHotelStay\(/);
    assert.match(staysPanelSrc, /checkOutHotelStay\(/);
    assert.match(staysPanelSrc, /moveHotelStay\(/);
  });

  it('[hotelId] QR scan page renders minimal passwordless GuestQrLoginView without password field', () => {
    const hotelQrPageSrc = fs.readFileSync(path.join(FRONTEND_SRC, 'app/[hotelId]/page.tsx'), 'utf8');
    const qrLoginSrc = fs.readFileSync(path.join(FRONTEND_SRC, 'components/login/GuestQrLoginView.tsx'), 'utf8');

    assert.match(hotelQrPageSrc, /import \{ GuestQrLoginView \}/);
    assert.match(hotelQrPageSrc, /return <GuestQrLoginView hotel=\{hotel!\}/);
    assert.doesNotMatch(hotelQrPageSrc, /PortalLoginView lockedHotel/);

    assert.match(qrLoginSrc, /id="guest-qr-identifier"/);
    assert.match(qrLoginSrc, /loginGuestWithIdentifier\(hotel\.id, trimmed, roomNumber\)/);
    assert.match(qrLoginSrc, /router\.replace\(session\.redirectUrl\)/);
    assert.doesNotMatch(qrLoginSrc, /type="password"/);
  });

  it('Guest Portal verifies backend guest session, prevents room bypass, displays registered contact & auto-revokes', () => {
    const guestRouteSrc = fs.readFileSync(
      path.join(FRONTEND_SRC, 'app/hotel/[slug]/[role]/page.tsx'),
      'utf8',
    );
    const previewSrc = fs.readFileSync(path.join(FRONTEND_SRC, 'components/shared/GuestPortalPreview.tsx'), 'utf8');
    const profileSrc = fs.readFileSync(path.join(FRONTEND_SRC, 'components/guest/GuestProfileSubtab.tsx'), 'utf8');
    const storeSrc = fs.readFileSync(path.join(FRONTEND_SRC, 'lib/store.tsx'), 'utf8');

    assert.match(guestRouteSrc, /<GuestPortalPreview room=\{room\} token=\{token\} hotelSlug=\{slug\} \/>/);

    assert.match(previewSrc, /const isAuthenticatedGuestRoute = Boolean\(hotelSlug\)/);
    assert.match(previewSrc, /fetchGuestSession\(\)/);
    assert.match(previewSrc, /activeSession\.roomNumber !== propRoom/);
    assert.match(previewSrc, /addEventListener\('focus'/);
    assert.match(previewSrc, /addEventListener\('visibilitychange'/);
    assert.match(previewSrc, /logoutGuestPortalSession\(\)/);

    assert.match(profileSrc, /guestEmail \?\? stay\?\.guestEmail/);
    assert.match(profileSrc, /guestPhone \?\? stay\?\.guestPhone/);
    assert.match(storeSrc, /checkoutGuestPortalSession\(\)/);
    assert.match(storeSrc, /reconcileFrontDesk\(/);
  });
});


describe('8. Live QR Base URL, Clean Vacant Rooms, Room Drawer Contact Copy & Quick Access Safety', () => {
  const origFetch = globalThis.fetch;

  afterEach(() => {
    globalThis.fetch = origFetch;
  });

  it('hotelQrApi.ts normalizes localhost URLs to live Vercel QR login page', async () => {
    globalThis.fetch = async () =>
      new Response(JSON.stringify({ hotelId: 1, url: 'http://localhost:3000/1' }), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      });

    const { fetchHotelQrDestinationUrl, LIVE_PUBLIC_PORTAL_URL } = await import('../src/lib/hotelQrApi.ts');
    const url = await fetchHotelQrDestinationUrl(1);
    assert.equal(url, `${LIVE_PUBLIC_PORTAL_URL}/1`);

    const qrImageSrc = fs.readFileSync(path.join(FRONTEND_SRC, 'components/shared/HotelQrImage.tsx'), 'utf8');
    assert.doesNotMatch(qrImageSrc, /http:\/\/localhost:3000/);
  });

  it('inventoryRooms.ts keeps vacant rooms free of guest details and propagates stay contact', () => {
    const invSrc = fs.readFileSync(path.join(FRONTEND_SRC, 'lib/inventoryRooms.ts'), 'utf8');
    const fdSrc = fs.readFileSync(path.join(FRONTEND_SRC, 'lib/frontDesk.ts'), 'utf8');

    assert.match(invSrc, /const activeStay = stay \?\? expectedStay;/);
    assert.match(invSrc, /const hasRegisteredGuest = Boolean\(activeStay \|\| occupied\);/);
    assert.match(invSrc, /guestPhone:\s*hasRegisteredGuest \? \(activeStay \? activeStay\.guestPhone : spec\.guestPhone\) : undefined/);
    assert.match(invSrc, /guestEmail:\s*hasRegisteredGuest \? \(activeStay \? activeStay\.guestEmail : spec\.guestEmail\) : undefined/);
    assert.match(invSrc, /stay:\s*activeStay/);
    assert.match(fdSrc, /function patchCustomRoom\(/);
  });

  it('RoomsPanel.tsx removes scanner/PIN/pass cards and supports copying guest phone & email', () => {
    const roomsSrc = fs.readFileSync(path.join(FRONTEND_SRC, 'components/frontdesk/RoomsPanel.tsx'), 'utf8');

    assert.doesNotMatch(roomsSrc, /Room Digital Access/);
    assert.doesNotMatch(roomsSrc, /Regenerate QR/);
    assert.doesNotMatch(roomsSrc, /View \/ Print Pass/);
    assert.doesNotMatch(roomsSrc, /\+1 \(555\) 782-1920/);
    assert.doesNotMatch(roomsSrc, /guest@voyageur\.com/);

    assert.match(roomsSrc, /const displayPhone = drawerRoom\.guestPhone \|\| drawerRoom\.stay\?\.guestPhone;/);
    assert.match(roomsSrc, /const displayEmail = drawerRoom\.guestEmail \|\| drawerRoom\.stay\?\.guestEmail;/);
    assert.match(roomsSrc, /handleCopyContact\('phone', displayPhone\)/);
    assert.match(roomsSrc, /handleCopyContact\('email', displayEmail\)/);
    assert.match(roomsSrc, /Registered Guest Details/);
  });

  it('PortalLoginView.tsx filters GUEST presets, removes fake password123 fallback & handles 401 preset cleanup', () => {
    const loginSrc = fs.readFileSync(path.join(FRONTEND_SRC, 'components/login/PortalLoginView.tsx'), 'utf8');
    const authCtxSrc = fs.readFileSync(path.join(FRONTEND_SRC, 'lib/authContext.tsx'), 'utf8');

    assert.doesNotMatch(loginSrc, /password123/);
    assert.match(loginSrc, /if \(staff\.role === 'GUEST'\) continue;/);
    assert.match(loginSrc, /hasStoredPass: Boolean\(knownPass\)/);
    assert.match(loginSrc, /removeDevQuickAccessEntry\(cleanEmail\)/);
    assert.match(authCtxSrc, /removeDevQuickAccessEntry/);
  });
});


describe('GM dashboard navigation', () => {
  const swipe = (x, end, y = 0) => edgeGesture({ clientX: x, clientY: 0 }, { clientX: end, clientY: y }, 390);
  it('recognizes inward swipes from either edge', () => {
    assert.equal(swipe(12, 115, 10), -1);
    assert.equal(swipe(380, 270, -30), 1);
  });
  it('ignores taps, short drags, central carousels and vertical scrolling', () => {
    assert.equal(swipe(2, 2), 0);
    assert.equal(swipe(380, 328), 0);
    assert.equal(swipe(112, 340), 0);
    assert.equal(swipe(15, 122, 160), 0);
  });
});

describe('9. Admin Portal QR Scanners, Centered Modal, Itemized Folio & Unified GM/FD Rooms', () => {
  it('Admin Dashboard renders inline Property Guest QR Scanners and Test Link inside QR modal', () => {
    const adminSrc = fs.readFileSync(path.join(FRONTEND_SRC, 'app/admin/dashboard/page.tsx'), 'utf8');
    const qrApiSrc = fs.readFileSync(path.join(FRONTEND_SRC, 'lib/hotelQrApi.ts'), 'utf8');
    const qrImgSrc = fs.readFileSync(path.join(FRONTEND_SRC, 'components/shared/HotelQrImage.tsx'), 'utf8');

    assert.match(adminSrc, /Property Guest QR Scanners/);
    assert.match(adminSrc, /downloadHotelQrCode\(hotel\.id,\s*liveUrl\)/);
    assert.match(adminSrc, /Test Link/);
    assert.match(qrApiSrc, /buildQrBaseQuery/);
    assert.match(qrImgSrc, /fetchHotelQrCodeBlobUrl\(hotelId,\s*effectiveDestinationUrl\)/);
  });

  it('RoomsPanel uses centered rounded modal, clickable itemized Folio Details, and GM reuses RoomsPanel directly', () => {
    const roomsSrc = fs.readFileSync(path.join(FRONTEND_SRC, 'components/frontdesk/RoomsPanel.tsx'), 'utf8');
    const gmRoomsSrc = fs.readFileSync(path.join(FRONTEND_SRC, 'components/executive/GeneralManagerRoomsTab.tsx'), 'utf8');

    assert.match(roomsSrc, /items-center justify-center p-4 sm:p-6/);
    assert.match(roomsSrc, /max-h-\[calc\(100vh-3\.5rem\)\]/);
    assert.match(roomsSrc, /rounded-\[28px\]/);
    assert.match(roomsSrc, /setDrawerTab\('folio'\)/);
    assert.match(roomsSrc, /Itemized Room Folio/);
    assert.match(roomsSrc, /Back to Overview/);

    assert.match(gmRoomsSrc, /from '@\/components\/frontdesk\/RoomsPanel'/);
    assert.match(gmRoomsSrc, /return <RoomsPanel canManageInventory \/>;/);
  });
});


describe('10. Room Types Fixed Pricing, Occupancy Removal & Add Stay Folio Auto-Pricing', () => {
  it('ManageRoomsModal manages backend room types with prices and removes Occupancy selector', () => {
    const modalSrc = fs.readFileSync(path.join(FRONTEND_SRC, 'components/frontdesk/ManageRoomsModal.tsx'), 'utf8');
    const typesApiSrc = fs.readFileSync(path.join(FRONTEND_SRC, 'lib/hotelRoomTypesApi.ts'), 'utf8');

    assert.match(typesApiSrc, /export async function fetchHotelRoomTypes/);
    assert.match(typesApiSrc, /export async function addHotelRoomType/);
    assert.match(typesApiSrc, /export async function updateHotelRoomTypePrice/);
    assert.match(typesApiSrc, /export async function deleteHotelRoomType/);

    assert.doesNotMatch(modalSrc, /newRoomOccupied/);
    assert.doesNotMatch(modalSrc, /Occupancy/i);
    assert.match(modalSrc, /Room Types/);
    assert.match(modalSrc, /addHotelRoomType/);
    assert.match(modalSrc, /deleteHotelRoomType/);
    assert.match(modalSrc, /updateHotelRoomTypePrice/);
    assert.match(modalSrc, /Price \/ Night/);
  });

  it('StaysPanel selects room type then vacant room, enforces ID, removes Early Check-In toggle, recalculates folio on check-in, & enforces 10-digit Indian phone', () => {
    const staysSrc = fs.readFileSync(path.join(FRONTEND_SRC, 'components/frontdesk/StaysPanel.tsx'), 'utf8');
    const roomsSrc = fs.readFileSync(path.join(FRONTEND_SRC, 'components/frontdesk/RoomsPanel.tsx'), 'utf8');
    const gmRoomsSrc = fs.readFileSync(path.join(FRONTEND_SRC, 'components/executive/GeneralManagerRoomsTab.tsx'), 'utf8');
    const storeSrc = fs.readFileSync(path.join(FRONTEND_SRC, 'lib/store.tsx'), 'utf8');
    const fdSrc = fs.readFileSync(path.join(FRONTEND_SRC, 'lib/frontDesk.ts'), 'utf8');

    assert.match(staysSrc, /fetchHotelRoomTypes\(currentHotelSlug\)/);
    assert.match(staysSrc, /fetchHotelIdTypes\(currentHotelSlug\)/);
    assert.match(staysSrc, /verifyHotelStayId\(/);
    assert.match(staysSrc, /Room number \(vacant\)/);
    assert.match(staysSrc, /label: 'Arrived'/);
    assert.doesNotMatch(staysSrc, /QR Portal Active/);
    assert.doesNotMatch(staysSrc, /Room Type Rate \(/);
    assert.match(staysSrc, /folioBalance:\s*roomChargeForNights/);
    assert.doesNotMatch(staysSrc, /Early Check-In/);
    assert.match(fdSrc, /Room Tariff/);
    assert.match(fdSrc, /actualCheckInDate = realTodayIso\(\)/);
    assert.match(fdSrc, /\[6-9\]\\d\{9\}/);
    assert.match(storeSrc, /be-folio-/);
    assert.match(roomsSrc, /canManageInventory = false/);
    assert.match(gmRoomsSrc, /canManageInventory/);
  });
});


describe('11. Itemized Checkout Billing, Synced Verify ID Types & Blank New Hotel State', () => {
  it('CheckoutDialog supports one-by-one & Select All itemized folio settlement and blocks unpaid checkout', () => {
    const staysSrc = fs.readFileSync(path.join(FRONTEND_SRC, 'components/frontdesk/StaysPanel.tsx'), 'utf8');
    const roomsSrc = fs.readFileSync(path.join(FRONTEND_SRC, 'components/frontdesk/RoomsPanel.tsx'), 'utf8');
    const fdSrc = fs.readFileSync(path.join(FRONTEND_SRC, 'lib/frontDesk.ts'), 'utf8');

    assert.match(fdSrc, /export function confirmFolioLinesPayment\(/);
    assert.match(fdSrc, /export function resolveStayFolioLines\(/);
    assert.match(staysSrc, /confirmFolioLinesPayment\(/);
    assert.match(staysSrc, /Unpaid Bills \(Check to Collect\)/);
    assert.match(staysSrc, /Select All/);
    assert.match(staysSrc, /Confirm Payment/);
    assert.match(staysSrc, /disabled=\{hasOutstanding \|\| busy\}/);
    assert.match(staysSrc, /updateHotelFolioBalance\(currentHotelSlug/);
    assert.doesNotMatch(roomsSrc, /QR Login Active/);
    assert.doesNotMatch(staysSrc, /QR Portal Active/);
  });

  it('StaysPanel shares hotel ID types between AddStayDialog and VerifyIdDialog', () => {
    const staysSrc = fs.readFileSync(path.join(FRONTEND_SRC, 'components/frontdesk/StaysPanel.tsx'), 'utf8');
    assert.match(staysSrc, /function IdTypeSelector\(/);
    assert.match(staysSrc, /<IdTypeSelector[\s\S]*?idPrefix="verify"/);
    assert.match(staysSrc, /<IdTypeSelector[\s\S]*?idPrefix="add"/);
  });

  it('store.tsx initializes fresh new hotel tenants cleanly without mockData leaks', () => {
    const storeSrc = fs.readFileSync(path.join(FRONTEND_SRC, 'lib/store.tsx'), 'utf8');
    const lfSrc = fs.readFileSync(path.join(FRONTEND_SRC, 'components/frontdesk/FrontDeskLostFoundPanel.tsx'), 'utf8');
    const notifSrc = fs.readFileSync(path.join(FRONTEND_SRC, 'components/frontdesk/NotificationsPanel.tsx'), 'utf8');
    const remSrc = fs.readFileSync(path.join(FRONTEND_SRC, 'components/frontdesk/GuestRemindersPanel.tsx'), 'utf8');

    assert.match(storeSrc, /else if \(initialSlug !== 'grand-adp'\) \{\s*setStoredState\(seedFreshTenantState\(initialSlug, initialName\)\);/);
    assert.match(storeSrc, /staffAccounts:\s*\[\]/);
    assert.match(storeSrc, /auditTrail:\s*\[\]/);
    assert.match(lfSrc, /isDemoHotel \? INITIAL_CLAIMS : \[\]/);
    assert.doesNotMatch(notifSrc, /INITIAL_NOTIFICATIONS|Marcus Chen|Elena Rostova|Soren Lindqvist/);
    assert.match(remSrc, /isDemoHotel \? \[/);
  });

  it('StaysPanel shows checked-out stays in Departures, supports Edit Contact & backend Room Types in Move Room, and RoomsPanel clears checked-out details', () => {
    const staysSrc = fs.readFileSync(path.join(FRONTEND_SRC, 'components/frontdesk/StaysPanel.tsx'), 'utf8');
    const roomsSrc = fs.readFileSync(path.join(FRONTEND_SRC, 'components/frontdesk/RoomsPanel.tsx'), 'utf8');
    const invSrc = fs.readFileSync(path.join(FRONTEND_SRC, 'lib/inventoryRooms.ts'), 'utf8');
    const fdSrc = fs.readFileSync(path.join(FRONTEND_SRC, 'lib/frontDesk.ts'), 'utf8');
    const apiSrc = fs.readFileSync(path.join(FRONTEND_SRC, 'lib/hotelStaysApi.ts'), 'utf8');

    assert.match(staysSrc, /f === 'departures'\)\s*return st\.status === 'checked_out'/);
    assert.match(staysSrc, /function EditContactDialog\(/);
    assert.match(staysSrc, /updateStayProfile\(/);
    assert.match(staysSrc, /function MoveDialog[\s\S]*?fetchHotelRoomTypes\(currentHotelSlug\)/);
    assert.match(staysSrc, /toTypeTag:\s*roomTypeTag/);
    assert.match(fdSrc, /export function updateStayContact\(/);
    assert.match(fdSrc, /delete nextFolios\[stay\.room\]/);
    assert.match(apiSrc, /export async function updateHotelStayContact\(/);
    assert.doesNotMatch(roomsSrc, /Post-Departure Turnover Management/);
    assert.match(invSrc, /const previousGuest = undefined;/);
  });

  it('StaysPanel includes Manage ID Types confirm-delete popup, StayDetailDialog with Folio link, check-in/out date pickers & multi-night pricing, and Room Overview email fallback', () => {
    const staysSrc = fs.readFileSync(path.join(FRONTEND_SRC, 'components/frontdesk/StaysPanel.tsx'), 'utf8');
    const roomsSrc = fs.readFileSync(path.join(FRONTEND_SRC, 'components/frontdesk/RoomsPanel.tsx'), 'utf8');
    const fdSrc = fs.readFileSync(path.join(FRONTEND_SRC, 'lib/frontDesk.ts'), 'utf8');

    // 1. Manage ID types popup + confirm delete dialog
    assert.match(staysSrc, /aria-label="Manage ID Types"/);
    assert.match(staysSrc, /aria-label="Confirm ID type delete"/);
    assert.match(staysSrc, /Confirm Delete/);

    // 2. Clickable stay row -> StayDetailDialog with Folio button + historical folio support
    assert.match(staysSrc, /onDialog\('detail'\)/);
    assert.match(staysSrc, /function StayDetailDialog\(/);
    assert.match(staysSrc, /Settled Folio Record/);
    assert.match(fdSrc, /folioHistory\s*\}/);

    // 3. Check-in / Check-out date inputs + multi-night pricing
    assert.match(staysSrc, /id="add-checkin-date"/);
    assert.match(staysSrc, /id="add-checkout-date"/);
    assert.match(staysSrc, /const roomChargeForNights = price \* stayNights;/);

    // 4. Email fallback in EditContactDialog & RoomsPanel Overview
    assert.match(staysSrc, /stay\.guestEmail \|\| customRoom\?\.guestEmail/);
    assert.match(roomsSrc, /drawerRoom\.guestEmail \|\| drawerRoom\.stay\?\.guestEmail/);
  });

  it('MoveDialog supports toggling Reason on/off, Guest ID Verification aligns controls, and bookings/store sync multi-night folios cleanly', () => {
    const staysSrc = fs.readFileSync(path.join(FRONTEND_SRC, 'components/frontdesk/StaysPanel.tsx'), 'utf8');
    const storeSrc = fs.readFileSync(path.join(FRONTEND_SRC, 'lib/store.tsx'), 'utf8');
    const invSrc = fs.readFileSync(path.join(FRONTEND_SRC, 'lib/inventoryRooms.ts'), 'utf8');
    const bookingsSrc = fs.readFileSync(path.join(FRONTEND_SRC, 'lib/bookings.ts'), 'utf8');

    assert.match(bookingsSrc, /export function parseFlexibleDateIso\(/);
    assert.match(bookingsSrc, /export function inferStayNights\(/);
    assert.match(staysSrc, /Remove Reason/);
    assert.match(staysSrc, /Add Reason/);
    assert.match(staysSrc, /role="switch"/);
    assert.match(staysSrc, /className="field h-10 w-full"/);
    assert.match(storeSrc, /Math\.abs\(existingUnpaidSum - numericBalance\) <= 0\.01/);
    assert.match(invSrc, /stayCharges\.length > 0/);
  });
});

describe('12. Full-Stack VIP Guest Registry, Stay Prefill, Folio Checkout & Theme Polish', () => {
  it('vipGuestsApi.ts talks to /api/hotels/{slug}/vip-guests backend endpoints', () => {
    const apiSrc = fs.readFileSync(path.join(FRONTEND_SRC, 'lib/vipGuestsApi.ts'), 'utf8');
    const storeSrc = fs.readFileSync(path.join(FRONTEND_SRC, 'lib/store.tsx'), 'utf8');

    assert.match(apiSrc, /export async function fetchHotelVipGuests\(/);
    assert.match(apiSrc, /export async function registerHotelVipGuest\(/);
    assert.match(apiSrc, /\/hotels\/\$\{encodeURIComponent\(slug\)\}\/vip-guests/);
    assert.match(storeSrc, /fetchHotelVipGuests\(currentHotelSlug\)/);
  });

  it('RegisterVipMemberModal removes VIP Membership Category, reuses room-type & vacant-room selection + contact validation, and fixes padding/theme tokens', () => {
    const vipModalsSrc = fs.readFileSync(path.join(FRONTEND_SRC, 'components/vip/VipGuestModals.tsx'), 'utf8');
    const vipBoardSrc = fs.readFileSync(path.join(FRONTEND_SRC, 'components/vip/VipGuestsBoard.tsx'), 'utf8');
    const vipPreviewSrc = fs.readFileSync(path.join(FRONTEND_SRC, 'components/frontdesk/VipPreviewPanel.tsx'), 'utf8');
    const gmVipSrc = fs.readFileSync(path.join(FRONTEND_SRC, 'components/executive/GeneralManagerVipTab.tsx'), 'utf8');

    // No VIP Membership Category selector
    assert.doesNotMatch(vipModalsSrc, /VIP Membership Category/);
    assert.doesNotMatch(vipBoardSrc, /VIP Membership Category/);
    // Same Room Type + Vacant Room + contact + multi-night pricing
    assert.match(vipModalsSrc, /fetchHotelRoomTypes\(currentHotelSlug\)/);
    assert.match(vipModalsSrc, /Room number \(vacant\)/);
    assert.match(vipModalsSrc, /validateStayContact\(contactEmail, contactPhone\)/);
    assert.match(vipModalsSrc, /registerHotelVipGuest\(currentHotelSlug/);
    assert.match(vipModalsSrc, /roomChargeForNights = price \* stayNights/);
    // Reuses standard CheckoutDialog for folio & departures checkout
    assert.match(vipBoardSrc, /<CheckoutDialog/);
    assert.match(vipBoardSrc, /checkOutHotelStay\(currentHotelSlug, liveCheckoutStay\.room\)/);
    // Uses valid Tailwind v3 padding/gap classes and light/dark-safe tokens
    assert.doesNotMatch(vipBoardSrc, /p-4\.5|gap-4\.5|py-0\.2|text-ink-950/);
    assert.match(vipPreviewSrc, /<VipGuestsBoard/);
    assert.match(gmVipSrc, /<VipGuestsBoard/);
  });

  it('StaysPanel and FrontDeskConsole link AddStay VIP guest prefill and VIP banner to VIP Member Profile', () => {
    const staysSrc = fs.readFileSync(path.join(FRONTEND_SRC, 'components/frontdesk/StaysPanel.tsx'), 'utf8');
    const fdConsoleSrc = fs.readFileSync(path.join(FRONTEND_SRC, 'components/frontdesk/FrontDeskConsole.tsx'), 'utf8');

    assert.match(staysSrc, /onOpenVipProfile/);
    assert.match(staysSrc, /title="Open VIP Member Profile"/);
    assert.match(staysSrc, /setShowVipModal\(true\)/);
    assert.match(staysSrc, /<RegisterVipMemberModal/);
    assert.match(fdConsoleSrc, /initialFocusedVip=\{focusedVip\}/);
  });

  it('Stays and VIP Guests UI use minimal modals, compact stay dates, and View Profile action', () => {
    const bookingsSrc = fs.readFileSync(path.join(FRONTEND_SRC, 'lib/bookings.ts'), 'utf8');
    const staysSrc = fs.readFileSync(path.join(FRONTEND_SRC, 'components/frontdesk/StaysPanel.tsx'), 'utf8');
    const vipBoardSrc = fs.readFileSync(path.join(FRONTEND_SRC, 'components/vip/VipGuestsBoard.tsx'), 'utf8');
    const vipModalsSrc = fs.readFileSync(path.join(FRONTEND_SRC, 'components/vip/VipGuestModals.tsx'), 'utf8');

    assert.match(bookingsSrc, /export function formatCompactStayRange/);
    assert.match(staysSrc, /formatCompactStayRange\(/);
    assert.doesNotMatch(staysSrc, /<Modal[\s\S]*?description=/);
    assert.doesNotMatch(staysSrc, /Arrivals, in-house guests and departures/);

    assert.match(vipBoardSrc, /formatCompactStayRange\(/);
    assert.match(vipBoardSrc, /View Profile/);
    assert.doesNotMatch(vipBoardSrc, /Folio Balance/);
    assert.doesNotMatch(vipBoardSrc, /Guest Contact/);
    assert.doesNotMatch(vipBoardSrc, /Direct Message/);
    assert.doesNotMatch(vipBoardSrc, /<Modal[\s\S]*?description=/);
    assert.doesNotMatch(vipModalsSrc, /<Modal[\s\S]*?description=/);
  });
});

describe('13. Guest Portal Front Desk Requests, Synced Categories & Real DB Workflow', () => {
  it('frontDeskRequestsApi.ts wires both Guest QR endpoints and Staff hotel-scoped endpoints', () => {
    const apiSrc = fs.readFileSync(path.join(FRONTEND_SRC, 'lib/frontDeskRequestsApi.ts'), 'utf8');
    assert.match(apiSrc, /\/guest-auth\/request-categories/);
    assert.match(apiSrc, /\/guest-auth\/front-desk-requests/);
    assert.match(apiSrc, /\/hotels\/\$\{encodeURIComponent\(slug\)\}\/request-categories/);
    assert.match(apiSrc, /\/hotels\/\$\{encodeURIComponent\(slug\)\}\/front-desk-requests/);
  });

  it('ToFrontDeskSubtab removes Complaints/Financial Issues/Incidents and opens Requests directly with all 5 inputs', () => {
    const guestFdSrc = fs.readFileSync(path.join(FRONTEND_SRC, 'components/guest/ToFrontDeskSubtab.tsx'), 'utf8');
    const sharedFieldsSrc = fs.readFileSync(path.join(FRONTEND_SRC, 'components/shared/RequestFormFields.tsx'), 'utf8');

    assert.doesNotMatch(guestFdSrc, /Complaints|Financial Issues|Incidents|BK-402-992|Marcus Vance|Track in My Activity|Hide Form|Additional Instructions/);
    assert.match(guestFdSrc, /fetchGuestRequestCategories/);
    assert.match(guestFdSrc, /fetchPublicHotelRequestCategories/);
    assert.match(guestFdSrc, /fetchGuestFrontDeskRequests/);
    assert.match(guestFdSrc, /createGuestFrontDeskRequest/);
    assert.match(guestFdSrc, /markGuestFrontDeskRequestRead/);
    assert.match(guestFdSrc, /handleOpenDetail/);
    assert.match(guestFdSrc, /Request Category \*/);
    assert.match(sharedFieldsSrc, /Preferred Date &amp; Time/);
    assert.match(guestFdSrc, /Description \*/);
    assert.match(sharedFieldsSrc, /Photo &amp; Document Attachments/);
  });

  it('Front Desk RequestsPanel, NotificationsPanel, Guest Details split, and GM Escalations work end-to-end', () => {
    const reqPanelSrc = fs.readFileSync(path.join(FRONTEND_SRC, 'components/frontdesk/RequestsPanel.tsx'), 'utf8');
    const fdConsoleSrc = fs.readFileSync(path.join(FRONTEND_SRC, 'components/frontdesk/FrontDeskConsole.tsx'), 'utf8');
    const fdNotifSrc = fs.readFileSync(path.join(FRONTEND_SRC, 'components/frontdesk/NotificationsPanel.tsx'), 'utf8');
    const guestNotifSrc = fs.readFileSync(path.join(FRONTEND_SRC, 'components/guest/NotificationsSection.tsx'), 'utf8');
    const guestFdSrc = fs.readFileSync(path.join(FRONTEND_SRC, 'components/guest/ToFrontDeskSubtab.tsx'), 'utf8');
    const execConsoleSrc = fs.readFileSync(path.join(FRONTEND_SRC, 'components/executive/ExecutiveConsole.tsx'), 'utf8');
    const execIncSrc = fs.readFileSync(path.join(FRONTEND_SRC, 'components/executive/ExecutiveIncidentsTab.tsx'), 'utf8');

    assert.doesNotMatch(fdConsoleSrc, /StaffRoomServiceRequests/);
    assert.doesNotMatch(reqPanelSrc, /Elena Rostova|BK-7740-EL|\+91 98201 44021|AttachmentArtRenderer|plush_towels_spec|Additional Instructions|Contact Guest|\+ Add \/ Remove Category|formatSourceLabel/);
    assert.match(reqPanelSrc, /fetchHotelFrontDeskRequests/);
    assert.match(reqPanelSrc, /fetchHotelRequestCategories/);
    assert.match(reqPanelSrc, /addHotelRequestCategory/);
    assert.match(reqPanelSrc, /deleteHotelRequestCategory/);
    assert.match(reqPanelSrc, /createStaffFrontDeskCase/);
    assert.match(reqPanelSrc, /ManageCategoriesModal/);
    assert.match(reqPanelSrc, /fd-circular-glow/);
    assert.match(reqPanelSrc, /fd-msg-btn-glow/);
    assert.match(reqPanelSrc, /function MessageModal\(/);
    assert.match(reqPanelSrc, /Escalate GM/);
    assert.match(reqPanelSrc, /subscribeHotelFrontDeskStream/);
    assert.doesNotMatch(reqPanelSrc, /lastReply\s*&&|No messages yet\. Send a message to the guest below\./);
    assert.doesNotMatch(fdNotifSrc, /All Notifications \(|Safety Alerts \(|INITIAL_NOTIFICATIONS/);
    assert.match(fdNotifSrc, /fetchHotelNotifications/);
    assert.match(fdNotifSrc, /markHotelNotificationRead/);
    assert.match(guestNotifSrc, /fetchGuestFrontDeskRequests/);
    assert.match(guestFdSrc, /UPPER SECTION: Request Details/);
    assert.match(guestFdSrc, /LOWER SECTION: Separated Messages Thread/);
    assert.doesNotMatch(execConsoleSrc, /Escalated Guest Tasks/);
    assert.match(execConsoleSrc, /label:\s*'Escalations'/);
    assert.match(execIncSrc, /fetchHotelFrontDeskRequests/);
    assert.match(execIncSrc, /r\.status === 'Escalated'/);
  });

  it('Confirm Blocker submits the reason to the room service workflow and feeds the supervisor queue', () => {
    const source = file => fs.readFileSync(path.join(FRONTEND_SRC, 'components', file), 'utf8');
    const tasks = source('staff/fulfiller/FulfillerTasksTab.tsx');
    const supervisor = source('dispatcher-supervisor/DispatcherSupervisorConsole.tsx');
    const queue = source('dispatcher/DispatcherEscalationsTab.tsx');
    const handler = tasks.slice(tasks.indexOf('function handleBlockerSubmit'), tasks.indexOf('function handleReassignSubmit'));

    assert.match(tasks, /onClick=\{handleBlockerSubmit\}/);
    assert.match(handler, /await roomService\.submit\(request, 'ESCALATE', reason\)/);
    assert.match(handler, /catch \(error\)[^}]*setBlockerError[^}]*return/);
    assert.match(supervisor, /r\.status === 'ESCALATED'.*r\.status === 'UNDER_REVIEW'/);
    assert.match(queue, /forMeTasks\.length \+ roomBlockers\.length/);
    assert.match(queue, /<RoomServiceEscalations requests=\{roomBlockers\}/);
  });

  it('RoomsPanel, Inventory, Guest DND, and RoomServiceWorkflow satisfy strict room status, cleaning, date, and DND rules', () => {
    const roomsPanelSrc = fs.readFileSync(path.join(FRONTEND_SRC, 'components/frontdesk/RoomsPanel.tsx'), 'utf8');
    const inventorySrc = fs.readFileSync(path.join(FRONTEND_SRC, 'lib/inventoryRooms.ts'), 'utf8');
    const dndQuickActionSrc = fs.readFileSync(path.join(FRONTEND_SRC, 'components/guest/GuestDndQuickAction.tsx'), 'utf8');
    const useDndSyncSrc = fs.readFileSync(path.join(FRONTEND_SRC, 'components/guest/useGuestDndSync.ts'), 'utf8');
    const guestPortalSrc = fs.readFileSync(path.join(FRONTEND_SRC, 'components/shared/GuestPortalPreview.tsx'), 'utf8');
    const dndServiceSrc = fs.readFileSync(
      path.resolve(__dirname, '../../backend/src/main/java/com/hotel/backend/service/RoomDndService.java'),
      'utf8',
    );
    const staysServiceSrc = fs.readFileSync(
      path.resolve(__dirname, '../../backend/src/main/java/com/hotel/backend/service/HotelStayService.java'),
      'utf8',
    );
    const workflowSrc = fs.readFileSync(
      path.resolve(__dirname, '../../backend/src/main/java/com/hotel/backend/service/RoomServiceWorkflow.java'),
      'utf8',
    );

    const roomDtoSrc = fs.readFileSync(
      path.resolve(__dirname, '../../backend/src/main/java/com/hotel/backend/dto/RoomDto.java'),
      'utf8',
    );

    assert.doesNotMatch(roomsPanelSrc, /Post-Departure|post_departure|Tasks &amp; Requests|Tasks & Requests/);
    assert.match(roomsPanelSrc, /isReadyRoom/);
    assert.match(roomsPanelSrc, /isBookedRoom/);
    assert.match(roomsPanelSrc, /r\.occupied\s*&&\s*r\.cleaningCategory === 'guest_request'/);
    assert.match(roomsPanelSrc, /isCheckoutCleaningRoom/);
    assert.match(roomsPanelSrc, /isRequiredInspectionRoom/);
    assert.match(roomsPanelSrc, /Required Inspection/);
    assert.match(roomsPanelSrc, /isCheckInTodayRoom/);
    assert.match(roomsPanelSrc, /isCheckOutTodayRoom/);
    assert.doesNotMatch(inventorySrc, /cleaningCategory:\s*'(guest_request|checkout|cycle)'/);
    assert.match(inventorySrc, /effectiveOccupied\s*&&\s*cleaningCategory === 'guest_request'/);
    assert.match(inventorySrc, /isScheduledForToday/);
    assert.match(useDndSyncSrc, /fetchGuestDndState/);
    assert.match(useDndSyncSrc, /updateGuestDndState/);
    assert.match(dndQuickActionSrc, /useGuestDndSync\(room\)/);
    assert.match(dndQuickActionSrc, /dnd\.setDnd\(active, until\)/);
    assert.match(guestPortalSrc, /isServiceEnabled\('DND'\) && \(\s*<GuestDndQuickAction/);
    assert.match(dndServiceSrc, /findByHotelIdAndRoomNumber/);
    assert.match(staysServiceSrc, /setCleaningCategory\("checkout"\)/);
    assert.match(staysServiceSrc, /setReadiness\("inspection_pending"\)/);
    assert.doesNotMatch(staysServiceSrc, /"post_departure"/);
    assert.match(workflowSrc, /isGuestCleaningRequest\(.*\)\s*&&\s*room\.isOccupied\(\)/);
    assert.match(workflowSrc, /isCheckoutDeepCleanRequest/);
    assert.match(workflowSrc, /setCleaningCategory\("guest_request"\)/);
    assert.match(workflowSrc, /setBadgeStatus\(.*"CLEANING"\)/);
    assert.match(roomDtoSrc, /room\.isOccupied\(\)\s*&&\s*"guest_request"\.equalsIgnoreCase/);
    assert.match(roomsPanelSrc, /statusOptions/);
    assert.match(roomsPanelSrc, /drawerRoom\.occupied\s*\?\s*\[/);
  });

  it('FrontDeskConsole top overview KPIs cover all 6 FD sections with direct navigation and no stale/dummy KPIs', () => {
    const fdConsoleSrc = fs.readFileSync(path.join(FRONTEND_SRC, 'components/frontdesk/FrontDeskConsole.tsx'), 'utf8');
    assert.doesNotMatch(fdConsoleSrc, /New Submissions|Open Complaints|Upcoming Events|Overdue Cases/);
    assert.match(fdConsoleSrc, /label:\s*'Check-Ins Pending'/);
    assert.match(fdConsoleSrc, /label:\s*'VIP Guests'/);
    assert.match(fdConsoleSrc, /label:\s*'Rooms Needing Action'/);
    assert.match(fdConsoleSrc, /label:\s*'Guest Requests'/);
    assert.match(fdConsoleSrc, /label:\s*'Lost & Found'/);
    assert.match(fdConsoleSrc, /label:\s*'Active Reminders'/);
  });

  it('Hierarchical Service Visibility covers Admin kill-switches, GM hotel controls, Staff & Guest portal cascades', () => {
    const svcApiSrc = fs.readFileSync(path.join(FRONTEND_SRC, 'lib/serviceVisibilityApi.ts'), 'utf8');
    const useSvcSrc = fs.readFileSync(path.join(FRONTEND_SRC, 'lib/useServiceVisibility.ts'), 'utf8');
    const adminPageSrc = fs.readFileSync(path.join(FRONTEND_SRC, 'app/admin/dashboard/page.tsx'), 'utf8');
    const adminSecSrc = fs.readFileSync(path.join(FRONTEND_SRC, 'components/admin/AdminServiceControlSection.tsx'), 'utf8');
    const gmSvcSrc = fs.readFileSync(path.join(FRONTEND_SRC, 'components/executive/ServiceControlTab.tsx'), 'utf8');
    const execSrc = fs.readFileSync(path.join(FRONTEND_SRC, 'components/executive/ExecutiveConsole.tsx'), 'utf8');
    const fdSrc = fs.readFileSync(path.join(FRONTEND_SRC, 'components/frontdesk/FrontDeskConsole.tsx'), 'utf8');
    const roomsSrc = fs.readFileSync(path.join(FRONTEND_SRC, 'components/frontdesk/RoomsPanel.tsx'), 'utf8');
    const supSrc = fs.readFileSync(path.join(FRONTEND_SRC, 'components/dispatcher-supervisor/DispatcherSupervisorConsole.tsx'), 'utf8');
    const fulSrc = fs.readFileSync(path.join(FRONTEND_SRC, 'components/staff/fulfiller/FulfillerApp.tsx'), 'utf8');
    const guestPrevSrc = fs.readFileSync(path.join(FRONTEND_SRC, 'components/shared/GuestPortalPreview.tsx'), 'utf8');
    const homeDashSrc = fs.readFileSync(path.join(FRONTEND_SRC, 'components/guest/HomeDashboard.tsx'), 'utf8');
    const allSvcSrc = fs.readFileSync(path.join(FRONTEND_SRC, 'components/guest/AllServicesSection.tsx'), 'utf8');
    const reqSvcSrc = fs.readFileSync(path.join(FRONTEND_SRC, 'components/guest/RequestServiceSection.tsx'), 'utf8');
    const profileSrc = fs.readFileSync(path.join(FRONTEND_SRC, 'components/guest/ProfileSection.tsx'), 'utf8');
    const guestProfileSubtabSrc = fs.readFileSync(path.join(FRONTEND_SRC, 'components/guest/GuestProfileSubtab.tsx'), 'utf8');

    for (const key of [
      'EVENT_CELEBRATION',
      'ROOM_SERVICE',
      'DINING',
      'MAINTENANCE',
      'SPA',
      'FRONT_DESK_REQUEST',
      'REMINDER',
      'DND',
      'LOST_AND_FOUND',
    ]) {
      assert.match(svcApiSrc, new RegExp(`['"]${key}['"]`));
    }
    assert.doesNotMatch(svcApiSrc, /FOLIO_EXPRESS_CHECKOUT/);

    assert.match(useSvcSrc, /subscribeHotelFrontDeskStream/);
    assert.match(useSvcSrc, /subscribeGuestFrontDeskStream/);
    assert.match(adminPageSrc, /AdminGlobalKillSwitchPanel/);
    assert.match(adminPageSrc, /HotelServiceAssignmentModal/);
    assert.match(adminSecSrc, /toggleAdminGlobalService/);
    assert.match(adminSecSrc, /toggleAdminHotelService/);
    assert.match(gmSvcSrc, /fetchGmHotelServices/);
    assert.match(gmSvcSrc, /toggleGmHotelService/);
    assert.match(execSrc, /ServiceControlTab/);
    assert.match(execSrc, /isServiceEnabled\('DINING'\)/);
    assert.match(fdSrc, /visibleTabs\s*=/);
    assert.match(fdSrc, /isServiceEnabled\('FRONT_DESK_REQUEST'\)/);
    assert.match(fdSrc, /isServiceEnabled\('LOST_AND_FOUND'\)/);
    assert.match(fdSrc, /isServiceEnabled\('REMINDER'\)/);
    assert.match(roomsSrc, /isServiceEnabled\('DND'\)/);
    assert.match(roomsSrc, /isServiceEnabled\('ROOM_SERVICE'\)/);
    assert.doesNotMatch(roomsSrc, /FOLIO_EXPRESS_CHECKOUT/);
    assert.match(supSrc, /isServiceEnabled\('SPA'\)/);
    assert.match(supSrc, /isServiceEnabled\('MAINTENANCE'\)/);
    assert.match(fulSrc, /tasksServiceEnabled/);
    assert.match(guestPrevSrc, /GUEST_SUBTAB_SERVICE_MAP/);
    assert.match(homeDashSrc, /useGuestPortalServices/);
    assert.match(allSvcSrc, /GUEST_SUBTAB_SERVICE_MAP/);
    assert.doesNotMatch(allSvcSrc, /Folio & Express Checkout/);
    assert.match(reqSvcSrc, /visibleSubtabs/);
    assert.doesNotMatch(profileSrc, /FOLIO_EXPRESS_CHECKOUT/);
    assert.doesNotMatch(profileSrc, /My Folio & Invoice|My Bookings/);
    assert.doesNotMatch(guestProfileSubtabSrc, /FOLIO_EXPRESS_CHECKOUT/);
    assert.match(guestProfileSubtabSrc, /Folio Details/);
    assert.match(guestProfileSubtabSrc, /useGuestPortalServices/);
  });
});
