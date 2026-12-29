-- 0034: harvest batches and public traceability pages.
-- A batch is created when a harvest enters stock. Nothing is public until someone publishes it.
do $$ begin
  if to_regprocedure('add_harvest_to_stock(uuid,uuid,numeric,boolean)') is null then raise exception 'Run migration 0033 first.'; end if;
end $$;

create table harvest_batches (
  id uuid primary key default gen_random_uuid(),
  farm_id uuid not null references farms(id) on delete cascade,
  harvest_id uuid not null unique references harvests(id) on delete cascade,
  code text not null unique check (code ~ '^[A-Z0-9-]{6,30}$'),
  is_public boolean not null default false,
  show_activities boolean not null default false,
  public_note text not null default '' check (char_length(public_note) <= 600),
  created_at timestamptz not null default now()
);
alter table harvest_batches enable row level security;
create policy harvest_batches_read on harvest_batches for select using (has_permission(farm_id, 'harvests.view'));
create policy harvest_batches_publish on harvest_batches for update
  using (has_permission(farm_id, 'harvests.approve')) with check (has_permission(farm_id, 'harvests.approve'));
revoke all on harvest_batches from anon, authenticated;
grant select on harvest_batches to authenticated;
grant update (is_public, show_activities, public_note) on harvest_batches to authenticated;

create or replace function make_harvest_batch(p_harvest uuid) returns void as $$
  insert into harvest_batches (farm_id, harvest_id, code)
  select h.farm_id, h.id,
         -- readable, and not guessable from the last one
         left(regexp_replace(upper(f.farm_code), '[^A-Z0-9]', '', 'g'), 6) || '-' || to_char(h.harvest_date, 'YYMMDD') || '-' || upper(substr(md5(gen_random_uuid()::text), 1, 6))
  from harvests h join farms f on f.id = h.farm_id where h.id = p_harvest
  on conflict (harvest_id) do nothing
$$ language sql security definer set search_path = public, pg_temp;

create or replace function batch_on_stocked() returns trigger as $$
begin
  if new.status = 'Added to Inventory' and old.status is distinct from new.status then perform make_harvest_batch(new.id); end if;
  return null;
end;
$$ language plpgsql security definer set search_path = public, pg_temp;
create trigger harvests_make_batch after update of status on harvests for each row execute function batch_on_stocked();
revoke execute on function make_harvest_batch(uuid), batch_on_stocked() from public, anon, authenticated;

select make_harvest_batch(id) from harvests where status = 'Added to Inventory';

-- What the public may see about one published batch. No quantities, staff names, costs or notes.
create or replace function get_public_batch(p_code text) returns jsonb as $$
  select jsonb_build_object(
    'code', b.code, 'farm', f.name, 'location', f.location_name, 'crop', t.name, 'variety', c.variety, 'field', fl.name,
    'planted', c.planting_date, 'harvested', h.harvest_date, 'grade', h.quality_grade, 'note', b.public_note,
    'checked', (select max(e.created_at)::date from approval_events e where e.entity_type = 'harvest' and e.entity_id = h.id and e.event = 'Approved'),
    'activities', case when b.show_activities then
        (select coalesce(jsonb_agg(jsonb_build_object('date', a.activity_date, 'type', a.activity_type) order by a.activity_date), '[]'::jsonb)
         from crop_activities a where a.crop_cycle_id = c.id and a.activity_date <= h.harvest_date) else '[]'::jsonb end,
    'products', (select coalesce(jsonb_agg(distinct jsonb_build_object('name', p.name, 'slug', p.slug)), '[]'::jsonb)
        from inventory_transactions x join product_inventory_sources s on s.inventory_item_id = x.inventory_item_id
        join products p on p.id = s.product_id and p.status = 'Active'
        where x.reference_type = 'harvest' and x.reference_id = h.id))
  from harvest_batches b
  join harvests h on h.id = b.harvest_id join farms f on f.id = b.farm_id and f.status = 'active'
  left join crop_cycles c on c.id = h.crop_cycle_id left join crop_types t on t.id = c.crop_type_id left join fields fl on fl.id = c.field_id
  where b.code = upper(btrim(p_code)) and b.is_public
$$ language sql stable security definer set search_path = public, pg_temp;

create or replace function get_public_product_batches(p_product uuid) returns table (code text, harvested date) as $$
  select b.code, h.harvest_date from products p
  join product_inventory_sources s on s.product_id = p.id
  join inventory_transactions x on x.inventory_item_id = s.inventory_item_id and x.reference_type = 'harvest'
  join harvests h on h.id = x.reference_id join harvest_batches b on b.harvest_id = h.id and b.is_public
  where p.id = p_product and p.status = 'Active' order by h.harvest_date desc limit 3
$$ language sql stable security definer set search_path = public, pg_temp;
grant execute on function get_public_batch(text), get_public_product_batches(uuid) to anon, authenticated;
