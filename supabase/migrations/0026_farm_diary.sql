-- ============================================================================
-- 0026: Farm diary (Phase 1I, part 1 of Workforce)
--
-- A dated journal of what people saw and did on the farm. It is a RECORD:
--  * Entries are never deleted.
--  * Only the author can fix an entry, and only for 24 hours; after that it is
--    locked. (Anything new goes in a new entry.)
--  * The author is always the signed-in person. Nobody can write as someone else.
--  * An entry can be dated today or up to 7 days back (so yesterday's notes can
--    be written up), never in the future. The date is fixed once written.
--  * Least privilege: Owner / Manager / Auditor read everything; every other
--    role that keeps a diary (worker, agronomist, equipment officer) writes
--    entries and reads ONLY their own. Veterinarians are outside professionals who
--    report through vet reports, so they have no diary access.
--  * An "Incident" entry notifies the people who can read the whole diary.
-- Run after 0025.
-- ============================================================================

do $$
begin
  if to_regclass('public.approval_queue') is null then
    raise exception 'Run migrations up to 0025 first, then run 0026.';
  end if;
end $$;

-- 1. Permissions and the roles that hold them -----------------------------------
insert into permissions (key, module, action, description) values
  ('diary.view',      'diary', 'view',      'Read every farm diary entry'),
  ('diary.view_own',  'diary', 'view_own',  'Read only the diary entries you wrote'),
  ('diary.create',    'diary', 'create',    'Write farm diary entries')
on conflict (key) do nothing;

insert into role_permissions (role_id, permission_key)
select r.id, g.key from (values
  ('Farm Owner','diary.view'),('Farm Owner','diary.view_own'),('Farm Owner','diary.create'),
  ('Farm Manager','diary.view'),('Farm Manager','diary.create'),
  ('Auditor','diary.view'),
  ('Farm Worker','diary.create'),('Farm Worker','diary.view_own'),
  ('Agronomist','diary.create'),('Agronomist','diary.view_own'),
  ('Equipment Officer','diary.create'),('Equipment Officer','diary.view_own')
) as g(role_name, key)
join roles r on r.name = g.role_name
on conflict do nothing;

-- 2. A "Workforce" notification category (used here and by timesheets) ----------
alter table notification_types drop constraint notification_types_category_check;
alter table notification_types add constraint notification_types_category_check
  check (category in ('Tasks', 'Approvals', 'Health', 'Inventory', 'Workforce'));
insert into notification_types (key, label, category, description, can_mute, sort_order) values
  ('diary_incident', 'Incident logged in the farm diary', 'Workforce', 'Someone logged an incident in the farm diary.', true, 160);

-- 3. The diary -------------------------------------------------------------------
create table diary_entries (
  id uuid primary key default uuid_generate_v4(),
  farm_id uuid not null references farms(id) on delete cascade,
  author_id uuid not null references profiles(id) on delete restrict,
  entry_date date not null default current_date,
  category text not null check (category in ('Observation', 'Weather', 'Livestock', 'Crops', 'Equipment', 'Visitor', 'Incident', 'Other')),
  title text not null check (char_length(btrim(title)) between 2 and 120),
  body text not null check (char_length(btrim(body)) between 3 and 4000),
  related_type text check (related_type in ('animal', 'field', 'crop_cycle', 'equipment')),
  related_id uuid,
  edited_at timestamptz,
  created_at timestamptz not null default now(),
  check ((related_type is null) = (related_id is null))
);
create index diary_entries_farm_date_idx on diary_entries (farm_id, entry_date desc, created_at desc);
create index diary_entries_author_idx on diary_entries (author_id, created_at desc);

alter table diary_entries enable row level security;
create policy "diary_select" on diary_entries for select
  using (has_permission(farm_id, 'diary.view')
         or (has_permission(farm_id, 'diary.view_own') and author_id = auth.uid()));
create policy "diary_insert" on diary_entries for insert
  with check (has_permission(farm_id, 'diary.create') and author_id = auth.uid());
create policy "diary_update_own" on diary_entries for update
  using (author_id = auth.uid() and has_permission(farm_id, 'diary.create'))
  with check (author_id = auth.uid());
-- No delete policy: diary entries are a record and are never removed.

-- 4. Rules ---------------------------------------------------------------------------
create or replace function guard_diary_entry()
returns trigger as $$
declare ok boolean := true;
begin
  if tg_op = 'INSERT' then
    if auth.uid() is not null then new.author_id := auth.uid(); end if;   -- can't write as someone else
    if new.entry_date > current_date then raise exception 'A diary entry can''t be dated in the future.'; end if;
    if new.entry_date < current_date - 7 then raise exception 'Diary entries can only be written for the last 7 days.'; end if;
    new.title := btrim(new.title); new.body := btrim(new.body);
    new.edited_at := null;

    if new.related_id is not null then
      ok := case new.related_type
        when 'animal'     then exists (select 1 from animals where id = new.related_id and farm_id = new.farm_id)
        when 'field'      then exists (select 1 from fields where id = new.related_id and farm_id = new.farm_id)
        when 'crop_cycle' then exists (select 1 from crop_cycles where id = new.related_id and farm_id = new.farm_id)
        when 'equipment'  then exists (select 1 from equipment where id = new.related_id and farm_id = new.farm_id)
        else false end;
      if not ok then raise exception 'That record doesn''t belong to this farm.'; end if;
    end if;
    return new;
  end if;

  -- UPDATE
  if auth.uid() is null then return new; end if;
  if (new.farm_id, new.author_id, new.entry_date, new.created_at) is distinct from (old.farm_id, old.author_id, old.entry_date, old.created_at) then
    raise exception 'The date and author of a diary entry can''t be changed.';
  end if;
  if (new.related_type, new.related_id) is distinct from (old.related_type, old.related_id) then
    raise exception 'The linked record of a diary entry can''t be changed.';
  end if;
  if now() > old.created_at + interval '24 hours' then
    raise exception 'This entry is more than 24 hours old, so it is now locked. Write a new entry to add to it.';
  end if;
  if (new.title, new.body, new.category) is distinct from (old.title, old.body, old.category) then
    new.title := btrim(new.title); new.body := btrim(new.body);
    new.edited_at := now();
  end if;
  return new;
end;
$$ language plpgsql security definer set search_path = public, pg_temp;
revoke execute on function guard_diary_entry() from public, anon, authenticated;
create trigger diary_entries_guard before insert or update on diary_entries
  for each row execute function guard_diary_entry();

-- Incidents tell the people who can read the whole diary.
create or replace function notify_diary_incident()
returns trigger as $$
begin
  if new.category = 'Incident' then
    perform notify_permission_holders(new.farm_id, 'diary.view', new.author_id, 'diary_incident', 'warning',
      'Incident logged: ' || new.title, left(new.body, 200), 'diary_entry', new.id,
      '/dashboard/diary/' || new.id, new.author_id, 'diary_incident:' || new.id);
  end if;
  return new;
end;
$$ language plpgsql security definer set search_path = public, pg_temp;
revoke execute on function notify_diary_incident() from public, anon, authenticated;
create trigger diary_entries_notify after insert on diary_entries
  for each row execute function notify_diary_incident();

create trigger audit_diary_entries after insert on diary_entries
  for each row execute function log_audit_event('Diary Entry', 'title');
