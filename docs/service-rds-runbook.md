# Merged preview verification

The preview includes main through `c1ec7bf`. The catalogue's additive migration uses `V21__service_categories.sql`, alongside main's task escalation migration. On the merged local preview, a guest submitted `RS-5B492B24-CC8`, a fulfiller claimed it and submitted two proof photos, and the department supervisor loaded both photos and approved the inspection. Guest activity showed **Completed** after approval. The test used the isolated RDS QA schema.

# Inspection photo preview

Open the local preview at port 3003. Claim a guest request as a fulfiller, accept it, and open the inspection form. Attach up to three JPEG, PNG or WebP photos and submit. As the assigned department supervisor, open **Task → Room service inspections → Proof of work**. Select a thumbnail to open the full image.

QA request `RS-FDEE3ADE-FE0` was submitted with two photos. Both images loaded in the supervisor’s inspection card. Integration tests also checked that guests, fulfillers and supervisors from another department could not retrieve the protected image.

# Inspection and stay calendar preview

On the local preview at port 3002, guest request `RS-5AD3E8B2-E51` was scheduled for December 27. The calendar highlighted the December 25–29 stay. December 25 was highlighted and disabled because it had elapsed. December 30 was disabled outside the stay. The Housekeeping fulfiller claimed the request directly and submitted it for inspection. The Housekeeping supervisor approved it under **Task → Room service inspections**. Guest activity showed **Awaiting inspection** before it refreshed to **Completed**.

# Quantity and routing preview

The current preview uses [staff login](http://127.0.0.1:3001/login), [guest scan](http://127.0.0.1:3001/1) and [backend health](http://127.0.0.1:8182/api/health). The previous preview instructions below use different ports.

On Windows, use the backend and frontend startup blocks below with these substitutions before starting the servers.

```powershell
# Backend block
$env:PORT = '8182'
# Frontend block, after setting the other environment variables
$env:BACKEND_INTERNAL_URL = 'http://127.0.0.1:8182/api'
node node_modules/next/dist/bin/next dev -H 127.0.0.1 -p 3001
```

For Bash, likewise export `PORT=8182` in the backend terminal. In the frontend terminal use `export BACKEND_INTERNAL_URL=http://127.0.0.1:8182/api NEXT_PUBLIC_API_URL=/api` and `npm run dev -- -H 127.0.0.1 -p 3001`. Both use the RDS credentials and isolated `currentSchema=service_qa_4abec0f` shown below.

From the repository root in PowerShell 7, run the curl smoke script against the seeded QA hotel. The script checks category CRUD, past and post-checkout rejection, an idempotent quantity-three request, department visibility, GM exclusion and cancellation. The short suite command below runs all nine backend room service integration tests.

```powershell
$q = 'C:/Users/chinm/.codex/visualizations/2026/12/13/01a26e1a-8167-7941-9e51-2c5975956c98'
$env:QA_PASSWORD = (Get-Content "$q/qa-password" -Raw).Trim()
curl.exe -fsS http://127.0.0.1:8182/api/health
./docs/service-smoke.ps1 -Port 8182
Remove-Item Env:QA_PASSWORD
$env:JAVA_HOME = 'C:/Program Files/Java/jdk-25.0.5.1'
Set-Location backend
& "$q/apache-maven-3.9.9/bin/mvn.cmd" "-Dmaven.repo.local=$q/m2" -o '-Dtest=RoomServiceWorkflowIntegrationTest' test
Set-Location ../frontend
npm.cmd run typecheck
```

Use the test account table below with port **3001** in the routes and password from the same QA file. Browser checklist and observed results follow.

| Scenario | Expected and observed result |
| --- | --- |
| GM category menu | Add Service → plus → create. Open the dropdown → hover the row → ⋮ → Edit. Turndown extras became Turndown amenities and persisted after reload. Opening the menu and renaming preserved the current category selection. |
| Supervisor catalogue | Room Services & Cleaning → Add service → Category lists the same stored categories. Editing category names stays with GM. Staff cards retain their layout. |
| Guest layout | Guest scan → Room Service → Turndown amenities. Evening water bottles shows details and quantity on the left and two photos on the right. Next and Previous moved between photos. At 320 × 420 the cards fit horizontally and the page scrolled vertically. Linen refresh showed the no-photo fallback and no stepper. |
| Quantity and routing | Request three Evening water bottles. Ticket `RS-73CCC419-A70` appeared for Room 101 in the Room Service Supervisor queue with quantity 3 and immediate timing. Housekeeping did not receive it. GM still had catalogue access and did not receive the ticket. |
| Fulfillment | Room Service Supervisor → Task → Assign → Room Agent. Agent → My Tasks → Details showed quantity 3. Accept Task started work and Confirm completion marked it Completed. Guest My Activity showed the same reference, quantity and assignee. |
| API smoke | Final stored quantity was 3. The Room Service supervisor and agent saw it. GM and the Housekeeping supervisor did not. The script cancelled its own test request. |

There were no error-level entries in the final browser console sample. The proxy and backend logs still showed startup 502s, requests for the default demo hotel during initial hydration, and committed-response errors when role changes closed existing streams. Service writes shown above returned 2xx. V19 ran in the isolated QA schema.

Files for this update. Frontend files are under `frontend/src` and Java paths are under `backend/src/main/java/com/hotel/backend`.

- Frontend catalogue and cards in `components/executive/RoomServiceCatalogTab.tsx` and `components/guest/HousekeepingCatalogueSection.tsx`.
- Frontend staff and guest request displays in `components/dispatcher-supervisor/DispatcherSupervisorConsole.tsx`, `components/staff/fulfiller/FulfillerTasksTab.tsx`, `components/shared/RoomServiceRequests.tsx` and `components/guest/ActivitySection.tsx`. API types in `lib/roomServiceApi.ts`.
- Backend catalogue and routing in `service/RoomServiceCatalog.java`, `service/RoomServiceWorkflow.java`, `dto/RoomServiceDtos.java` and `model/RoomServiceRequest.java`.
- Migration in `backend/src/main/resources/db/migration/V19__room_service_quantity.sql`, wired in `config/PostgresSchemaBootstrap.java` and `backend/src/main/resources/application.properties`.
- Coverage in `RoomServiceWorkflowIntegrationTest.java` and `docs/service-smoke.ps1`, with the implemented features and low-level design updated.

---

# Room services on AWS RDS

Local preview based on `4abec0f`. The earlier PDF shows the previous release. No application deployment or Git push was performed. These tests used synthetic records on the specified AWS RDS instance. No guest data was copied from Neon.

## Open the running preview

Use [staff login](http://127.0.0.1:3000/login), choose **Room Service Preview**, then enter one account below. For guest testing open [hotel 1](http://127.0.0.1:3000/1) and enter `guest@preview.test`. Room 101 was scheduled to check out on **29 December 2026 at 15:00 IST**. After expiry, extend or replace the synthetic stay through Front Desk before ordering. Use one staff identity at a time in a browser profile. Sign out between roles. The separate guest cookie allows a guest tab alongside staff.

| Login | Portal after login | What to verify |
| --- | --- | --- |
| manager@preview.test | [GM](http://127.0.0.1:3000/hotel/room-service-preview/gm) | Room Services & Cleaning → Add service → Add category or Edit category. Scroll below the catalogue for request history. |
| supervisor@preview.test | [Housekeeping](http://127.0.0.1:3000/hotel/room-service-preview/supervisor?dept=housekeeping) | Room Services & Cleaning → Add service. In Task, assign a cleaning ticket to Second Fulfiller, then reassign to Preview Fulfiller. |
| rooms@preview.test | [Room Service](http://127.0.0.1:3000/hotel/room-service-preview/supervisor) | Task → Assign → Room Agent → Confirm & Dispatch. |
| fulfiller@preview.test, second@preview.test | [Housekeeping staff](http://127.0.0.1:3000/hotel/room-service-preview/fulfiller?dept=housekeeping) | My Tasks → Details → Accept Task → Mark Completed. |
| agent@preview.test | [Room Service staff](http://127.0.0.1:3000/hotel/room-service-preview/fulfiller) | Enter an optional staff note, then Confirm completion. |
| frontdesk@preview.test | [Front Desk](http://127.0.0.1:3000/hotel/room-service-preview/front-desk) | Manage the QA stay if it expires. |
| guest@preview.test | [Guest](http://127.0.0.1:3000/hotel/room-service-preview/guest?room=101) | Room Service → category → Request service → Confirm request → Track progress. |

The QA password is random, local and shared only by these isolated test accounts. Copy it to the Windows clipboard without printing it. Clear the clipboard after signing in. The RDS password is separate and stays in the ignored `backend/.env`.

```powershell
$q = 'C:/Users/chinm/.codex/visualizations/2026/12/13/01a26e1a-8167-7941-9e51-2c5975956c98'
(Get-Content "$q/qa-password" -Raw).Trim() | Set-Clipboard
```

## Windows PowerShell 7

Run these only when restarting. If the URLs already respond, use the running servers. Stop a foreground server with Ctrl+C before starting another on its port. The paths below refer to this machine. The QA schema has its own tables, sequences and test identities. Do not remove the schema suffix during local testing. The application's startup tasks also perform legacy backfills.

### Terminal 1 — backend

```powershell
Set-Location 'D:/CHINMAYA/CODE/hotel-management-application'
$q = 'C:/Users/chinm/.codex/visualizations/2026/12/13/01a26e1a-8167-7941-9e51-2c5975956c98'
$env:JAVA_HOME = 'C:/Program Files/Java/jdk-25.0.5.1'
$env:Path = "$env:JAVA_HOME/bin;$env:Path"
$env:DATABASE_URL = 'jdbc:postgresql://hotel-management-db.c5u6qmus2ul1.ap-south-1.rds.amazonaws.com:5432/postgres?sslmode=require&currentSchema=service_qa_4abec0f'
$env:DATABASE_USERNAME = 'hotel_admin'
$env:DATABASE_PASSWORD = ((Get-Content backend/.env | Where-Object { $_ -like 'DATABASE_PASSWORD=*' }) -replace '^DATABASE_PASSWORD=', '')
$env:JWT_SECRET = (Get-Content "$q/qa-key" -Raw).Trim()
$env:PORT = '8181'
$env:SERVER_ADDRESS = '127.0.0.1'
$env:AUTH_COOKIE_SECURE = 'false'
Set-Location backend
& "$q/apache-maven-3.9.9/bin/mvn.cmd" "-Dmaven.repo.local=$q/m2" -o compile
if ($LASTEXITCODE) { throw 'Compilation failed' }
java "@$q/java.args" com.hotel.backend.BackendApplication
```

The Java argument file points to the local compiled classes and downloaded dependencies. If you move the project or replace the dependency cache, run `.\mvnw.cmd spring-boot:run` from backend with the same environment instead.

### Terminal 2 — web

```powershell
Set-Location 'D:/CHINMAYA/CODE/hotel-management-application/frontend'
$env:Path = 'C:/Users/chinm/AppData/Local/Author Software/nvm/installs/v24.24.0;' + $env:Path
$env:BACKEND_INTERNAL_URL = 'http://127.0.0.1:8181/api'
$env:NEXT_PUBLIC_API_URL = '/api'
if (!(Test-Path node_modules/next)) { npm.cmd ci }
node node_modules/next/dist/bin/next dev -H 127.0.0.1 -p 3000
```

### Terminal 3 — health, curl smoke test and suites

Use the [curl script](service-smoke.ps1) only on this test server. It authenticates with temporary cookies, creates and renames a synthetic category, rejects a duplicate, deletes the unused category and checks the guest catalogue. It submits past and late times, retries one valid complimentary request using the same UUID, checks persistence and cancels it. The cancelled entry remains in activity history. An HTTP health response alone does not verify database writes.

```powershell
Set-Location 'D:/CHINMAYA/CODE/hotel-management-application'
$q = 'C:/Users/chinm/.codex/visualizations/2026/12/13/01a26e1a-8167-7941-9e51-2c5975956c98'
$env:QA_PASSWORD = (Get-Content "$q/qa-password" -Raw).Trim()
curl.exe -fsS http://127.0.0.1:8181/api/health
curl.exe -fsS http://127.0.0.1:3000/api/health
./docs/service-smoke.ps1
Remove-Item Env:QA_PASSWORD
$env:JAVA_HOME = 'C:/Program Files/Java/jdk-25.0.5.1'
Set-Location backend
& "$q/apache-maven-3.9.9/bin/mvn.cmd" "-Dmaven.repo.local=$q/m2" -o '-Dtest=RoomServiceWorkflowIntegrationTest' test
& "$q/apache-maven-3.9.9/bin/mvn.cmd" "-Dmaven.repo.local=$q/m2" -o test
Set-Location ../frontend
$env:Path = 'C:/Users/chinm/AppData/Local/Author Software/nvm/installs/v24.24.0;' + $env:Path
node node_modules/typescript/bin/tsc --noEmit
node --test tests/*.test.mjs
```

## Bash on macOS or Linux

From the checkout root in separate terminals, use Java 21+, Node 24, npm and curl. Supply secrets interactively. The QA data already exists on RDS. Use the same JWT secret on restarts to preserve existing sessions.

```bash
export DATABASE_URL='jdbc:postgresql://hotel-management-db.c5u6qmus2ul1.ap-south-1.rds.amazonaws.com:5432/postgres?sslmode=require&currentSchema=service_qa_4abec0f'
export DATABASE_USERNAME=hotel_admin
read -rsp 'RDS password: ' DATABASE_PASSWORD; echo; export DATABASE_PASSWORD
export JWT_SECRET="$(openssl rand -hex 48)"
export SERVER_ADDRESS=127.0.0.1 PORT=8181 AUTH_COOKIE_SECURE=false
cd backend
bash mvnw spring-boot:run
```

```bash
cd frontend
export BACKEND_INTERNAL_URL=http://127.0.0.1:8181/api NEXT_PUBLIC_API_URL=/api
npm ci
npm run dev -- -H 127.0.0.1 -p 3000
```

```bash
curl -fsS http://127.0.0.1:8181/api/health
curl -fsS http://127.0.0.1:3000/api/health
(cd backend && bash mvnw -Dtest=RoomServiceWorkflowIntegrationTest test)
(cd backend && bash mvnw test)
(cd frontend && npm run typecheck && node --test tests/*.test.mjs)
```

## Browser and API evidence

**Preferred time retest.** Open a service and select the clock. In light and dark mode, check that the selected unit and clock hand remain legible. The 320 × 568 browser test selected 3:31 PM by dragging and pressing ArrowRight. Switching to an elapsed AM time disabled OK. Cancel restored 3:31 PM and Now cleared the schedule. An after-checkout selection also disabled OK. This retest stopped before sending an order.

| Check | Observed result |
| --- | --- |
| RDS | TLS JDBC connection succeeded. A temporary write and read were rolled back. V18 ran twice on the shared database. An empty QA schema was created with 36 foreign keys, then populated with synthetic data. Ordinary Spring startup and Hibernate validation succeeded on that schema. |
| GM | Added Comfort, renamed it Guest comfort, reloaded and created Pillow delivery. The card was active. The form had no specs or visibility checkbox. |
| Housekeeping | Added Linen refresh under Room Cleaning Service. Both services persisted on reload. The supervisor had no category editing controls. |
| Guest | Both items were complimentary. 1 December at 10:00 and 29 December at 15:01 were blocked. 28 December 2026 at 14:15 IST was accepted. The API returned 400 for past and late requests. |
| Room Service | `RS-8A000355-B07` appeared for Room 101 at 14:15 IST. Room Supervisor dispatched to Room Agent. Accept started the task. Confirm completion saved a note that was visible in GM history and absent from guest tracking. |
| Housekeeping | `RS-D67D34F8-006` went to Housekeeping. Second Fulfiller was replaced by Preview Fulfiller. The guest saw In progress and Completed. The original photo dialog was subsequently replaced for server-backed work with the note confirmation verified on Room Agent. |
| Cross-role persistence | Both supervisors saw their own completed rows. The GM and guest saw both references, statuses and assignees after a full server restart. The guest also saw the cancelled API tests. |
| Curl | Category create 201, rename 200, list 200, duplicate 400, delete 204. Valid order and same-ID retry returned 201, one row persisted, cancellation returned 200 for `RS-6E679FB3-DE9`. |
| Regression suites | TypeScript passed. Room service passed 8/8. Full backend passed 70/74 and frontend 55/64. All remaining failures also occurred on unmodified `4abec0f`. Backend failures involve DND badge expectations, service visibility authentication and VIP fixture integrity. Frontend failures are source assertions about stays, guest session, room panels, checkout, DND and reminders. |

The browser console reported no error-level entries on the final checks. The Next.js request log initially showed denied reservation reads and 30-second stream aborts. Reservation loads are now restricted to the GM and Front Desk routes and streaming requests use client cancellation. Earlier Spring logs included disconnect and committed-response exceptions. The deliberate restart caused transient proxy 502s. After the final stream cleanup change, both staff and guest streams connected through the proxy with HTTP 200. Both were deliberately disconnected and the matching histories were read again. The final Spring log showed no error-level entries during the check. An unrelated MongoDB monitor reported a refused connection. The separate GridFS image service was not verified. Browser network details were checked through the Next.js proxy and Spring logs. No claim is made that every unrelated route or server log is error-free.

## Diagnosis and scope

The original incident had no failing payload or production trace. The old editor required a specs string, the guest sent locale-formatted times and the server accepted free text. These are concrete contract problems. The exact original guest failure was not reproduced. The previous workflow always selected Housekeeping, the supervisor modal filtered out Room Service staff, and the GM catalogue lacked a task feed. The browser reproduced the empty assignee list before the filter fix. Department IDs now control staff visibility. A hotel without an active Room Service department falls back to Housekeeping. The shared database listed Housekeeping, Dining, Maintenance and Spa when inspected. Only the QA hotel was provisioned with a separate Room Service department.

The local backend/.env is ignored by Git and explicitly selects the QA schema. The legacy empty-database SQL file was renamed from neon_new_db_setup.sql to postgresql_new_db_setup.sql. It was never executed. The historical V13 billing caveat in the design guide still applies. No unposted positive charges were found in the preflight query. No live requests were placed against the shared public schema. Automatic assignment and every alternate layout were not separately exercised. The UI uses IST. A missing or expired checkout requires Front Desk correction.

## Files changed in this preview


- `backend/.env.example`
- `backend/src/main/java/com/hotel/backend/config/PostgresSchemaBootstrap.java`
- `backend/src/main/java/com/hotel/backend/controller/FrontDeskRequestController.java`
- `backend/src/main/java/com/hotel/backend/security/JwtAuthenticationFilter.java`
- `backend/src/main/java/com/hotel/backend/controller/RoomServiceController.java`
- `backend/src/main/java/com/hotel/backend/dto/RoomServiceDtos.java`
- `backend/src/main/java/com/hotel/backend/model/RoomServiceRequest.java`
- `backend/src/main/java/com/hotel/backend/service/GuestReminderService.java`
- `backend/src/main/java/com/hotel/backend/service/RoomServiceCatalog.java`
- `backend/src/main/java/com/hotel/backend/service/RoomServiceWorkflow.java`
- `backend/src/main/resources/application.properties`
- `backend/src/main/resources/db/migration/V21__service_categories.sql`
- `backend/src/main/resources/neon_new_db_setup.sql`
- `backend/src/main/resources/postgresql_new_db_setup.sql`
- `backend/src/test/java/com/hotel/backend/integration/RoomServiceWorkflowIntegrationTest.java`
- `backend/src/test/resources/application.properties`
- `docs/implemented-features.md`
- `docs/low-level-design.md`
- `docs/service-rds-runbook.md`
- `docs/service-smoke.ps1`
- `frontend/src/app/[hotelId]/page.tsx`
- `frontend/src/app/api/[...path]/route.ts`
- `frontend/src/components/dispatcher-supervisor/DispatcherSupervisorConsole.tsx`
- `frontend/src/components/dispatcher/AssignTaskModal.tsx`
- `frontend/src/components/dispatcher/DispatcherQueueTab.tsx`
- `frontend/src/components/executive/RoomServiceCatalogTab.tsx`
- `frontend/src/components/guest/ActivitySection.tsx`
- `frontend/src/components/guest/HousekeepingCatalogueSection.tsx`
- `frontend/src/components/guest/ServiceClock.tsx`
- `frontend/src/components/guest/ServiceClock.module.css`
- `frontend/src/components/shared/RoomServiceRequests.tsx`
- `frontend/src/components/staff/fulfiller/FulfillerApp.tsx`
- `frontend/src/components/staff/fulfiller/FulfillerTasksTab.tsx`
- `frontend/src/lib/roomServiceApi.ts`
- `frontend/src/lib/store.tsx`
