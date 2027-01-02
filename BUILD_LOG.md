# Build Log

Read this before adding a migration, converting a repository, or adding a
write path. It exists so the next piece of work reuses what's already
here instead of duplicating or contradicting it. Update it as part of
the same commit whenever something in this list changes.

## Migrations, in order

| File | What it does |
|---|---|
| `0001_core.sql` | Identity: users/profiles, organizations, farms, farm_members, roles. `is_farm_member()` helper (security definer, avoids RLS recursion on farm_members). |
| `0002_farm_records.sql` | Livestock, crops, fields, veterinary_reports, harvests. Farm-scoped `for all using (is_farm_member(farm_id))` policies throughout. |
| `0003_inventory.sql` | inventory_items / inventory_transactions. Ledger trigger (`apply_inventory_transaction`) is the only thing meant to change `quantity`. |
| `0004_commerce.sql` | products, customers, orders, order_items. |
| `0005_business_ops.sql` | suppliers, supplier_purchases, equipment, maintenance_records, expenses, income_records. |
| `0006_content_and_system.sql` | blog_posts, audit_log (append-only, has its own trigger), settings. (An earlier version of this line also listed a `notifications` table; none existed until 0023.) |
| `0007_rls_patch_reference_tables.sql` | RLS for species/breeds/crop_types/product_categories/roles. Idempotent (drop-if-exists + create) — safe to run twice, safe on a fresh DB even though 0001/0002/0004 now also create these policies. |
| `0008_role_enforcement_and_gaps.sql` | `has_farm_role()` helper. BEFORE UPDATE approval guards on veterinary_reports/harvests (no self-review, role-restricted). `orders.payment_status` and `inventory_items.quantity` locked to service_role / the ledger trigger via **revoke-whole-table-then-grant-an-allowlist** (a column-specific REVOKE alone does NOT retract an already-granted whole-table privilege — verified live, don't redo that mistake). Customer self-access SELECT policies. Co-member profile visibility. `settings.is_public`. |
| `0009_tasks.sql` | tasks table. `completed_at` is derived by trigger from status, never independently settable. |
| `0010_farm_code_generator.sql` | `next_farm_code(farm_id, prefix)` — atomic, race-free per-farm-per-prefix counter (`INSERT ... ON CONFLICT DO UPDATE ... RETURNING`). Produces `PREFIX-YYYY-NNNN`. **Use this for any new farm-scoped `code` column** — don't hand-roll another generator. |
| `0011_insert_guards.sql` | BEFORE INSERT guards: veterinary_reports/harvests can't be inserted pre-approved or with a forged submitter/recorder; tasks can't be created with a forged `created_by` or assigned to someone outside the farm. All skip when `auth.uid()` is null (service_role/migrations). |
| `0012_cross_farm_references.sql` | **`guard_same_farm_reference()`** — one generic trigger, parameterized per table, that checks a referencing column's target row belongs to the same farm. Attached to all 10 FK relationships between farm-scoped tables (found by querying the catalog, not by guessing). Also: inventory transactions lock the row and refuse to go negative (`SELECT ... FOR UPDATE`, verified under real concurrency), forged `created_by` rejected. search_path pinned on every SECURITY DEFINER function. **Any new FK between two farm-scoped tables needs a `guard_ref_*` trigger added here, same pattern.** |
| `0013_numeric_sanity_checks.sql` | CHECK constraints (NOT VALID) on every numeric column that had none — amounts > 0, quantities, coordinates, rating range. **Check this file before adding a new numeric column elsewhere; add a constraint here if it doesn't already exist.** |
| `0014_audit_coverage.sql` | **`log_audit_event()`** — one generic, parameterized AFTER trigger (`TG_ARGV[0]` = entity label, `TG_ARGV[1]` = label column) attached to harvests, orders, tasks, crop_cycles, animals, suppliers, equipment, expenses, income_records, inventory_transactions, maintenance_records. Logs minimal facts only (what/to what/by whom/status transition) — never a row snapshot, because expenses/orders carry money and the log is readable. Update-without-status-change is not logged. Read access to audit_log narrowed from any farm member to Farm Owner/Manager. **Any new write-path table should get an `audit_*` trigger using this function.** |
| `0015_team_management.sql` | **Closed a hole in 0010:** `next_farm_code` had no membership check and was executable by PUBLIC, so a worker on one farm (or an anonymous visitor) could burn another farm's numbering and spam junk prefix rows. Now: farm-membership check, fixed prefix allow-list (**add new prefixes in that function**), EXECUTE revoked from public/anon. **Team management as database functions** — `list_farm_team`, `add_farm_member`, `set_member_role`, `set_member_status` — instead of table policies: only a Farm Owner can add/re-role/suspend; nobody can change their own role or status; a farm always keeps one active owner; every change is audit-logged; emails only shown to owner/manager. `farm_members` itself still has NO client write policy (verified a direct UPDATE/INSERT is refused). |
| `0016_blog_hardening.sql` | **Blog.** Public read = Published, or Scheduled whose `published_at` has passed (computed in the policy at query time, no cron). Old `for all` policy split into INSERT/UPDATE only; DELETE revoked. `guard_blog_post()` trigger: anyone on the farm can write Drafts; anything that is, was, or becomes Published/Scheduled needs Farm Owner/Manager; Scheduled requires a date; Published auto-dates (a past-due Scheduled post keeps its date); author can't be forged, farm/author immutable. `author_name` is a trigger snapshot via `safe_author_name()` so anonymous visitors never read `profiles` -- it **never returns an email** (`handle_new_user` in 0001 defaults `display_name` to the email, so the snapshot uses first+last name, else a display_name without `@`, else "Farm team"). NOT VALID CHECKs: slug format/length/`new` reserved, title/excerpt/body/category sizes. Audited via `log_audit_event('Blog Post','title')`. |

### 0017 - media storage + library (Phase 1A)
Two buckets: `site-media` (public: logo, favicon, blog/product images) and
`private-media` (members only, signed URLs: vet photos/PDFs). Every object
lives under `<farm_id>/...`; `storage_path_farm()` extracts that segment
(returns NULL, never raises, on a malformed path) and the `storage.objects`
policies key on it. `media` table records each upload; file facts are
immutable (trigger), only alt text is editable. 5 MB cap and a MIME allowlist
(**no SVG** -- it can carry script) enforced by the bucket *and* table
CHECKs. Uploads go browser -> Storage directly (Vercel caps request bodies at
~4.5 MB); `registerMedia()` then downloads the object, sniffs its magic bytes
(`lib/media/sniff.ts`) and deletes it if it isn't what it claims. Tested live:
cross-farm / malformed-path / outsider / anon inserts refused; vet can't delete
someone else's file; table CHECKs reject svg, pdf-in-public, >5 MB, foreign
path, spoofed uploader.

### 0018 - permission-based roles, several roles per person (Phase 1B)
Before this, only approvals checked roles: every other table let ANY member
read and write everything (a Farm Worker could edit finance). Now
`permissions` (74 `module.action` keys) + `role_permissions` (data, changed only
by migration) + `farm_member_roles` (a person may hold several roles; access is
the UNION). `has_permission(farm, key)` is what every table policy and guard
asks; `has_farm_role()` still works across all of a person's roles. `farm_members.role_id`
is dropped (it was a second source of truth). Roles: the original six plus
Accountant, Agronomist, Equipment Officer, Procurement Officer, Auditor
(read-only everywhere). **Only a Farm Owner can assign roles**
(`team.assign_roles` is held by no other role; `verify_schema.sql` fails if
it ever is), nobody can change their own roles, a farm keeps >= 1 active Owner,
every member keeps >= 1 role, and role changes are audited. Guards moved to
permissions: vet review (`veterinary.review`), harvest approval
(`harvests.approve`), blog publish (`content.publish`), manual stock
"Adjustment" (`inventory.adjust`, new), and a person with only
`tasks.complete` may change only the status of a task assigned to them.
Storage policies follow `media.*`. **Platform Super Administrator** =
`platform_admins` table (SQL-editor/service-role grant only): may view
farms/organizations/memberships and suspend/reactivate a farm via
`platform_set_farm_status()` (audited); sees NO operational farm data.
Tested live: `supabase/tests/run.sh` (98 cases on Postgres 16).
App side: `getAccess()` (one `my_access` RPC per request), permission-aware
sidebar, a `ModuleGate` layout on every dashboard module ("no access" screen
instead of empty tables), multi-role Users screens whose "what they can do"
list is read from the same `role_permissions` table the database enforces. If
0018 isn't applied, the dashboard shows a red banner instead of silently
hiding everything.
Adjustable decisions (data, not code): Farm Manager has no `reports.financial`
and no `finance.delete`; Farm Worker can create/edit livestock records and
create (not edit) crop activities and harvests; Veterinarians see all vet
reports (assigned-animals scoping is a later refinement).

### 0019 - strict role boundaries (Phase 1B revision)
Feedback on 0018: still too wide (a vet saw the whole animal register and the
media library; customers could reach the dashboard shell). Principle: **least
privilege, and record-level scoping where a role's job is about specific
records.** Researched how marketplaces and farm/vet software do it: one login
with separate workspaces (customer account vs seller/farm area, seller status
gated behind verification), and vets given farm-controlled, per-animal access.
- **Media library is Owner/Manager only** (`media.*`); `verify_schema.sql` fails
  if any other role gets it. Others attach files only *to a record*.
- **Veterinarian**: only `veterinary.create/edit`, `livestock.view_assigned`,
  `tasks.view_own/complete`. Sees ONLY animals with an OPEN `vet_assignments`
  row (a manager assigns; closes automatically when the vet submits), only
  their OWN reports (`submitted_by = auth.uid()`); cannot add/edit animals,
  see inventory, finance, other tasks, the team, audit or settings. Cannot
  report on an animal that isn't assigned. Cannot approve their own report.
- **Report attachments** belong to the report: private `vet-reports` bucket,
  `<farm>/<report>/<file>`, writable only by the author while the report is
  Submitted/Changes Requested, readable by the author + reviewers, max 10
  files, 5 MB, images/PDF only (server re-checks real bytes). Uploaded as part
  of submitting the report, not via the media library.
- **Tasks**: below manager, `tasks.view_own` = only tasks assigned to you.
- Matrix trimmed for every role (see role_permissions; Auditor = read-only
  everywhere except media/settings). `dashboard.overview` is a permission
  (Owner, Manager, Auditor); everyone else gets a role-specific home.
- **Customers** (anyone who is not an active farm member): own
  `/account` workspace (orders, profile, password, "Sell on Klantis" preview);
  middleware sends non-members away from `/dashboard`, the dashboard layout
  redirects them too, and RLS gives them only their own customer/orders rows.
  Farm staff reach `/account` too (they may also buy). Becoming a farmer will
  be an opt-in from this account (apply -> verification -> farm workspace).
Tested: `supabase/tests/run.sh` -- 185 cases (98 for 0018 + 87 for 0019).
Known follow-ups (the dashboard-home sample figures were removed in 0025/1H): dashboard home showed sample figures for Owner/Manager
(replaced in 1H); gating of Edit/Delete buttons inside detail pages is partial
(create buttons and review controls are gated; the database refuses the rest).

### 0020 - site identity + blog images (Phase 1C)
- **Site settings are real.** Dashboard -> Settings edits `settings` rows
  (`site.*`, `contact.*`, `social.*`; public) which feed the public header,
  footer, contact page, legal pages, auth screens, browser tab icon (favicon),
  page titles/description and the link-preview (Open Graph) image. Defaults in
  `lib/site-config.ts` apply until something is saved or if the DB can't be
  reached, so a settings problem can never break the public site. Read via
  `getSiteContent()` (anon client, cached, `revalidateTag("site-settings")` on
  save). One public site for now: the farm whose `site.name` was saved first.
  Required fields saved empty fall back to defaults; optional ones (announcement,
  delivery note, social links) hide when empty.
- **`guard_settings` trigger**: only an allowlist of site/contact/social keys
  can be public (nothing sensitive can be published by mistake); social links
  must be `https://`; email must look like one; logo/favicon/share image must be
  a picture from THIS farm's `site-media` library; 600-char cap.
- **Blog**: `blog_posts.featured_image_path/alt` (alt required; image must be
  in the farm's library - trigger). Body is **Markdown** (old plain paragraphs
  render unchanged). Editor has a toolbar, live preview, featured-image picker
  and an Image button for inline pictures (MediaPicker over the media library).
  Public render uses `react-markdown` with: raw HTML dropped, links limited to
  http(s)/mailto/tel (external ones `rel="noopener noreferrer nofollow"`), and
  images ONLY from this project's public media bucket. Saving also refuses
  pictures from outside the farm's own folder.
- **`guard_media_in_use`**: an image used as logo/favicon/share image or a
  post's featured image can't be deleted from the library (farm cascade still
  works).
- Vet-report photos were delivered in 0019 (attachments belong to the report).
Tested: `supabase/tests/run.sh` (217 cases: 98 + 87 + 32 for 0020);
`npx tsx tests/markdown-safety.test.mts` (15 hostile-input cases),
`tests/images.test.mts` (8), `tests/site-settings.test.mts` (12).
Known: pages using the site name are statically cached up to 2 min / until a
save revalidates them. The Owner/Manager dashboard home still shows sample
figures (replaced in 1H). Multi-farm needs a platform-level site config (Phase 7).

### 0021 + navigation (Phase 1D)
- **Nine approved groups** (Overview, Farm Operations, Resources & Procurement,
  Workforce & Planning, Sales & Commerce, Finance, Insights & Traceability,
  Website & Content, Administration) defined ONCE in `lib/navigation.ts`, used
  by the sidebar, mobile drawer, Ctrl+K palette and quick-create. Each item has
  `status: live | planned` (planned = muted SOON tag, not a link; toggle
  "Show features coming soon") and a `perm` list so people only see what their
  roles include. `tests/navigation.test.mts` fails if: a live item has no page,
  a "planned" item already has one, a permission key isn't in the database
  catalogue, or the role-visibility expectations change (e.g. only Owner/Manager
  see Media; a vet sees Veterinary + Tasks only).
- **Ctrl/Cmd+K palette** (`CommandPalette`): go-to pages, create actions, and
  record search (`lib/actions/search.ts`: animals, crop cycles, fields, harvests,
  inventory, equipment, suppliers, customers, orders, products, tasks, vet
  reports, blog posts). Search runs through RLS, so people only find what they
  may open (a vet finds only assigned animals, a worker only their tasks);
  LIKE wildcards are escaped; 2-char minimum, 60-char cap, 4 hits per source.
- **Quick-create** "+ New" menu (desktop) and "+" sheet (mobile), filtered by
  create permissions; only pages that exist.
- **Mobile**: bottom bar (Home, the person's main section, "+", Alerts, More) and
  a slide-in drawer with the full navigation; content has bottom padding so the
  bar never covers it.
- **Preferences (migration 0021)**: `user_preferences` (own row only):
  favourites (star on hover), collapsed groups, show-planned. DB-checked: max 12
  favourites, each must look like `/dashboard/...` (no external or javascript:
  links), group names letters only. Recents are kept in localStorage (not worth a
  DB write per click). Optimistic UI, saved in the background.
- Topbar: working search + "New" menu, bell links to the Notifications page
  (an honest "coming soon" page; the fake unread dot is gone), "My account" link.
- `DashboardShell` context replaces prop-drilling; `/dashboard/*` still renders
  dynamically per request.
Tested: `supabase/tests/run.sh` 237 cases (+20 for 0021); `npx tsx
tests/navigation.test.mts` (26). Not done here (later): saved views/filters,
breadcrumbs, multi-farm switcher UI (architecture is ready: `farmId` flows from
`getAccess()`), notification counts (1F).

### 0022 - tasks and calendar (Phase 1E)
Extends the existing `tasks` table (nothing replaced):
- **Several assignees**: `task_assignees` is the single source (the old
  `tasks.assigned_to` is migrated and dropped, so there are not two truths).
  `is_task_assignee()` / `can_view_task()` helpers keep policies simple and
  recursion-free. Below manager, `tasks.view_own` = tasks you're an assignee of.
- **Workflow** (`guard_task_update`): Pending -> In Progress -> Completed. A task
  may `requires_verification`: the assignee SUBMITS (Awaiting Verification), then
  someone with `tasks.verify` (Owner/Manager) approves, or sends back with a
  mandatory note (back to In Progress). Nobody can verify a task they submitted
  themselves (even the Owner). `requires_evidence` = at least one photo before
  submitting/finishing. Verification fields are system-managed (a forged
  `verified_by` is ignored). Only Owner/Manager cancel or reopen.
- **Checklists** (max 30; assignees tick, only editors add/rename/remove; `done_by`
  / `done_at` set by the database) with progress.
- **Files** (`task-files` private bucket, `<farm>/<task>/...`): Instructions (set
  by managers) and Evidence (assignee, while the task is open); max 15, 5 MB,
  images/PDF; server re-checks real bytes.
- **History** (`task_events`, written only by triggers): created, assigned,
  status changes, submitted, rejected (with the note), verified, evidence added.
- **Recurring tasks** (`task_recurrences`, daily/weekly/monthly, assignees,
  checklist, flags): `generate_recurring_tasks()` is idempotent (unique index),
  creates occurrences for the next 14 days, copies assignees/checklist/flags, and
  is called when someone opens Tasks or Calendar (a scheduled job can call it too).
  Only that function can create a recurring occurrence (`klantis.generating`).
  Recurrences are stopped, never deleted (history stays).
- **Calendar**: `calendar_events` (Event/Appointment/Deadline/Reminder, multi-day,
  optional times; managers add) plus, read-only, tasks (by due date), open vet
  visits and expected harvests. Every source is read through RLS (a worker sees
  only their tasks, a vet only their visits). Everyone with a role sees farm
  events (`calendar.view`); `calendar.manage` is Owner/Manager only.
- "Assigned" and "Overdue" are derived (assignees exist / due date passed), not
  stored, so they can't go stale. Task list shows real counts, filters, per-person
  workload (managers); no sample figures.
Tested: `supabase/tests/run.sh` 353 cases (+116 for 0022: visibility,
assigning, workflow, no self-verification, evidence, checklist, files, recurrence
idempotence/forgery, calendar, history); `tests/calendar.test.mts` (46);
`tests/navigation.test.mts` (27). Known follow-ups: farm diary and
attendance/timesheets (next in Workforce), task notifications (1F), reminders.

### 0028 - Real products linked to inventory (Phase 2)

- **Availability is derived, never typed.** `product_inventory_sources` says "1 tray uses
  30 eggs"; available = the smallest whole number of products every source can supply
  (eggs and crates: the scarcest limits it; fractions work; negative stock counts as none).
  Replaces `products.inventory_item_id` (existing links migrated). The stock STATUS
  (In stock / Low stock / Out of stock) is computed; the status column is now only
  Active / Draft / Archived.
- **The public sees only a fixed list of safe columns.** `get_public_products()` and
  `get_public_categories()` (security definer, anon-callable by design, on the verify
  allowlist): Active products of active farms, no SKU, no farm id, no inventory link,
  and the exact stock number only when it is LOW ("only 3 left"). The old policy that let
  anyone read the whole `products` table is dropped, and `verify_schema.sql` fails if a
  products policy without a permission check ever returns.
- **Publishing is guarded by the database**: products are created as drafts; to go Active
  they need a price (or "price on request"), at least one linked inventory item and at
  least one photo; a published web address can't change; archived must return to Draft
  first; you can't delete the last link or last photo of a published product.
- **Photos without opening the media library**: the Sales Manager has no `media.*`
  permission (your rule: Owner/Manager only). A narrow storage policy lets product
  managers upload ONLY into `<farm>/products/<product-id>/` in the public bucket;
  `add_product_image()` checks the real stored file (owner, type JPG/PNG/WebP, 5 MB,
  8 per product) and records it in `media` (so the Owner still sees it in the library)
  and `product_images`. The server also sniffs the actual bytes before registering and
  deletes a bad file. The library refuses to delete a photo a product uses.
- **Product managers link inventory without the inventory module**:
  `list_linkable_inventory()` returns only name/SKU/unit, and `get_product_stock()` shows
  "enough for N trays" per source but never raw quantities.
- **Public site**: `/shop`, new `/shop/[slug]` (gallery, price, availability, JSON-LD
  with escaping), `/produce`, `/produce/[category]`, homepage categories and featured
  products, and the header menu all read the real catalogue; categories show only when
  they have something for sale, with real counts. Empty states are honest. **Removed**:
  mock products, mock categories (with their fake counts), fake star ratings, and the
  "Add to Cart" buttons that did nothing (product pages say online ordering is opening
  soon and link to Contact until Phase 3).
- **Dashboard**: `/dashboard/products` (real list: photo, price, derived availability,
  status), `/new`, and `/[id]` (publish checklist, photos, inventory links, details).
  Global search already linked to `/dashboard/products/<id>`, which the old slug-based
  pages never served; that works now.
- **Not done / for your decision**:
  * **Approving a harvest still does not add stock.** Which inventory item a crop feeds
    (and whether it is automatic) is your call; until then stock is added by an inventory
    transaction.
  * **Other mock content on the homepage** (outside products) still looks live: the small
    "dashboard" stat tiles and "2 veterinary reports awaiting review" line, the "A Day on
    Klantis Farms" ledger (labelled representative but says it "mirrors what's actually
    tracked"), the "10+ years / 1,000+ animals" style statistics, and trust claims such as
    "Secure Payments" before payments exist. These break your no-mock-numbers rule and
    need your wording or real data.
  * Orphaned uploads (a browser closed between upload and registering) stay in storage.
  * Category management UI (add with SQL for now), price history, and reviews.
  * Reservations: availability reads inventory directly; Phase 3 adds reservations so a
    paid-but-unfulfilled order can't be oversold.
Tested: `supabase/tests/run.sh` 778 cases (+103 for 0028); `tests/products.test.mts` (60,
including guards that fail if mock product data, fake ratings or Add-to-Cart return to
the public pages).

### 0026 and 0027 - Workforce (Phase 1I)

**Farm diary (0026)**
- A dated journal. Entries are **never deleted**; only the author can fix one, for
  **24 hours**; after that it is locked (add a new entry instead). The author is always
  the signed-in person (a forged `author_id` is overwritten). Dates: today or up to
  7 days back, never future; the date and link can't be changed later. Optional link to
  an animal / field / crop cycle / equipment (checked to belong to the same farm; the
  label is looked up as the reader, so it can't reveal anything they can't open).
- **Least privilege**: Owner / Manager / Auditor read everything; Worker, Agronomist,
  Equipment Officer write and read **only their own**; **Veterinarians have no diary**
  (the navigation test caught a first draft that gave them one). An **Incident** entry
  notifies the people who can read the whole diary. Creation is audited.

**Attendance and timesheets (0027)**
- **No client writes to hours at all**: `attendance_records` has no insert/update/delete
  policy. `clock_in()` / `clock_out()` use the **database clock** and only ever act for
  the caller, so a time can't be faked or back-dated. One open shift per person (unique
  index), no overlaps, max 16 hours, nothing older than 90 days.
- **Manager corrections** (`add_manual_attendance`, `adjust_attendance`): need
  `attendance.adjust`, a written reason, never for yourself (a manager's hours need
  another manager), and every change is kept with old and new values in the append-only
  `attendance_adjustments`.
- **Weekly timesheets** (`submit_timesheet`): a week is submitted as a snapshot (total
  computed in SQL). **Submitted / Approved / Rejected weeks are locked** (no clocking,
  adding or correcting). "Changes requested" unlocks it so a manager can fix the records,
  then the person resubmits. A shift belongs to the week it **started** in.
- **Approval centre**: timesheets join `approval_queue` and the append-only history
  (same rules as 1G: reason required, nobody decides their own, decided = final,
  reviewer stamped by the database). Notifications: submitted / resubmitted (reviewers),
  reviewed (the person, with the reason, cannot be muted), and a once-only "you are still
  clocked in" reminder after 12 hours. The overview gains an "On the clock now" card and
  counts timesheets in "waiting for your decision".
- **Privacy**: you see your own hours; Owner / Manager / Auditor see everyone's. **No GPS
  or location is recorded.**
- **App**: `/dashboard/diary` (+ new, detail/edit), `/dashboard/attendance` (clock card
  with live timer, my last four weeks, submit/resubmit, who is on the clock, team
  timesheets, add a missed shift), `/dashboard/attendance/timesheets/[id]` (shifts with
  their correction history, decision controls, fix-the-hours forms, history).
- **Be aware**: times are UTC (= Ghana); the correction forms take UTC. A week can be
  submitted before it ends (it then locks, so submit at the end of the week). A farm with
  only one Owner can't have that Owner's own timesheet approved; managers can. No leave,
  payroll, overtime rules, shift scheduling or photo evidence for diary entries yet. Diary
  entries aren't in the Ctrl+K search yet.
Tested: `supabase/tests/run.sh` 675 cases (+37 diary, +108 attendance/timesheets);
`tests/diary.test.mts` (48), `tests/attendance.test.mts` (56, includes week boundaries and
that the clock functions are the only write path); approvals/overview/notifications/navigation
tests extended.

### 0025 - Farm Command Centre (Phase 1H)

- **Real numbers only.** The Owner / Manager / Auditor home no longer contains any
  sample data (the hard-coded 1,248 animals, fake attention items, fake activity, the
  "everything is live on mock data" banner and the "Good morning, Farm Manager"
  greeting are gone). If the lookup fails the page says so and shows no figures.
- **One definition of every number**, in SQL: `get_farm_overview(farm)` (migration
  0025). It is **security invoker** (row-level security applies to the asker) and each
  section appears only when the caller holds that module's view permission. An
  absent section is absent, never a misleading zero (tested for inventory officer,
  worker, vet, outsider, other farm, anon). Definitions: animals = not Sold/Deceased;
  low stock = reorder level set and 0 < qty <= level; out = qty <= 0; overdue = open
  and due before today; orders today exclude cancelled; finance = this calendar month
  plus six months. Tested by changing data and watching the right number move,
  including that other farms' and older months' records never leak in.
- **Page**: greeting by the hour with the person's first name and the farm's name;
  KPI cards (a real zero stays a zero, with a hint such as "Add your first animal");
  "Needs your attention" ordered by urgency (out of stock, overdue, approvals to
  decide, tasks to verify, low stock, unwell animals, orders to fulfil, equipment),
  each with an icon and a word as well as a colour, linking to the place to act;
  due-today / overdue tasks; recent activity (only for `audit.view`); quick actions
  from the existing permission-filtered list; an income vs expenses chart that is only
  drawn when at least two different months have data.
- **Pure logic** in `lib/overview.ts` (`parseOverview` drops malformed or partial
  sections rather than showing half a section), tested in `tests/overview.test.mts` (46),
  which also fails if sample text ever returns to the page.
- **Not done / be aware**: the Worker, Vet and other role homes were not changed (they
  already use real data). Orders "to fulfil" and "today" assume the existing order
  statuses. "Equipment needing attention" is status-based because maintenance
  records have no next-service date yet. No vaccination-due card yet (there is no
  vaccination due-date data in the schema). Figures are computed on each page load;
  fine at farm scale, revisit with caching or a summary table if farms get very large.
Tested: `supabase/tests/run.sh` 523 cases (+29 for 0025).

### 0024 - approval centre (Phase 1G)

- **Decisions**: Approve, Reject, Request changes. Reject and Request changes need a
  reason (>= 3 characters) enforced in the database and mirrored in the UI. The
  reviewer and time are stamped by the database; a client that sends `reviewed_by`
  gets its value overwritten (tested).
- **Rules (guard triggers, replacing the 0018 versions)**: nobody decides their own
  submission; only holders of `veterinary.review` / `harvests.approve`; a decision is
  only possible while the item is waiting; **Approved and Rejected are final** and
  lock the content; reviewers can't edit the content (only the submitter can); review
  notes can't be set except as part of a decision; harvest -> `Added to Inventory`
  only from Approved. A recorder can now edit and resubmit their own open harvest
  (new narrow RLS policy `harvests_update_recorder`).
- **Request changes is not a dead end**: the submitter edits and resubmits (vet report
  -> Submitted, harvest -> Recorded), which clears the old note, puts the item back in
  the queue and notifies reviewers (own dedupe key so an unread original doesn't
  swallow it; caught by the tests).
- **History**: `approval_events` (Submitted, Edited, Resubmitted, Approved, Rejected,
  Changes Requested; actor, note, time) written only by trigger; no insert/update/delete
  policy and an immutability trigger (even a superuser update is refused). Visible to
  `audit.view`, the item's reviewers and its submitter.
- **Queue**: `approval_queue` view with `security_invoker`, so it can show nothing the
  caller couldn't already open; `can_decide` is false for your own items.
- **App**: `/dashboard/approvals` (To decide / My submissions: sent back + waiting /
  Recent decisions), inline decision controls, the same controls on the vet report and
  harvest pages (the harvest page had **no** approval UI before), review-note banner,
  resubmit forms, history panel. The "Approvals" menu item is live for reviewers only
  (vets and workers follow their items on their own pages and via notifications).
  Notifications now carry the reviewer's reason; new type `harvest_returned`.
- **Not done / be aware**: approving a harvest does **not** add stock. It never did, and
  which inventory item a crop maps to is a decision for you. Expenses / timesheets /
  leave / stock adjustments aren't in the queue yet (their modules don't exist).
  Decisions taken before 0024 have no history rows. There is no "reopen" for a wrong
  decision (deliberate: final means final; say if you want an Owner-only reopen).
Tested: `supabase/tests/run.sh` 494 cases (+65 for 0024); `tests/approvals.test.mts` (31);
`tests/notifications.test.mts` (33, now reads 0024 too).

### 0023 - notification centre (Phase 1F)

- **Tables**: `notification_types` (catalogue: label, category, `can_mute`),
  `notifications` (own rows only; severity info/success/warning/critical; same-site
  `/dashboard/...` deep link; `dedupe_key`), `notification_preferences` (per person
  and type; `email` column reserved for the Brevo step, not delivered yet).
- **Nobody can create one from the client.** No INSERT policy exists; rows come only
  from the internal `notify()` / `notify_permission_holders()` (EXECUTE revoked from
  every API role; `verify_schema.sql` fails if that changes). A person can only flip
  read/unread (guard trigger) or dismiss their own.
- **Recipients by permission, at the moment of the event, active members only**:
  task assigned (not to yourself), awaiting verification (`tasks.verify` holders, not
  the submitter), verified / sent back (submitter, with the reason), cancelled
  (assignees); vet report submitted (`veterinary.review`), reviewed (the vet), animal
  assigned (the vet); harvest awaiting approval / approved; low stock and out of
  stock (`inventory.adjust`; out-of-stock is *critical* and cannot be muted).
- **De-duplication**: one unread per (person, key). Reminders (task due soon /
  overdue, vet visit overdue) fire **once** per item even after being read.
  Low-stock and out-of-stock use separate keys (a first draft shared one key and the
  out-of-stock alert was swallowed; caught by the tests).
- **Reminders without a scheduler**: `refresh_my_notifications()` acts only on the
  caller's own items, runs when the bell loads / inbox opens, and prunes read items
  older than 90 days. Dates use the database's `current_date` (UTC = Ghana time).
- **App**: bell with real unread badge (hidden at 0, "99+" cap, polls every 60 s and on
  focus), latest-six dropdown, inbox page (All/Unread + category chips, mark
  read/unread, mark all read, dismiss, clear read), preferences page. Links are
  re-validated client-side (`safeLink`).
- **Not yet**: email (Brevo) and push; order/payment notifications (arrive with
  checkout); a mobile "Alerts" tab badge; realtime delivery; no back-fill of events
  from before 0023.
Tested: `supabase/tests/run.sh` 429 cases (+76 for 0023); `tests/notifications.test.mts`
(33, incl. a check that every type the SQL sends exists in the catalogue). Harness
note: `harness.sql` grants EXECUTE on all functions, which hides revokes; the 0023
suite re-applies the real revokes first.

## Verifying a database matches the repo

`supabase/verify_schema.sql` is a read-only script (paste into the Supabase
SQL Editor): it lists every missing table, function, trigger and column,
tables with RLS off, and any SECURITY DEFINER function anonymous visitors
can call. Empty result (`OK`) = in sync. **Add new tables / functions /
triggers to its lists in the same commit as the migration that creates
them.** Symptom of a DB that is behind the repo: *"Could not find the
function public.X in the schema cache."* Fix: run the missing migrations in
order; if it persists, `notify pgrst, 'reload schema';`.

## Established patterns — reuse these, don't reinvent

- **`lib/data/current-farm.ts` → `getCurrentFarmId()`** — every create action needs this to know which farm a new row belongs to. Single farm membership only for now (no farm-switcher UI exists); has a TODO comment for when that changes.
- **`lib/actions/errors.ts` → `friendlyDbError()`** — turns a raw Postgres error into a sentence. Our own raised exceptions (guards above) are already plain-language and pass through untouched; this is for raw constraint violations (unique/check/FK).
- **Server actions**: thin. Validate input shape, call the database, relay whatever it says. The actual rule (approval gating, same-farm checks, amount > 0, stock floor) lives in the database, once, not duplicated in the action. If a new write needs a rule that isn't already covered by an existing migration, write the migration first, test it live, then build the action on top — not the other way round.
- **Forms**: client component, `useTransition`, call the action, show `result.error` directly (it's already written for a real user to read), `router.refresh()` or rely on the action's own `redirect()` after success. No local-only `useState` success that doesn't correspond to a real write — that exact anti-pattern is what the first fixes in this project had to undo.
- **EXECUTE grants on SECURITY DEFINER functions**: Postgres grants EXECUTE to PUBLIC by default, and Supabase exposes functions as RPC to anonymous callers. Every new function that is callable from the app must explicitly `revoke execute ... from public, anon` and grant only what's needed. Currently the only anon-callable ones are `is_farm_member` and `has_farm_role`, deliberately: they only evaluate the *caller's own* membership, and public RLS policies (e.g. the product catalog) call them. Re-run the audit query (SECURITY DEFINER, non-trigger, `has_function_privilege('anon', oid, 'execute')`) after adding functions.
- **Privilege-changing writes go through database functions, not table policies.** See the team functions in 0015. Open table write policies on something like `farm_members` would let a client craft arbitrary UPDATEs.
- **Showing a control is not enforcing a rule.** UI hides owner-only buttons for convenience; the database function re-checks on every call. Don't rely on the former.
- **Dead buttons**: several list pages still have a `<button>` with no `href`/`onClick` for an action that doesn't exist yet. When you build that action, go find and wire the button — don't leave it or add a second one.

## Testing discipline for anything touching the database

Don't trust a migration or an RLS policy by reading it. For every migration added in this project so far, the actual process was:
1. Spin up a real local Postgres (`apt-get install postgresql`), stub `auth.uid()`/`auth.users` to match Supabase's shape.
2. Run every migration file, in order, from a completely empty database.
3. Seed two farms and users in different roles.
4. Try to break the thing you just built as the wrong user, with a forged field, across farms — whatever the realistic attack is — and confirm it fails with a real error.
5. Then confirm the legitimate version of the same action still succeeds.

This caught real bugs that reading the SQL did not: a column-level REVOKE that silently didn't work, an INSERT-path bypass of an UPDATE-only approval guard, a cross-farm inventory write that actually succeeded and actually moved another farm's stock. Skipping this step on a new migration is how one of those gets through.

Note: this sandbox's Postgres install and the cloned repo do not persist between some tool calls (seen it reset mid-session at least once). Commit and push promptly once something is verified — don't leave multi-step work sitting uncommitted while testing continues.

## Phase 3: commerce (migration 0029)

- The database is the authority. The browser cart holds only product ids and quantities
  (`lib/cart.ts`); `place_order()` sets prices, names, units and the delivery fee and
  holds stock for 30 minutes; `begin_payment()` creates the reference.
- Only `service_role` can call `confirm_payment()` / `fail_payment()`. The webhook and the
  return page both ask Paystack about the reference; nothing from the browser or webhook body
  is trusted for amounts. `lib/payments.ts` is the only user of the service-role key.
- Checkout is offered only when `isCheckoutReady()` (Paystack key, service-role key and site
  URL), so no order can be created that nobody can pay.
- `lib/commerce.ts` imports `node:crypto`: client components import `lib/cart.ts` instead.
- Sales figures count Paid orders only.
- Homepage: invented statistics, the pretend dashboard and diary, the rating and unbacked
  claims were removed.
- Not built: order emails, automatic Paystack refunds, customer notifications. Not yet run
  against a real Supabase project or real Paystack; screens not browser-tested.

## Phase 3b: delivery and checkout (migrations 0030, 0031)

- 0030: Supabase loads pg-safeupdate on API requests, so a DELETE or UPDATE without WHERE
  fails there but not on plain Postgres. `run.sh` now runs checkout suites under it when
  the extension is installed. Always write a WHERE.
- Delivery is data set up in Dashboard -> Delivery (`delivery.manage`): pickup stations,
  door zones (town rule beats region rule), fee per parcel size, delivery days, free-delivery
  threshold. A parcel is charged at its largest item's size.
- `get_delivery_options()` is the only fee calculation; the product page, checkout and
  `place_order()` all use it. Orders keep a snapshot of the station, fee and promised dates.
- Customers have an address book; station orders get a collection code shown once paid.
- The flat `commerce.delivery_fee` settings are no longer used.
- Not built: pay on delivery, vouchers, order emails/SMS, parcel tracking by rider.

## Phase 3c: marketplace features (migration 0032)

- Pay on delivery: off until enabled, optional order limit, 3 unpaid orders per customer.
  Stock leaves at confirmation and returns on cancel. Only "record collection" marks it
  delivered and paid.
- Vouchers are applied once, before any payment exists. Flash sales price through
  `effective_price()`, so an expired sale stops by itself. Product options are ordinary
  products linked with `variant_of`, so stock, orders and delivery need no special case.
- Reviews only from buyers with a delivered order; staff can hide or reply.
- Returns: customer requests, staff approve, then record the refund (money is returned by
  hand or in Paystack). Partial refunds are tracked in `orders.refunded_amount`.
- Messages are queued by database triggers and sent by `lib/messaging.ts` (Brevo email,
  Arkesel SMS), with a daily cron retry. Nothing is sent until the keys are set.
- The test that banned ratings now requires them to come from verified buyers.
- Not built: order-placed emails for unpaid orders, automatic Paystack refunds.

## Harvest to stock (migration 0033)

- Rule per crop type and harvest unit: which stock item it feeds and how many stock units
  per harvest unit. Approval applies it; without a rule an approver adds it by hand once
  and can save the rule.
- A harvest enters stock once. "Added to Inventory" can no longer be set directly.
- Harvests approved earlier are not added retroactively; add them from their page.

## Phase 4: traceability (migration 0034)

- A batch is created when a harvest enters stock; private until someone with
  `harvests.approve` publishes it. The public function returns no quantities, names or costs.
- A pack is tied to a batch only by its printed QR label. Product pages say "recent
  harvests supplying this product", never "your item came from".
- Not built: livestock and egg batches, processing/packing dates, order-to-batch allocation.

## Phase 5a: livestock records and flocks (migration 0036)

- Animal records (weight, vaccination, treatment, deworming, breeding, note) with due dates.
  A later record of the same name clears a reminder.
- Flocks are counted, not tagged. One daily log per day moves head count, produce (into
  stock) and feed (out of stock) together; a manager's "Undo" reverses all three.
- A manager links a flock to stock items once, so workers record without inventory access.
- `tests/run.sh` now fails on any SQL error; four old test statements had been crashing
  unnoticed and are fixed.
- Still to do in Phase 5: documents with expiry, report exports, crop activity depth.

## Phase 5b: documents, reminders, report downloads (migration 0037)

- Documents live in a private bucket, opened through one-minute signed links. Owner and
  Manager manage them; Auditor reads.
- The daily cron now also raises reminders: documents expiring within 30 days and
  vaccinations due within 7. Each is announced once.
- `lib/xlsx.ts` writes Excel files itself (with `fflate`) to avoid heavier libraries with
  flagged dependencies.
- Open before launch: `npm audit` reports advisories in Next.js 14 (one critical) that need
  a major upgrade.
- Reports download as Excel, CSV or a printable page (save as PDF). Each needs its report
  permission and the underlying view permission; 5,000 rows at most.
- Still to do in Phase 5: crop activity depth, profit reporting.

## Next.js 16 upgrade

- Next 14.2.35 -> 16.5.2 and React 18 -> 19, clearing the audit warnings including a critical one.
- `middleware.ts` is now `proxy.ts`. Page `params`/`searchParams` are promises. `createClient()`
  stays synchronous: its cookie methods await `cookies()`.
- Saving site settings uses `updateTag`.
- `tests/smoke/pages.py` opens public pages in a real browser against `fake-supabase.mjs`
  (desktop and phone width). It does not cover signed-in screens.

## Launch hardening: limits, enquiries, errors (migration 0038)

- The contact and newsletter forms had never sent anything. They now save to Dashboard ->
  Enquiries, through a server-only function with a per-visitor limit and a bot trap.
- Limits: 10 wrong voucher codes an hour, 10 orders an hour, 5 unpaid orders, 10 payment
  attempts per order an hour. Wrong codes are returned, not raised, so they get counted.
- Server errors are recorded (personal data stripped) via `instrumentation.ts`, shown under
  Site health, and owners are notified of new ones. Browser-only errors are not captured.
- Sign-in attempts are limited by Supabase Auth's own settings.

## Guest checkout and editable pages (migration 0039)

- A guest is a Supabase anonymous user, so ownership rules are unchanged. Email is taken at
  checkout and kept on the order. Needs "Anonymous sign-ins" enabled in Supabase.
- Because new guest sessions are free, order, voucher and pay-on-delivery limits also count by
  phone number. Guest pay on delivery is off by default.
- Every order has a secret tracking link (in emails); `/track` looks up by number plus phone
  or email and shows progress only.
- Privacy, Terms, Returns, Delivery, FAQ and custom pages are edited in Dashboard -> Website
  Pages (draft, preview, publish, history). Publishing is refused while [blanks] remain.
- Not yet editable there: Home, About and the other designed marketing pages.
- Not done: CAPTCHA on guest sign-in; cleanup of old anonymous users.

## Status: real vs mock

**Real (Supabase, RLS-backed, tested)**: posts (blog), animals, audit-log, crop-cycles, customers, equipment, fields, finance, harvests, inventory, orders, suppliers, tasks, users (team), vet-reports.

**Real since Phases 2 and 3**: products, public shop, cart, checkout, orders, payments, shop and site settings.

**Still unverified or invented copy**: farm size figures on `/farm`, "100% Natural & Chemical Free" on the homepage, Privacy and Terms placeholders.

**Known limits of team management (decisions, not oversights):**
- "Add Team Member" requires the person to have already registered; it does not email an invite or create accounts. That would need the Supabase service-role key in application code, which bypasses all RLS if misused or leaked — a decision for the owner of this project, not something to add quietly.
- It tells an owner whether an email has an account ("No account found..."), so a farm owner can check whether an address is registered. Acceptable for trusted owners; revisit before opening farm creation to the public.
- "At least one active owner" is enforced as defense in depth but can't currently be triggered through the normal paths (an acting owner can't modify themselves, so another active owner always exists). It guards against future paths.
- Role descriptions in the UI (`lib/data/role-descriptions.ts`) list only what is genuinely enforced. Most per-module permissions beyond the approvals above are NOT enforced yet — every member can record data in every module of their farm.

## Blog notes

- **Two clients, on purpose.** Public journal pages use `lib/supabase/public.ts` (cookie-less, anonymous). Dashboard reads use the session client and **filter by the member's own farm_id explicitly**, because live posts are world-readable and would otherwise leak other farms' posts into the dashboard.
- Public pages are `force-dynamic` so builds never need the database, and a post going live/unpublished shows immediately.
- Public reads never select `author_id`/`farm_id`.
- **No `dangerouslySetInnerHTML` anywhere** (checked): post bodies render as plain text paragraphs, so stored XSS can't execute. Keep it that way; if a rich-text renderer is ever added it must sanitize.
- Slug is generated server-side from the title and never changes on edit (links stay valid). Single-farm assumption: the public journal lists all live posts; add a farm filter when a second farm publishes.
