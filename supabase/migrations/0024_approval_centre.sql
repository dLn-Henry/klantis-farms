-- ============================================================================
-- 0024: Approval centre (Phase 1G)
--
-- One place to decide on things that need approving. Today that is veterinary
-- reports and harvests; the history table and queue view are shaped so that
-- expenses, timesheets, leave and stock adjustments can join later.
--
--  * A decision is Approve, Reject or Request changes. Reject and Request
--    changes MUST carry a reason; the reviewer is stamped by the database.
--  * Nobody decides on their own submission (already true; kept and extended).
--  * A decided item (Approved / Rejected) is final and its content is locked.
--  * "Request changes" is not a dead end: the person who submitted it can edit
--    and resubmit, and that goes back to the queue.
--  * Every step is written to an append-only history (approval_events) by
--    triggers: submitted, edited, resubmitted, approved, rejected, changes
--    requested, with who, when and why. Nobody can write or alter it directly.
--  * approval_queue is a security-invoker view, so it only ever shows what the
--    caller could already see and can act on.
-- Run after 0023.
-- ============================================================================

-- 0. Preflight -----------------------------------------------------------------
do $$
begin
  if to_regclass('public.notifications') is null then
    raise exception 'Run migration 0023 (notification centre) first, then run 0024.';
  end if;
end $$;

-- 1. Columns and statuses ------------------------------------------------------
alter table veterinary_reports add column review_note text check (review_note is null or char_length(review_note) <= 500);
alter table harvests add column review_note text check (review_note is null or char_length(review_note) <= 500);
alter table harvests add column reviewed_by uuid references profiles(id) on delete set null;
alter table harvests add column reviewed_at timestamptz;

alter table harvests drop constraint harvests_status_check;
alter table harvests add constraint harvests_status_check
  check (status in ('Recorded', 'Approved', 'Added to Inventory', 'Rejected', 'Changes Requested'));

-- 2. History (append-only) -------------------------------------------------------
create table approval_events (
  id uuid primary key default uuid_generate_v4(),
  farm_id uuid not null references farms(id) on delete cascade,
  entity_type text not null check (entity_type in ('vet_report', 'harvest')),
  entity_id uuid not null,
  entity_code text not null,
  event text not null check (event in ('Submitted', 'Edited', 'Resubmitted', 'Approved', 'Rejected', 'Changes Requested')),
  actor_id uuid references profiles(id) on delete set null,
  note text check (note is null or char_length(note) <= 500),
  created_at timestamptz not null default now()
);
create index approval_events_entity_idx on approval_events (entity_type, entity_id, created_at);
create index approval_events_farm_idx on approval_events (farm_id, created_at desc);

alter table approval_events enable row level security;
-- Read only. There is deliberately no insert / update / delete policy.
create policy "approval_events_select" on approval_events for select using (
  is_farm_member(farm_id) and (
    has_permission(farm_id, 'audit.view')
    or (entity_type = 'vet_report' and (
          has_permission(farm_id, 'veterinary.review')
          or exists (select 1 from veterinary_reports r where r.id = entity_id and r.submitted_by = auth.uid())))
    or (entity_type = 'harvest' and (
          has_permission(farm_id, 'harvests.approve')
          or exists (select 1 from harvests h where h.id = entity_id and h.recorded_by = auth.uid())))
  )
);

-- Defence in depth: refuse changes even from a role that somehow had the privilege.
create or replace function approval_events_immutable()
returns trigger as $$
begin
  raise exception 'Approval history can''t be changed.';
end;
$$ language plpgsql set search_path = public, pg_temp;
create trigger approval_events_no_update before update or delete on approval_events
  for each row execute function approval_events_immutable();

-- 3. Recorders may edit / resubmit their own harvest while it is open -----------
create policy "harvests_update_recorder" on harvests for update
  using (recorded_by = auth.uid() and status in ('Recorded', 'Changes Requested'))
  with check (recorded_by = auth.uid());

-- 4. Veterinary report: the review rules ----------------------------------------
create or replace function guard_vet_report_review()
returns trigger as $$
declare
  content_changed boolean;
begin
  if auth.uid() is null then return new; end if;   -- system / seed work with no user session

  content_changed := (new.animal_id, new.visit_date, new.reason, new.findings, new.diagnosis, new.treatment_plan)
                     is distinct from (old.animal_id, old.visit_date, old.reason, old.findings, old.diagnosis, old.treatment_plan);

  if old.status in ('Approved', 'Rejected') and (new.status is distinct from old.status or content_changed) then
    raise exception 'This report has already been decided and can''t be changed.';
  end if;

  if content_changed and (auth.uid() is distinct from old.submitted_by) then
    raise exception 'Only the person who submitted a report can edit it.';
  end if;

  if new.status is distinct from old.status then
    if new.status in ('Approved', 'Rejected', 'Changes Requested') then
      if auth.uid() = old.submitted_by then
        raise exception 'A veterinary report cannot be reviewed by the professional who submitted it.';
      end if;
      if not has_permission(old.farm_id, 'veterinary.review') then
        raise exception 'You do not have permission to approve, reject, or request changes on a veterinary report.';
      end if;
      if old.status not in ('Submitted', 'Under Review') then
        raise exception 'This report is not waiting for a decision.';
      end if;
      new.review_note := nullif(btrim(coalesce(new.review_note, '')), '');
      if new.status in ('Rejected', 'Changes Requested') and char_length(coalesce(new.review_note, '')) < 3 then
        raise exception 'Please give a reason so the veterinarian knows what to do.';
      end if;
      new.reviewed_by := auth.uid();
      new.reviewed_at := now();
    elsif new.status = 'Under Review' and old.status = 'Submitted' then
      if not has_permission(old.farm_id, 'veterinary.review') then
        raise exception 'You do not have permission to review a veterinary report.';
      end if;
    elsif new.status = 'Submitted' and old.status = 'Changes Requested' then
      if auth.uid() is distinct from old.submitted_by then
        raise exception 'Only the person who submitted a report can resubmit it.';
      end if;
      new.review_note := null; new.reviewed_by := null; new.reviewed_at := null;
    else
      raise exception 'That status change isn''t allowed.';
    end if;
  elsif (new.review_note is distinct from old.review_note
         or new.reviewed_by is distinct from old.reviewed_by
         or new.reviewed_at is distinct from old.reviewed_at) then
    raise exception 'A review note can only be added when you approve, reject or request changes.';
  end if;
  return new;
end;
$$ language plpgsql security definer set search_path = public, pg_temp;

-- 5. Harvest: the review rules ----------------------------------------------------
create or replace function guard_harvest_approval()
returns trigger as $$
declare
  content_changed boolean;
begin
  if auth.uid() is null then return new; end if;

  content_changed := (new.crop_cycle_id, new.harvest_date, new.quantity, new.unit, new.quality_grade, new.destination)
                     is distinct from (old.crop_cycle_id, old.harvest_date, old.quantity, old.unit, old.quality_grade, old.destination);

  if old.status in ('Approved', 'Added to Inventory', 'Rejected') and content_changed then
    raise exception 'This harvest has already been decided and its details can''t be changed.';
  end if;
  if old.status = 'Rejected' and new.status is distinct from old.status then
    raise exception 'This harvest has already been decided and can''t be changed.';
  end if;

  if content_changed and not (auth.uid() = old.recorded_by or has_permission(old.farm_id, 'harvests.edit')) then
    raise exception 'Only the person who recorded a harvest (or someone who can edit harvests) can change it.';
  end if;

  if new.status is distinct from old.status then
    if new.status in ('Approved', 'Rejected', 'Changes Requested') then
      if auth.uid() = old.recorded_by then
        raise exception 'A harvest cannot be approved by the person who recorded it.';
      end if;
      if not has_permission(old.farm_id, 'harvests.approve') then
        raise exception 'You do not have permission to approve a harvest.';
      end if;
      if old.status <> 'Recorded' then
        raise exception 'This harvest is not waiting for a decision.';
      end if;
      new.review_note := nullif(btrim(coalesce(new.review_note, '')), '');
      if new.status in ('Rejected', 'Changes Requested') and char_length(coalesce(new.review_note, '')) < 3 then
        raise exception 'Please give a reason so the person who recorded it knows what to do.';
      end if;
      new.reviewed_by := auth.uid();
      new.reviewed_at := now();
    elsif new.status = 'Added to Inventory' then
      if old.status <> 'Approved' then
        raise exception 'Only an approved harvest can be added to inventory.';
      end if;
      if auth.uid() = old.recorded_by then
        raise exception 'A harvest cannot be approved by the person who recorded it.';
      end if;
      if not has_permission(old.farm_id, 'harvests.approve') then
        raise exception 'You do not have permission to approve a harvest.';
      end if;
    elsif new.status = 'Recorded' and old.status = 'Changes Requested' then
      if not (auth.uid() = old.recorded_by or has_permission(old.farm_id, 'harvests.edit')) then
        raise exception 'Only the person who recorded a harvest can resubmit it.';
      end if;
      new.review_note := null; new.reviewed_by := null; new.reviewed_at := null;
    else
      raise exception 'That status change isn''t allowed.';
    end if;
  elsif (new.review_note is distinct from old.review_note
         or new.reviewed_by is distinct from old.reviewed_by
         or new.reviewed_at is distinct from old.reviewed_at) then
    raise exception 'A review note can only be added when you approve, reject or request changes.';
  end if;
  return new;
end;
$$ language plpgsql security definer set search_path = public, pg_temp;

-- 6. Write the history -----------------------------------------------------------
create or replace function log_approval_event()
returns trigger as $$
declare
  etype text := case tg_table_name when 'veterinary_reports' then 'vet_report' else 'harvest' end;
  submitter uuid;
  evt text;
  content_changed boolean := false;
begin
  if tg_op = 'INSERT' then
    evt := 'Submitted';
  else
    if tg_table_name = 'veterinary_reports' then
      content_changed := (new.animal_id, new.visit_date, new.reason, new.findings, new.diagnosis, new.treatment_plan)
                         is distinct from (old.animal_id, old.visit_date, old.reason, old.findings, old.diagnosis, old.treatment_plan);
    else
      content_changed := (new.crop_cycle_id, new.harvest_date, new.quantity, new.unit, new.quality_grade, new.destination)
                         is distinct from (old.crop_cycle_id, old.harvest_date, old.quantity, old.unit, old.quality_grade, old.destination);
    end if;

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
revoke execute on function guard_vet_report_review() from public, anon, authenticated;
revoke execute on function guard_harvest_approval() from public, anon, authenticated;
revoke execute on function approval_events_immutable() from public, anon, authenticated;

create trigger veterinary_reports_approval_log after insert or update on veterinary_reports
  for each row execute function log_approval_event();
create trigger harvests_approval_log after insert or update on harvests
  for each row execute function log_approval_event();

-- 7. Notifications: carry the reason, cover harvest outcomes and resubmission ----
insert into notification_types (key, label, category, description, can_mute, sort_order) values
  ('harvest_returned', 'Your harvest was sent back', 'Approvals', 'A harvest you recorded was rejected or needs changes.', false, 135);

create or replace function notify_vet_report()
returns trigger as $$
begin
  if tg_op = 'INSERT' or (new.status = 'Submitted' and old.status is distinct from 'Submitted') then
    if new.status = 'Submitted' then
      perform notify_permission_holders(new.farm_id, 'veterinary.review', new.submitted_by, 'vet_report_submitted', 'info',
        case when tg_op = 'UPDATE' and old.status = 'Changes Requested' then 'Vet report resubmitted: ' else 'Vet report waiting for review: ' end || new.code,
        null, 'vet_report', new.id, '/dashboard/veterinary/' || new.id, auth.uid(),
        'vet_review:' || new.id || case when tg_op = 'UPDATE' and old.status = 'Changes Requested' then ':again' else '' end);
    end if;
  elsif new.status is distinct from old.status and new.status in ('Approved', 'Rejected', 'Changes Requested') then
    if old.submitted_by is distinct from auth.uid() then
      perform notify(new.farm_id, old.submitted_by, 'vet_report_reviewed',
        case when new.status = 'Approved' then 'success' else 'warning' end,
        'Your report ' || new.code || ': ' || new.status, new.review_note, 'vet_report', new.id,
        '/dashboard/veterinary/' || new.id, auth.uid(), null, false);
    end if;
  end if;
  return new;
end;
$$ language plpgsql security definer set search_path = public, pg_temp;
revoke execute on function notify_vet_report() from public, anon, authenticated;

create or replace function notify_harvest()
returns trigger as $$
begin
  if tg_op = 'INSERT' then
    if new.status = 'Recorded' then
      perform notify_permission_holders(new.farm_id, 'harvests.approve', new.recorded_by, 'harvest_awaiting_approval', 'info',
        'Harvest waiting for approval: ' || new.code, new.quantity::text || ' ' || new.unit, 'harvest', new.id,
        '/dashboard/harvests/' || new.id, auth.uid(), 'harvest_approve:' || new.id);
    end if;
  elsif old.status = 'Changes Requested' and new.status = 'Recorded' then
    perform notify_permission_holders(new.farm_id, 'harvests.approve', old.recorded_by, 'harvest_awaiting_approval', 'info',
      'Harvest resubmitted: ' || new.code, new.quantity::text || ' ' || new.unit, 'harvest', new.id,
      '/dashboard/harvests/' || new.id, auth.uid(), 'harvest_approve:' || new.id || ':again');
  elsif old.status = 'Recorded' and new.status = 'Approved' then
    if old.recorded_by is distinct from auth.uid() then
      perform notify(new.farm_id, old.recorded_by, 'harvest_approved', 'success',
        'Your harvest was approved: ' || new.code, new.review_note, 'harvest', new.id, '/dashboard/harvests/' || new.id,
        auth.uid(), null, false);
    end if;
  elsif old.status = 'Recorded' and new.status in ('Rejected', 'Changes Requested') then
    if old.recorded_by is distinct from auth.uid() then
      perform notify(new.farm_id, old.recorded_by, 'harvest_returned', 'warning',
        'Your harvest ' || new.code || ': ' || new.status, new.review_note, 'harvest', new.id,
        '/dashboard/harvests/' || new.id, auth.uid(), null, false);
    end if;
  end if;
  return new;
end;
$$ language plpgsql security definer set search_path = public, pg_temp;
revoke execute on function notify_harvest() from public, anon, authenticated;

-- 8. The queue -------------------------------------------------------------------
-- security_invoker: row-level security of the underlying tables applies to the
-- person asking, so this can never show more than they could already open.
create view approval_queue with (security_invoker = true) as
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
    and (has_permission(h.farm_id, 'harvests.approve') or h.recorded_by = auth.uid());

grant select on approval_queue to authenticated;
revoke all on approval_queue from anon;
