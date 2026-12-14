-- ============================================================================
-- 0027: Attendance and timesheets (Phase 1I, part 2 of Workforce)
--
-- Clock in / out, weekly timesheets, and manager corrections. Time is money and
-- people's livelihoods, so the rules are strict and all of them live here:
--  * Nobody writes to attendance_records directly (no insert/update/delete
--    policy). Everything goes through the functions below, which use the
--    DATABASE clock: you cannot clock in "at 6am" at 9am, or back-date a shift.
--  * You clock yourself in and out. Nobody clocks someone else in or out.
--  * One open shift per person; shifts never overlap; a shift is at most 16 hours.
--  * A manager can add a forgotten shift or correct times, but never their own,
--    always with a written reason, and every change is kept (old and new values,
--    who, when, why) in attendance_adjustments.
--  * A week is submitted as a timesheet. Once Submitted / Approved / Rejected its
--    hours are LOCKED. "Changes requested" unlocks it so a manager can correct
--    the records and the person can resubmit.
--  * Timesheets are decided in the Approval centre: approve / reject / request
--    changes (reason required), nobody decides their own, decided = final, and
--    every step is in the append-only approval history.
--  * Privacy: you see your own hours; Owner / Manager / Auditor see everyone's.
--    No GPS or location is recorded.
-- Run after 0026.
-- ============================================================================

do $$
begin
  if to_regclass('public.diary_entries') is null then
    raise exception 'Run migration 0026 (farm diary) first, then run 0027.';
  end if;
end $$;

-- 1. Permissions -----------------------------------------------------------------
insert into permissions (key, module, action, description) values
  ('attendance.clock',     'attendance', 'clock',     'Clock yourself in and out and submit your own timesheet'),
  ('attendance.view_all',  'attendance', 'view_all',  'See everyone''s attendance and timesheets'),
  ('attendance.adjust',    'attendance', 'adjust',    'Add a missed shift or correct someone else''s times (with a reason)'),
  ('timesheets.approve',   'timesheets', 'approve',   'Approve, reject or return other people''s timesheets')
on conflict (key) do nothing;

insert into role_permissions (role_id, permission_key)
select r.id, g.key from (values
  ('Farm Owner','attendance.clock'),('Farm Manager','attendance.clock'),('Farm Worker','attendance.clock'),('Inventory Officer','attendance.clock'),
  ('Sales Manager','attendance.clock'),('Accountant','attendance.clock'),('Equipment Officer','attendance.clock'),
  ('Procurement Officer','attendance.clock'),('Agronomist','attendance.clock'),
  ('Farm Owner','attendance.view_all'),('Farm Manager','attendance.view_all'),('Auditor','attendance.view_all'),
  ('Farm Owner','attendance.adjust'),('Farm Manager','attendance.adjust'),
  ('Farm Owner','timesheets.approve'),('Farm Manager','timesheets.approve')
) as g(role_name, key)
join roles r on r.name = g.role_name
on conflict do nothing;

-- 2. Notification types ----------------------------------------------------------------
insert into notification_types (key, label, category, description, can_mute, sort_order) values
  ('timesheet_submitted', 'Timesheet waiting for approval', 'Approvals', 'A timesheet was submitted and needs a decision.', true, 170),
  ('timesheet_reviewed',  'Your timesheet was reviewed',    'Workforce', 'A timesheet you submitted was approved, rejected or returned.', false, 180),
  ('shift_still_open',    'You are still clocked in',       'Workforce', 'You clocked in more than 12 hours ago and haven''t clocked out.', true, 190);

-- 3. Attendance records ------------------------------------------------------------------
create table attendance_records (
  id uuid primary key default uuid_generate_v4(),
  farm_id uuid not null references farms(id) on delete cascade,
  user_id uuid not null references profiles(id) on delete restrict,
  clock_in timestamptz not null,
  clock_out timestamptz,
  source text not null default 'Clocked' check (source in ('Clocked', 'Manual')),
  created_by uuid references profiles(id) on delete set null,
  created_at timestamptz not null default now(),
  check (clock_out is null or clock_out > clock_in),
  check (clock_out is null or clock_out - clock_in <= interval '16 hours')
);
create unique index attendance_one_open_shift_idx on attendance_records (farm_id, user_id) where clock_out is null;
create index attendance_user_time_idx on attendance_records (farm_id, user_id, clock_in desc);

alter table attendance_records enable row level security;
-- Read only. No insert / update / delete policy: all changes go through the functions.
create policy "attendance_select" on attendance_records for select
  using (has_permission(farm_id, 'attendance.view_all')
         or (user_id = auth.uid() and has_permission(farm_id, 'attendance.clock')));

create table attendance_adjustments (
  id uuid primary key default uuid_generate_v4(),
  farm_id uuid not null references farms(id) on delete cascade,
  record_id uuid not null references attendance_records(id) on delete cascade,
  actor_id uuid references profiles(id) on delete set null,
  kind text not null check (kind in ('Added', 'Adjusted')),
  old_clock_in timestamptz, old_clock_out timestamptz,
  new_clock_in timestamptz not null, new_clock_out timestamptz not null,
  reason text not null check (char_length(btrim(reason)) between 3 and 300),
  created_at timestamptz not null default now()
);
create index attendance_adjustments_record_idx on attendance_adjustments (record_id, created_at);
alter table attendance_adjustments enable row level security;
create policy "attendance_adjustments_select" on attendance_adjustments for select
  using (has_permission(farm_id, 'attendance.view_all')
         or exists (select 1 from attendance_records r where r.id = record_id and r.user_id = auth.uid()));

create or replace function attendance_adjustments_immutable()
returns trigger as $$
begin
  raise exception 'Attendance history can''t be changed.';
end;
$$ language plpgsql set search_path = public, pg_temp;
create trigger attendance_adjustments_no_change before update or delete on attendance_adjustments
  for each row execute function attendance_adjustments_immutable();

-- 4. Timesheets --------------------------------------------------------------------------
create table timesheets (
  id uuid primary key default uuid_generate_v4(),
  farm_id uuid not null references farms(id) on delete cascade,
  user_id uuid not null references profiles(id) on delete restrict,
  week_start date not null check (extract(isodow from week_start) = 1),   -- always a Monday
  code text not null,
  status text not null default 'Submitted' check (status in ('Submitted', 'Approved', 'Rejected', 'Changes Requested')),
  total_minutes int not null check (total_minutes > 0),
  submitted_at timestamptz not null default now(),
  review_note text check (review_note is null or char_length(review_note) <= 500),
  reviewed_by uuid references profiles(id) on delete set null,
  reviewed_at timestamptz,
  created_at timestamptz not null default now(),
  unique (farm_id, user_id, week_start)
);
create index timesheets_farm_status_idx on timesheets (farm_id, status, week_start desc);

alter table timesheets enable row level security;
create policy "timesheets_select" on timesheets for select
  using (has_permission(farm_id, 'attendance.view_all') or has_permission(farm_id, 'timesheets.approve')
         or (user_id = auth.uid() and has_permission(farm_id, 'attendance.clock')));
-- Reviewers decide through a plain update; the guard below limits it to a decision.
create policy "timesheets_update_review" on timesheets for update
  using (has_permission(farm_id, 'timesheets.approve') and user_id <> auth.uid())
  with check (has_permission(farm_id, 'timesheets.approve') and user_id <> auth.uid());

-- 5. Helpers ----------------------------------------------------------------------------
create or replace function week_start_of(d date) returns date as $$
  select d - (extract(isodow from d)::int - 1);     -- the Monday of that week (no timezone involved)
$$ language sql immutable;

-- Hours in a submitted / decided week are frozen.
create or replace function week_is_locked(p_farm uuid, p_user uuid, p_at timestamptz)
returns boolean as $$
  select exists (
    select 1 from timesheets
    where farm_id = p_farm and user_id = p_user
      and week_start = week_start_of((p_at at time zone 'UTC')::date)
      and status in ('Submitted', 'Approved', 'Rejected'));
$$ language sql stable security definer set search_path = public, pg_temp;
revoke execute on function week_is_locked(uuid, uuid, timestamptz) from public, anon, authenticated;

create or replace function check_shift_times(p_farm uuid, p_user uuid, p_in timestamptz, p_out timestamptz, p_exclude uuid)
returns void as $$
begin
  if p_in is null or p_out is null then raise exception 'Enter both the start and the end of the shift.'; end if;
  if p_out <= p_in then raise exception 'The shift must end after it starts.'; end if;
  if p_out > now() then raise exception 'A shift can''t end in the future.'; end if;
  if p_out - p_in > interval '16 hours' then raise exception 'A shift can''t be longer than 16 hours.'; end if;
  if p_in < now() - interval '90 days' then raise exception 'Shifts older than 90 days can''t be changed here.'; end if;
  if exists (select 1 from attendance_records
             where farm_id = p_farm and user_id = p_user and id is distinct from p_exclude
               and clock_in < p_out and coalesce(clock_out, 'infinity'::timestamptz) > p_in) then
    raise exception 'That overlaps another shift.';
  end if;
end;
$$ language plpgsql stable security definer set search_path = public, pg_temp;
revoke execute on function check_shift_times(uuid, uuid, timestamptz, timestamptz, uuid) from public, anon, authenticated;

-- 6. Clock in / out (database time, yourself only) ---------------------------------------
create or replace function clock_in(p_farm uuid)
returns uuid as $$
declare uid uuid := auth.uid(); nid uuid;
begin
  if uid is null then raise exception 'You need to be signed in.'; end if;
  if not has_permission(p_farm, 'attendance.clock') then raise exception 'You don''t have permission to clock in.'; end if;
  if exists (select 1 from attendance_records where farm_id = p_farm and user_id = uid and clock_out is null) then
    raise exception 'You are already clocked in.';
  end if;
  if week_is_locked(p_farm, uid, now()) then
    raise exception 'Your timesheet for this week has already been submitted, so you can''t clock in. Ask a manager.';
  end if;
  begin
    insert into attendance_records (farm_id, user_id, clock_in, source, created_by)
    values (p_farm, uid, now(), 'Clocked', uid) returning id into nid;
  exception when unique_violation then
    raise exception 'You are already clocked in.';
  end;
  return nid;
end;
$$ language plpgsql security definer set search_path = public, pg_temp;

create or replace function clock_out(p_farm uuid)
returns uuid as $$
declare uid uuid := auth.uid(); r attendance_records%rowtype;
begin
  if uid is null then raise exception 'You need to be signed in.'; end if;
  if not has_permission(p_farm, 'attendance.clock') then raise exception 'You don''t have permission to clock out.'; end if;
  select * into r from attendance_records where farm_id = p_farm and user_id = uid and clock_out is null for update;
  if not found then raise exception 'You are not clocked in.'; end if;
  if now() - r.clock_in > interval '16 hours' then
    raise exception 'This shift has been open for more than 16 hours. Ask a manager to correct it.';
  end if;
  update attendance_records set clock_out = now() where id = r.id;
  return r.id;
end;
$$ language plpgsql security definer set search_path = public, pg_temp;

-- 7. Manager corrections (always with a reason, never your own) ------------------------
create or replace function add_manual_attendance(p_farm uuid, p_user uuid, p_in timestamptz, p_out timestamptz, p_reason text)
returns uuid as $$
declare uid uuid := auth.uid(); nid uuid;
begin
  if uid is null then raise exception 'You need to be signed in.'; end if;
  if not has_permission(p_farm, 'attendance.adjust') then raise exception 'You don''t have permission to add or correct hours.'; end if;
  if p_user = uid then raise exception 'You can''t change your own hours. Ask another manager.'; end if;
  if char_length(btrim(coalesce(p_reason, ''))) < 3 then raise exception 'Please give a reason.'; end if;
  if not exists (select 1 from farm_members where farm_id = p_farm and user_id = p_user and status = 'active') then
    raise exception 'That person isn''t an active member of this farm.';
  end if;
  perform check_shift_times(p_farm, p_user, p_in, p_out, null);
  if week_is_locked(p_farm, p_user, p_in) or week_is_locked(p_farm, p_user, p_out) then
    raise exception 'That week''s timesheet has been submitted, so its hours are locked.';
  end if;
  insert into attendance_records (farm_id, user_id, clock_in, clock_out, source, created_by)
  values (p_farm, p_user, p_in, p_out, 'Manual', uid) returning id into nid;
  insert into attendance_adjustments (farm_id, record_id, actor_id, kind, new_clock_in, new_clock_out, reason)
  values (p_farm, nid, uid, 'Added', p_in, p_out, btrim(p_reason));
  return nid;
end;
$$ language plpgsql security definer set search_path = public, pg_temp;

create or replace function adjust_attendance(p_record uuid, p_in timestamptz, p_out timestamptz, p_reason text)
returns void as $$
declare uid uuid := auth.uid(); r attendance_records%rowtype;
begin
  if uid is null then raise exception 'You need to be signed in.'; end if;
  select * into r from attendance_records where id = p_record for update;
  if not found then raise exception 'That shift doesn''t exist.'; end if;
  if not has_permission(r.farm_id, 'attendance.adjust') then raise exception 'You don''t have permission to add or correct hours.'; end if;
  if r.user_id = uid then raise exception 'You can''t change your own hours. Ask another manager.'; end if;
  if char_length(btrim(coalesce(p_reason, ''))) < 3 then raise exception 'Please give a reason.'; end if;
  perform check_shift_times(r.farm_id, r.user_id, p_in, p_out, r.id);
  if week_is_locked(r.farm_id, r.user_id, r.clock_in) or week_is_locked(r.farm_id, r.user_id, p_in) or week_is_locked(r.farm_id, r.user_id, p_out) then
    raise exception 'That week''s timesheet has been submitted, so its hours are locked.';
  end if;
  insert into attendance_adjustments (farm_id, record_id, actor_id, kind, old_clock_in, old_clock_out, new_clock_in, new_clock_out, reason)
  values (r.farm_id, r.id, uid, 'Adjusted', r.clock_in, r.clock_out, p_in, p_out, btrim(p_reason));
  update attendance_records set clock_in = p_in, clock_out = p_out where id = r.id;
end;
$$ language plpgsql security definer set search_path = public, pg_temp;

-- 8. Submit a week ---------------------------------------------------------------------
create or replace function submit_timesheet(p_farm uuid, p_week date)
returns uuid as $$
declare
  uid uuid := auth.uid(); total int; existing timesheets%rowtype; nid uuid;
begin
  if uid is null then raise exception 'You need to be signed in.'; end if;
  if not has_permission(p_farm, 'attendance.clock') then raise exception 'You don''t have permission to submit a timesheet.'; end if;
  if p_week is null or p_week <> week_start_of(p_week) then raise exception 'Choose the Monday of the week.'; end if;
  if p_week > current_date then raise exception 'That week hasn''t started yet.'; end if;

  if exists (select 1 from attendance_records where farm_id = p_farm and user_id = uid and clock_out is null
             and week_start_of((clock_in at time zone 'UTC')::date) = p_week) then
    raise exception 'You are still clocked in. Clock out before submitting.';
  end if;

  select coalesce(sum(round(extract(epoch from clock_out - clock_in) / 60)), 0)::int into total
  from attendance_records
  where farm_id = p_farm and user_id = uid and clock_out is not null
    and week_start_of((clock_in at time zone 'UTC')::date) = p_week;
  if total <= 0 then raise exception 'You have no recorded hours for that week.'; end if;

  select * into existing from timesheets where farm_id = p_farm and user_id = uid and week_start = p_week for update;
  if not found then
    insert into timesheets (farm_id, user_id, week_start, code, total_minutes)
    values (p_farm, uid, p_week, 'TS-' || to_char(p_week, 'YYMMDD') || '-' || upper(substr(replace(uid::text, '-', ''), 1, 4)), total)
    returning id into nid;
    return nid;
  elsif existing.status = 'Changes Requested' then
    perform set_config('app.timesheet_resubmit', 'on', true);
    update timesheets set status = 'Submitted', total_minutes = total, submitted_at = now(),
      review_note = null, reviewed_by = null, reviewed_at = null where id = existing.id;
    perform set_config('app.timesheet_resubmit', 'off', true);
    return existing.id;
  else
    raise exception 'This week''s timesheet has already been %.', lower(existing.status);
  end if;
end;
$$ language plpgsql security definer set search_path = public, pg_temp;

-- 9. Review rules for timesheets (same shape as vet reports and harvests) ----------------
create or replace function guard_timesheet()
returns trigger as $$
begin
  if auth.uid() is null then return new; end if;

  if (new.farm_id, new.user_id, new.week_start, new.code, new.total_minutes, new.submitted_at)
     is distinct from (old.farm_id, old.user_id, old.week_start, old.code, old.total_minutes, old.submitted_at)
     and coalesce(current_setting('app.timesheet_resubmit', true), 'off') <> 'on' then
    raise exception 'A submitted timesheet''s hours can''t be edited.';
  end if;

  if new.status is distinct from old.status then
    if coalesce(current_setting('app.timesheet_resubmit', true), 'off') = 'on' then
      return new;      -- the submitter resubmitting through submit_timesheet()
    end if;
    if new.status not in ('Approved', 'Rejected', 'Changes Requested') then
      raise exception 'That status change isn''t allowed.';
    end if;
    if auth.uid() = old.user_id then
      raise exception 'You can''t decide on your own timesheet.';
    end if;
    if not has_permission(old.farm_id, 'timesheets.approve') then
      raise exception 'You do not have permission to decide on timesheets.';
    end if;
    if old.status <> 'Submitted' then
      raise exception 'This timesheet is not waiting for a decision.';
    end if;
    new.review_note := nullif(btrim(coalesce(new.review_note, '')), '');
    if new.status in ('Rejected', 'Changes Requested') and char_length(coalesce(new.review_note, '')) < 3 then
      raise exception 'Please give a reason so they know what to fix.';
    end if;
    new.reviewed_by := auth.uid();
    new.reviewed_at := now();
  elsif (new.review_note is distinct from old.review_note or new.reviewed_by is distinct from old.reviewed_by
         or new.reviewed_at is distinct from old.reviewed_at) then
    raise exception 'A review note can only be added when you approve, reject or request changes.';
  end if;
  return new;
end;
$$ language plpgsql security definer set search_path = public, pg_temp;
revoke execute on function guard_timesheet() from public, anon, authenticated;
create trigger timesheets_guard before update on timesheets
  for each row execute function guard_timesheet();

-- 10. Join the approval centre -------------------------------------------------------------
alter table approval_events drop constraint approval_events_entity_type_check;
alter table approval_events add constraint approval_events_entity_type_check
  check (entity_type in ('vet_report', 'harvest', 'timesheet'));

drop policy "approval_events_select" on approval_events;
create policy "approval_events_select" on approval_events for select using (
  is_farm_member(farm_id) and (
    has_permission(farm_id, 'audit.view')
    or (entity_type = 'vet_report' and (
          has_permission(farm_id, 'veterinary.review')
          or exists (select 1 from veterinary_reports r where r.id = entity_id and r.submitted_by = auth.uid())))
    or (entity_type = 'harvest' and (
          has_permission(farm_id, 'harvests.approve')
          or exists (select 1 from harvests h where h.id = entity_id and h.recorded_by = auth.uid())))
    or (entity_type = 'timesheet' and (
          has_permission(farm_id, 'timesheets.approve')
          or exists (select 1 from timesheets t where t.id = entity_id and t.user_id = auth.uid())))
  )
);

create or replace function log_approval_event()
returns trigger as $$
declare
  etype text := case tg_table_name when 'veterinary_reports' then 'vet_report' when 'harvests' then 'harvest' else 'timesheet' end;
  evt text;
  content_changed boolean := false;
begin
  if tg_op = 'INSERT' then
    evt := 'Submitted';
  else
    if tg_table_name = 'veterinary_reports' then
      content_changed := (new.animal_id, new.visit_date, new.reason, new.findings, new.diagnosis, new.treatment_plan)
                         is distinct from (old.animal_id, old.visit_date, old.reason, old.findings, old.diagnosis, old.treatment_plan);
    elsif tg_table_name = 'harvests' then
      content_changed := (new.crop_cycle_id, new.harvest_date, new.quantity, new.unit, new.quality_grade, new.destination)
                         is distinct from (old.crop_cycle_id, old.harvest_date, old.quantity, old.unit, old.quality_grade, old.destination);
    end if;   -- timesheet hours only change as part of a resubmission, which is its own event

    if new.status is distinct from old.status then
      if new.status in ('Approved', 'Rejected', 'Changes Requested') then evt := new.status;
      elsif old.status = 'Changes Requested' and new.status in ('Submitted', 'Recorded') then evt := 'Resubmitted';
      end if;
    elsif content_changed then
      evt := 'Edited';
    end if;
  end if;

  if evt is null then return new; end if;

  insert into approval_events (farm_id, entity_type, entity_id, entity_code, event, actor_id, note)
  values (new.farm_id, etype, new.id, new.code, evt, auth.uid(),
          case when evt in ('Approved', 'Rejected', 'Changes Requested') then new.review_note end);
  return new;
end;
$$ language plpgsql security definer set search_path = public, pg_temp;
revoke execute on function log_approval_event() from public, anon, authenticated;
create trigger timesheets_approval_log after insert or update on timesheets
  for each row execute function log_approval_event();

create or replace view approval_queue with (security_invoker = true) as
  select 'vet_report'::text as entity_type,
         r.id as entity_id,
         r.farm_id,
         r.code,
         coalesce(a.tag, 'Animal') || ' · ' || left(r.reason, 80) as summary,
         r.status,
         r.submitted_by,
         p.display_name as submitter_name,
         r.created_at as submitted_at,
         r.review_note,
         '/dashboard/veterinary/' || r.id as link,
         (has_permission(r.farm_id, 'veterinary.review') and r.submitted_by is distinct from auth.uid()) as can_decide
  from veterinary_reports r
  left join animals a on a.id = r.animal_id
  left join profiles p on p.id = r.submitted_by
  where r.status in ('Submitted', 'Under Review', 'Changes Requested')
    and (has_permission(r.farm_id, 'veterinary.review') or r.submitted_by = auth.uid())
  union all
  select 'harvest'::text,
         h.id,
         h.farm_id,
         h.code,
         h.quantity::text || ' ' || h.unit || coalesce(' · ' || ct.name, ''),
         h.status,
         h.recorded_by,
         p.display_name,
         h.created_at,
         h.review_note,
         '/dashboard/harvests/' || h.id,
         (has_permission(h.farm_id, 'harvests.approve') and h.recorded_by is distinct from auth.uid())
  from harvests h
  left join crop_cycles cc on cc.id = h.crop_cycle_id
  left join crop_types ct on ct.id = cc.crop_type_id
  left join profiles p on p.id = h.recorded_by
  where h.status in ('Recorded', 'Changes Requested')
    and (has_permission(h.farm_id, 'harvests.approve') or h.recorded_by = auth.uid())
  union all
  select 'timesheet'::text,
         t.id,
         t.farm_id,
         t.code,
         'Week of ' || to_char(t.week_start, 'DD Mon YYYY') || ' · ' || (t.total_minutes / 60) || 'h ' || lpad((t.total_minutes % 60)::text, 2, '0') || 'm',
         t.status,
         t.user_id,
         p.display_name,
         t.submitted_at,
         t.review_note,
         '/dashboard/attendance/timesheets/' || t.id,
         (has_permission(t.farm_id, 'timesheets.approve') and t.user_id is distinct from auth.uid())
  from timesheets t
  left join profiles p on p.id = t.user_id
  where t.status in ('Submitted', 'Changes Requested')
    and (has_permission(t.farm_id, 'timesheets.approve') or t.user_id = auth.uid());

-- 11. Notifications ---------------------------------------------------------------------------
create or replace function notify_timesheet()
returns trigger as $$
begin
  if tg_op = 'INSERT' or (new.status = 'Submitted' and old.status = 'Changes Requested') then
    perform notify_permission_holders(new.farm_id, 'timesheets.approve', new.user_id, 'timesheet_submitted', 'info',
      case when tg_op = 'UPDATE' then 'Timesheet resubmitted: ' else 'Timesheet waiting for approval: ' end || new.code,
      (new.total_minutes / 60) || 'h ' || lpad((new.total_minutes % 60)::text, 2, '0') || 'm for the week of ' || to_char(new.week_start, 'DD Mon YYYY'),
      'timesheet', new.id, '/dashboard/attendance/timesheets/' || new.id, new.user_id,
      'ts_review:' || new.id || case when tg_op = 'UPDATE' then ':again' else '' end);
  elsif new.status is distinct from old.status and new.status in ('Approved', 'Rejected', 'Changes Requested') then
    if old.user_id is distinct from auth.uid() then
      perform notify(new.farm_id, old.user_id, 'timesheet_reviewed',
        case when new.status = 'Approved' then 'success' else 'warning' end,
        'Your timesheet ' || new.code || ': ' || new.status, new.review_note, 'timesheet', new.id,
        '/dashboard/attendance/timesheets/' || new.id, auth.uid(), null, false);
    end if;
  end if;
  return new;
end;
$$ language plpgsql security definer set search_path = public, pg_temp;
revoke execute on function notify_timesheet() from public, anon, authenticated;
create trigger timesheets_notify after insert or update of status on timesheets
  for each row execute function notify_timesheet();

create trigger audit_timesheets after insert or update on timesheets
  for each row execute function log_audit_event('Timesheet', 'code');

-- Reminder: still clocked in after 12 hours (once per shift) -----------------------------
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

  for r in
    select a.id, a.farm_id from attendance_records a
    where a.user_id = auth.uid() and a.clock_out is null and a.clock_in < now() - interval '12 hours'
  loop
    perform notify(r.farm_id, auth.uid(), 'shift_still_open', 'warning', 'You are still clocked in',
      'You clocked in more than 12 hours ago. If you forgot to clock out, ask a manager to correct your hours.',
      'attendance', r.id, '/dashboard/attendance', null, 'shift_open:' || r.id, true);
  end loop;

  delete from notifications where recipient_id = auth.uid() and read_at is not null and read_at < now() - interval '90 days';
end;
$$ language plpgsql security definer set search_path = public, pg_temp;
revoke execute on function refresh_my_notifications() from public, anon;
grant execute on function refresh_my_notifications() to authenticated;

-- 12. The overview now includes who is on the clock and timesheet approvals ------------
create or replace function get_farm_overview(p_farm uuid)
returns jsonb as $$
declare
  result jsonb := '{}'::jsonb;
  month_start date := date_trunc('month', current_date)::date;
begin
  if auth.uid() is null or not is_farm_member(p_farm) then
    return result;
  end if;

  if has_permission(p_farm, 'livestock.view') then
    result := result || jsonb_build_object('animals', (
      select jsonb_build_object(
        'total',  count(*) filter (where status not in ('Sold', 'Deceased')),
        'unwell', count(*) filter (where status in ('Sick', 'Quarantined')))
      from animals where farm_id = p_farm));
  end if;

  if has_permission(p_farm, 'crops.view') then
    result := result || jsonb_build_object('crops', (
      select jsonb_build_object('active', count(*) filter (where status in ('Planted', 'Growing', 'Harvesting')))
      from crop_cycles where farm_id = p_farm));
  end if;

  if has_permission(p_farm, 'inventory.view') then
    result := result || jsonb_build_object('inventory', (
      select jsonb_build_object(
        'items', count(*),
        'low',   count(*) filter (where reorder_level > 0 and quantity > 0 and quantity <= reorder_level),
        'out',   count(*) filter (where quantity <= 0))
      from inventory_items where farm_id = p_farm));
  end if;

  if has_permission(p_farm, 'tasks.view') then
    result := result || jsonb_build_object('tasks', (
      select jsonb_build_object(
        'open',      count(*) filter (where status in ('Pending', 'In Progress', 'Awaiting Verification')),
        'overdue',   count(*) filter (where status in ('Pending', 'In Progress', 'Awaiting Verification') and due_date < current_date),
        'due_today', count(*) filter (where status in ('Pending', 'In Progress', 'Awaiting Verification') and due_date = current_date),
        'awaiting_verification',
          case when has_permission(p_farm, 'tasks.verify') then count(*) filter (where status = 'Awaiting Verification') end)
      from tasks where farm_id = p_farm));
  end if;

  if has_permission(p_farm, 'orders.view') then
    result := result || jsonb_build_object('orders', (
      select jsonb_build_object(
        'today',     count(*) filter (where order_date = current_date and status <> 'Cancelled'),
        'to_fulfil', count(*) filter (where status in ('Pending', 'Confirmed', 'Processing')))
      from orders where farm_id = p_farm));
  end if;

  if has_permission(p_farm, 'equipment.view') then
    result := result || jsonb_build_object('equipment', (
      select jsonb_build_object('attention', count(*) filter (where status <> 'Operational'))
      from equipment where farm_id = p_farm));
  end if;

  if has_permission(p_farm, 'finance.view') then
    result := result || jsonb_build_object('finance', jsonb_build_object(
      'income_month',  (select coalesce(sum(amount), 0) from income_records where farm_id = p_farm and income_date >= month_start),
      'expense_month', (select coalesce(sum(amount), 0) from expenses where farm_id = p_farm and expense_date >= month_start),
      'months', (
        select coalesce(jsonb_agg(jsonb_build_object('month', to_char(m, 'YYYY-MM'), 'income', i, 'expenses', e) order by m), '[]'::jsonb)
        from (
          select g.m,
                 (select coalesce(sum(amount), 0) from income_records where farm_id = p_farm and date_trunc('month', income_date) = g.m) as i,
                 (select coalesce(sum(amount), 0) from expenses where farm_id = p_farm and date_trunc('month', expense_date) = g.m) as e
          from generate_series(date_trunc('month', current_date) - interval '5 months', date_trunc('month', current_date), interval '1 month') as g(m)
        ) s)));
  end if;

  if has_permission(p_farm, 'attendance.view_all') then
    result := result || jsonb_build_object('workforce', (
      select jsonb_build_object('clocked_in', count(*))
      from attendance_records where farm_id = p_farm and clock_out is null));
  end if;

  if has_permission(p_farm, 'veterinary.review') or has_permission(p_farm, 'harvests.approve') or has_permission(p_farm, 'timesheets.approve') then
    result := result || jsonb_build_object('approvals', (
      select jsonb_build_object('to_decide', count(*) filter (where can_decide))
      from approval_queue where farm_id = p_farm));
  end if;

  return result;
end;
$$ language plpgsql stable security invoker set search_path = public, pg_temp;


revoke execute on function get_farm_overview(uuid) from public, anon;
grant execute on function get_farm_overview(uuid) to authenticated;

-- 13. Function privileges: only signed-in people may call the clock / timesheet functions
revoke execute on function clock_in(uuid), clock_out(uuid), submit_timesheet(uuid, date),
  add_manual_attendance(uuid, uuid, timestamptz, timestamptz, text),
  adjust_attendance(uuid, timestamptz, timestamptz, text) from public, anon;
grant execute on function clock_in(uuid), clock_out(uuid), submit_timesheet(uuid, date),
  add_manual_attendance(uuid, uuid, timestamptz, timestamptz, text),
  adjust_attendance(uuid, timestamptz, timestamptz, text) to authenticated;
revoke execute on function attendance_adjustments_immutable(), notify_timesheet() from public, anon, authenticated;
