-- 0036: animal health and weight records, and flocks/herds managed as a group with a daily
-- log that moves stock (eggs or milk in, feed out).
do $$ begin
  if to_regprocedure('get_public_batch(text)') is null then raise exception 'Run migration 0034 first.'; end if;
end $$;

create table animal_records (
  id uuid primary key default gen_random_uuid(),
  farm_id uuid not null references farms(id) on delete cascade,
  animal_id uuid not null references animals(id) on delete cascade,
  kind text not null check (kind in ('Weight','Vaccination','Treatment','Deworming','Breeding','Note')),
  record_date date not null default current_date check (record_date <= current_date + 1),
  name text not null default '' check (char_length(name) <= 100),       -- vaccine or medicine
  weight numeric check (weight > 0 and weight < 100000),
  dose text not null default '' check (char_length(dose) <= 60),
  next_due date,
  notes text not null default '' check (char_length(notes) <= 800),
  recorded_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  check (kind <> 'Weight' or weight is not null),
  check (kind not in ('Vaccination','Treatment','Deworming') or btrim(name) <> ''),
  check (next_due is null or next_due > record_date)
);
create index animal_records_animal on animal_records (animal_id, record_date desc);
create index animal_records_due on animal_records (farm_id, next_due) where next_due is not null;

create table flocks (
  id uuid primary key default gen_random_uuid(),
  farm_id uuid not null references farms(id) on delete cascade,
  name text not null check (char_length(btrim(name)) between 2 and 60),
  species_id uuid not null references species(id),
  opening_count int not null check (opening_count between 1 and 1000000),
  current_count int not null check (current_count >= 0),
  started_on date not null default current_date,
  location text not null default '' check (char_length(location) <= 80),
  output_item_id uuid references inventory_items(id) on delete set null,   -- eggs, milk
  feed_item_id uuid references inventory_items(id) on delete set null,
  is_active boolean not null default true,
  unique (farm_id, name)
);
create table flock_logs (
  id uuid primary key default gen_random_uuid(),
  farm_id uuid not null references farms(id) on delete cascade,
  flock_id uuid not null references flocks(id) on delete cascade,
  log_date date not null default current_date check (log_date <= current_date),
  deaths int not null default 0 check (deaths >= 0),
  removed int not null default 0 check (removed >= 0),       -- sold or culled
  added int not null default 0 check (added >= 0),
  output_qty numeric not null default 0 check (output_qty >= 0),
  feed_qty numeric not null default 0 check (feed_qty >= 0),
  note text not null default '' check (char_length(note) <= 300),
  recorded_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  unique (flock_id, log_date)
);

alter table animal_records enable row level security;
create policy animal_records_read on animal_records for select using (has_permission(farm_id,'livestock.view') or is_assigned_animal(animal_id));
create policy animal_records_add on animal_records for insert with check (has_permission(farm_id,'livestock.create') and recorded_by = auth.uid()
  and exists (select 1 from animals a where a.id = animal_id and a.farm_id = animal_records.farm_id));
create policy animal_records_remove on animal_records for delete using (has_permission(farm_id,'livestock.delete'));

alter table flocks enable row level security;
create policy flocks_read on flocks for select using (has_permission(farm_id,'livestock.view'));
-- Linking a flock to stock is a manager's decision.
create policy flocks_write on flocks for all
  using (has_permission(farm_id,'livestock.edit') and has_permission(farm_id,'inventory.adjust'))
  with check (has_permission(farm_id,'livestock.edit') and has_permission(farm_id,'inventory.adjust')
    and (output_item_id is null or exists (select 1 from inventory_items i where i.id = output_item_id and i.farm_id = flocks.farm_id))
    and (feed_item_id is null or exists (select 1 from inventory_items i where i.id = feed_item_id and i.farm_id = flocks.farm_id)));
alter table flock_logs enable row level security;
create policy flock_logs_read on flock_logs for select using (has_permission(farm_id,'livestock.view'));
create policy flock_logs_add on flock_logs for insert with check (has_permission(farm_id,'livestock.create') and recorded_by = auth.uid());
create policy flock_logs_remove on flock_logs for delete using (has_permission(farm_id,'livestock.delete'));

revoke all on animal_records, flocks, flock_logs from anon, authenticated;
grant select, insert, delete on animal_records, flock_logs to authenticated;
grant select, insert, delete on flocks to authenticated;
grant update (name, location, output_item_id, feed_item_id, is_active) on flocks to authenticated;

create or replace function apply_weight() returns trigger as $$
begin
  if new.kind = 'Weight' and not exists (select 1 from animal_records r where r.animal_id = new.animal_id and r.kind = 'Weight' and r.record_date > new.record_date) then
    update animals set current_weight = new.weight, updated_at = now() where id = new.animal_id;
  end if;
  return null;
end;
$$ language plpgsql security definer set search_path = public, pg_temp;
create trigger animal_records_weight after insert on animal_records for each row execute function apply_weight();

create or replace function flock_start() returns trigger as $$
begin new.current_count := new.opening_count; return new; end;
$$ language plpgsql;
create trigger flocks_start before insert on flocks for each row execute function flock_start();

-- One daily log moves the head count and the stock together, or not at all.
create or replace function apply_flock_log() returns trigger as $$
declare r flock_logs%rowtype; f flocks%rowtype; sign int; ref text;
begin
  if tg_op = 'INSERT' then r := new; sign := 1; else r := old; sign := -1; end if;
  select * into f from flocks where id = r.flock_id for update;
  if not found then return null; end if;                     -- the flock itself is being deleted
  if f.farm_id <> r.farm_id then raise exception 'That flock belongs to another farm.'; end if;
  if tg_op = 'INSERT' and not f.is_active then raise exception 'This flock is closed.'; end if;
  if f.current_count + sign * (r.added - r.deaths - r.removed) < 0 then raise exception 'That is more than the % in this flock.', f.current_count; end if;
  update flocks set current_count = current_count + sign * (r.added - r.deaths - r.removed) where id = f.id;
  ref := case when sign = 1 then '' else 'Undo ' end || f.name || ' ' || r.log_date;
  if r.output_qty > 0 then
    if f.output_item_id is null then raise exception 'Link this flock to a stock item before recording produce.'; end if;
    insert into inventory_transactions (farm_id, inventory_item_id, transaction_date, transaction_type, quantity_change, reference, reference_type, reference_id, created_by)
    values (f.farm_id, f.output_item_id, r.log_date, 'Harvest', sign * r.output_qty, ref, 'flock_log', r.id, auth.uid());
  end if;
  if r.feed_qty > 0 then
    if f.feed_item_id is null then raise exception 'Link this flock to a feed item before recording feed.'; end if;
    insert into inventory_transactions (farm_id, inventory_item_id, transaction_date, transaction_type, quantity_change, reference, reference_type, reference_id, created_by)
    values (f.farm_id, f.feed_item_id, r.log_date, 'Consumption', -sign * r.feed_qty, ref, 'flock_log', r.id, auth.uid());
  end if;
  return null;
end;
$$ language plpgsql security definer set search_path = public, pg_temp;
create trigger flock_logs_apply after insert or delete on flock_logs for each row execute function apply_flock_log();
revoke execute on function apply_weight(), apply_flock_log(), flock_start() from public, anon, authenticated;
