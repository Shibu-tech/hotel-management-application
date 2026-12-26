# Low-Level Design


The preview integrates main through `c1ec7bf`.
Hotel Management Application

Release snapshot [`b0a03ae`](https://github.com/Shibu-tech/hotel-management-application/commit/b0a03aee406050bfb05acfa5f09fd5ac7305302f) on `main`. [Compare the five commits with the previous main](https://github.com/Shibu-tech/hotel-management-application/compare/75c7e06...b0a03ae) or open the [16-page visual guide](Room-Services-Visual-Guide.pdf). The screenshots use an isolated test hotel and sample stays.

## Catalogue quantity and queue access

A guest request enters the department pool in `QUEUED`. The staff response advertises the `CLAIM` action to eligible fulfillers. The existing request lock and version check prevent competing claims. The fulfiller submits `SUBMIT_INSPECTION`, which persists `AWAITING_INSPECTION` and its event. Only the department supervisor can approve with `COMPLETE` or send it back with `RETURN_FOR_REWORK`, which preserves the assignee. Approved work follows the existing completion and folio logic. V20 stores validated inspection photos on the submission event. Work queues carry a photo count for supervisors. A separate endpoint serves each image to a supervisor in the same hotel and department.

The catalogue offer includes the current stay’s normalized check-in date and checkout instant. The guest calendar highlights the stay and uses the existing IST scheduling window to enable dates. The workflow still validates the full timestamp against checkout on submission.

[V19](../backend/src/main/resources/db/migration/V19__room_service_quantity.sql) adds `quantifiable` to catalogue items with a false default, and `quantity` to requests with a default of one and a 1–20 constraint. Older clients can omit quantity. The workflow validates the submitted quantity against the current catalogue item while processing the order. The server persists it on the request and includes it in the guest and staff responses. Price and quota apply once per request.

The operational list returns an empty result for the GM and uses department IDs for supervisors and fulfillers. Its action endpoint also excludes the GM. Cleaning goes to Housekeeping. Other catalogue requests go to Room Service when active and otherwise fall back to Housekeeping. The GM catalogue has no operational request feed.

## RDS service preview

The guest room service form opens [ServiceClock](../frontend/src/components/guest/ServiceClock.tsx) in a modal dialog. Its [scoped styles](../frontend/src/components/guest/ServiceClock.module.css) use the guest theme colors. The dial displays 12-hour time and returns a 24-hour local value to the form. The form supplies the current minute rounded up and the stay checkout in IST. The clock rejects selections outside those bounds and leaves the saved time unchanged on dismissal.

See the [runbook and browser report](service-rds-runbook.md). The main release evidence below predates this preview.

[V21](../backend/src/main/resources/db/migration/V21__service_categories.sql) stores scoped category codes, names, normalized unique names and routing kinds. SERVICE and CLEANING exist as built-ins with hotel-local label overrides. The API validates the category and locks custom rows during writes. Unused custom categories can be removed. Legacy specifications are preserved with an empty default. New services are active in SQL and the application. New requests snapshot the guest name for staff. Guest views exclude staff notes, actor identities in history and employee IDs.

The guest catalogue returns checkout as an instant, calculated by the existing reminder parser using the occupied room. Date-only stays default to 11:00 hotel time. The picker uses IST and sends an ISO offset timestamp or the literal “As soon as possible”. The server rechecks the stay, current time, checkout and price before posting. Invalid times return 400. Requests retain an IST display timestamp. Stream updates have visible-tab polling fallbacks of 10 seconds for tasks and 15 seconds for offers. Guest activity refreshes after submission.

## Release verification

The [visual guide](Room-Services-Visual-Guide.pdf#page=16) combines captures from the catalogue build, the blocker and GM navigation retests, and the merged guest workflow. The earlier captures document the feature tests at those stages. The merged smoke test covered the guest scan, maintenance request, GM editor history, complimentary publication and combined activity view.

| Evidence | Result | Scope |
| --- | --- | --- |
| Merged frontend | 60 tests passed, TypeScript and production build passed | Local build and test suite |
| Merged backend | 67 tests passed | Spring tests with H2 |
| Schema migration | V13 ran twice on PostgreSQL-compatible PGlite using synthetic balances | Manual posting remains a risk. See the table below. |
| [Vercel deployment](https://vercel.com/solariseodisha/hotel-management-application/zJQReX4brv9asfWKbKwMN2LnDNYD) | GitHub reported success for `b0a03ae` | Backend deployment, production schema and live balances remain unverified. |

### Supervisor handoff evidence

The fulfiller previously changed only local state. In the retest, **Confirm Blocker** saved the reason against request `RS-7237CDEB-16C`. The Housekeeping supervisor saw the same reference in **Escalations → For Me** with the reason “Room locked / no answer”. Acknowledge keeps it open. Returning it to the queue or resolving it removes the active escalation. [Pages 11–12](Room-Services-Visual-Guide.pdf#page=11) pair the submission and supervisor views with guest results.

![Housekeeping queue showing the escalated blanket request, its reason and supervisor actions](evidence/b0a03ae/supervisor-queue.jpg)

### Historical folio reconciliation

[PostgresSchemaBootstrap](../backend/src/main/java/com/hotel/backend/config/PostgresSchemaBootstrap.java#L721-L729) runs [V13](../backend/src/main/resources/db/migration/V13__room_service_folio.sql) at startup and logs a warning on failure. The migration initializes `folio_posted` to false for historical requests. It matches the hotel and billing stay, marks eligible requests and adds their summed minor units divided by 100 to the stored balance. A manual adjustment has no request flag.

| Synthetic case | Before | Expected after two runs | Observed after two runs |
| --- | ---: | ---: | ---: |
| ₹125.50 outstanding | ₹2,000.00 | ₹2,125.50 | ₹2,125.50 |
| ₹125.50 already included manually | ₹2,125.50 | ₹2,125.50 | **₹2,251.00** |
| Cancelled request | ₹2,000.00 | ₹2,000.00 | ₹2,000.00 |
| Settled stay | Settled | Settled | Settled |

The first run can duplicate a manual charge. Repeating the migration skips rows already marked as posted. For a live reconciliation, compare the pre-migration balance and adjustments with each open stay’s service references and check the backend bootstrap logs. The test did not change production data.

## Architecture and entry points

The application is a multi-hotel platform with a Next.js frontend and a Spring Boot REST API. PostgreSQL holds hotels, employee accounts, departments, inventory, current room stays, and room service requests. A tenant-keyed browser store handles booking simulation and most operational workflows.

| Component | Responsibilities |
| --- | --- |
| Next.js 15.5 / React 19 | App Router pages mount login, guest, hotel website, staff and platform admin experiences. The root layout supplies i18n, authentication and DemoProvider contexts. TypeScript 5.9 and Tailwind 3 support the UI. |
| Frontend API clients | authApi.ts wraps credentialed fetch and error parsing. Guest, employee, room, stay and QR clients map UI operations to REST calls. On cross-origin HTTPS deployments the Next.js rewrite can forward same-origin /api requests. |
| Spring Boot 3.4 / Java 17 | Controllers bind requests and enforce access. Transactional services coordinate rules and persistence. Spring Data JPA repositories scope queries by hotel where required. ZXing renders property QR PNGs. |
| PostgreSQL and browser storage | PostgreSQL is authoritative for API-backed records. DemoProvider manages local queues, bookings and other operational records in React state, with localStorage persistence within the browser. |

### Route map

- **/ and /hotel, /hotel/{slug}.** Public HotelWebsite via HotelPreview, including catalog and demo booking.
- **/login and /admin/dashboard.** Staff sign-in, password-change gate and platform administration.
- **/{hotelId}.** Resolves a numeric hotel ID and mounts passwordless GuestQrLoginView.
- **/hotel/{slug}/{role}.** Guarded staff dashboards and a special guest portal route. Backend redirects use gm, supervisor, front-desk and fulfiller role segments. /guest/portal is an additional entry to the guest view.
- **/staff/{role}.** Legacy URL redirects to /login.

Code references. frontend/src/app, components/staff/RoleDashboard.tsx, components/shared/HotelPreview.tsx and lib/authApi.ts. backend/pom.xml.

## Persistent data model

The model uses numeric primary keys. The hotel slug scopes most staff-facing URLs, and numeric hotel IDs identify properties on QR and platform-admin endpoints.

| Entity / table | Key fields | Relationships and constraints |
| --- | --- | --- |
| Hotel / hotels | name, slug, active, contact email, phone, address, timestamps | Unique slug. Owns tenant users, departments, rooms and floors. |
| User / users | email, BCrypt password, fullName, role, employeeCode, active, mustChangePassword, failed attempts, lockedUntil, tokenVersion | Email is unique. hotel_id can be null for platform admin. department_id is optional at schema level. The employee service checks employee-code uniqueness within the tenant. |
| Department / departments | name, active, timestamps | Required hotel FK. Unique hotel and name pair. Employees reference the department ID. Create/update also apply service-level name checks. |
| Floor / floors | floorNumber, name, wing, timestamps | Required hotel FK. Unique hotel and floor number pair. |
| Room / rooms | roomNumber, floor, type fields, readiness, occupied, DND, badge, guest identity and contact, bookingRef, stay dates, folio balance, VIP, cleaning fields, PIN | Required hotel FK. Unique hotel and room number pair. Floor is a stored number. The active or expected stay is represented on this room row. |
| RoomServiceRequest / room_service_requests and room_service_events | Request UUID, hotel and department IDs, room and stay reference, status, assignee, timestamps, version and ordered actor events | Guest reads are scoped to the verified stay. Staff reads are scoped to hotel and role. Staff notes are visible only on staff views. |

### Lifecycle and integrity

Hotel provisioning creates the hotel and its general manager with a temporary password, and provisions standard departments. Hotel deletion removes tenant rooms, floors, users and departments before removing the hotel. Floor deletion removes the rooms on that floor. Room creation can provision a missing floor.

Stay dates and the room folio balance are string fields. The browser has separate models for stay records, web bookings and itemized folios. Room occupancy records represent current access and are cleared as a stay ends.

Code references. backend/src/main/java/com/hotel/backend/model, repository, service/AdminHotelService.java and service/HotelRoomService.java. backend/src/main/resources/schema.sql and db/migration/V1__auth_departments_employee_accounts.sql.

## Authentication and access control

**Staff sign-in.** AuthController passes the submitted email, password and client IP to AuthService. The service applies rate limits, looks up a normalized email, checks BCrypt credentials and enforces account and hotel status. It records failed attempts and lockout on the user. Success returns the session profile and role redirect, and sets an HttpOnly JWT cookie.

**Request authorization.** JwtAuthenticationFilter reads the staff cookie or Bearer token, validates it and reloads the current user and hotel status. It compares tokenVersion with the current user record before populating the security context. TenantAuthorizationService checks the requested hotel and role at the controller boundary. Browser mutations use the XSRF-TOKEN cookie and X-XSRF-TOKEN request header under the configured CSRF rules.

| Operation | Permission |
| --- | --- |
| Hotel administration and all-property QR list | Platform ADMIN. |
| Property QR and employee or department changes | Platform ADMIN or that property's GENERAL_MANAGER. |
| Department list | Platform ADMIN or authenticated employee of that property. |
| Room and floor inventory read | Platform ADMIN or that property's GENERAL_MANAGER, FRONT_DESK, SUPERVISOR or FULFILLER. |
| Inventory and stay changes | Platform ADMIN or that property's GENERAL_MANAGER, FRONT_DESK or SUPERVISOR. |
| Guest portal | Separate guest cookie validated against the currently occupied room and stay reference. Public hotel metadata is available before guest sign-in. |
| Room service requests | Verified guest for their room and stay. Housekeeping fulfillers can claim or work their own requests. Same-department supervisors handle escalations. The hotel’s Front Desk and GM have read access. |

### Account lifecycle

Temporary credentials set mustChangePassword. The frontend gates protected pages until the password change finishes. Logout, password changes and account credential administration use token versioning to invalidate old staff sessions. Employee status and hotel activation also affect whether a JWT still resolves to an active session. Forgot-password returns a generic acknowledgment and records the inquiry. Credential resets are manager or admin actions.

Code references. backend security/{SecurityConfig,JwtAuthenticationFilter,JwtUtil,TenantAuthorizationService}.java and service/{AuthService,HotelEmployeeService,AdminHotelService}.java. frontend lib/{authApi,authContext} and components/auth/ProtectedRoute.tsx.

## REST contract and error handling

All paths below are relative to **/api**. Method names are listed with their route suffix. A base path used alone is shown as “base”.

| Base path | Methods and outcomes |
| --- | --- |
| /health | GET base returns liveness status, service name, timestamp and message. |
| /auth | POST /login and /change-password return AuthResponse and set or rotate the cookie. GET /me returns the profile. POST /logout revokes the session and clears the cookie. POST /forgot-password acknowledges the request. |
| /guest-auth | POST /login takes hotelId and identifier and returns GuestSessionResponse. GET /session verifies the cookie. GET /spa-services returns active hotel spa services with rates resolved for the guest's room type. POST /checkout ends room access. POST /logout clears the guest cookie. |
| /admin/hotels | GET and POST base list/provision properties. PUT /{id} edits it. DELETE /{id} removes it. PATCH /{id}/toggle-active updates its availability. POST /{id}/reset-gm-password returns temporary credentials. |
| /hotels | GET /public-list, /{hotelId}/public, /{slug}/public-staff and /{slug}/public-spa expose non-sensitive property metadata, staff presets and active spa catalogs. GET /qr lists managed QR metadata. GET /{hotelId}/qr, /{hotelId}/qr/url and /{hotelId}/qr/download return PNG, URL details and attachment respectively. |
| /hotels/{slug}/spa/services | GET lists the hotel spa catalog, categories and room types. POST base, PUT /{serviceId}, PATCH /{serviceId}/availability and DELETE /{serviceId} let the General Manager manage spa services and switch between Uniform (Case 1) and Room-Type-Specific (Case 2) pricing. |
| /hotels/{slug}/spa/categories | POST adds a custom spa category and DELETE removes a category (with optional service reassignment or removal), syncing changes live to Add Spa Service and the Guest Portal. |
| /hotels/{slug}/employees | GET and POST base list/create employees. GET and PUT /{employeeId} read/update. PATCH /{employeeId}/status toggles the account. POST /{employeeId}/reset-password issues temporary credentials. |
| /hotels/{slug}/departments | GET and POST base list/create. PUT /{departmentId} updates. PATCH /{departmentId}/status toggles active status. |
| /hotels/{slug} | GET /rooms returns HotelInventoryResponse with floors and rooms. POST /rooms and /floors create records. DELETE /rooms/{roomNo} and /floors/{floor} remove them. |
| /guest-auth/room-service | GET lists the verified stay’s requests. POST creates a queued request with a client request UUID. POST /{id}/actions lets the guest cancel a queued request. |
| /hotels/{slug}/room-service | GET lists requests visible to the staff role. POST /{id}/actions takes action, version and an optional or required note depending on the action. |
| /hotels/{slug}/stays | POST base upserts a stay. POST /{roomNumber}/check-in, /{roomNumber}/check-out and /move change occupancy. PATCH /{roomNumber}/folio-balance updates the balance. These return RoomDto. |

Create endpoints typically return HTTP 201 and deletes return 204. GlobalExceptionHandler maps validation to 400, bad credentials to 401, forbidden access to 403, missing records to 404, state conflicts to 409, account lockout to 423 and throttling to 429. Request validation can include field errors. Unexpected exceptions return a generic 500 response.

Code references. backend/src/main/java/com/hotel/backend/controller and dto. frontend/src/lib/*Api.ts.

## Request and response models

Controller DTOs define the JSON shapes. Services perform data-dependent rules such as email uniqueness, active-department checks and contact conflicts. The fields here are the ones callers need to trace the main workflows.

| DTO | Key request fields and contract |
| --- | --- |
| LoginRequest / AuthResponse | Submit email and password, with optional hotelSlug. Read the user identity, role, hotel context, mustChangePassword and redirectUrl. The separate HttpOnly cookie carries the staff JWT. |
| CreateHotelRequest | Supply name, slug, gmName, gmEmail and password. Optional contactEmail, contactPhone and address populate public and admin metadata. Slug permits lowercase letters, digits and hyphens. |
| CreateEmployeeRequest | Supply fullName, email and role. departmentId is required for roles that need a department. employeeCode and initialPassword are optional. EmployeeCredentialResponse returns the employee and temporary password. |
| UpsertStayRequest | Supply roomNumber and guestName, plus guestEmail or guestPhone. category distinguishes arriving, in_house and departing. Optional room type/floor, stay dates, duration, bookingRef, folioBalance and VIP fields populate the room record. |
| MoveStayRequest | Supply fromRoomNumber and toRoomNumber. Optional destination floor/type fields help provision the target. Guest and stay fields can supply fallback values when source data is missing. |
| GuestLoginRequest / GuestSessionResponse | Send hotelId and identifier. The response supplies hotel ID/name/slug, room and guest identity, contact and room context for the portal. A separate cookie represents the session. |
| HotelInventoryResponse / RoomDto | Inventory groups floor and room records. RoomDto supplies the room number, floor, classification, readiness, occupancy and current guest fields used by staff views. |

### Service identifiers

A tenant slug identifies hotel-scoped employee, department, inventory and stay endpoints. Employee and department item paths use numeric row IDs. Stay actions use hotel slug and room number. A web booking reference in browser state and the reference in an authenticated room session serve different purposes. Guest session verification uses the current reference on the room row.

Code references. backend/src/main/java/com/hotel/backend/dto and service/{HotelStayService,HotelEmployeeService,GuestAuthService}.java. frontend/src/lib/{authApi,hotelEmployeesApi,hotelStaysApi,guestAuthApi}.ts.

## Room and guest session lifecycles

| Operation | Backend transition and session effect |
| --- | --- |
| Register a stay | Front-desk UI submits UpsertStayRequest through hotelStaysApi. HotelStayService requires a guest name and valid email or phone, checks contact conflicts and finds or provisions the room. Expected stays are unoccupied with the EXPECTED badge. An in-house stay is occupied and eligible for guest login. |
| Check in | The expected room becomes occupied and ready. A new stay reference and PIN are set. The guest can enter after signing in with the registered identifier. |
| Authenticate guest | The QR destination resolves the hotel ID and opens the guest sign-in. GuestAuthService rate limits the request and matches normalized contact against occupied rooms at the selected property. A separate HttpOnly guest cookie carries a signed JWT tied to hotel ID, room number, stay reference and identifier. |
| Revalidate session | The portal periodically requests the live session. The server checks token type and signature, active hotel, occupied room, current stay reference and registered contact. An expected arrival receives an access-denied response at login. |
| Move room | A transaction clears and marks the source room dirty where it exists, then assigns the guest and a new stay reference to the destination. The old token fails verification. The guest signs in again to obtain destination access. |
| Check out | Staff checkout and guest express checkout use the stay service to clear guest and access fields, set vacant/dirty with a CLEANING badge, and rotate the PIN. Guest express checkout also clears the guest cookie. Guest logout clears its cookie and leaves the stay active. |

### Inventory and front-desk integration

Front-desk and GM room views share RoomsPanel. API inventory is merged with frontend room and stay view models. The UI maintains local operational context such as notes and itemized folio details. The room balance can be patched on the server independently of the browser's itemized folio.

Property QR endpoints use ZXing and encode a frontend URL ending in the numeric hotel ID. Admin can manage any property's QR. A GM can manage their own. The public URL serves as a hotel identifier. The guest session requires a separate credential match.

Code references. backend service/{HotelStayService,GuestAuthService,GuestContactHelper,QRCodeService}.java and controller/GuestAuthController.java. frontend components/frontdesk/{StaysPanel,RoomsPanel}.tsx, lib/{hotelStaysApi,inventoryRooms}.ts and components/shared/GuestPortalPreview.tsx.

## Room service workflow

The Room Service catalogue submits cleaning and amenity requests to the backend. The API verifies the guest session and uses its hotel, occupied room and stay reference. Cleaning uses Housekeeping. Standard requests prefer an active Room Service department and fall back to Housekeeping. Reusing the same submission UUID from the same stay returns the original request. A booking reference belongs to one room session and a subsequent occupant only sees their own requests.

| Actor | Transition | Result |
| --- | --- | --- |
| Guest | Submit → queued. Queued → cancelled. | The routed department can see and claim queued work. A guest can cancel before a claim. |
| Fulfiller | Queued → assigned → in progress → completed. Assigned or in progress → escalated. | The assignee is the only fulfiller who can start, complete or escalate their work. An escalation requires a reason. |
| Supervisor | Escalated → under review → queued or completed. Direct resolution is also allowed. | Acknowledge keeps the issue open. Requeue requires instructions and clears the assignee. Resolve requires a note. Assignment uses the Task tab. |
| Stay lifecycle | Checkout or move → cancel outstanding room requests. | Open requests for the old room session end. The staff timeline records the closure. |

Writes lock the request row and check the client version before changing status and appending an event. A stale action returns 409. The action response updates its originating screen and other open views poll approximately every three seconds. Guest My Activity and the home pending timeline read the same records as the fulfiller Tasks, supervisor Task and Escalations, and front desk Requests views. Guest event history exposes the statuses and times, with staff authors and notes restricted to staff views. The catalogue section below describes server-priced requests and folio postings.

**Blocker handoff.** [FulfillerTasksTab](../frontend/src/components/staff/fulfiller/FulfillerTasksTab.tsx) previously applied a browser-local task update to a server request. For hotel Housekeeping requests it now checks `availableActions` and sends `POST /api/hotels/{slug}/room-service/{id}/actions` with `action: ESCALATE`, the request version and the selected reason in `note`. A custom note must contain text and is limited to 500 characters. While the request is pending the form disables submission. Failure keeps the dialog open with an error. Only a successful response closes it and confirms the escalation. The API accepts text only. Photo evidence stays on local tasks.

**Supervisor queue.** [DispatcherSupervisorConsole](../frontend/src/components/dispatcher-supervisor/DispatcherSupervisorConsole.tsx) uses the same hotel-scoped `useRoomServiceRequests` feed for Task, the navigation badge and [Escalations → For Me](../frontend/src/components/dispatcher/DispatcherEscalationsTab.tsx). Poll results cannot overwrite a newer request version. The queue counts `ESCALATED` and `UNDER_REVIEW` records alongside local blockers. It displays the latest escalation reason and the actions allowed by the server. Requeue, reassignment, cancellation and completion remove the active blocker even when its history still contains an escalation. Archiving a catalogue item leaves existing requests actionable. See the [browser evidence on pages 11–12](Room-Services-Visual-Guide.pdf#page=11).

Code references. [RoomServiceWorkflow](../backend/src/main/java/com/hotel/backend/service/RoomServiceWorkflow.java), [RoomServiceController](../backend/src/main/java/com/hotel/backend/controller/RoomServiceController.java), [request views](../frontend/src/components/shared/RoomServiceRequests.tsx) and [V2 migration](../backend/src/main/resources/db/migration/V2__room_service_workflow.sql).

## GM room services catalogue and folio

### Catalogue and access

The Housekeeping supervisor console mounts the shared catalogue in its **Room Services & Cleaning** sidebar section when room service is enabled. The **Task** section renders the department queue.

`RoomServiceCatalogTab` uses one add/edit dialog, a visibility switch and a removal confirmation. The browser accepts up to four JPEG, PNG or WebP files of up to 10 MB each and resizes them to WebP for storage. The API validates the ordered photos and pricing settings. The GM and guest views use the same `ROOM_SERVICE` permission as the backend. Widgets in each tab share a front desk event stream per URL and close it when the final listener leaves.

| Method and path | Contract |
| --- | --- |
| GET and POST `/api/hotels/{slug}/room-service/categories` | GM or Housekeeping supervisor reads the list. GM creates a name and routing kind. |
| PUT and DELETE `/api/hotels/{slug}/room-service/categories/{code}` | GM renames a category or removes an unused custom category within the hotel. |
| GET and POST `/api/hotels/{slug}/room-service/catalog` | The hotel GM or Housekeeping supervisor can list and create items. Creation always sets active. The GM alone can edit visibility. |
| PUT and DELETE `/api/hotels/{slug}/room-service/catalog/{id}` | Update settings or archive a hotel-owned item while retaining its request history. |
| GET `/api/guest-auth/room-service/catalog` | Use the verified guest’s current hotel and stay to return active services with the remaining allowance and next price. |
| POST `/api/guest-auth/room-service` | Submit a request UUID, service ID, expected price, preferred time and note. The server checks availability and rejects stale prices before creating work. |
| GET `/api/guest-auth/room-service/folio` | Return non-cancelled paid requests for this billing stay with ID, title, amount in minor units and date. |
| GET `/api/hotels/{slug}/rooms/{roomNumber}/room-service-folio` | Return the same lines for an occupied room to active Front Desk or GM staff in the matching hotel. |

### Usage and posting

Migration V11 stores hotel-owned catalogue settings, the billing stay UUID, service ID, usage date and price snapshot. The server counts non-cancelled requests per hotel, billing stay and service. Daily quotas also filter by the request date in `Asia/Kolkata`. Unlimited services cost zero. Quota services cost zero until the allowance runs out. Other requests use the configured INR price. The guest catalogue refreshes after submission and polls for changes. If the amount changes, the guest must review it again.

`RoomServiceWorkflow` locks the room, rechecks the guest session and checks for a duplicate request UUID before pricing under the catalogue lock. Posting the request and adjusting the stored room balance share one transaction. Cancellation reverses the charge and restores eligibility. During a move the billing stay UUID follows the guest, room credentials rotate and cancelled open work is deducted from the transferred balance. Guest Profile, the Front Desk room drawer and the Stays checkout dialog separate catalogue charges from the tariff when itemizing the total. If the staff breakdown is unavailable, checkout retains the inventory balance.

The PostgreSQL bootstrap runs V11 and V13 before schema validation. [V13](../backend/src/main/resources/db/migration/V13__room_service_folio.sql) adds `folio_posted` and posts unflagged positive, non-cancelled charges once for matching occupied stays. It skips balances marked settled or house account. Review any manual adjustments to existing stays before rollout because the previous version displayed charges without increasing the stored balance.

## Browser state and operational workflows

**Guest scan and activity.** The hotel role route renders on demand in production, and the guest page reads its room and token from the current request. The scan page caches public hotel details per hotel in sessionStorage for five minutes. Manual retry bypasses the cache. The lookup retries HTTP 429, 502 and 503 responses. The maintenance form uses the stay checkout time to constrain preferred visits. GuestPortalPreview anchors mobile notifications below the header. ActivitySection lists maintenance tickets alongside tracked room service orders.

**Integration with main.** The GM policy editor and removal confirmation use the GM popup stack. [Role policies](../frontend/src/lib/rolePoliciesApi.ts) use hotel-scoped management routes and `GET /api/policies/me` for staff. [Guest DND](../frontend/src/components/guest/GuestDndQuickAction.tsx) uses `GET` and `POST /api/guest-auth/dnd` with an optional end time. The guest assistant requires `AI_ASSISTANT` and stays hidden on room service and cleaning screens. Housekeeping and Wellness load server tasks through the shared request hook, preserving the Housekeeping escalation flow and the Wellness department filter.

**GM navigation.** [RoleDashboard](../frontend/src/components/staff/RoleDashboard.tsx) mounts [GmNavigation](../frontend/src/components/executive/GmNavigation.tsx) for the GM and executive viewer, keyed by hotel. Dashboard sections and popup layers share one history stack. A new section or popup adds an entry. Choosing a section from the mobile drawer replaces the drawer entry. Closing a popup unwinds its entry. The shared Rooms panel keeps its separate Front Desk history handler outside GM mode.

Browser history stores a dashboard instance marker, tab and depth. Popup contents stay in memory. Back hides the top layer, and Forward can restore it in the same session. Explicit dismissal and submission discard the forward snapshot. Temporary credentials are excluded from restoration. Navigation uses browser history events, keyboard shortcuts and an [edge swipe fallback](../frontend/src/components/executive/gmGesture.ts). The fallback requires one finger starting within 24 CSS pixels of a side, moving inward at least 72 pixels and at least twice as far horizontally as vertically. It ignores text entry controls.

**Popup handling.** Backdrop clicks dismiss the current layer without invoking save, delete or sign-out. The native room service dialog checks its bounds because browser backdrop clicks target the dialog itself. Room service uploads and saves lock dismissal until they finish. Dining and spa use [ConfirmRemoval](../frontend/src/components/executive/ConfirmRemoval.tsx) instead of browser confirmation prompts. QR download errors display inline. These changes require no new API or database migration.

**State and persistence.** DemoProvider exposes state and mutation actions through useDemo. DemoState contains role-indexed WorkItems, notifications, in-app feed, inventory overlays, bookings, folios, policy and workflow settings, guest requests, staff demo records and audit data. The current slug selects a localStorage key of the form hotel_tenant_{slug}_v1. The default/demo hotel has a legacy key. The provider hydrates saved state or seed data and saves snapshots as state changes.

**Other service requests.** submitGuestRequest creates a task ID and guest-facing reference, adds history, routes concierge or uncategorized intake to Front Desk as Received, and sends categorized work to the dispatcher/supervisor open pool as Unassigned. It can append a folio charge and notify eligible fulfillers. Safety maintenance requests also produce an escalated GM item. Role queues, activity and reports consume these local records.

**Assignment and completion.** Dispatch can assign, reassign, link duplicates or escalate. The auto-assign path checks active on-duty fulfillers in the relevant department, excludes staff at capacity, and considers floor-zone fit and workload. A fulfiller can also claim eligible open-pool work, update progress, add evidence, report a blocker or request reassignment. Supervisor actions cover inspection, corrective reopen and escalation. Legacy and unified queue arrays coexist in the store.

**Financial and safety workflows.** Browser reducers track guest refunds and compensation, front-desk review, information requests, forwarding to GM/Finance and resulting outcomes. Safety workflows track intake, validation, approval, broadcast, acknowledgement and resolution in local state. These actions also feed local notifications and audit entries.

**State boundary.** A local write affects the current browser profile. API data supplies authoritative hotel, account and active-stay records. A front-desk operation can update both stores through separate calls, so the UI and API can diverge after an interrupted operation. Cross-device task coordination, durable audit history and concurrent queue claims would require server persistence and coordination.

Code references. frontend/src/lib/{store,frontDesk,frontDeskRooms,financialClaims,emergencyBroadcast,policies} and frontend/src/types/demo.ts. DispatcherSupervisorConsole, FulfillerApp and ExecutiveConsole consume these workflows.

## Public booking and configuration

**Booking path.** HotelWebsite and RoomExplorer collect dates and party size. BookingWizardModal validates the room selection, guest contact and card input. bookings.ts checks date overlaps against local room and stay data, selects an eligible room, calculates pricing and simulates payment. An available simulated property-management system (PMS) confirms the booking and creates an expected stay in DemoState. A PMS interruption can leave a payment simulated as captured with confirmation pending.

**Manage booking.** ManageBookingModal looks up local records by reference and handles changes, pricing differences, cancellation quotes, pre-arrival consent and early check-in requests. A local booking or pending sync record is separate from the PostgreSQL room state used to grant guest portal access. Front-desk stay operations have their own API path.

### Runtime and verification

| Area | Configuration or evidence |
| --- | --- |
| Frontend | Root npm scripts delegate to frontend. NEXT_PUBLIC_API_URL and optionally BACKEND_INTERNAL_URL drive the API client and rewrite. NEXT_PUBLIC_DEV_QUICK_ACCESS controls dev-only credential autofill. |
| Backend | Spring runs on PORT (default 8080). DATABASE_URL, DATABASE_USERNAME and DATABASE_PASSWORD select PostgreSQL. JWT, cookie, CORS, login throttling and QR settings are environment driven. |
| Schema | Hibernate defaults to validate. Backend resources contain a schema and an auth/department migration script. The PostgreSQL startup bootstrap prepares the room service tables before Hibernate validation. The repository also has separate schema snapshots and backup files. |
| Tests present | Spring tests use H2 and cover authentication, employee lifecycle, isolation, guest stays QR behavior, and room service routing, role isolation, version conflicts and stay closure. The frontend auth/account suite covers API wiring, cookie handling, route protection and guest integration with source assertions and mocked fetches. |

### Implementation constraints

The source contains credential and signing defaults in backend configuration. Production safety depends on environment-managed values. Guest login uses contact matching against an occupied room and rate limits. There is no proof-of-possession step such as OTP. Public booking, simulated payment and PMS, browser-local booking folio simulations and local operational audit entries have no corresponding persistence in the reviewed REST API.

Code references. frontend components/hotel/{BookingWizardModal,ManageBookingModal}.tsx, lib/bookings.ts and next.config.mjs. backend application.properties, pom.xml and test resources. frontend/tests/auth-and-accounts.test.mjs.
