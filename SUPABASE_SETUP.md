# Connecting Klantis Farms to a Real Supabase Backend

Everything up to this phase ran on mock data in `lib/data/mock/*.ts`. This
phase adds the actual database schema, real authentication, and the
infrastructure to swap mock data for real queries. Follow these steps in
order.

## 1. Create a Supabase project

1. Go to [supabase.com](https://supabase.com) and create a free account if
   you don't have one.
2. Create a new project. Pick a region close to Ghana if available (e.g.
   an EU region), and set a strong database password — save it somewhere,
   you'll need it if you ever connect directly via `psql`.
3. Wait for the project to finish provisioning (a couple of minutes).

## 2. Get your API credentials

In your project dashboard: **Settings → API**.

Copy:
- **Project URL**
- **anon public** key

## 3. Set up your local environment

```bash
cp .env.local.example .env.local
```

Paste your Project URL and anon key into `.env.local`.

**This file is already in `.gitignore` — never commit it.**

## 4. Run the database migrations

In your Supabase project dashboard, go to **SQL Editor**. Open each file in
`supabase/migrations/`, paste it in, click **Run**, and **do them one at a
time, in numeric order**. Later files depend on earlier ones. If one errors,
stop and read the error; don't skip ahead.

Run **every** file, `0001` through `0028` (see `BUILD_LOG.md` for what each
one does). `0007` is safe to run even if you've effectively got it already
(it is idempotent).

> **Why all of them matters.** The app calls database functions such as
> `next_farm_code`, `list_farm_team` and `add_farm_member`, and relies on
> tables like `tasks`. Those are created by `0008`-`0017`. If only the
> early files were run, saving a harvest, vet report, crop cycle, supplier,
> equipment item or task fails with:
> *"Could not find the function public.next_farm_code(p_farm_id, p_prefix)
> in the schema cache."*

### Already ran some of them? Check where you are

Paste `supabase/verify_schema.sql` into the SQL Editor and run it. It is
read-only and lists every missing table, function, trigger and column. An
empty list (just an `OK` row) means you're fully caught up. Run the missing
migrations in order, then run it again.

### If the error persists after everything is applied

Supabase's API layer can hold a stale copy of the schema. Run once:

```sql
notify pgrst, 'reload schema';
```

(or Dashboard -> Settings -> API -> reload schema cache).

Alternatively, with the Supabase CLI installed and the project linked
(`npx supabase link`), `npx supabase db push` applies all migrations at once.

### About migration 0028 (products linked to inventory)

Run `0028` after `0027` (it stops with "Run migration 0027 first" otherwise). It
**reshapes the products table**, so read this first:
- `products.inventory_item_id` is replaced by a proper link table
  (`product_inventory_sources`); any existing link is carried over with "1 product
  uses 1 inventory unit". Ratings and review counts (they were mock) are removed.
  The status "Out of Stock" no longer exists as a typed value: it is derived.
- The old rule that let **anyone read the raw products table** is removed. The public
  site now reads only through two functions. If you had any custom code reading
  `products` as a visitor, it needs to use `get_public_products()` instead.
- Nine default **product categories** are added (Fresh Produce, Livestock, Poultry,
  Eggs, Fish, Dairy, Meat, Processed Foods, Other). Add more with SQL for now.
- Products are created as **drafts** and can only be published with a price (or
  "price on request"), at least one linked inventory item, and one photo.
- **Photos**: product managers (Sales Manager) can upload photos for their own products
  without being given the media library. Photos land in the public `site-media` bucket
  under `<farm>/products/<product>/` and also appear in the Owner/Manager media library.
Re-run `verify_schema.sql` afterwards.

### About migrations 0026 and 0027 (farm diary, attendance and timesheets)

Run `0026` then `0027` after `0025`; each stops with a "run migration ... first"
message if its predecessor is missing. Nothing to configure. They add the
`diary.*`, `attendance.*` and `timesheets.approve` permissions and give them to
roles: **Owner and Manager** read the whole diary, see everyone's hours and can
correct them (never their own); **Workers, Agronomists, Equipment Officers** write
diary entries and read only their own; **Vets get no diary and no clock** (they are
outside professionals). People with the `attendance.clock` permission (Owner,
Manager, Worker, Inventory, Sales, Accountant, Equipment, Procurement, Agronomist)
clock in and out. Timesheets appear in Approvals for Owner and Manager. If you
assign a role to someone later they get exactly what that role includes. Re-run
`verify_schema.sql` afterwards.

### About migration 0025 (farm overview)

Run `0025` after `0024` (it stops with "Run migration 0024 first" otherwise).
It adds one read-only function, `get_farm_overview(farm)`, that the dashboard
home calls. Nothing to configure. If it hasn't been run the home page says the
figures couldn't be loaded and shows none (it never falls back to sample
numbers). Re-run `verify_schema.sql` afterwards.

### About migration 0024 (approval centre)

Run `0024` after `0023` (it stops with "Run migration 0023 first" otherwise).
It adds a `review_note` to vet reports and harvests, `reviewed_by/at` to
harvests, two new harvest statuses (`Rejected`, `Changes Requested`), the
append-only `approval_events` history and the `approval_queue` view. **Behaviour
change to know about:** rejecting or requesting changes now *requires* a reason,
and a report or harvest that has been Approved or Rejected can no longer be
edited or flipped (the old rules allowed a reviewer to change their mind
silently). History is recorded from now on; decisions made before 0024 have no
history rows. Re-run `verify_schema.sql` afterwards.

### About migration 0023 (notification centre)

Run `0023` after `0022` (it stops with "Run migration 0022 first" otherwise).
It adds `notification_types`, `notifications` and `notification_preferences`,
and triggers on tasks, vet reports, vet assignments, harvests and stock levels.
Nothing needs configuring: due-soon and overdue reminders are created when the
bell loads (`refresh_my_notifications()`), so no scheduler is required. Existing
history is not back-filled; only new events notify. Then Dashboard ->
Notifications (and Preferences). Re-run `verify_schema.sql` afterwards.

### About migration 0022 (tasks and calendar)

Run `0022` after `0021`, **before** deploying the matching code (it changes the
`tasks` table: `assigned_to` becomes the `task_assignees` table; existing
assignments are copied across). Then use Dashboard -> Tasks (assign several
people, checklists, photo evidence, verification), Tasks -> Recurring, and the
Calendar. To create recurring tasks on a schedule even when nobody opens the
page, call `select generate_recurring_tasks('<farm id>')` from a scheduled job.

### About migration 0021 (dashboard preferences)

Run `0021` after `0020`, before deploying the matching code. It stores each
person's favourites and collapsed sidebar groups (their own row only). Without
it the dashboard still works, but favourites don't save.

### About migration 0020 (site settings + blog images)

Run `0020` after `0019`. It adds the database rules behind Dashboard ->
Settings (which settings may be public, https-only social links, logo/favicon
must come from your media library) and blog featured images. Deploy the matching
app code after it. Then: Dashboard -> Media (upload a logo + favicon) ->
Settings -> choose them -> Save.

### About migration 0019 (strict role boundaries)

Run `0019` after `0018`, **before** deploying the matching app code. It
removes media access from everyone except Owner/Manager, restricts a
Veterinarian to animals a manager assigns to them and their own reports,
adds report attachments, and lets customers read only their own orders. After
it, assign vets from Dashboard -> Veterinary ("Assign a veterinarian").

### About migration 0018 (permissions)

`0018` replaces "everyone on the farm can do everything" with real
permissions, and lets a person hold several roles. Run it **before** deploying
the matching app code, or the dashboard shows a red banner and hides most
sections. Everyone keeps the role they have today. Afterwards, a Farm Owner
can give people more roles from Dashboard -> Users.

To make someone the **Platform Super Administrator** (manages which farms
exist, independent of any farm's Owner; sees no farm operational data), run in
the SQL editor -- there is deliberately no screen for this:

```sql
insert into platform_admins (user_id, note) values ('<their auth.users id>', 'why');
```

## 5. Load the seed data

Same process: open `supabase/seed.sql`, paste its contents into the SQL
Editor, and run it. This populates the schema with data matching what's
currently in `lib/data/mock/` so the app looks the same once connected.

## 6. Install the new dependencies

```bash
npm install
```

This phase added `@supabase/supabase-js` and `@supabase/ssr`.

## 7. Create your account and link it to the seeded farm

1. Run `npm run dev`, go to `http://localhost:3000/register`, and sign up
   with a real email address you can access.
2. Check your email for the confirmation link (Supabase sends this
   automatically) and click it.
3. In the Supabase dashboard, go to **Authentication → Users** and copy
   your new user's ID.
4. Back in the **SQL Editor**, run:

   ```sql
   insert into farm_members (farm_id, user_id)
   values ('22222222-2222-2222-2222-222222222222', 'YOUR-USER-ID-HERE');

   insert into farm_member_roles (member_id, role_id)
   select fm.id, r.id
   from farm_members fm, roles r
   where fm.user_id = 'YOUR-USER-ID-HERE' and r.name = 'Farm Owner';
   ```

   (Replace `YOUR-USER-ID-HERE` with the ID you copied.)

5. Log in at `/login`. `/dashboard` is now protected by real middleware —
   you won't get in without a real session.

## About migration 0029 (commerce and Paystack)

Run `supabase/migrations/0029_commerce.sql` after 0028, **before** deploying the Phase 3 code,
then run `supabase/verify_schema.sql`.

Add these environment variables in Vercel (and `.env.local`), then redeploy:

| Name | Value |
|---|---|
| `PAYSTACK_SECRET_KEY` | Paystack secret key. Start with the **test** key (`sk_test_...`). |
| `SUPABASE_SERVICE_ROLE_KEY` | Supabase service-role key. It bypasses all security rules: server only. |
| `NEXT_PUBLIC_SITE_URL` | Your site address, e.g. `https://example.com`. |

Never put `NEXT_PUBLIC_` in front of the first two. Until all three are set, the shop does
not offer online ordering.

In the Paystack dashboard:

1. Set the webhook URL to `https://<your-site>/api/webhooks/paystack` (test mode has its own field).
2. Set the currency to GHS and enable Mobile Money.
3. Make a test order with a test card and with test Mobile Money. Check the order shows Paid,
   stock went down, and the farm got a notification.

## About migrations 0030 and 0031 (checkout fix, delivery)

1. `0030_fix_place_order.sql` fixes "DELETE requires a WHERE clause". Safe to run at once.
2. `0031_delivery.sql`: run it when you merge the delivery code. It replaces `place_order`,
   so the old checkout stops working until the new code is deployed.
3. Then run `verify_schema.sql`.
4. In **Dashboard -> Delivery**, add at least one pickup station or door zone. Until then no
   one can check out. To offer collection at the farm, add the farm as a station with fee 0.
5. On each product, set its parcel size (all start as Small).

## About migration 0032 (marketplace features)

Run `0032_marketplace.sql`, then `verify_schema.sql`, then deploy the new code.

- **Dashboard -> Delivery:** tick "Allow pay on delivery" if you want it, set its limit and the
  return period (default 7 days).
- **Dashboard -> Vouchers** and **Reviews** are new. Flash sales and product options are set on
  each product.
- **Messages (optional).** Add in Vercel:

| Name | Value |
|---|---|
| `BREVO_API_KEY` | Brevo API key (email) |
| `MAIL_FROM` | A sender address verified in Brevo |
| `ARKESEL_API_KEY` | Arkesel API key (SMS, paid per message) |
| `SMS_SENDER_ID` | Sender name registered with Arkesel (max 11 characters) |
| `SUPABASE_SERVICE_ROLE_KEY` | Needed to send (already set for payments) |
| `CRON_SECRET` | Any long random text; protects the daily retry |

## About migration 0033 (harvest to stock)

Run `0033_harvest_stock.sql`, then `verify_schema.sql`, then deploy. Create a Produce item in
Inventory for each crop; on the first approved harvest choose it and tick "automatically".

## About migration 0034 (traceability)

Run `0034_traceability.sql`, then `verify_schema.sql`, then deploy. Publish a batch from its
harvest page, then use **Print QR labels**. `NEXT_PUBLIC_SITE_URL` must be your real address
before printing, because it is written into the codes.

## If verify_schema reports blog_posts.featured_image_* as missing

Migration 0020 never ran. Do not run it late; run `0035_repair_0020.sql` instead.

## About migration 0036 (livestock records and flocks)

Run `0036_livestock_records.sql`, then `verify_schema.sql`, then deploy. For egg layers, create a
Produce item (eggs) and an Input item (feed) in Inventory, then add the flock under
**Livestock -> Flocks & Herds** and link both.

## About migration 0037 (documents and reminders)

Run `0037_documents_reminders.sql`, then `verify_schema.sql`, then deploy. It creates the private
`farm-documents` bucket. Reminders need `CRON_SECRET` and `SUPABASE_SERVICE_ROLE_KEY` set in Vercel.

## About migration 0038 (limits, enquiries, errors)

Run `0038_limits_inbox_errors.sql`, then `verify_schema.sql`, then deploy straight away: the
old checkout reads voucher results differently. `SUPABASE_SERVICE_ROLE_KEY` is needed for the
contact form and error records. Also review Supabase -> Authentication -> Rate Limits.

## About migration 0039 (guest checkout, website pages)

1. Run `0039_guests_and_pages.sql`, then `verify_schema.sql`, then deploy.
2. Supabase -> Authentication -> Sign In / Providers: turn on **Allow anonymous sign-ins**.
   Also set Authentication -> URL Configuration so `<site>/reset-password` is an allowed redirect.
3. **Dashboard -> Website Pages:** complete the [bracketed] parts of each draft and publish.
   Until then those pages say they are being prepared.

## What's connected vs. still mock

See **`BUILD_LOG.md` -> "Status: real vs mock"** -- it is the maintained,
up-to-date list. In short: the dashboard, public shop, cart and checkout are backed by
Supabase with RLS. Online payment has not yet been tested against real Paystack.
