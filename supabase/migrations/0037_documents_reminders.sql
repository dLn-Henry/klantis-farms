-- 0037: farm documents with expiry dates, and daily reminders (documents, vaccinations).
do $$ begin
  if to_regclass('flock_logs') is null then raise exception 'Run migration 0036 first.'; end if;
end $$;

insert into permissions (key, module, action, description) values
  ('documents.view',   'documents', 'view',   'Read farm documents'),
  ('documents.manage', 'documents', 'manage', 'Add, replace and remove farm documents')
on conflict (key) do nothing;
insert into role_permissions (role_id, permission_key)
select r.id, p.k from roles r join (values ('Farm Owner','documents.view'),('Farm Owner','documents.manage'),
  ('Farm Manager','documents.view'),('Farm Manager','documents.manage'),('Auditor','documents.view')) p(role, k) on r.name = p.role
on conflict do nothing;

create table farm_documents (
  id uuid primary key default gen_random_uuid(),
  farm_id uuid not null references farms(id) on delete cascade,
  title text not null check (char_length(btrim(title)) between 2 and 120),
  category text not null check (category in ('Certificate','Permit','Contract','Insurance','Land','Invoice','Other')),
  storage_path text not null unique,
  file_name text not null check (char_length(file_name) <= 160),
  issued_on date,
  expires_on date,
  notes text not null default '' check (char_length(notes) <= 500),
  reminded_on date,
  uploaded_by uuid references auth.users(id) on delete set null default auth.uid(),
  created_at timestamptz not null default now(),
  check (storage_path like farm_id::text || '/%'),
  check (expires_on is null or issued_on is null or expires_on >= issued_on)
);
alter table farm_documents enable row level security;
create policy farm_documents_read on farm_documents for select using (has_permission(farm_id, 'documents.view'));
create policy farm_documents_add on farm_documents for insert with check (has_permission(farm_id, 'documents.manage') and uploaded_by = auth.uid());
create policy farm_documents_edit on farm_documents for update using (has_permission(farm_id, 'documents.manage')) with check (has_permission(farm_id, 'documents.manage'));
create policy farm_documents_remove on farm_documents for delete using (has_permission(farm_id, 'documents.manage'));
revoke all on farm_documents from anon, authenticated;
grant select, insert, delete on farm_documents to authenticated;
grant update (title, category, issued_on, expires_on, notes) on farm_documents to authenticated;

create or replace function reset_document_reminder() returns trigger as $$
begin if new.expires_on is distinct from old.expires_on then new.reminded_on := null; end if; return new; end;
$$ language plpgsql;
create trigger farm_documents_reminder_reset before update on farm_documents for each row execute function reset_document_reminder();

-- A private bucket: files are only reachable through short-lived signed links.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('farm-documents', 'farm-documents', false, 10485760, array['application/pdf','image/jpeg','image/png','image/webp'])
on conflict (id) do update set public = false, file_size_limit = excluded.file_size_limit, allowed_mime_types = excluded.allowed_mime_types;
create policy "farm_documents_files_read" on storage.objects for select
  using (bucket_id = 'farm-documents' and storage_path_farm(name) is not null and has_permission(storage_path_farm(name), 'documents.view'));
create policy "farm_documents_files_add" on storage.objects for insert
  with check (bucket_id = 'farm-documents' and storage_path_farm(name) is not null and has_permission(storage_path_farm(name), 'documents.manage'));
create policy "farm_documents_files_remove" on storage.objects for delete
  using (bucket_id = 'farm-documents' and storage_path_farm(name) is not null and has_permission(storage_path_farm(name), 'documents.manage'));

alter table notification_types drop constraint notification_types_category_check;
alter table notification_types add constraint notification_types_category_check
  check (category in ('Tasks', 'Approvals', 'Health', 'Inventory', 'Workforce', 'Orders', 'Documents'));
insert into notification_types (key, label, category, description, can_mute, sort_order) values
  ('document_expiring', 'A document is expiring', 'Documents', 'A farm document expires within 30 days.', true, 220),
  ('vaccination_due', 'A vaccination or treatment is due', 'Health', 'An animal is due within 7 days.', true, 230);

alter table animal_records add column reminded_on date;

-- Called once a day by the server. Each thing is announced once.
create or replace function send_farm_reminders() returns int as $$
declare r record; n int := 0;
begin
  for r in update farm_documents set reminded_on = current_date
           where reminded_on is null and expires_on is not null and expires_on <= current_date + 30 returning * loop
    perform notify_permission_holders(r.farm_id, 'documents.manage', null, 'document_expiring', 'warning',
      case when r.expires_on < current_date then 'Expired: ' else 'Expiring: ' end || r.title, 'Expiry date ' || to_char(r.expires_on, 'DD Mon YYYY'),
      'document', r.id, '/dashboard/documents', null, 'document:' || r.id || ':' || r.expires_on);
    n := n + 1;
  end loop;
  for r in update animal_records x set reminded_on = current_date from animals a
           where a.id = x.animal_id and a.status not in ('Sold','Deceased') and x.reminded_on is null and x.next_due is not null and x.next_due <= current_date + 7
             and not exists (select 1 from animal_records y where y.animal_id = x.animal_id and y.kind = x.kind
                             and lower(btrim(y.name)) = lower(btrim(x.name)) and y.record_date > x.record_date)
           returning x.id, x.farm_id, x.animal_id, x.name, x.next_due, a.tag loop
    perform notify_permission_holders(r.farm_id, 'livestock.edit', null, 'vaccination_due', 'warning',
      r.name || ' due for ' || r.tag, 'Due ' || to_char(r.next_due, 'DD Mon YYYY'), 'animal', r.animal_id,
      '/dashboard/livestock/' || r.animal_id, null, 'due:' || r.id);
    n := n + 1;
  end loop;
  return n;
end;
$$ language plpgsql security definer set search_path = public, pg_temp;
revoke execute on function send_farm_reminders(), reset_document_reminder() from public, anon, authenticated;
grant execute on function send_farm_reminders() to service_role;
