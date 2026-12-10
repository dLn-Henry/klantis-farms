-- ============================================================================
-- 0023: Notification centre (Phase 1F)
--
-- In-app, event-driven notifications.
--  * Notifications are created ONLY by database triggers / security-definer
--    functions. Nobody can insert one from the client, so nobody can forge one.
--  * Each person can read, mark read/unread and dismiss only their OWN.
--  * Recipients are resolved by PERMISSION at the moment of the event, and only
--    active members of the farm are ever notified (least privilege: nobody is
--    told about something they couldn't open).
--  * De-duplicated: an unread notification of the same kind for the same thing
--    is never created twice; time-based reminders fire once per item.
--  * Preferences: per person and type. Critical items cannot be muted.
--  * Time-based reminders (overdue / due soon) come from refresh_my_notifications(),
--    which the app calls when the bell loads. No scheduler is required.
-- Run after 0022.
-- ============================================================================

-- 0. Preflight -----------------------------------------------------------------
do $$
begin
  if to_regclass('public.task_assignees') is null or to_regclass('public.calendar_events') is null then
    raise exception 'Run migration 0022 (tasks and calendar) first, then run 0023.';
  end if;
  if to_regclass('public.vet_assignments') is null then
    raise exception 'Run migration 0019 first, then run 0023.';
  end if;
end $$;

-- 1. Catalogue of notification types (plain data, like role_permissions) -------
create table notification_types (
  key text primary key,
  label text not null,
  category text not null check (category in ('Tasks', 'Approvals', 'Health', 'Inventory')),
  description text not null,
  can_mute boolean not null default true,
  sort_order int not null default 100
);
alter table notification_types enable row level security;
create policy "notification_types_read" on notification_types for select to authenticated using (true);

insert into notification_types (key, label, category, description, can_mute, sort_order) values
  ('task_assigned',        'Task assigned to you',          'Tasks',     'Someone assigns you a task.', true, 10),
  ('task_due_soon',        'Task due soon',                 'Tasks',     'A task assigned to you is due today or tomorrow.', true, 20),
  ('task_overdue',         'Task overdue',                  'Tasks',     'A task assigned to you is past its due date.', false, 30),
  ('task_awaiting_verification', 'Task waiting for verification', 'Approvals', 'A task was submitted and needs someone to verify it.', true, 40),
  ('task_verified',        'Task verified',                 'Tasks',     'A task you submitted was approved.', true, 50),
  ('task_rejected',        'Task sent back',                'Tasks',     'A task you submitted was sent back for correction.', false, 60),
  ('task_cancelled',       'Task cancelled',                'Tasks',     'A task assigned to you was cancelled.', true, 70),
  ('vet_report_submitted', 'Vet report waiting for review', 'Approvals', 'A veterinary report needs approving, rejecting or returning.', true, 80),
  ('vet_report_reviewed',  'Your vet report was reviewed',  'Approvals', 'A report you submitted was approved, rejected or returned.', false, 90),
  ('vet_assignment',       'New animal assigned to you',    'Health',    'You were assigned an animal to examine.', true, 100),
  ('vet_assignment_overdue', 'Animal visit overdue',        'Health',    'An animal assigned to you is past its visit date.', true, 110),
  ('harvest_awaiting_approval', 'Harvest waiting for approval', 'Approvals', 'A harvest was recorded and needs approving.', true, 120),
  ('harvest_approved',     'Your harvest was approved',     'Approvals', 'A harvest you recorded was approved.', true, 130),
  ('low_stock',            'Stock running low',             'Inventory', 'An item fell to or below its reorder level.', true, 140),
  ('out_of_stock',         'Out of stock',                  'Inventory', 'An item ran out. Always delivered.', false, 150);

-- 2. Notifications ---------------------------------------------------------------
create table notifications (
  id uuid primary key default uuid_generate_v4(),
  farm_id uuid not null references farms(id) on delete cascade,
  recipient_id uuid not null references profiles(id) on delete cascade,
  type_key text not null references notification_types(key),
  severity text not null check (severity in ('info', 'success', 'warning', 'critical')),
  title text not null check (char_length(title) between 1 and 160),
  body text check (char_length(body) <= 500),
  entity_type text,
  entity_id uuid,
  link text check (link is null or link like '/dashboard/%'),
  actor_id uuid references profiles(id) on delete set null,
  dedupe_key text,
  read_at timestamptz,
  created_at timestamptz not null default now()
);
create index notifications_inbox_idx on notifications (recipient_id, created_at desc);
create index notifications_unread_idx on notifications (recipient_id) where read_at is null;
-- One UNREAD notification per (person, dedupe key).
create unique index notifications_unread_dedupe_idx on notifications (recipient_id, dedupe_key)
  where dedupe_key is not null and read_at is null;
create index notifications_dedupe_lookup_idx on notifications (recipient_id, dedupe_key) where dedupe_key is not null;

alter table notifications enable row level security;

-- Own rows only, and only while still an active member of that farm.
create policy "notifications_select_own" on notifications for select
  using (recipient_id = auth.uid() and is_farm_member(farm_id));
-- No insert policy at all: only the security-definer functions below create rows.
create policy "notifications_update_own" on notifications for update
  using (recipient_id = auth.uid()) with check (recipient_id = auth.uid());
create policy "notifications_delete_own" on notifications for delete
  using (recipient_id = auth.uid());

-- The only thing a person may change on a notification is read/unread.
create or replace function guard_notification_update()
returns trigger as $$
declare a jsonb; b jsonb;
begin
  if auth.uid() is null then return new; end if;
  a := to_jsonb(new) - 'read_at';
  b := to_jsonb(old) - 'read_at';
  if a is distinct from b then
    raise exception 'A notification can only be marked read or unread.';
  end if;
  return new;
end;
$$ language plpgsql security definer set search_path = public, pg_temp;
create trigger notifications_guard_update before update on notifications
  for each row execute function guard_notification_update();

-- 3. Preferences -------------------------------------------------------------------
create table notification_preferences (
  user_id uuid not null references profiles(id) on delete cascade,
  type_key text not null references notification_types(key),
  in_app boolean not null default true,
  email boolean not null default false,   -- reserved for the Brevo email step; not delivered yet
  updated_at timestamptz not null default now(),
  primary key (user_id, type_key)
);
alter table notification_preferences enable row level security;
create policy "notif_prefs_select_own" on notification_preferences for select using (user_id = auth.uid());
create policy "notif_prefs_insert_own" on notification_preferences for insert with check (user_id = auth.uid());
create policy "notif_prefs_update_own" on notification_preferences for update
  using (user_id = auth.uid()) with check (user_id = auth.uid());
create policy "notif_prefs_delete_own" on notification_preferences for delete using (user_id = auth.uid());

create or replace function guard_notification_preference()
returns trigger as $$
declare muteable boolean;
begin
  select can_mute into muteable from notification_types where key = new.type_key;
  if not muteable and new.in_app = false then
    raise exception 'This notification can''t be turned off because it needs your attention.';
  end if;
  new.updated_at := now();
  return new;
end;
$$ language plpgsql security definer set search_path = public, pg_temp;
create trigger notification_preferences_guard before insert or update on notification_preferences
  for each row execute function guard_notification_preference();

-- 4. The one way a notification is created ------------------------------------
-- Internal only: no client role can execute it.
create or replace function notify(
  p_farm uuid, p_recipient uuid, p_type text, p_severity text,
  p_title text, p_body text, p_entity_type text, p_entity_id uuid,
  p_link text, p_actor uuid, p_dedupe text, p_once boolean default false
) returns uuid as $$
declare
  nid uuid;
  muteable boolean;
  wanted boolean;
begin
  if p_recipient is null then return null; end if;

  -- only active members of this farm are ever notified
  if not exists (select 1 from farm_members where farm_id = p_farm and user_id = p_recipient and status = 'active') then
    return null;
  end if;

  select can_mute into muteable from notification_types where key = p_type;
  if muteable is null then raise exception 'Unknown notification type %', p_type; end if;

  -- the person's own preference (critical items are never muted)
  select in_app into wanted from notification_preferences where user_id = p_recipient and type_key = p_type;
  if wanted is false and muteable and p_severity <> 'critical' then return null; end if;

  -- "once" reminders never repeat, even after being read
  if p_once and p_dedupe is not null and exists (
    select 1 from notifications where recipient_id = p_recipient and dedupe_key = p_dedupe
  ) then return null; end if;

  insert into notifications (farm_id, recipient_id, type_key, severity, title, body, entity_type, entity_id, link, actor_id, dedupe_key)
  values (p_farm, p_recipient, p_type, p_severity, left(p_title, 160), left(p_body, 500), p_entity_type, p_entity_id, p_link, p_actor, p_dedupe)
  on conflict (recipient_id, dedupe_key) where dedupe_key is not null and read_at is null do nothing
  returning id into nid;
  return nid;
end;
$$ language plpgsql security definer set search_path = public, pg_temp;
revoke execute on function notify(uuid, uuid, text, text, text, text, text, uuid, text, uuid, text, boolean) from public, anon, authenticated;

-- Everyone in the farm who currently holds a permission (except one person).
create or replace function notify_permission_holders(
  p_farm uuid, p_perm text, p_exclude uuid, p_type text, p_severity text,
  p_title text, p_body text, p_entity_type text, p_entity_id uuid,
  p_link text, p_actor uuid, p_dedupe text
) returns void as $$
declare r record;
begin
  for r in
    select distinct fm.user_id
    from farm_members fm
    join farm_member_roles fmr on fmr.member_id = fm.id
    join role_permissions rp on rp.role_id = fmr.role_id
    where fm.farm_id = p_farm and fm.status = 'active' and rp.permission_key = p_perm
      and fm.user_id is distinct from p_exclude
  loop
    perform notify(p_farm, r.user_id, p_type, p_severity, p_title, p_body, p_entity_type, p_entity_id, p_link, p_actor, p_dedupe, false);
  end loop;
end;
$$ language plpgsql security definer set search_path = public, pg_temp;
revoke execute on function notify_permission_holders(uuid, text, uuid, text, text, text, text, text, uuid, text, uuid, text) from public, anon, authenticated;

-- 5. Event triggers: tasks -------------------------------------------------------
create or replace function notify_task_assigned()
returns trigger as $$
declare t record;
begin
  if new.user_id is not distinct from auth.uid() then return new; end if;   -- assigning yourself: no ping
  select id, farm_id, title, due_date into t from tasks where id = new.task_id;
  if t.id is null then return new; end if;
  perform notify(t.farm_id, new.user_id, 'task_assigned', 'info',
    'New task: ' || t.title,
    case when t.due_date is not null then 'Due ' || to_char(t.due_date, 'DD Mon YYYY') end,
    'task', t.id, '/dashboard/tasks/' || t.id, auth.uid(), 'task_assigned:' || t.id, false);
  return new;
end;
$$ language plpgsql security definer set search_path = public, pg_temp;
create trigger task_assignees_notify after insert on task_assignees
  for each row execute function notify_task_assigned();

create or replace function notify_task_status()
returns trigger as $$
declare r record;
begin
  if new.status is not distinct from old.status then return new; end if;

  if new.status = 'Awaiting Verification' then
    perform notify_permission_holders(new.farm_id, 'tasks.verify', new.submitted_by, 'task_awaiting_verification', 'info',
      'Task waiting for verification: ' || new.title, null, 'task', new.id, '/dashboard/tasks/' || new.id,
      auth.uid(), 'task_verify:' || new.id);

  elsif old.status = 'Awaiting Verification' and new.status = 'Completed' then
    if old.submitted_by is distinct from auth.uid() then
      perform notify(new.farm_id, old.submitted_by, 'task_verified', 'success',
        'Task verified: ' || new.title, null, 'task', new.id, '/dashboard/tasks/' || new.id, auth.uid(), null, false);
    end if;

  elsif old.status = 'Awaiting Verification' and new.status = 'In Progress' then
    if old.submitted_by is distinct from auth.uid() then
      perform notify(new.farm_id, old.submitted_by, 'task_rejected', 'warning',
        'Task sent back: ' || new.title, new.rejection_note, 'task', new.id, '/dashboard/tasks/' || new.id, auth.uid(), null, false);
    end if;

  elsif new.status = 'Cancelled' then
    for r in select user_id from task_assignees where task_id = new.id and user_id is distinct from auth.uid() loop
      perform notify(new.farm_id, r.user_id, 'task_cancelled', 'info',
        'Task cancelled: ' || new.title, null, 'task', new.id, '/dashboard/tasks/' || new.id, auth.uid(), null, false);
    end loop;
  end if;
  return new;
end;
$$ language plpgsql security definer set search_path = public, pg_temp;
create trigger tasks_notify_status after update of status on tasks
  for each row execute function notify_task_status();

-- 6. Event triggers: veterinary ------------------------------------------------
create or replace function notify_vet_report()
returns trigger as $$
begin
  if tg_op = 'INSERT' or (new.status = 'Submitted' and old.status is distinct from 'Submitted') then
    if new.status = 'Submitted' then
      perform notify_permission_holders(new.farm_id, 'veterinary.review', new.submitted_by, 'vet_report_submitted', 'info',
        'Vet report waiting for review: ' || new.code, null, 'vet_report', new.id, '/dashboard/veterinary/' || new.id,
        auth.uid(), 'vet_review:' || new.id);
    end if;
  elsif new.status is distinct from old.status and new.status in ('Approved', 'Rejected', 'Changes Requested') then
    if old.submitted_by is distinct from auth.uid() then
      perform notify(new.farm_id, old.submitted_by, 'vet_report_reviewed',
        case when new.status = 'Approved' then 'success' else 'warning' end,
        'Your report ' || new.code || ': ' || new.status, null, 'vet_report', new.id,
        '/dashboard/veterinary/' || new.id, auth.uid(), null, false);
    end if;
  end if;
  return new;
end;
$$ language plpgsql security definer set search_path = public, pg_temp;
create trigger veterinary_reports_notify after insert or update of status on veterinary_reports
  for each row execute function notify_vet_report();

create or replace function notify_vet_assignment()
returns trigger as $$
begin
  if new.status = 'Open' and new.vet_user_id is distinct from auth.uid() then
    perform notify(new.farm_id, new.vet_user_id, 'vet_assignment', 'info',
      'New animal assigned to you',
      concat_ws(' · ', new.reason, case when new.due_date is not null then 'Visit by ' || to_char(new.due_date, 'DD Mon YYYY') end),
      'animal', new.animal_id, '/dashboard/veterinary/animals/' || new.animal_id, auth.uid(),
      'vet_assignment:' || new.id, false);
  end if;
  return new;
end;
$$ language plpgsql security definer set search_path = public, pg_temp;
create trigger vet_assignments_notify after insert on vet_assignments
  for each row execute function notify_vet_assignment();

-- 7. Event triggers: harvests ---------------------------------------------------
create or replace function notify_harvest()
returns trigger as $$
begin
  if tg_op = 'INSERT' then
    if new.status = 'Recorded' then
      perform notify_permission_holders(new.farm_id, 'harvests.approve', new.recorded_by, 'harvest_awaiting_approval', 'info',
        'Harvest waiting for approval: ' || new.code,
        new.quantity::text || ' ' || new.unit, 'harvest', new.id, '/dashboard/harvests/' || new.id,
        auth.uid(), 'harvest_approve:' || new.id);
    end if;
  elsif old.status = 'Recorded' and new.status in ('Approved', 'Added to Inventory') then
    if old.recorded_by is distinct from auth.uid() then
      perform notify(new.farm_id, old.recorded_by, 'harvest_approved', 'success',
        'Your harvest was approved: ' || new.code, null, 'harvest', new.id, '/dashboard/harvests/' || new.id,
        auth.uid(), null, false);
    end if;
  end if;
  return new;
end;
$$ language plpgsql security definer set search_path = public, pg_temp;
create trigger harvests_notify after insert or update of status on harvests
  for each row execute function notify_harvest();

-- 8. Event triggers: stock ---------------------------------------------------------
create or replace function notify_stock_level()
returns trigger as $$
begin
  if new.quantity is not distinct from old.quantity then return new; end if;

  if old.quantity > 0 and new.quantity <= 0 then
    perform notify_permission_holders(new.farm_id, 'inventory.adjust', null, 'out_of_stock', 'critical',
      'Out of stock: ' || new.name, 'Nothing left of ' || new.name || '.', 'inventory_item', new.id,
      '/dashboard/inventory/' || new.id, auth.uid(), 'out_of_stock:' || new.id);
  elsif new.reorder_level > 0 and old.quantity > old.reorder_level and new.quantity <= new.reorder_level and new.quantity > 0 then
    perform notify_permission_holders(new.farm_id, 'inventory.adjust', null, 'low_stock', 'warning',
      'Running low: ' || new.name, new.quantity::text || ' ' || new.unit || ' left (reorder level ' || new.reorder_level::text || ').',
      'inventory_item', new.id, '/dashboard/inventory/' || new.id, auth.uid(), 'low_stock:' || new.id);
  end if;
  return new;
end;
$$ language plpgsql security definer set search_path = public, pg_temp;
create trigger inventory_items_notify after update of quantity on inventory_items
  for each row execute function notify_stock_level();

-- 9. Time-based reminders (caller's own items only) ------------------------------
-- Called by the app when the bell loads. Idempotent: each reminder fires once
-- per item. Also tidies up read notifications older than 90 days.
create or replace function refresh_my_notifications()
returns void as $$
declare r record;
begin
  if auth.uid() is null then return; end if;

  for r in
    select t.id, t.farm_id, t.title, t.due_date
    from tasks t join task_assignees a on a.task_id = t.id
    where a.user_id = auth.uid() and t.status in ('Pending', 'In Progress')
      and t.due_date is not null and t.due_date < current_date
  loop
    perform notify(r.farm_id, auth.uid(), 'task_overdue', 'warning', 'Overdue: ' || r.title,
      'Was due ' || to_char(r.due_date, 'DD Mon YYYY'), 'task', r.id, '/dashboard/tasks/' || r.id, null, 'task_overdue:' || r.id, true);
  end loop;

  for r in
    select t.id, t.farm_id, t.title, t.due_date
    from tasks t join task_assignees a on a.task_id = t.id
    where a.user_id = auth.uid() and t.status in ('Pending', 'In Progress')
      and t.due_date is not null and t.due_date between current_date and current_date + 1
  loop
    perform notify(r.farm_id, auth.uid(), 'task_due_soon', 'warning', 'Due soon: ' || r.title,
      case when r.due_date = current_date then 'Due today' else 'Due tomorrow' end,
      'task', r.id, '/dashboard/tasks/' || r.id, null, 'task_due_soon:' || r.id, true);
  end loop;

  for r in
    select v.id, v.farm_id, v.animal_id, v.due_date
    from vet_assignments v
    where v.vet_user_id = auth.uid() and v.status = 'Open' and v.due_date is not null and v.due_date < current_date
  loop
    perform notify(r.farm_id, auth.uid(), 'vet_assignment_overdue', 'warning', 'Animal visit overdue',
      'Was due ' || to_char(r.due_date, 'DD Mon YYYY'), 'animal', r.animal_id,
      '/dashboard/veterinary/animals/' || r.animal_id, null, 'vet_overdue:' || r.id, true);
  end loop;

  delete from notifications where recipient_id = auth.uid() and read_at is not null and read_at < now() - interval '90 days';
end;
$$ language plpgsql security definer set search_path = public, pg_temp;
revoke execute on function refresh_my_notifications() from public, anon;
grant execute on function refresh_my_notifications() to authenticated;

-- Triggers that call notify() run as the table owner; revoke anything a client could call.
revoke execute on function notify_task_assigned(), notify_task_status(), notify_vet_report(),
  notify_vet_assignment(), notify_harvest(), notify_stock_level(), guard_notification_update(),
  guard_notification_preference() from public, anon, authenticated;
