-- ============================================================================
-- 0029: Commerce: cart checkout, stock reservation, Paystack payments (Phase 3)
--
-- THE RULES (all enforced here, not in the app):
--  * A customer places an order through place_order(). It takes product IDS and
--    QUANTITIES only. Prices, names, units and the delivery fee are read from the
--    database, never from the browser. Each line is snapshotted.
--  * Stock is RESERVED for 30 minutes at the moment of ordering (row locks,
--    smallest-id-first so concurrent orders can't deadlock), so two people can't
--    both buy the last item. The public shop's availability already subtracts
--    reservations. Nothing leaves inventory until payment is confirmed.
--  * Only confirm_payment() can mark an order paid, and only the server
--    (service_role) can call it. It is IDEMPOTENT (a repeated webhook does
--    nothing), checks the EXACT amount and currency against what we asked for, and
--    deducts stock atomically. A late, duplicate or short-stock payment is never
--    lost: the money is recorded and the order is flagged "needs attention".
--  * Staff can't set payment_status, edit totals, or skip order steps by hand.
--    A manual (cash / outside-Paystack) payment and a refund are separate,
--    permissioned, reason-required, audited functions.
--  * Order history is append-only. Customers see only their own orders.
-- Run after 0028.
-- ============================================================================

do $$
begin
  if to_regclass('public.product_images') is null then
    raise exception 'Run migration 0028 (products linked to inventory) first, then run 0029.';
  end if;
end $$;

-- 1. Permissions, notification types ----------------------------------------------------
insert into permissions (key, module, action, description) values
  ('orders.record_payment', 'orders', 'record_payment', 'Record a cash or outside-Paystack payment against an order'),
  ('orders.refund',         'orders', 'refund',         'Record that an order was refunded (the money is returned in Paystack)')
on conflict (key) do nothing;
insert into role_permissions (role_id, permission_key)
select r.id, g.key from (values
  ('Farm Owner','orders.record_payment'),('Farm Manager','orders.record_payment'),
  ('Farm Owner','orders.refund'),('Farm Manager','orders.refund')
) as g(role_name, key) join roles r on r.name = g.role_name
on conflict do nothing;

alter table notification_types drop constraint notification_types_category_check;
alter table notification_types add constraint notification_types_category_check
  check (category in ('Tasks', 'Approvals', 'Health', 'Inventory', 'Workforce', 'Orders'));
insert into notification_types (key, label, category, description, can_mute, sort_order) values
  ('order_paid',      'New paid order',            'Orders', 'A customer''s payment was confirmed.', true, 200),
  ('order_attention', 'An order needs attention',  'Orders', 'A payment or stock problem needs a person to look at an order.', false, 210);

-- 2. Orders: totals, contact, flags ---------------------------------------------------------
alter table farms add column order_counter int not null default 0;
alter table orders add column subtotal numeric not null default 0 check (subtotal >= 0);
alter table orders add column total numeric not null default 0 check (total >= 0);
alter table orders add column currency text not null default 'GHS';
alter table orders add column contact_name text;
alter table orders add column contact_phone text;
alter table orders add column notes text check (notes is null or char_length(notes) <= 500);
alter table orders add column needs_attention text;
alter table orders add column paid_at timestamptz;
alter table order_items add column unit text;
alter table order_items add constraint order_items_qty_positive check (quantity > 0) not valid;

update orders o set
  subtotal = coalesce((select sum(round(i.quantity * i.unit_price, 2)) from order_items i where i.order_id = o.id), 0);
update orders set total = subtotal + delivery_fee;

-- A customer's name and phone for an order are stored on the order itself.
-- 3. Reservations, payments, history -----------------------------------------------------------
create table inventory_reservations (
  id uuid primary key default uuid_generate_v4(),
  farm_id uuid not null references farms(id) on delete cascade,
  order_id uuid not null references orders(id) on delete cascade,
  inventory_item_id uuid not null references inventory_items(id) on delete restrict,
  quantity numeric not null check (quantity > 0),
  status text not null default 'Active' check (status in ('Active', 'Converted', 'Released', 'Expired')),
  expires_at timestamptz not null,
  created_at timestamptz not null default now()
);
create index inventory_reservations_active_idx on inventory_reservations (inventory_item_id) where status = 'Active';
create index inventory_reservations_order_idx on inventory_reservations (order_id);

create table payments (
  id uuid primary key default uuid_generate_v4(),
  farm_id uuid not null references farms(id) on delete cascade,
  order_id uuid not null references orders(id) on delete cascade,
  reference text not null unique,
  provider text not null check (provider in ('paystack', 'manual')),
  amount_minor bigint not null check (amount_minor > 0),           -- pesewas
  currency text not null default 'GHS',
  status text not null default 'Pending' check (status in ('Pending', 'Successful', 'Failed', 'Mismatch')),
  channel text,
  paid_at timestamptz,
  note text,
  recorded_by uuid references profiles(id) on delete set null,
  provider_payload jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index payments_order_idx on payments (order_id);

create table order_events (
  id uuid primary key default uuid_generate_v4(),
  seq bigint generated always as identity,          -- events written in one transaction share a timestamp; this keeps their true order
  farm_id uuid not null references farms(id) on delete cascade,
  order_id uuid not null references orders(id) on delete cascade,
  event text not null,
  actor_id uuid references profiles(id) on delete set null,
  note text,
  created_at timestamptz not null default now()
);
create index order_events_order_idx on order_events (order_id, seq);

alter table inventory_reservations enable row level security;
alter table payments enable row level security;
alter table order_events enable row level security;
-- Staff read. Nobody writes directly. Customers read their order, payment summary and
-- history through get_my_order() below (so raw provider data is never exposed).
create policy "reservations_select" on inventory_reservations for select using (has_permission(farm_id, 'orders.view'));
create policy "payments_select" on payments for select using (has_permission(farm_id, 'orders.view'));
create policy "order_events_select" on order_events for select using (has_permission(farm_id, 'orders.view'));

create or replace function order_records_immutable()
returns trigger as $$
begin
  raise exception 'Order history can''t be changed.';
end;
$$ language plpgsql set search_path = public, pg_temp;
create trigger order_events_no_change before update or delete on order_events
  for each row execute function order_records_immutable();

-- 4. Availability now subtracts reservations (replaces the 0028 versions) -------------------
create or replace function get_public_products(p_category text default null, p_slug text default null)
returns table (
  id uuid, slug text, name text, description text, price numeric, price_on_request boolean, unit text, badge text,
  category_slug text, category_name text, stock_status text, available_quantity int, images jsonb
) as $$
  with stock as (
    select s.product_id, min(floor(greatest(i.quantity - coalesce(r.reserved, 0), 0) / s.units_per_product))::int as available
    from product_inventory_sources s join inventory_items i on i.id = s.inventory_item_id
    left join (select inventory_item_id, sum(quantity) as reserved from inventory_reservations
              where status = 'Active' and expires_at > now() group by inventory_item_id) r on r.inventory_item_id = i.id
    group by s.product_id)
  select p.id, p.slug, p.name, p.description, p.price, p.price_on_request, p.unit, p.badge, c.slug, c.name,
         case when coalesce(st.available, 0) <= 0 then 'Out of Stock'
              when st.available <= p.low_stock_threshold then 'Low Stock'
              else 'In Stock' end,
         case when coalesce(st.available, 0) > 0 and st.available <= p.low_stock_threshold then st.available end,
         coalesce((select jsonb_agg(jsonb_build_object('path', pi.path, 'alt', pi.alt_text) order by pi.sort_order, pi.created_at)
                   from product_images pi where pi.product_id = p.id), '[]'::jsonb)
  from products p
  join farms f on f.id = p.farm_id and f.status = 'active'
  left join product_categories c on c.id = p.category_id
  left join stock st on st.product_id = p.id
  where p.status = 'Active'
    and (p_category is null or c.slug = p_category)
    and (p_slug is null or p.slug = p_slug)
  order by p.published_at desc nulls last, p.name
$$ language sql stable security definer set search_path = public, pg_temp;

create or replace function get_product_stock(p_product uuid)
returns jsonb as $$
declare p products%rowtype; result jsonb;
begin
  select * into p from products where id = p_product;
  if not found or auth.uid() is null or not has_permission(p.farm_id, 'products.view') then return null; end if;
  select jsonb_build_object(
    'available', min(floor(greatest(i.quantity - coalesce(r.reserved, 0), 0) / s.units_per_product))::int,
    'sources', coalesce(jsonb_agg(jsonb_build_object(
        'id', s.id, 'item_id', i.id, 'item_name', i.name, 'unit', i.unit, 'units_per_product', s.units_per_product,
        'can_make', floor(greatest(i.quantity - coalesce(r.reserved, 0), 0) / s.units_per_product)::int) order by i.name), '[]'::jsonb))
  into result
  from product_inventory_sources s join inventory_items i on i.id = s.inventory_item_id
    left join (select inventory_item_id, sum(quantity) as reserved from inventory_reservations
              where status = 'Active' and expires_at > now() group by inventory_item_id) r on r.inventory_item_id = i.id
  where s.product_id = p.id;
  return coalesce(result, jsonb_build_object('available', null, 'sources', '[]'::jsonb));
end;
$$ language plpgsql stable security definer set search_path = public, pg_temp;

create or replace function get_products_availability(p_farm uuid)
returns table (product_id uuid, available int) as $$
  select s.product_id, min(floor(greatest(i.quantity - coalesce(r.reserved, 0), 0) / s.units_per_product))::int
  from product_inventory_sources s
  join inventory_items i on i.id = s.inventory_item_id
    left join (select inventory_item_id, sum(quantity) as reserved from inventory_reservations
              where status = 'Active' and expires_at > now() group by inventory_item_id) r on r.inventory_item_id = i.id
  where s.farm_id = p_farm and auth.uid() is not null and has_permission(p_farm, 'products.view')
  group by s.product_id
$$ language sql stable security definer set search_path = public, pg_temp;

-- 5. Rules for orders and their lines ---------------------------------------------------------
create or replace function guard_order()
returns trigger as $$
declare
  ok boolean;
begin
  -- the order functions below (and seed / system work) set this flag themselves
  if auth.uid() is null or coalesce(current_setting('app.order_system', true), 'off') = 'on' then
    return new;
  end if;

  if tg_op = 'INSERT' then
    -- an order typed in by staff (e.g. a phone order): unpaid, pending, totals computed
    new.payment_status := 'Pending Payment';
    new.status := 'Pending';
    new.paid_at := null; new.needs_attention := null;
    new.subtotal := 0; new.total := new.delivery_fee;
    return new;
  end if;

  if (new.farm_id, new.order_number, new.customer_id, new.subtotal, new.total, new.currency, new.paid_at, new.needs_attention, new.contact_name, new.contact_phone, new.order_date)
     is distinct from (old.farm_id, old.order_number, old.customer_id, old.subtotal, old.total, old.currency, old.paid_at, old.needs_attention, old.contact_name, old.contact_phone, old.order_date) then
    raise exception 'That part of an order can''t be edited.';
  end if;
  if new.payment_status is distinct from old.payment_status then
    raise exception 'Payment status is set by payments, a recorded payment or a recorded refund, never by hand.';
  end if;
  if new.delivery_fee is distinct from old.delivery_fee then
    if old.payment_status <> 'Pending Payment' or old.status <> 'Pending' then
      raise exception 'The delivery fee can''t change once an order is paid.';
    end if;
    new.total := old.subtotal + new.delivery_fee;
  end if;
  if (new.delivery_method, new.address) is distinct from (old.delivery_method, old.address) and old.status not in ('Pending', 'Confirmed') then
    raise exception 'How an order is delivered can''t change once it is being prepared.';
  end if;

  if new.status is distinct from old.status then
    ok := case old.status
      when 'Pending'    then new.status in ('Confirmed', 'Cancelled')
      when 'Confirmed'  then new.status in ('Processing', 'Cancelled')
      when 'Processing' then new.status in ('Ready', 'Cancelled')
      when 'Ready'      then new.status in ('Delivered', 'Cancelled')
      else false end;
    if not ok then raise exception 'An order can''t go from % to %.', old.status, new.status; end if;
    if new.status <> 'Cancelled' and old.payment_status <> 'Paid' then
      raise exception 'This order hasn''t been paid yet, so it can''t move forward.';
    end if;
    if new.status = 'Cancelled' and old.payment_status = 'Paid' then
      raise exception 'Refund this paid order first (record the refund), then cancel it.';
    end if;
  end if;
  return new;
end;
$$ language plpgsql security definer set search_path = public, pg_temp;
revoke execute on function guard_order() from public, anon, authenticated;
create trigger orders_guard before insert or update on orders
  for each row execute function guard_order();

create or replace function guard_order_item()
returns trigger as $$
declare o record;
begin
  if auth.uid() is null or coalesce(current_setting('app.order_system', true), 'off') = 'on' then
    return coalesce(new, old);
  end if;
  select status, payment_status into o from orders where id = coalesce(new.order_id, old.order_id);
  if o.payment_status is distinct from 'Pending Payment' or o.status is distinct from 'Pending' then
    raise exception 'The items on a paid or progressing order can''t be changed.';
  end if;
  return coalesce(new, old);
end;
$$ language plpgsql security definer set search_path = public, pg_temp;
revoke execute on function guard_order_item() from public, anon, authenticated;
create trigger order_items_guard before insert or update or delete on order_items
  for each row execute function guard_order_item();

-- totals always follow the lines
create or replace function recalc_order_totals()
returns trigger as $$
declare oid uuid := coalesce(new.order_id, old.order_id); prev text := coalesce(current_setting('app.order_system', true), 'off');
begin
  perform set_config('app.order_system', 'on', true);
  update orders o set
    subtotal = coalesce((select sum(round(i.quantity * i.unit_price, 2)) from order_items i where i.order_id = oid), 0),
    total = coalesce((select sum(round(i.quantity * i.unit_price, 2)) from order_items i where i.order_id = oid), 0) + o.delivery_fee
  where o.id = oid;
  perform set_config('app.order_system', prev, true);
  return null;
end;
$$ language plpgsql security definer set search_path = public, pg_temp;
revoke execute on function recalc_order_totals() from public, anon, authenticated;
create trigger order_items_totals after insert or update or delete on order_items
  for each row execute function recalc_order_totals();

-- the order's history, written by trigger
create or replace function log_order_event()
returns trigger as $$
declare evt text;
begin
  if tg_op = 'INSERT' then
    evt := 'Placed';
  else
    if new.payment_status is distinct from old.payment_status then
      evt := case new.payment_status when 'Paid' then 'Payment received' when 'Refunded' then 'Refunded' else null end;
      if evt is not null then
        insert into order_events (farm_id, order_id, event, actor_id) values (new.farm_id, new.id, evt, auth.uid());
      end if;
    end if;
    if new.status is distinct from old.status then evt := new.status; else evt := null; end if;
  end if;
  if evt is not null then
    insert into order_events (farm_id, order_id, event, actor_id) values (new.farm_id, new.id, evt, auth.uid());
  end if;
  return new;
end;
$$ language plpgsql security definer set search_path = public, pg_temp;
revoke execute on function log_order_event() from public, anon, authenticated;
create trigger orders_event_log after insert or update on orders
  for each row execute function log_order_event();

create or replace function guard_inventory_transaction()
returns trigger as $$
declare
  current_qty numeric;
begin
  -- system work, and the order functions (payment confirmation, refunds), set their own flag
  if auth.uid() is null or coalesce(current_setting('app.order_system', true), 'off') = 'on' then
    return new;
  end if;

  if new.created_by is distinct from auth.uid() then
    raise exception 'A stock movement can only be recorded as yourself.';
  end if;

  if new.transaction_type = 'Adjustment' and not has_permission(new.farm_id, 'inventory.adjust') then
    raise exception 'You do not have permission to make manual stock adjustments.';
  end if;

  select quantity into current_qty
  from inventory_items where id = new.inventory_item_id for update;

  if current_qty + new.quantity_change < 0 then
    raise exception 'Not enough stock: only % available.', current_qty;
  end if;

  return new;
end;
$$ language plpgsql security definer set search_path = public, pg_temp;

-- 6. Reservations ------------------------------------------------------------------------------
-- What an order needs from inventory: sum over lines of quantity x units-per-product.
create or replace function order_stock_needs(p_order uuid)
returns table (inventory_item_id uuid, needed numeric, item_name text) as $$
  select s.inventory_item_id, sum(oi.quantity * s.units_per_product), min(i.name)
  from order_items oi
  join product_inventory_sources s on s.product_id = oi.product_id
  join inventory_items i on i.id = s.inventory_item_id
  where oi.order_id = p_order
  group by s.inventory_item_id
$$ language sql stable security definer set search_path = public, pg_temp;
revoke execute on function order_stock_needs(uuid) from public, anon, authenticated;

-- Reserve everything an order needs, or raise and reserve nothing. Locks the inventory rows
-- (in id order) so concurrent orders queue up instead of both seeing the same stock.
create or replace function reserve_order_stock(p_order uuid)
returns void as $$
declare n record; o orders%rowtype; reserved numeric; on_hand numeric;
begin
  select * into o from orders where id = p_order;
  update inventory_reservations set status = 'Released' where order_id = p_order and status = 'Active';
  perform 1 from inventory_items where id in (select inventory_item_id from order_stock_needs(p_order)) order by id for update;
  for n in select * from order_stock_needs(p_order) loop
    select quantity into on_hand from inventory_items where id = n.inventory_item_id;
    select coalesce(sum(quantity), 0) into reserved from inventory_reservations
      where inventory_item_id = n.inventory_item_id and status = 'Active' and expires_at > now();
    if on_hand - reserved < n.needed then
      raise exception 'Sorry, there isn''t enough % left for this order.', n.item_name;
    end if;
    insert into inventory_reservations (farm_id, order_id, inventory_item_id, quantity, expires_at)
    values (o.farm_id, p_order, n.inventory_item_id, n.needed, now() + interval '30 minutes');
  end loop;
end;
$$ language plpgsql security definer set search_path = public, pg_temp;
revoke execute on function reserve_order_stock(uuid) from public, anon, authenticated;

-- Tidy up: unpaid orders older than 24 hours are cancelled; stale reservations are marked.
create or replace function expire_stale_orders()
returns void as $$
begin
  perform set_config('app.order_system', 'on', true);
  update inventory_reservations set status = 'Expired' where status = 'Active' and expires_at <= now();
  update orders o set status = 'Cancelled', needs_attention = null
  where o.status = 'Pending' and o.payment_status = 'Pending Payment' and o.created_at < now() - interval '24 hours'
    and not exists (select 1 from payments p where p.order_id = o.id and p.status = 'Successful');
  update inventory_reservations r set status = 'Released'
  where r.status in ('Active', 'Expired') and exists (select 1 from orders o where o.id = r.order_id and o.status = 'Cancelled');
  perform set_config('app.order_system', 'off', true);
end;
$$ language plpgsql security definer set search_path = public, pg_temp;

-- 7. Checkout options (public) -------------------------------------------------------------------
-- The shop serves one farm for now; its delivery fee and pickup details come from Settings.
create or replace function get_checkout_options()
returns jsonb as $$
  with f as (select id, name from farms where status = 'active' order by created_at, id limit 1),
       s as (select key, value from settings where farm_id = (select id from f) and key like 'commerce.%')
  select jsonb_build_object(
    'farm_name', (select name from f),
    'delivery_fee', coalesce(nullif((select value from s where key = 'commerce.delivery_fee'), '')::numeric, 0),
    'pickup_address', coalesce((select value from s where key = 'commerce.pickup_address'), ''),
    'pickup_hours', coalesce((select value from s where key = 'commerce.pickup_hours'), ''),
    'delivery_areas', coalesce((select value from s where key = 'commerce.delivery_areas'), ''))
$$ language sql stable security definer set search_path = public, pg_temp;
grant execute on function get_checkout_options() to anon, authenticated;

-- Settings: allow and validate the commerce keys.

create or replace function guard_settings()
returns trigger as $$
declare
  public_keys constant text[] := array[
    'site.name', 'site.tagline', 'site.announcement', 'site.delivery_note', 'site.footer_blurb',
    'site.seo_description', 'site.logo', 'site.favicon', 'site.og_image',
    'contact.phone', 'contact.email', 'contact.address', 'contact.hours',
    'social.facebook', 'social.instagram', 'social.twitter',
    'commerce.delivery_fee', 'commerce.pickup_address', 'commerce.pickup_hours', 'commerce.delivery_areas'
  ];
  image_keys constant text[] := array['site.logo', 'site.favicon', 'site.og_image'];
  v text := coalesce(new.value, '');
begin
  if new.is_public and not (new.key = any (public_keys)) then
    raise exception 'That setting can''t be made public.';
  end if;
  if char_length(v) > 600 then
    raise exception 'That value is too long (600 characters at most).';
  end if;
  if new.key like 'social.%' and v <> '' and v !~* '^https://[^\s<>"'']+$' then
    raise exception 'Social links must start with https://';
  end if;
  if new.key = 'contact.email' and v <> '' and v !~* '^[^\s@<>]+@[^\s@<>]+\.[^\s@<>]+$' then
    raise exception 'That email address doesn''t look right.';
  end if;
  if new.key = 'commerce.delivery_fee' and v <> '' and v !~ '^[0-9]{1,4}(\.[0-9]{1,2})?$' then
    raise exception 'The delivery fee must be an amount in GHS, like 15 or 12.50.';
  end if;
  if new.key = any (image_keys) and v <> '' then
    if not exists (select 1 from media m
                   where m.farm_id = new.farm_id and m.bucket = 'site-media' and m.path = v
                     and m.mime_type like 'image/%') then
      raise exception 'Choose an image from your media library.';
    end if;
  end if;
  new.updated_at := now();
  return new;
end;
$$ language plpgsql security definer set search_path = public, pg_temp;

-- 8. Placing an order ------------------------------------------------------------------------------
create or replace function place_order(p_items jsonb, p_method text, p_name text, p_phone text, p_address text, p_notes text)
returns jsonb as $$
declare
  uid uuid := auth.uid();
  v_email text; v_phone text; farm uuid; farms_seen int;
  lines record; n int;
  fee numeric := 0; cust uuid; oid uuid; counter int; onum text;
begin
  if uid is null then raise exception 'Please sign in to place an order.'; end if;
  perform expire_stale_orders();

  if coalesce(p_method, '') not in ('Delivery', 'Pickup') then raise exception 'Choose delivery or pickup.'; end if;
  p_name := btrim(coalesce(p_name, ''));
  if char_length(p_name) not between 2 and 80 then raise exception 'Please enter your name.'; end if;
  v_phone := regexp_replace(coalesce(p_phone, ''), '[ \-()]', '', 'g');
  if v_phone !~ '^\+?[0-9]{9,15}$' then raise exception 'Please enter a phone number we can reach you on.'; end if;
  p_address := nullif(btrim(coalesce(p_address, '')), '');
  if p_method = 'Delivery' and (p_address is null or char_length(p_address) < 5) then raise exception 'Please enter your delivery address.'; end if;
  if p_method = 'Pickup' then p_address := null; end if;
  p_notes := nullif(btrim(coalesce(p_notes, '')), '');
  if char_length(coalesce(p_notes, '')) > 500 then raise exception 'Keep the note under 500 characters.'; end if;

  if p_items is null or jsonb_typeof(p_items) <> 'array' or jsonb_array_length(p_items) not between 1 and 20 then
    raise exception 'Your cart is empty or has too many different items.';
  end if;

  create temp table if not exists _cart (product_id uuid, quantity numeric) on commit drop;
  delete from _cart;
  begin
    insert into _cart (product_id, quantity)
    select (e ->> 'product_id')::uuid, round(sum((e ->> 'quantity')::numeric), 2)
    from jsonb_array_elements(p_items) e group by 1;
  exception when others then
    raise exception 'Your cart contains something we couldn''t read. Please refresh and try again.';
  end;
  if exists (select 1 from _cart where quantity is null or quantity < 0.01 or quantity > 1000) then
    raise exception 'Each quantity must be between 0.01 and 1000.';
  end if;

  select count(distinct p.farm_id), min(p.farm_id::text)::uuid into farms_seen, farm
  from _cart c join products p on p.id = c.product_id join farms f on f.id = p.farm_id and f.status = 'active' where p.status = 'Active';
  if (select count(*) from _cart) <> (select count(*) from _cart c join products p on p.id = c.product_id join farms f on f.id = p.farm_id and f.status = 'active' where p.status = 'Active') then
    raise exception 'One of the items in your cart is no longer for sale. Please review your cart.';
  end if;
  if farms_seen <> 1 then raise exception 'An order can only contain products from one farm.'; end if;
  select p.name into lines from _cart c join products p on p.id = c.product_id where p.price_on_request limit 1;
  if found then raise exception '% is sold by enquiry, so it can''t be ordered online. Please contact the farm.', lines.name; end if;

  if p_method = 'Delivery' then
    select coalesce(nullif(value, '')::numeric, 0) into fee from settings where farm_id = farm and key = 'commerce.delivery_fee';
    fee := coalesce(fee, 0);
  end if;

  select u.email into v_email from auth.users u where u.id = uid;
  if v_email is null or v_email = '' then raise exception 'Your account needs an email address before you can order.'; end if;

  select id into cust from customers where farm_id = farm and user_id = uid limit 1;
  if cust is null then
    insert into customers (farm_id, user_id, name, email, phone) values (farm, uid, p_name, v_email, v_phone) returning id into cust;
  else
    update customers set name = p_name, phone = v_phone, email = v_email where id = cust;
  end if;

  perform set_config('app.order_system', 'on', true);
  update farms set order_counter = order_counter + 1 where id = farm returning order_counter into counter;
  onum := 'ORD-' || to_char(current_date, 'YYYY') || '-' || lpad(counter::text, 5, '0');
  insert into orders (farm_id, order_number, customer_id, delivery_method, delivery_fee, address, contact_name, contact_phone, notes)
  values (farm, onum, cust, p_method, fee, p_address, p_name, v_phone, p_notes) returning id into oid;
  insert into order_items (order_id, product_id, product_name_snapshot, unit, quantity, unit_price)
  select oid, p.id, p.name, p.unit, c.quantity, p.price from _cart c join products p on p.id = c.product_id;
  perform reserve_order_stock(oid);
  perform set_config('app.order_system', 'off', true);

  return (select jsonb_build_object('order_id', o.id, 'order_number', o.order_number, 'total', o.total) from orders o where o.id = oid);
end;
$$ language plpgsql security definer set search_path = public, pg_temp;

-- 9. Starting a payment ---------------------------------------------------------------------------------
create or replace function begin_payment(p_order uuid)
returns jsonb as $$
declare
  uid uuid := auth.uid(); o orders%rowtype; v_email text; ref text; minor bigint;
begin
  if uid is null then raise exception 'Please sign in.'; end if;
  select o2.* into o from orders o2 join customers c on c.id = o2.customer_id where o2.id = p_order and c.user_id = uid for update of o2;
  if not found then raise exception 'That order doesn''t exist.'; end if;
  if o.status <> 'Pending' or o.payment_status <> 'Pending Payment' then raise exception 'This order can''t be paid any more.'; end if;
  if o.total <= 0 then raise exception 'This order has nothing to pay.'; end if;

  perform set_config('app.order_system', 'on', true);
  if not exists (select 1 from inventory_reservations where order_id = o.id and status = 'Active' and expires_at > now()) then
    perform reserve_order_stock(o.id);     -- the hold ran out: take it again if the stock is still there
  end if;
  perform set_config('app.order_system', 'off', true);

  select u.email into v_email from auth.users u where u.id = uid;
  ref := 'KF' || upper(substr(replace(o.id::text, '-', ''), 1, 8)) || upper(substr(md5(gen_random_uuid()::text), 1, 8));
  minor := round(o.total * 100)::bigint;
  insert into payments (farm_id, order_id, reference, provider, amount_minor, currency, status)
  values (o.farm_id, o.id, ref, 'paystack', minor, o.currency, 'Pending');
  return jsonb_build_object('reference', ref, 'amount_minor', minor, 'currency', o.currency, 'email', v_email, 'order_number', o.order_number, 'order_id', o.id);
end;
$$ language plpgsql security definer set search_path = public, pg_temp;

-- 10. Marking an order paid (shared by Paystack confirmation and manual payments) --------------------
create or replace function mark_order_paid(p_order uuid)
returns void as $$
declare o orders%rowtype; n record; short text := null;
begin
  select * into o from orders where id = p_order for update;
  perform set_config('app.order_system', 'on', true);

  -- take the stock out, all or nothing, only if it is physically there
  perform 1 from inventory_items where id in (select inventory_item_id from order_stock_needs(p_order)) order by id for update;
  for n in select * from order_stock_needs(p_order) loop
    if (select quantity from inventory_items where id = n.inventory_item_id) < n.needed then
      short := 'Paid, but there wasn''t enough ' || n.item_name || ' left. Fulfil it from other stock, or refund it.';
    end if;
  end loop;
  if short is null then
    for n in select * from order_stock_needs(p_order) loop
      insert into inventory_transactions (farm_id, inventory_item_id, transaction_type, quantity_change, reference, reference_type, reference_id, created_by)
      values (o.farm_id, n.inventory_item_id, 'Sale', -n.needed, o.order_number, 'order', o.id, auth.uid());
    end loop;
    update inventory_reservations set status = 'Converted' where order_id = p_order and status in ('Active', 'Expired');
  else
    update inventory_reservations set status = 'Released' where order_id = p_order and status in ('Active', 'Expired');
  end if;

  update orders set payment_status = 'Paid', status = 'Confirmed', paid_at = now(),
    needs_attention = coalesce(short, needs_attention) where id = p_order;
  perform set_config('app.order_system', 'off', true);

  perform notify_permission_holders(o.farm_id, 'orders.edit', null, 'order_paid', 'info',
    'New paid order ' || o.order_number, 'GHS ' || to_char(o.total, 'FM999,999,990.00'), 'order', o.id, '/dashboard/orders/' || o.id, null, 'order_paid:' || o.id);
  if short is not null then
    perform notify_permission_holders(o.farm_id, 'orders.edit', null, 'order_attention', 'warning',
      'Order ' || o.order_number || ' needs attention', short, 'order', o.id, '/dashboard/orders/' || o.id, null, 'order_attention:' || o.id);
  end if;
end;
$$ language plpgsql security definer set search_path = public, pg_temp;
revoke execute on function mark_order_paid(uuid) from public, anon, authenticated;

-- Called ONLY by the server after it has verified the payment with Paystack.
create or replace function confirm_payment(p_reference text, p_amount_minor bigint, p_currency text, p_channel text, p_payload jsonb)
returns text as $$
declare pay payments%rowtype; o orders%rowtype; flag text;
begin
  select * into pay from payments where reference = p_reference for update;
  if not found then return 'unknown_reference'; end if;
  if pay.status = 'Successful' then return 'already_confirmed'; end if;
  select * into o from orders where id = pay.order_id for update;

  if p_amount_minor is distinct from pay.amount_minor or upper(coalesce(p_currency, '')) <> upper(pay.currency) then
    update payments set status = 'Mismatch', channel = p_channel, provider_payload = p_payload, updated_at = now() where id = pay.id;
    perform set_config('app.order_system', 'on', true);
    update orders set needs_attention = 'A payment (' || p_reference || ') arrived for a different amount than the order total. Check Paystack before fulfilling.' where id = o.id;
    perform set_config('app.order_system', 'off', true);
    perform notify_permission_holders(o.farm_id, 'orders.edit', null, 'order_attention', 'warning',
      'Order ' || o.order_number || ' needs attention', 'A payment arrived for the wrong amount.', 'order', o.id, '/dashboard/orders/' || o.id, null, 'order_attention:' || o.id);
    return 'mismatch';
  end if;

  update payments set status = 'Successful', channel = p_channel, paid_at = now(), provider_payload = p_payload, updated_at = now() where id = pay.id;

  if o.payment_status = 'Paid' or o.status = 'Cancelled' then
    flag := case when o.status = 'Cancelled' then 'A payment (' || p_reference || ') arrived after this order was cancelled. Refund it in Paystack.'
                 else 'A second payment (' || p_reference || ') arrived for an order that is already paid. Refund it in Paystack.' end;
    perform set_config('app.order_system', 'on', true);
    update orders set needs_attention = flag where id = o.id;
    perform set_config('app.order_system', 'off', true);
    perform notify_permission_holders(o.farm_id, 'orders.edit', null, 'order_attention', 'warning',
      'Order ' || o.order_number || ' needs attention', flag, 'order', o.id, '/dashboard/orders/' || o.id, null, 'order_attention:' || o.id || ':' || pay.id);
    return 'duplicate';
  end if;

  perform mark_order_paid(o.id);
  return 'confirmed';
end;
$$ language plpgsql security definer set search_path = public, pg_temp;

create or replace function fail_payment(p_reference text, p_payload jsonb)
returns void as $$
  update payments set status = 'Failed', provider_payload = p_payload, updated_at = now() where reference = p_reference and status = 'Pending';
$$ language sql security definer set search_path = public, pg_temp;

revoke execute on function confirm_payment(text, bigint, text, text, jsonb), fail_payment(text, jsonb) from public, anon, authenticated;
grant execute on function confirm_payment(text, bigint, text, text, jsonb), fail_payment(text, jsonb) to service_role;

-- 11. Cash and outside-Paystack payments, refunds --------------------------------------------------------
create or replace function record_manual_payment(p_order uuid, p_method text, p_note text)
returns void as $$
declare o orders%rowtype; uid uuid := auth.uid();
begin
  select * into o from orders where id = p_order for update;
  if uid is null or not found or not has_permission(o.farm_id, 'orders.record_payment') then
    raise exception 'You don''t have permission to record a payment.';
  end if;
  if p_method not in ('Cash', 'Mobile Money', 'Bank transfer') then raise exception 'Choose how it was paid.'; end if;
  if char_length(btrim(coalesce(p_note, ''))) < 3 then raise exception 'Please add a note, for example the transaction number or who took the money.'; end if;
  if o.payment_status <> 'Pending Payment' or o.status <> 'Pending' then raise exception 'This order isn''t waiting for payment.'; end if;
  if o.total <= 0 then raise exception 'This order has nothing to pay.'; end if;
  insert into payments (farm_id, order_id, reference, provider, amount_minor, currency, status, channel, paid_at, note, recorded_by)
  values (o.farm_id, o.id, 'MAN-' || upper(substr(replace(o.id::text, '-', ''), 1, 8)) || '-' || upper(substr(md5(gen_random_uuid()::text), 1, 6)),
          'manual', round(o.total * 100)::bigint, o.currency, 'Successful', lower(p_method), now(), left(btrim(p_note), 300), uid);
  perform mark_order_paid(o.id);
end;
$$ language plpgsql security definer set search_path = public, pg_temp;

create or replace function record_refund(p_order uuid, p_reason text, p_restock boolean)
returns void as $$
declare o orders%rowtype; uid uuid := auth.uid(); t record;
begin
  select * into o from orders where id = p_order for update;
  if uid is null or not found or not has_permission(o.farm_id, 'orders.refund') then
    raise exception 'You don''t have permission to record a refund.';
  end if;
  if char_length(btrim(coalesce(p_reason, ''))) < 3 then raise exception 'Please give a reason.'; end if;
  if o.payment_status <> 'Paid' then raise exception 'Only a paid order can be refunded.'; end if;
  perform set_config('app.order_system', 'on', true);
  update orders set payment_status = 'Refunded', needs_attention = null where id = o.id;
  insert into order_events (farm_id, order_id, event, actor_id, note) values (o.farm_id, o.id, 'Refund noted', uid, left(btrim(p_reason), 300));
  if p_restock then
    for t in select inventory_item_id, -sum(quantity_change) as qty from inventory_transactions
             where reference_type = 'order' and reference_id = o.id and transaction_type = 'Sale' group by inventory_item_id having -sum(quantity_change) > 0 loop
      insert into inventory_transactions (farm_id, inventory_item_id, transaction_type, quantity_change, reference, reference_type, reference_id, created_by)
      values (o.farm_id, t.inventory_item_id, 'Adjustment', t.qty, 'Refund ' || o.order_number, 'order', o.id, auth.uid());
    end loop;
  end if;
  perform set_config('app.order_system', 'off', true);
end;
$$ language plpgsql security definer set search_path = public, pg_temp;

create or replace function cancel_my_order(p_order uuid)
returns void as $$
declare uid uuid := auth.uid(); o orders%rowtype;
begin
  select o2.* into o from orders o2 join customers c on c.id = o2.customer_id where o2.id = p_order and c.user_id = uid for update of o2;
  if uid is null or not found then raise exception 'That order doesn''t exist.'; end if;
  if o.status <> 'Pending' or o.payment_status <> 'Pending Payment' then raise exception 'Only an order that hasn''t been paid yet can be cancelled here.'; end if;
  perform set_config('app.order_system', 'on', true);
  update orders set status = 'Cancelled' where id = o.id;
  update inventory_reservations set status = 'Released' where order_id = o.id and status in ('Active', 'Expired');
  perform set_config('app.order_system', 'off', true);
end;
$$ language plpgsql security definer set search_path = public, pg_temp;

-- Release the hold if staff cancel an (unpaid) order by hand.
create or replace function release_on_cancel()
returns trigger as $$
begin
  if new.status = 'Cancelled' and old.status <> 'Cancelled' then
    update inventory_reservations set status = 'Released' where order_id = new.id and status in ('Active', 'Expired');
  end if;
  return new;
end;
$$ language plpgsql security definer set search_path = public, pg_temp;
revoke execute on function release_on_cancel() from public, anon, authenticated;
create trigger orders_release_reservations after update of status on orders
  for each row execute function release_on_cancel();

-- 12. What a customer sees of their own order (no raw provider data) -----------------------------------
create or replace function get_my_order(p_order uuid)
returns jsonb as $$
declare o orders%rowtype; uid uuid := auth.uid();
begin
  select o2.* into o from orders o2 join customers c on c.id = o2.customer_id where o2.id = p_order and c.user_id = uid;
  if uid is null or not found then return null; end if;
  return jsonb_build_object(
    'id', o.id, 'order_number', o.order_number, 'order_date', o.order_date, 'status', o.status, 'payment_status', o.payment_status,
    'delivery_method', o.delivery_method, 'address', o.address, 'delivery_fee', o.delivery_fee, 'subtotal', o.subtotal, 'total', o.total,
    'currency', o.currency, 'contact_name', o.contact_name, 'contact_phone', o.contact_phone, 'notes', o.notes, 'paid_at', o.paid_at,
    'items', coalesce((select jsonb_agg(jsonb_build_object('name', i.product_name_snapshot, 'unit', i.unit, 'quantity', i.quantity, 'unit_price', i.unit_price,
                                                         'line_total', round(i.quantity * i.unit_price, 2)) order by i.created_at) from order_items i where i.order_id = o.id), '[]'::jsonb),
    'events', coalesce((select jsonb_agg(jsonb_build_object('event', e.event, 'at', e.created_at) order by e.seq) from order_events e where e.order_id = o.id
                        and e.event <> 'Refund noted'), '[]'::jsonb),
    'payment', (select jsonb_build_object('reference', p.reference, 'channel', p.channel, 'paid_at', p.paid_at, 'provider', p.provider)
                from payments p where p.order_id = o.id and p.status = 'Successful' order by p.paid_at limit 1),
    'reservation_expires_at', (select max(expires_at) from inventory_reservations r where r.order_id = o.id and r.status = 'Active' and r.expires_at > now()));
end;
$$ language plpgsql stable security definer set search_path = public, pg_temp;

-- 13. Who may call what ---------------------------------------------------------------------------------
revoke execute on function place_order(jsonb, text, text, text, text, text), begin_payment(uuid), record_manual_payment(uuid, text, text),
  record_refund(uuid, text, boolean), cancel_my_order(uuid), get_my_order(uuid), expire_stale_orders() from public, anon;
grant execute on function place_order(jsonb, text, text, text, text, text), begin_payment(uuid), record_manual_payment(uuid, text, text),
  record_refund(uuid, text, boolean), cancel_my_order(uuid), get_my_order(uuid), expire_stale_orders() to authenticated;
revoke execute on function order_records_immutable() from public, anon, authenticated;
