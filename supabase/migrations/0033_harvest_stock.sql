-- 0033: an approved harvest adds to stock.
-- A rule says which inventory item a crop (in a given unit) feeds. With a rule it happens on
-- approval; without one, an approver adds it from the harvest page.
do $$ begin
  if to_regprocedure('get_my_order_extras(uuid)') is null then raise exception 'Run migration 0032 first.'; end if;
end $$;

create table harvest_stock_rules (
  id uuid primary key default gen_random_uuid(),
  farm_id uuid not null references farms(id) on delete cascade,
  crop_type_id uuid not null references crop_types(id) on delete cascade,
  harvest_unit text not null check (harvest_unit = lower(btrim(harvest_unit)) and harvest_unit <> ''),
  inventory_item_id uuid not null references inventory_items(id) on delete cascade,
  factor numeric not null default 1 check (factor > 0 and factor <= 100000),   -- stock units per harvest unit
  unique (farm_id, crop_type_id, harvest_unit)
);
alter table harvest_stock_rules enable row level security;
create policy harvest_stock_rules_read on harvest_stock_rules for select
  using (has_permission(farm_id, 'harvests.view') or has_permission(farm_id, 'inventory.view'));
create policy harvest_stock_rules_manage on harvest_stock_rules for all
  using (has_permission(farm_id, 'inventory.adjust'))
  with check (has_permission(farm_id, 'inventory.adjust')
    and exists (select 1 from inventory_items i where i.id = inventory_item_id and i.farm_id = harvest_stock_rules.farm_id));
revoke all on harvest_stock_rules from anon;
grant select, insert, update, delete on harvest_stock_rules to authenticated;

create or replace function post_harvest_stock(p_harvest uuid, p_item uuid, p_quantity numeric) returns void as $$
declare h harvests%rowtype; prev text := coalesce(current_setting('app.harvest_post', true), 'off');
begin
  select * into h from harvests where id = p_harvest for update;
  if h.status <> 'Approved' then raise exception 'Only an approved harvest can be added to stock.'; end if;
  if not exists (select 1 from inventory_items where id = p_item and farm_id = h.farm_id) then raise exception 'Choose a stock item from this farm.'; end if;
  if p_quantity is null or p_quantity <= 0 then raise exception 'The quantity must be above zero.'; end if;
  if exists (select 1 from inventory_transactions where farm_id = h.farm_id and transaction_type = 'Harvest'
             and ((reference_type = 'harvest' and reference_id = h.id) or reference = h.code)) then
    raise exception 'This harvest is already in stock.';
  end if;
  insert into inventory_transactions (farm_id, inventory_item_id, transaction_date, transaction_type, quantity_change, reference, reference_type, reference_id, created_by)
  values (h.farm_id, p_item, h.harvest_date, 'Harvest', p_quantity, h.code, 'harvest', h.id, auth.uid());
  perform set_config('app.harvest_post', 'on', true);
  update harvests set status = 'Added to Inventory' where id = h.id;
  perform set_config('app.harvest_post', prev, true);
end;
$$ language plpgsql security definer set search_path = public, pg_temp;
revoke execute on function post_harvest_stock(uuid, uuid, numeric) from public, anon, authenticated;

create or replace function harvest_to_stock_on_approval() returns trigger as $$
declare r harvest_stock_rules%rowtype;
begin
  if new.status = 'Approved' and old.status is distinct from 'Approved' then
    select s.* into r from harvest_stock_rules s join crop_cycles c on c.crop_type_id = s.crop_type_id
    where c.id = new.crop_cycle_id and s.farm_id = new.farm_id and s.harvest_unit = lower(btrim(new.unit));
    if found then perform post_harvest_stock(new.id, r.inventory_item_id, round(new.quantity * r.factor, 3)); end if;
  end if;
  return null;
end;
$$ language plpgsql security definer set search_path = public, pg_temp;
create trigger harvests_to_stock after update of status on harvests for each row execute function harvest_to_stock_on_approval();

-- "Added to Inventory" must mean stock really moved, so clients can't set it by hand.
create or replace function guard_harvest_stock_status() returns trigger as $$
begin
  if new.status = 'Added to Inventory' and old.status is distinct from new.status
     and auth.uid() is not null and coalesce(current_setting('app.harvest_post', true), 'off') <> 'on' then
    raise exception 'Add the harvest to stock from its page.';
  end if;
  return new;
end;
$$ language plpgsql security definer set search_path = public, pg_temp;
create trigger guard_harvest_stock_status before update of status on harvests for each row execute function guard_harvest_stock_status();
revoke execute on function harvest_to_stock_on_approval(), guard_harvest_stock_status() from public, anon, authenticated;

create or replace function add_harvest_to_stock(p_harvest uuid, p_item uuid, p_quantity numeric, p_remember boolean) returns void as $$
declare h harvests%rowtype; crop uuid;
begin
  select * into h from harvests where id = p_harvest;
  if auth.uid() is null or not found or not has_permission(h.farm_id, 'harvests.approve') then
    raise exception 'You don''t have permission to add a harvest to stock.';
  end if;
  perform post_harvest_stock(p_harvest, p_item, p_quantity);
  if p_remember and has_permission(h.farm_id, 'inventory.adjust') then
    select crop_type_id into crop from crop_cycles where id = h.crop_cycle_id;
    if crop is not null then
      insert into harvest_stock_rules (farm_id, crop_type_id, harvest_unit, inventory_item_id, factor)
      values (h.farm_id, crop, lower(btrim(h.unit)), p_item, p_quantity / h.quantity)
      on conflict (farm_id, crop_type_id, harvest_unit) do update set inventory_item_id = excluded.inventory_item_id, factor = excluded.factor;
    end if;
  end if;
end;
$$ language plpgsql security definer set search_path = public, pg_temp;
revoke execute on function add_harvest_to_stock(uuid, uuid, numeric, boolean) from public, anon;
grant execute on function add_harvest_to_stock(uuid, uuid, numeric, boolean) to authenticated;
