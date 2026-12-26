# Implemented Features


The preview integrates main through `c1ec7bf`.
Hotel Management Application

Release snapshot [`b0a03ae`](https://github.com/Shibu-tech/hotel-management-application/commit/b0a03aee406050bfb05acfa5f09fd5ac7305302f) on `main`. [Compare the five commits with the previous main](https://github.com/Shibu-tech/hotel-management-application/compare/75c7e06...b0a03ae) or open the [16-page visual guide](Room-Services-Visual-Guide.pdf). The screenshots use an isolated test hotel and sample stays.

## Room service quantity and routing

The GM uses the plus button to add categories and the category row menu to rename or remove custom categories. Housekeeping supervisors can select categories and create services. Both editors can enable quantities. Compact guest cards place photos and carousel arrows on the left, with details and ordering controls on the right. Guests can request 1–20 items when quantity is enabled. Pricing and allowances apply per request.

Guest room-service requests appear under **Open to Claim** for eligible department fulfillers. A fulfiller can claim a request or receive a supervisor assignment. **Submit for inspection** keeps the request open. A supervisor can approve it from **Task → Room service inspections** or return it to the same fulfiller with instructions. Guest activity shows **Awaiting inspection** until approval. Fulfillers can attach up to three optional photos. The department supervisor can see and open the proof images while reviewing the request. The custom timing calendar highlights the stay from check-in through checkout and disables elapsed dates.

The department supervisor and fulfillers see the requested quantity, room and time. GM retains catalogue controls and receives no operational room service tasks. See the [local runbook and browser report](service-rds-runbook.md#quantity-and-routing-preview).

## Service updates on the local RDS preview

The [RDS runbook and verification report](service-rds-runbook.md) supersedes the older PDF for the service editor, department routing and guest timing. The PDF captures the earlier release.

- **GM** can add, rename or remove unused custom categories from the editor. Choose the routing group when creating a category. Renaming preserves the group and all service links. The GM manages the catalogue. Assigned supervisors and fulfillers handle department requests.
- **Housekeeping supervisor** can open **Room Services & Cleaning** from the sidebar and create a service under an existing category. The **Task** section holds the operational queue. Category administration, editing, archiving and visibility changes stay with the GM. New services start active. The editor omits specifications and visibility.
- **Guest** can request immediate service or choose an IST time through checkout. **Preferred time** defaults to **ASAP**. Select **Custom timing** to pick a date and use the clock. Tap, drag or use the arrow keys on the focused dial. **OK** applies the selection and **Cancel** preserves the previous time. Only **Confirm request** sends the order. My Activity shows the assigned staff name, time and status. Staff notes remain private.
- **Department staff** receive their own requests. Supervisors assign or reassign registered staff. The assigned fulfiller accepts, starts and completes work, with an optional staff note.

## Room services release

| Change | What staff and guests can do | Visual evidence |
| --- | --- | --- |
| Catalogue and pricing (`158d752`) | Manage room services and cleaning together. Upload photos, set visibility and choose unlimited free use, a daily or stay allowance, or a price from the first request. Guests must review a changed quote before ordering. | [Pages 2–7](Room-Services-Visual-Guide.pdf#page=2) |
| Room bill (`158d752`) | Compare the same ₹125.50 linen charge in Guest Profile and Front Desk after one complimentary use. Selecting a bill previews the amount to collect. | [Pages 8–9](Room-Services-Visual-Guide.pdf#page=8) |
| Staff handoff (`2ce7c33`) | Claim and accept work, report a blocker, then acknowledge, return or resolve it as a supervisor. The guest sees progress while the reason stays with staff. | [Pages 10–12](Room-Services-Visual-Guide.pdf#page=10) |
| GM dialogs (`f7e6c13`) | Click outside or press Escape to dismiss. Back hides the top dialog. Forward restores a draft hidden with Back in the same session. | [Page 13](Room-Services-Visual-Guide.pdf#page=13) |
| Integrated updates (`2eb65c8`, `b0a03ae`) | Retain staff policies, hotel service controls and Wellness task filtering. Retry hotel lookup, submit a maintenance ticket and track it alongside a room service request. | [Page 14 shows the combined activity view](Room-Services-Visual-Guide.pdf#page=14) |

**Billing caution.** A historical service charge already added manually can be added again by the migration. [Page 15](Room-Services-Visual-Guide.pdf#page=15) shows a synthetic example. Live balances were not inspected.

### Guest and GM screenshots

**Guest → My Activity.** Room 101 shows an unassigned AC issue and Preview towels waiting for room service. These two rows confirm submission. The navigation badge reads 3 while the list counts 2, so use the individual references to identify these requests.

![Guest My Activity showing separate maintenance and room service references](evidence/b0a03ae/guest-activity.jpg)

<details>
<summary>GM → Add service after Back and Forward</summary>

The restored name is “Forward test draft”. Saving or explicitly dismissing the editor clears the forward copy. The draft is held in memory.

![Restored GM service editor with the draft name and visibility switch](evidence/b0a03ae/gm-draft.jpg)

</details>

[See the supervisor queue and migration test results in the design document](low-level-design.md#release-verification).

## Platform administration and staff accounts

This inventory describes implemented application behavior. **API-backed** capabilities use Spring Boot and PostgreSQL where they persist records. **Browser-local** capabilities use React state and localStorage, with simulated integrations where indicated. **Hybrid** capabilities combine both.

| Feature area | Delivery | Implemented behavior |
| --- | --- | --- |
| Property administration | API-backed | List, create, edit, suspend/reactivate and delete properties. Provision a general manager with the property and reset that manager's password. View property contact details and identifiers. |
| Hotel discovery | API-backed | List public properties, resolve a property from its numeric ID and load public staff presets for login. |
| Staff authentication | API-backed | Email/password login, role-specific redirects, cookie session, current-user lookup and logout. Invalid-login throttling and account lockout. Protected hotel and admin routes. |
| First sign-in and resets | API-backed | Show temporary credentials when provisioning or resetting supported accounts. Prompt for password change before opening protected pages. The forgot-password form records an inquiry and gives a generic response. |
| Staff roster | API-backed | GM can list, create, view, update, activate/deactivate and reset hotel employee accounts. Assign roles and departments. The service validates employee identity and eligible department assignments. |
| Departments | API-backed | Standard department initialization and backfill, department list, creation, rename/update and active-status toggle. |
| Property QR | API-backed | Admin and property GM can view the property guest QR, obtain/copy the destination URL and download a PNG. Admin can list property QR records. The scan landing page resolves the selected hotel. |

**Role surfaces.** Dedicated routes serve platform administrators, general managers, front-desk staff, department dispatcher/supervisors and fulfillers. Staff role and hotel identity come from the backend session. Development Quick Access can autofill sign-in for testing when enabled.

Code references. frontend/src/app/admin/dashboard/page.tsx, components/login/PortalLoginView.tsx, components/executive/{StaffRosterTab,GeneralManagerQrTab}.tsx and components/staff/RoleDashboard.tsx. Backend AdminHotel, Auth, HotelEmployee, HotelDepartment, PublicHotel and HotelQr controllers and services.

## Hotel website, bookings and front desk

| Feature area | Delivery | Implemented behavior |
| --- | --- | --- |
| Public website | Browser-local | Branded hotel home, room catalog and explorer, room details and comparison, gallery, dining, spa, location and contact sections. |
| Booking wizard | Browser-local | Enter travel dates and party size, check room availability, select room type, provide guest contact, see pricing and confirm through simulated card payment. Simulates card decline and pending PMS confirmation. |
| Manage booking | Browser-local | Look up a local booking, view details, adjust dates or occupancy, calculate price differences and cancellation estimates, cancel, record pre-arrival consent and request early check-in. |
| Floor and room inventory | API-backed | Show rooms and floors, add and remove room inventory, add and remove floors, and share the room management view between Front Desk and GM. Floor removal also removes rooms on that floor. |
| Stay operations | Hybrid | View arrivals, in-house stays and departures. Register guest contact, capture expected or occupied stay, check guests in or out, and move guests between rooms. Room-based guest access is backed by the API. Operational lists, display overlays and added context use local state. |
| Room and folio view | Hybrid | See occupancy and readiness, VIP and DND indicators, and guest details. Front Desk can copy guest contact and view itemized folio details. A room's balance label can be updated through the API. |
| Room service oversight | API-backed | Front Desk can see the shared request status and history in Requests. Fulfillers and supervisors own the workflow actions. |
| Front-desk service desk | Browser-local | Work operational and need-action queues, manage requests and guest messages, see VIP previews, review complaints, manage lost and found and track guest reminders. Policy and notification views are available in the console. |

The booking flow writes a browser-local booking and expected-stay view. A guest needs a checked-in server room record with matching contact to access the portal.

Code references. frontend/src/components/hotel/{HotelWebsite,RoomExplorer,BookingWizardModal,ManageBookingModal}.tsx, lib/bookings.ts and components/frontdesk. Backend HotelRoomController, HotelStayController and their services.

## Guest portal

| Feature area | Delivery | Implemented behavior |
| --- | --- | --- |
| QR access and session | API-backed | Scan a property QR and sign in with the email or phone recorded at Front Desk. See the assigned room and stay context. Log out or express check out. Checkout, room moves and hotel suspension end access tied to the prior room session. |
| Guest scan and maintenance | Hybrid | Retry a failed hotel lookup, describe a maintenance issue, choose priority, attach a photo, select a visit time and specify whether staff may enter. Track tickets alongside room service in My Activity. |
| Home and navigation | Hybrid | Home, Services, My Activity, Notifications and Profile. The portal uses the verified room for its context. Theme options and responsive navigation support discovery. |
| In-room and hotel services | Browser-local | Submit maintenance issues and use concierge or front-desk request forms. Select scheduling details where available. |
| Room service catalogue and tracking | API-backed | Request amenities and cleaning, choose a service schedule, see the reference and live status, and cancel while the request is queued. The guest’s home pending timeline and My Activity reflect subsequent actions. |
| Dining, spa and events | Browser-local | Browse menus and allergen information, create dining orders, submit custom dish requests and respond to quote or clarification messages. Browse or request spa/concierge services and events or celebrations. |
| Stay controls and communication | Hybrid | Set or clear timed Do Not Disturb from the guest header when enabled, manage room preferences, message Front Desk, use reminders such as wake-up requests and view activity, status and notifications. The help assistant follows the hotel service setting and stays hidden while ordering room service or cleaning. |
| Folio, complaints and claims | Hybrid | View the server-backed stay balance and itemized room service charges, dispute charges, submit complaints, file refund or compensation requests and reply to follow-up. Track resulting status in the portal. Browse or claim lost property. |

Guest sign-in is passwordless contact matching. The booking, service and claims records displayed by the portal can depend on browser-local data. The help assistant falls back to bundled content when help API requests fail. The reviewed tree contains the UI and content for this fallback.

Code references. frontend/src/components/shared/GuestPortalPreview.tsx, components/guest and server/modules/guest/help/HelpCenterData.ts. Backend GuestAuthController, GuestAuthService and HotelStayService.

## Dispatch, supervision and fulfillment

| Feature area | Delivery | Implemented behavior |
| --- | --- | --- |
| Housekeeping room service | API-backed | Fulfillers claim queued room service, start work, complete it or escalate with a reason. Supervisors acknowledge escalations and record a resolution or return the request to the fulfiller queue. The guest, fulfillers, supervisors and Front Desk see the shared status and applicable history. |
| Department dispatch | Browser-local | View department queues and workload, create and triage tasks, assign or reassign, run auto-assignment, redistribute pending work, link duplicates and escalate. View SLA and routing policy screens. |
| Supervisor operations | Browser-local | Review assigned work and blockers, handle escalations, review staffing and reassignment, act on resource or handover items and inspect room results. Approve an inspection or reopen it with corrective instructions. |
| Department-specific views | Browser-local | Room oversight for housekeeping, menu orders for food and beverage, and medical/therapy work views when available to the department. View reports and policy information. |
| Fulfiller task work | Browser-local | View assigned jobs and eligible open-pool work with compact card fronts (opening task metadata in the Details modal), claim tasks, transition their status, add photo evidence, report blockers, request reassignment and track notifications. |
| Fulfiller availability | Browser-local | Manage duty/break requests from the navbar duty status control, submit emergency shift-change requests in Profile, view work and performance, and use role-specific notifications, policy, and profile views. Navbar displays a building icon, dynamic hotel and authenticated employee identity, real-time duty/shift status badge (On Duty, Off Duty, On Break, Pending Duty Request, and shift states), inline department/location context, Sign Out, and a Settings popup card containing task chime sound, scoped English/Hindi/Odia language switcher, and theme controls. |
| Operational visibility | Browser-local | Local work history, shared task references, notifications/chimes, performance and SLA summaries, queue filters and audit views. |

**Room service blockers.** In My Tasks, choose **Blocker**, select a reason or enter up to 500 characters under **Others**, then press **Confirm Blocker**. The fulfiller sees the request reference after the server saves it. A blank custom reason or failed submission leaves the form open. These requests support text reasons only. The guest sees the status without staff notes.

In **Escalations → For Me**, the Housekeeping supervisor can search by reference, room, service, assignee or note. Room service appears under All Priorities and Normal. **Acknowledge escalation** keeps the request counted while the supervisor reviews it. **Return to the queue** makes it claimable again after instructions are entered. **Resolve request** records the resolution and completes the request. Both outcomes clear the active escalation. [Pages 11–12 of the visual guide](Room-Services-Visual-Guide.pdf#page=11) show the browser checks for an archived blanket service and an active cleaning service.

Cleaning goes to Housekeeping. Other catalogue work goes to the active Room Service department, falling back to Housekeeping. Other categorized guest requests feed the dispatcher/supervisor open pool. Concierge and uncategorized requests go to Front Desk for routing. Assignment depends on available staff capacity and department, with floor-aware ranking. Browser-local workflows share the state of the current browser profile.

Code references. frontend/src/components/dispatcher-supervisor, components/dispatcher, components/supervisor, components/staff/fulfiller and lib/{store,department-insights,policies}.

## GM room services catalogue and guest billing

**General Manager** — Open **Room Services & Cleaning** when the hotel has Room Service enabled. Add or edit an amenity or cleaning service in the same dialog. Choose a category and enter a name and description, attach up to four photos, and choose a pricing rule. The visibility switch hides an item immediately from new orders. Removing a service requires confirmation and preserves order history. Each hotel starts with its own empty catalogue.

| Pricing rule | What the guest sees |
| --- | --- |
| Completely free | Every request is complimentary. |
| Free allowance, then paid | The remaining free uses for this stay or day and the price after the allowance. Daily allowances reset at midnight in India. |
| Paid from first request | The exact price in INR before confirmation. |

**Guest Portal** — Hotel-specific guest links open directly in production, including room-specific links for hotels added after the build. Browse active items, scroll through photos, choose a preferred time and confirm the quoted price. A changed price requires a new confirmation. Guests can track requests through fulfillment and escalation. Cancelling a queued request restores the use and removes any corresponding charge.

**Folio** — Paid requests increase the stored room balance once. Guest Profile and the Front Desk room folio show the itemized charges. A room change carries completed charges and usage forward and cancels unfinished work. Card processing and external PMS settlement remain simulated.

## General manager operations and delivery limits

| Feature area | Delivery | Implemented behavior |
| --- | --- | --- |
| Dashboard navigation | Browser-local | Click or tap outside a GM popup, or press Escape, to dismiss it. Inside clicks keep it open. Back closes the top popup before leaving the section. Forward reopens a popup hidden with Back. Use browser controls, Alt+Left/Right, Command+[ or Command+], or inward swipes from the left/right screen edges. |
| Staff policies | API-backed | Manage hotel policies by staff role and department. Staff can read published policies from their profile. The GM editor and removal confirmation support outside dismissal and history navigation. |
| Property overview | Hybrid | Landing views for property activity and performance, plus QR, staff roster, shared room management, Spa service & category control, and dual-mode Spa service pricing (Case 1 Uniform vs. Case 2 Room-Type-Specific custom pricing with persisted add/remove Spa categories synced live to Add Spa Service and the Guest Portal). The latter property administration surfaces call the backend. |
| VIP and incident oversight | Browser-local | View VIP stays and front-desk operations, review elevated tasks and incidents, add comments or directives and track their status. |
| Dining and workflow setup | Browser-local | Add or edit dining menu items and categories, toggle availability, configure workflow rules and view dual-SLA settings. |
| Broadcasts | Browser-local | Configure and send in-app emergency broadcasts and track safety alert validation, approvals, acknowledgements and resolution. |
| Claims and approvals | Browser-local | Review escalated compensation decisions with GM and Finance stages, read linked outcomes and notify the guest in-app. |
| Management reporting | Browser-local | Operational summaries, performance and report views, audit trail, settings and profile. Simulated connector status supports demonstration flows. |
| Localization and presentation | Browser-local | Language selector, bundled English, Hindi and Odia dictionaries, additional translation options, theme controls, responsive views and gesture help. |

**Popup behavior.** The controls cover room services, rooms and nested tasks, staff accounts, VIP guests, dining, spa, guest themes, reports, department and incident details, header menus, sign-out and the mobile drawer. Dismissing a confirmation does not perform its action. A room service form waits for uploads or saves to finish. Forward cannot recover explicitly cancelled forms or temporary credentials. Refreshing the dashboard ends popup history.

### Integration boundaries

**Mobile notification check.** At a 390-pixel viewport a rapid second bell click sometimes left the panel open. A subsequent click or tapping the backdrop closed it.

Payment authorization, settlement, refunds and PMS confirmation are simulated. Other guest service actions, department jobs, operational alerts, and local audit records persist in browser storage. Room service workflow records and history use the backend. The server posts catalogue prices to the current stay’s guest folio. Temporary staff credential resets are implemented through administrative actions. The public forgot-password form provides acknowledgment without a self-service delivery or reset-token workflow.

Code references. frontend/src/components/executive, components/shared/{LanguageSelector,GoogleTranslate,GestureGuideModal}.tsx and lib/{store,financialClaims,emergencyBroadcast,i18n}. Code review establishes these behaviors. The frontend auth/account suite passed 30 checks using source assertions and mocked requests.
