# Roadmap

One branch and one PR per phase. A phase isn't done until: UI, database
rules, validation, permissions, loading/empty/error states, mobile layout,
and a live test against a real Postgres all exist (see BUILD_LOG.md).

- [ ] **Phase 0 - Unblock the database.** Apply migrations 0008-0016,
      `verify_schema.sql`, docs/ARCHITECTURE, `/app` redirect.
- [ ] **Phase 1 - Foundation and control centre** (follows the KLAFAM
      blueprint's Phase 1).
      - [x] 1A Storage + media library (migration 0017)
      - [x] 1B Roles & permissions, multiple roles per person (0018)
      - [x] 1B-rev Strict boundaries: media Owner/Manager only, vet assignments +
            report attachments, customer workspace `/account` (0019)
      - [x] 1C Site identity (name, logo, favicon, SEO, contact) editable from
            the dashboard; blog featured + inline images with a safe Markdown
            editor (0020). (Vet-report photos shipped in 0019.)
      - [x] 1D Navigation: 9 groups, role-aware, Ctrl+K search, quick-create,
            mobile nav, favourites/recents, "planned" badges (0021)
      - [x] 1E Tasks and calendar: several assignees, checklists, photo evidence,
            verification (no self-approval), recurring tasks, history, shared
            calendar (0022). Farm diary + attendance/timesheets come next.
      - [x] 1F Notification centre: in-app, event-driven, de-duplicated,
            severity, read/unread, preferences, deep links, live unread count
            in the bell (0023). Brevo email is the next sub-step (`email`
            preference column is already reserved); push later.
      - [x] 1G Approval centre: one queue over vet reports + harvests,
            approve / reject / request changes (reason required), no
            self-approval, decided items final, resubmit loop, append-only
            history (0024). Expenses, timesheets, leave and stock adjustments
            join the same queue when those modules exist.
      - [x] 1H Farm Command Centre: owner / manager / auditor home built only
            from real records (KPIs, needs-your-attention, due today and
            overdue, recent activity, income vs expenses chart when reliable,
            quick actions), every section gated by the person's permissions
            (0025).
      - [x] 1I Workforce: farm diary (0026) and attendance + weekly timesheets
            decided in the Approval centre (0027). Leave requests, payroll and
            scheduled shifts are NOT included; they come later if wanted.
- [x] **Phase 2 - Real products linked to inventory** (0028): products with photos, derived availability, publish guards, and the public shop / product pages / categories reading the real catalogue (no mock data, no fake ratings). Still open: harvest approval does not add stock; cart and checkout are Phase 3.
- [ ] ~~Phase 2 (original note)~~
      `product_inventory_sources`; public shop/produce read from the DB;
      product images.
- [ ] **Phase 3 - Commerce with Paystack.** Cart, checkout, order creation
      with stock reservation, verified idempotent webhook, pickup/delivery,
      customer account + tracking, receipts.
- [ ] **Phase 4 - Traceability.** Production batches, public
      `/traceability/[batch]`, QR codes.
- [ ] **Phase 5 - Record depth.** Animal events/weights/vaccinations, crop
      activities, groups, documents, reports + export, real analytics.
- [ ] **Phase 6 - Hardening.** Per-module permissions, tests,
      accessibility, performance, SEO, mobile quick-record.
- [ ] **Phase 7+ (farmer opt-in)**: apply from `/account/sell`, verification, own farm
      workspace (see ARCHITECTURE.md workspaces).
- [ ] **Phase 7+ - Multi-farm marketplace, offline, sensors, AI.**

## Known items to revisit

- Settings page is a form with no backend (Phase 1).
- Most per-module write permissions beyond approvals are not enforced
  (Phase 6).
