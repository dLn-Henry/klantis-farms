-- 0031: delivery the way a real shop does it: pickup stations, door-delivery zones,
-- fees by package size, delivery estimates, free-delivery threshold, address book.
do $$ begin
  if to_regprocedure('place_order(jsonb,text,text,text,text,text)') is null then raise exception 'Run migration 0029 first.'; end if;
end $$;

insert into permissions (key, module, action, description) values
  ('delivery.manage', 'delivery', 'manage', 'Set up pickup stations, delivery zones, fees and free delivery')
on conflict (key) do nothing;
insert into role_permissions (role_id, permission_key)
select r.id, 'delivery.manage' from roles r where r.name in ('Farm Owner', 'Farm Manager') on conflict do nothing;

create or replace function is_ghana_region(p text) returns boolean as $$
  select p in ('Ahafo','Ashanti','Bono','Bono East','Central','Eastern','Greater Accra','North East','Northern','Oti',
               'Savannah','Upper East','Upper West','Volta','Western','Western North')
$$ language sql immutable;

alter table products add column delivery_size text not null default 'Small'
  check (delivery_size in ('Small','Medium','Large','Bulky'));

-- A null fee means "this option does not carry that size".
create table delivery_zones (
  id uuid primary key default gen_random_uuid(),
  farm_id uuid not null references farms(id) on delete cascade,
  region text not null check (is_ghana_region(region)),
  city text not null default '' check (char_length(city) <= 60),          -- '' = the rest of the region
  fee_small numeric(10,2) not null check (fee_small >= 0),
  fee_medium numeric(10,2) check (fee_medium >= 0),
  fee_large numeric(10,2) check (fee_large >= 0),
  fee_bulky numeric(10,2) check (fee_bulky >= 0),
  min_days int not null default 1 check (min_days between 0 and 60),
  max_days int not null default 3 check (max_days between 0 and 60),
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  check (max_days >= min_days)
);
create unique index delivery_zones_place on delivery_zones (farm_id, region, lower(city));

create table pickup_stations (
  id uuid primary key default gen_random_uuid(),
  farm_id uuid not null references farms(id) on delete cascade,
  name text not null check (char_length(btrim(name)) between 2 and 80),
  region text not null check (is_ghana_region(region)),
  city text not null check (char_length(btrim(city)) between 2 and 60),
  address text not null check (char_length(btrim(address)) between 5 and 300),
  landmark text not null default '' check (char_length(landmark) <= 120),
  phone text not null default '' check (char_length(phone) <= 20),
  opening_hours text not null default '' check (char_length(opening_hours) <= 200),
  map_url text not null default '' check (map_url = '' or (map_url ~* '^https://[^\s<>"'']+$' and char_length(map_url) <= 500)),
  fee_small numeric(10,2) not null check (fee_small >= 0),
  fee_medium numeric(10,2) check (fee_medium >= 0),
  fee_large numeric(10,2) check (fee_large >= 0),
  fee_bulky numeric(10,2) check (fee_bulky >= 0),
  min_days int not null default 1 check (min_days between 0 and 60),
  max_days int not null default 3 check (max_days between 0 and 60),
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  check (max_days >= min_days)
);
create index pickup_stations_region on pickup_stations (farm_id, region) where is_active;

create table delivery_settings (
  farm_id uuid primary key references farms(id) on delete cascade,
  free_over numeric(10,2) check (free_over > 0)                              -- null = never free
);

do $$ declare t text; begin
  foreach t in array array['delivery_zones','pickup_stations','delivery_settings'] loop
    execute format('alter table %I enable row level security', t);
    execute format('create policy %I_manage on %I for all using (has_permission(farm_id, ''delivery.manage'')) with check (has_permission(farm_id, ''delivery.manage''))', t, t);
    execute format('revoke all on %I from anon', t);
    execute format('grant select, insert, update, delete on %I to authenticated', t);
  end loop;
end $$;

-- Customers' own address book.
create table customer_addresses (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  full_name text not null check (char_length(btrim(full_name)) between 2 and 80),
  phone text not null check (phone ~ '^\+?[0-9]{9,15}$'),
  phone2 text not null default '' check (phone2 = '' or phone2 ~ '^\+?[0-9]{9,15}$'),
  region text not null check (is_ghana_region(region)),
  city text not null check (char_length(btrim(city)) between 2 and 60),
  address text not null check (char_length(btrim(address)) between 5 and 300),
  landmark text not null default '' check (char_length(landmark) <= 120),
  is_default boolean not null default false,
  created_at timestamptz not null default now()
);
create index customer_addresses_user on customer_addresses (user_id);
alter table customer_addresses enable row level security;
create policy customer_addresses_own on customer_addresses for all using (user_id = auth.uid()) with check (user_id = auth.uid());
revoke all on customer_addresses from anon;
grant select, insert, update, delete on customer_addresses to authenticated;

create or replace function guard_customer_address() returns trigger as $$
begin
  new.phone := regexp_replace(new.phone, '[ \-()]', '', 'g');
  new.phone2 := regexp_replace(coalesce(new.phone2, ''), '[ \-()]', '', 'g');
  if tg_op = 'INSERT' then
    if (select count(*) from customer_addresses where user_id = new.user_id) >= 10 then
      raise exception 'You can save up to 10 addresses. Delete one first.';
    end if;
    if not exists (select 1 from customer_addresses where user_id = new.user_id) then new.is_default := true; end if;
  end if;
  if new.is_default then
    update customer_addresses set is_default = false where user_id = new.user_id and id <> new.id and is_default;
  end if;
  return new;
end;
$$ language plpgsql security definer set search_path = public, pg_temp;
revoke execute on function guard_customer_address() from public, anon, authenticated;
create trigger customer_addresses_guard before insert or update on customer_addresses
  for each row execute function guard_customer_address();

alter table orders add column delivery_option text check (delivery_option in ('Door','Station'));
alter table orders add column delivery_region text;
alter table orders add column delivery_city text;
alter table orders add column pickup_station_id uuid references pickup_stations(id) on delete set null;
alter table orders add column delivery_details jsonb;      -- the station as it was when ordered
alter table orders add column eta_from date;
alter table orders add column eta_to date;
alter table orders add column contact_phone2 text;
alter table orders add column pickup_code text;

-- Items as the browser sends them: [{product_id, quantity}]. A parcel is charged at its largest item's size.
create or replace function cart_summary(p_items jsonb) returns table (farm_id uuid, size_rank int, subtotal numeric) as $$
  select p.farm_id,
         max(array_position(array['Small','Medium','Large','Bulky'], p.delivery_size)),
         sum(round(c.quantity * p.price, 2))
  from (select (e ->> 'product_id')::uuid as product_id, round(sum((e ->> 'quantity')::numeric), 2) as quantity
        from jsonb_array_elements(p_items) e group by 1) c
  join products p on p.id = c.product_id and p.status = 'Active' and not p.price_on_request
  join farms f on f.id = p.farm_id and f.status = 'active'
  group by p.farm_id
$$ language sql stable security definer set search_path = public, pg_temp;
revoke execute on function cart_summary(jsonb) from public, anon, authenticated;

-- The one place a delivery fee is worked out: product page, checkout and place_order all use it.
create or replace function get_delivery_options(p_items jsonb, p_region text, p_city text default '')
returns jsonb as $$
declare
  c record; v_free numeric; is_free boolean; door jsonb; stations jsonb; v_city text := lower(btrim(coalesce(p_city, '')));
begin
  if p_items is null or jsonb_typeof(p_items) <> 'array' or jsonb_array_length(p_items) not between 1 and 20 or not is_ghana_region(p_region) then
    return null;
  end if;
  select * into c from cart_summary(p_items) limit 1;
  if not found then return null; end if;
  select s.free_over into v_free from delivery_settings s where s.farm_id = c.farm_id;
  is_free := v_free is not null and c.subtotal >= v_free;

  select jsonb_build_object('normal_fee', q.fee, 'fee', case when is_free then 0 else q.fee end,
                            'eta_from', current_date + q.min_days, 'eta_to', current_date + q.max_days) into door
  from (select (array[z.fee_small, z.fee_medium, z.fee_large, z.fee_bulky])[c.size_rank] as fee, z.min_days, z.max_days
        from delivery_zones z
        where z.farm_id = c.farm_id and z.region = p_region and z.is_active and lower(z.city) in (v_city, '')
        order by (z.city = '') limit 1) q          -- the city's own rule wins over the region-wide one
  where q.fee is not null;

  select coalesce(jsonb_agg(jsonb_build_object(
      'id', q.id, 'name', q.name, 'region', q.region, 'city', q.city, 'address', q.address, 'landmark', q.landmark,
      'phone', q.phone, 'opening_hours', q.opening_hours, 'map_url', q.map_url,
      'normal_fee', q.fee, 'fee', case when is_free then 0 else q.fee end,
      'eta_from', current_date + q.min_days, 'eta_to', current_date + q.max_days)
    order by (lower(q.city) <> v_city), q.city, q.name), '[]'::jsonb) into stations
  from (select s.*, (array[s.fee_small, s.fee_medium, s.fee_large, s.fee_bulky])[c.size_rank] as fee
        from pickup_stations s where s.farm_id = c.farm_id and s.region = p_region and s.is_active) q
  where q.fee is not null;

  return jsonb_build_object('size', (array['Small','Medium','Large','Bulky'])[c.size_rank], 'subtotal', c.subtotal,
                            'free_over', v_free, 'door', door, 'stations', stations);
end;
$$ language plpgsql stable security definer set search_path = public, pg_temp;
grant execute on function get_delivery_options(jsonb, text, text) to anon, authenticated;

-- The old flat-fee checkout must not stay callable.
drop function place_order(jsonb, text, text, text, text, text);

create function place_order(p_items jsonb, p_address uuid, p_option text, p_station uuid, p_notes text)
returns jsonb as $$
declare
  uid uuid := auth.uid(); v_email text; a customer_addresses%rowtype; st pickup_stations%rowtype;
  c record; opts jsonb; chosen jsonb; lines record; farm uuid; cust uuid; oid uuid; counter int; onum text;
begin
  if uid is null then raise exception 'Please sign in to place an order.'; end if;
  perform expire_stale_orders();
  select * into a from customer_addresses where id = p_address and user_id = uid;
  if not found then raise exception 'Choose one of your saved addresses.'; end if;
  if coalesce(p_option, '') not in ('Door', 'Station') then raise exception 'Choose door delivery or a pickup station.'; end if;
  p_notes := nullif(btrim(coalesce(p_notes, '')), '');
  if char_length(coalesce(p_notes, '')) > 500 then raise exception 'Keep the note under 500 characters.'; end if;
  if p_items is null or jsonb_typeof(p_items) <> 'array' or jsonb_array_length(p_items) not between 1 and 20 then
    raise exception 'Your cart is empty or has too many different items.';
  end if;

  create temp table if not exists _cart (product_id uuid, quantity numeric) on commit drop;
  delete from _cart where true;
  begin
    insert into _cart (product_id, quantity)
    select (e ->> 'product_id')::uuid, round(sum((e ->> 'quantity')::numeric), 2) from jsonb_array_elements(p_items) e group by 1;
  exception when others then
    raise exception 'Your cart contains something we couldn''t read. Please refresh and try again.';
  end;
  if exists (select 1 from _cart where quantity is null or quantity < 0.01 or quantity > 1000) then
    raise exception 'Each quantity must be between 0.01 and 1000.';
  end if;
  select p.name into lines from _cart x join products p on p.id = x.product_id where p.price_on_request limit 1;
  if found then raise exception '% is sold by enquiry, so it can''t be ordered online. Please contact the farm.', lines.name; end if;
  if (select count(*) from _cart) <> (select count(*) from _cart x join products p on p.id = x.product_id
                                      join farms f on f.id = p.farm_id and f.status = 'active' where p.status = 'Active') then
    raise exception 'One of the items in your cart is no longer for sale. Please review your cart.';
  end if;
  if (select count(*) from cart_summary(p_items)) <> 1 then raise exception 'An order can only contain products from one farm.'; end if;
  select * into c from cart_summary(p_items);
  farm := c.farm_id;

  if p_option = 'Door' then
    chosen := get_delivery_options(p_items, a.region, a.city) -> 'door';
    if chosen is null or jsonb_typeof(chosen) = 'null' then
      raise exception 'Door delivery isn''t available for this order at that address. Choose a pickup station.';
    end if;
  else
    select * into st from pickup_stations where id = p_station and farm_id = farm and is_active;
    if not found then raise exception 'Choose a pickup station.'; end if;
    opts := get_delivery_options(p_items, st.region, st.city);
    select s into chosen from jsonb_array_elements(opts -> 'stations') s where s ->> 'id' = st.id::text;
    if chosen is null then raise exception 'That station can''t take a parcel of this size. Choose another.'; end if;
  end if;

  select u.email into v_email from auth.users u where u.id = uid;
  if v_email is null or v_email = '' then raise exception 'Your account needs an email address before you can order.'; end if;
  select id into cust from customers where farm_id = farm and user_id = uid limit 1;
  if cust is null then
    insert into customers (farm_id, user_id, name, email, phone) values (farm, uid, a.full_name, v_email, a.phone) returning id into cust;
  else
    update customers set name = a.full_name, phone = a.phone, email = v_email where id = cust;
  end if;

  perform set_config('app.order_system', 'on', true);
  update farms set order_counter = order_counter + 1 where id = farm returning order_counter into counter;
  onum := 'ORD-' || to_char(current_date, 'YYYY') || '-' || lpad(counter::text, 5, '0');
  insert into orders (farm_id, order_number, customer_id, delivery_method, delivery_fee, address, contact_name, contact_phone, contact_phone2, notes,
                      delivery_option, delivery_region, delivery_city, pickup_station_id, delivery_details, eta_from, eta_to, pickup_code)
  values (farm, onum, cust, case p_option when 'Door' then 'Delivery' else 'Pickup' end, (chosen ->> 'fee')::numeric,
          case when p_option = 'Door' then concat_ws(', ', a.address, nullif(a.landmark, ''), a.city, a.region) end,
          a.full_name, a.phone, nullif(a.phone2, ''), p_notes, p_option,
          case when p_option = 'Door' then a.region else st.region end, case when p_option = 'Door' then a.city else st.city end,
          st.id,
          case when p_option = 'Station' then jsonb_build_object('name', st.name, 'address', st.address, 'landmark', st.landmark,
                 'city', st.city, 'region', st.region, 'phone', st.phone, 'opening_hours', st.opening_hours, 'map_url', st.map_url) end,
          (chosen ->> 'eta_from')::date, (chosen ->> 'eta_to')::date,
          case when p_option = 'Station' then lpad((floor(random() * 1000000))::int::text, 6, '0') end)
  returning id into oid;
  insert into order_items (order_id, product_id, product_name_snapshot, unit, quantity, unit_price)
  select oid, p.id, p.name, p.unit, x.quantity, p.price from _cart x join products p on p.id = x.product_id;
  perform reserve_order_stock(oid);
  perform set_config('app.order_system', 'off', true);
  return (select jsonb_build_object('order_id', o.id, 'order_number', o.order_number, 'total', o.total) from orders o where o.id = oid);
end;
$$ language plpgsql security definer set search_path = public, pg_temp;
revoke execute on function place_order(jsonb, uuid, text, uuid, text) from public, anon;
grant execute on function place_order(jsonb, uuid, text, uuid, text) to authenticated;

-- Delivery facts for the customer's own order page.
create or replace function get_my_delivery(p_order uuid) returns jsonb as $$
  select jsonb_build_object('option', o.delivery_option, 'station', o.delivery_details, 'eta_from', o.eta_from, 'eta_to', o.eta_to,
           'phone2', o.contact_phone2, 'pickup_code', case when o.payment_status = 'Paid' then o.pickup_code end)
  from orders o join customers c on c.id = o.customer_id
  where o.id = p_order and c.user_id = auth.uid() and auth.uid() is not null
$$ language sql stable security definer set search_path = public, pg_temp;
revoke execute on function get_my_delivery(uuid) from public, anon;
grant execute on function get_my_delivery(uuid) to authenticated;
