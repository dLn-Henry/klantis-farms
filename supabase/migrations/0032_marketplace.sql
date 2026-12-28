-- 0032: pay on delivery, vouchers and flash sales, product variants, verified reviews,
-- returns, and a customer message outbox (email / SMS).
do $$ begin
  if to_regprocedure('get_delivery_options(jsonb,text,text)') is null then raise exception 'Run migration 0031 first.'; end if;
end $$;

insert into permissions (key, module, action, description) values
  ('vouchers.manage',  'vouchers', 'manage',   'Create and switch off voucher codes'),
  ('reviews.moderate', 'reviews',  'moderate', 'Hide or answer customer reviews')
on conflict (key) do nothing;
insert into role_permissions (role_id, permission_key)
select r.id, k from roles r cross join unnest(array['vouchers.manage','reviews.moderate']) k
where r.name in ('Farm Owner','Farm Manager') on conflict do nothing;

alter table delivery_settings add column cod_enabled boolean not null default false;
alter table delivery_settings add column cod_max numeric(10,2) check (cod_max > 0);
alter table delivery_settings add column return_days int not null default 7 check (return_days between 0 and 90);

create table vouchers (
  id uuid primary key default gen_random_uuid(),
  farm_id uuid not null references farms(id) on delete cascade,
  code text not null check (code ~ '^[A-Z0-9]{3,20}$'),
  kind text not null check (kind in ('percent','fixed','free_delivery')),
  value numeric(10,2) not null default 0 check (value >= 0),
  min_subtotal numeric(10,2) not null default 0 check (min_subtotal >= 0),
  max_discount numeric(10,2) check (max_discount > 0),
  starts_at timestamptz not null default now(),
  ends_at timestamptz,
  usage_limit int check (usage_limit > 0),
  per_customer_limit int not null default 1 check (per_customer_limit > 0),
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  unique (farm_id, code),
  check (kind = 'free_delivery' or value > 0),
  check (kind <> 'percent' or value <= 90),
  check (ends_at is null or ends_at > starts_at)
);
alter table vouchers enable row level security;
create policy vouchers_manage on vouchers for all using (has_permission(farm_id,'vouchers.manage')) with check (has_permission(farm_id,'vouchers.manage'));
revoke all on vouchers from anon; grant select, insert, update, delete on vouchers to authenticated;

alter table orders add column payment_method text not null default 'Online' check (payment_method in ('Online','OnDelivery'));
alter table orders add column discount numeric(10,2) not null default 0 check (discount >= 0);
alter table orders add column voucher_id uuid references vouchers(id) on delete set null;
alter table orders add column voucher_code text;
alter table orders add column refunded_amount numeric(10,2) not null default 0 check (refunded_amount >= 0);

alter table products add column sale_price numeric(10,2) check (sale_price > 0);
alter table products add column sale_starts_at timestamptz;
alter table products add column sale_ends_at timestamptz;
alter table products add column variant_of uuid references products(id) on delete set null;
alter table products add column variant_label text check (char_length(variant_label) <= 40);
alter table products add constraint products_sale_window check (sale_price is null or (sale_ends_at is not null and sale_price < price));

create or replace function effective_price(p_id uuid) returns numeric as $$
  select case when sale_price is not null and sale_price < price and coalesce(sale_starts_at, now()) <= now() and sale_ends_at > now()
              then sale_price else price end from products where id = p_id
$$ language sql stable security definer set search_path = public, pg_temp;
revoke execute on function effective_price(uuid) from public, anon, authenticated;

create or replace function guard_variant() returns trigger as $$
begin
  if new.variant_of is not null then
    if new.variant_of = new.id or not exists (select 1 from products p where p.id = new.variant_of and p.farm_id = new.farm_id and p.variant_of is null)
       or exists (select 1 from products c where c.variant_of = new.id) then
      raise exception 'Choose a main product from your farm; variants can''t be nested.';
    end if;
    if btrim(coalesce(new.variant_label,'')) = '' then raise exception 'Name this option, for example "5 kg bag".'; end if;
  end if;
  return new;
end;
$$ language plpgsql security definer set search_path = public, pg_temp;
revoke execute on function guard_variant() from public, anon, authenticated;
create trigger products_variant_guard before insert or update of variant_of, variant_label on products for each row execute function guard_variant();

create or replace function get_public_variants() returns table (product_id uuid, parent_id uuid, label text) as $$
  select p.id, p.variant_of, p.variant_label from products p join products m on m.id = p.variant_of and m.status = 'Active'
  where p.status = 'Active'
$$ language sql stable security definer set search_path = public, pg_temp;
create or replace function get_public_deals() returns table (product_id uuid, regular_price numeric, ends_at timestamptz) as $$
  select p.id, p.price, p.sale_ends_at from products p
  where p.status = 'Active' and not p.price_on_request and effective_price(p.id) < p.price
$$ language sql stable security definer set search_path = public, pg_temp;
create or replace function get_checkout_rules() returns jsonb as $$
  select jsonb_build_object('cod_enabled', coalesce(s.cod_enabled,false), 'cod_max', s.cod_max, 'return_days', coalesce(s.return_days,7))
  from (select id from farms where status='active' order by created_at, id limit 1) f left join delivery_settings s on s.farm_id = f.id
$$ language sql stable security definer set search_path = public, pg_temp;
grant execute on function get_public_variants(), get_public_deals(), get_checkout_rules() to anon, authenticated;

-- Totals: subtotal + delivery - discount.
create or replace function recalc_order_totals() returns trigger as $$
declare oid uuid := coalesce(new.order_id, old.order_id); prev text := coalesce(current_setting('app.order_system', true), 'off'); s numeric;
begin
  perform set_config('app.order_system', 'on', true);
  select coalesce(sum(round(quantity * unit_price, 2)), 0) into s from order_items where order_id = oid;
  update orders set subtotal = s, total = greatest(s + delivery_fee - discount, 0) where id = oid;
  perform set_config('app.order_system', prev, true);
  return null;
end;
$$ language plpgsql security definer set search_path = public, pg_temp;

-- Stock helpers. restock_order() returns only what is still out, so it can't double-count.
create or replace function take_order_stock(p_order uuid) returns void as $$
declare o orders%rowtype; n record;
begin
  select * into o from orders where id = p_order;
  perform reserve_order_stock(p_order);      -- raises if there isn't enough
  for n in select * from order_stock_needs(p_order) loop
    insert into inventory_transactions (farm_id, inventory_item_id, transaction_type, quantity_change, reference, reference_type, reference_id, created_by)
    values (o.farm_id, n.inventory_item_id, 'Sale', -n.needed, o.order_number, 'order', o.id, auth.uid());
  end loop;
  update inventory_reservations set status = 'Converted' where order_id = p_order and status = 'Active';
end;
$$ language plpgsql security definer set search_path = public, pg_temp;

create or replace function restock_order(p_order uuid, p_why text) returns void as $$
declare o orders%rowtype; t record;
begin
  select * into o from orders where id = p_order;
  for t in select inventory_item_id, -sum(quantity_change) as qty from inventory_transactions
           where reference_type = 'order' and reference_id = p_order group by inventory_item_id having -sum(quantity_change) > 0 loop
    insert into inventory_transactions (farm_id, inventory_item_id, transaction_type, quantity_change, reference, reference_type, reference_id, created_by)
    values (o.farm_id, t.inventory_item_id, 'Adjustment', t.qty, p_why || ' ' || o.order_number, 'order', p_order, auth.uid());
  end loop;
end;
$$ language plpgsql security definer set search_path = public, pg_temp;
revoke execute on function take_order_stock(uuid), restock_order(uuid, text) from public, anon, authenticated;

create or replace function release_on_cancel() returns trigger as $$
declare prev text := coalesce(current_setting('app.order_system', true), 'off');
begin
  if new.status = 'Cancelled' and old.status <> 'Cancelled' then
    update inventory_reservations set status = 'Released' where order_id = new.id and status in ('Active','Expired');
    if new.payment_method = 'OnDelivery' and new.payment_status = 'Pending Payment' then
      perform set_config('app.order_system', 'on', true);
      perform restock_order(new.id, 'Cancelled');
      perform set_config('app.order_system', prev, true);
    end if;
  end if;
  return new;
end;
$$ language plpgsql security definer set search_path = public, pg_temp;

create or replace function guard_order() returns trigger as $$
declare ok boolean;
begin
  if auth.uid() is null or coalesce(current_setting('app.order_system', true), 'off') = 'on' then return new; end if;
  if tg_op = 'INSERT' then
    new.payment_status := 'Pending Payment'; new.status := 'Pending'; new.payment_method := 'Online';
    new.paid_at := null; new.needs_attention := null; new.discount := 0; new.voucher_id := null; new.refunded_amount := 0;
    new.subtotal := 0; new.total := new.delivery_fee;
    return new;
  end if;
  if (new.farm_id, new.order_number, new.customer_id, new.subtotal, new.total, new.currency, new.paid_at, new.needs_attention, new.contact_name,
      new.contact_phone, new.order_date, new.payment_method, new.discount, new.voucher_id, new.voucher_code, new.refunded_amount, new.pickup_code)
     is distinct from
     (old.farm_id, old.order_number, old.customer_id, old.subtotal, old.total, old.currency, old.paid_at, old.needs_attention, old.contact_name,
      old.contact_phone, old.order_date, old.payment_method, old.discount, old.voucher_id, old.voucher_code, old.refunded_amount, old.pickup_code) then
    raise exception 'That part of an order can''t be edited.';
  end if;
  if new.payment_status is distinct from old.payment_status then
    raise exception 'Payment status is set by payments, a recorded payment or a recorded refund, never by hand.';
  end if;
  if new.delivery_fee is distinct from old.delivery_fee then
    if old.payment_status <> 'Pending Payment' or old.status <> 'Pending' then raise exception 'The delivery fee can''t change once an order is paid.'; end if;
    new.total := greatest(old.subtotal + new.delivery_fee - old.discount, 0);
  end if;
  if (new.delivery_method, new.address) is distinct from (old.delivery_method, old.address) and old.status not in ('Pending','Confirmed') then
    raise exception 'How an order is delivered can''t change once it is being prepared.';
  end if;
  if new.status is distinct from old.status then
    ok := case old.status
      when 'Pending' then new.status in ('Confirmed','Cancelled') when 'Confirmed' then new.status in ('Processing','Cancelled')
      when 'Processing' then new.status in ('Ready','Cancelled') when 'Ready' then new.status in ('Delivered','Cancelled') else false end;
    if not ok then raise exception 'An order can''t go from % to %.', old.status, new.status; end if;
    if new.status <> 'Cancelled' and old.payment_status <> 'Paid' then
      if old.payment_method <> 'OnDelivery' then raise exception 'This order hasn''t been paid yet, so it can''t move forward.'; end if;
      if new.status = 'Delivered' then raise exception 'Record the money collected to mark this order delivered.'; end if;
    end if;
    if new.status = 'Cancelled' and old.payment_status = 'Paid' then raise exception 'Record a refund before cancelling a paid order.'; end if;
  end if;
  return new;
end;
$$ language plpgsql security definer set search_path = public, pg_temp;

-- Pay on delivery: chosen right after placing the order. Stock leaves the shelf now.
create or replace function choose_pay_on_delivery(p_order uuid) returns void as $$
declare uid uuid := auth.uid(); o orders%rowtype; r delivery_settings%rowtype;
begin
  select o2.* into o from orders o2 join customers c on c.id = o2.customer_id where o2.id = p_order and c.user_id = uid for update of o2;
  if uid is null or not found then raise exception 'That order doesn''t exist.'; end if;
  if o.status <> 'Pending' or o.payment_status <> 'Pending Payment' then raise exception 'This order can''t be changed any more.'; end if;
  if exists (select 1 from payments where order_id = o.id) then raise exception 'An online payment was already started for this order.'; end if;
  select * into r from delivery_settings where farm_id = o.farm_id;
  if not coalesce(r.cod_enabled, false) then raise exception 'Pay on delivery isn''t available.'; end if;
  if r.cod_max is not null and o.total > r.cod_max then raise exception 'Pay on delivery is only for orders up to GHS %.', r.cod_max; end if;
  if (select count(*) from orders x where x.customer_id = o.customer_id and x.payment_method = 'OnDelivery'
        and x.payment_status = 'Pending Payment' and x.status <> 'Cancelled') >= 3 then
    raise exception 'You already have 3 unpaid pay-on-delivery orders. Please pay online for this one.';
  end if;
  perform set_config('app.order_system', 'on', true);
  perform take_order_stock(o.id);
  update orders set payment_method = 'OnDelivery', status = 'Confirmed' where id = o.id;
  perform set_config('app.order_system', 'off', true);
  perform notify_permission_holders(o.farm_id, 'orders.edit', null, 'order_paid', 'info',
    'New pay-on-delivery order ' || o.order_number, 'Collect GHS ' || to_char(o.total, 'FM999,999,990.00'), 'order', o.id, '/dashboard/orders/' || o.id, null, 'order_cod:' || o.id);
end;
$$ language plpgsql security definer set search_path = public, pg_temp;

create or replace function record_cod_collection(p_order uuid, p_method text, p_note text) returns void as $$
declare o orders%rowtype; uid uuid := auth.uid();
begin
  select * into o from orders where id = p_order for update;
  if uid is null or not found or not has_permission(o.farm_id, 'orders.record_payment') then raise exception 'You don''t have permission to record a payment.'; end if;
  if o.payment_method <> 'OnDelivery' or o.payment_status <> 'Pending Payment' or o.status <> 'Ready' then
    raise exception 'Only a pay-on-delivery order that is Ready can be collected.';
  end if;
  if p_method not in ('Cash','Mobile Money') then raise exception 'Choose how it was paid.'; end if;
  insert into payments (farm_id, order_id, reference, provider, amount_minor, currency, status, channel, paid_at, note, recorded_by)
  values (o.farm_id, o.id, 'COD-' || upper(substr(md5(gen_random_uuid()::text), 1, 12)), 'manual', round(o.total*100)::bigint, o.currency,
          'Successful', lower(p_method), now(), left(btrim(coalesce(p_note,'')), 300), uid);
  perform set_config('app.order_system', 'on', true);
  update orders set payment_status = 'Paid', paid_at = now(), status = 'Delivered' where id = o.id;
  perform set_config('app.order_system', 'off', true);
end;
$$ language plpgsql security definer set search_path = public, pg_temp;

create or replace function cancel_my_order(p_order uuid) returns void as $$
declare uid uuid := auth.uid(); o orders%rowtype;
begin
  select o2.* into o from orders o2 join customers c on c.id = o2.customer_id where o2.id = p_order and c.user_id = uid for update of o2;
  if uid is null or not found then raise exception 'That order doesn''t exist.'; end if;
  if o.payment_status <> 'Pending Payment' or not (o.status = 'Pending' or (o.payment_method = 'OnDelivery' and o.status = 'Confirmed')) then
    raise exception 'This order is already being prepared or paid, so it can''t be cancelled here.';
  end if;
  perform set_config('app.order_system', 'on', true);
  update orders set status = 'Cancelled' where id = o.id;
  perform set_config('app.order_system', 'off', true);
end;
$$ language plpgsql security definer set search_path = public, pg_temp;

create or replace function record_refund(p_order uuid, p_reason text, p_restock boolean) returns void as $$
declare o orders%rowtype; uid uuid := auth.uid();
begin
  select * into o from orders where id = p_order for update;
  if uid is null or not found or not has_permission(o.farm_id, 'orders.refund') then raise exception 'You don''t have permission to record a refund.'; end if;
  if char_length(btrim(coalesce(p_reason,''))) < 3 then raise exception 'Please give a reason.'; end if;
  if o.payment_status <> 'Paid' then raise exception 'Only a paid order can be refunded.'; end if;
  perform set_config('app.order_system', 'on', true);
  update orders set payment_status = 'Refunded', refunded_amount = total, needs_attention = null where id = o.id;
  insert into order_events (farm_id, order_id, event, actor_id, note) values (o.farm_id, o.id, 'Refund noted', uid, left(btrim(p_reason), 300));
  if p_restock then perform restock_order(o.id, 'Refund'); end if;
  perform set_config('app.order_system', 'off', true);
end;
$$ language plpgsql security definer set search_path = public, pg_temp;

-- Vouchers. Applied once, right after placing, before any payment is started.
create or replace function voucher_discount(p_farm uuid, p_code text, p_customer uuid, p_subtotal numeric, p_fee numeric)
returns table (voucher_id uuid, discount numeric) as $$
declare v vouchers%rowtype; d numeric;
begin
  select * into v from vouchers where farm_id = p_farm and code = upper(btrim(coalesce(p_code,''))) for update;
  if not found or not v.is_active or v.starts_at > now() or (v.ends_at is not null and v.ends_at <= now()) then
    raise exception 'That voucher code isn''t valid.';
  end if;
  if p_subtotal < v.min_subtotal then raise exception 'This voucher needs an order of at least GHS %.', v.min_subtotal; end if;
  if v.usage_limit is not null and (select count(*) from orders o where o.voucher_id = v.id and o.status <> 'Cancelled') >= v.usage_limit then
    raise exception 'That voucher has been used up.';
  end if;
  if p_customer is not null and (select count(*) from orders o where o.voucher_id = v.id and o.customer_id = p_customer and o.status <> 'Cancelled') >= v.per_customer_limit then
    raise exception 'You have already used that voucher.';
  end if;
  d := case v.kind when 'percent' then round(p_subtotal * v.value / 100, 2) when 'fixed' then least(v.value, p_subtotal) else p_fee end;
  if v.max_discount is not null then d := least(d, v.max_discount); end if;
  d := least(d, greatest(p_subtotal + p_fee - 1, 0));         -- at least GHS 1 is always payable
  if d <= 0 then raise exception 'That voucher doesn''t reduce this order.'; end if;
  return query select v.id, d;
end;
$$ language plpgsql security definer set search_path = public, pg_temp;
revoke execute on function voucher_discount(uuid,text,uuid,numeric,numeric) from public, anon, authenticated;

create or replace function quote_voucher(p_code text, p_subtotal numeric, p_fee numeric) returns numeric as $$
declare farm uuid;
begin
  if auth.uid() is null then raise exception 'Please sign in to use a voucher.'; end if;
  select id into farm from farms where status = 'active' order by created_at, id limit 1;
  return (select d.discount from voucher_discount(farm, p_code,
            (select id from customers where farm_id = farm and user_id = auth.uid() limit 1), p_subtotal, p_fee) d);
end;
$$ language plpgsql security definer set search_path = public, pg_temp;

create or replace function apply_voucher(p_order uuid, p_code text) returns void as $$
declare uid uuid := auth.uid(); o orders%rowtype; d record;
begin
  select o2.* into o from orders o2 join customers c on c.id = o2.customer_id where o2.id = p_order and c.user_id = uid for update of o2;
  if uid is null or not found then raise exception 'That order doesn''t exist.'; end if;
  if o.status <> 'Pending' or o.payment_status <> 'Pending Payment' or o.voucher_id is not null or exists (select 1 from payments where order_id = o.id) then
    raise exception 'A voucher can''t be added to this order any more.';
  end if;
  select * into d from voucher_discount(o.farm_id, p_code, o.customer_id, o.subtotal, o.delivery_fee);
  perform set_config('app.order_system', 'on', true);
  update orders set voucher_id = d.voucher_id, voucher_code = upper(btrim(p_code)), discount = d.discount,
         total = greatest(subtotal + delivery_fee - d.discount, 0) where id = o.id;
  perform set_config('app.order_system', 'off', true);
end;
$$ language plpgsql security definer set search_path = public, pg_temp;

-- Reviews: only from someone who received the product.
create table product_reviews (
  id uuid primary key default gen_random_uuid(),
  farm_id uuid not null references farms(id) on delete cascade,
  product_id uuid not null references products(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  reviewer_name text not null,
  rating int not null check (rating between 1 and 5),
  title text not null default '' check (char_length(title) <= 80),
  body text not null default '' check (char_length(body) <= 1000),
  hidden boolean not null default false,
  farm_reply text check (char_length(farm_reply) <= 500),
  created_at timestamptz not null default now(),
  unique (product_id, user_id)
);
alter table product_reviews enable row level security;
create policy product_reviews_read on product_reviews for select using (user_id = auth.uid() or has_permission(farm_id, 'reviews.moderate'));
revoke all on product_reviews from anon, authenticated; grant select on product_reviews to authenticated;

create or replace function can_review(p_product uuid) returns boolean as $$
  select auth.uid() is not null and exists (
    select 1 from order_items i join orders o on o.id = i.order_id join customers c on c.id = o.customer_id
    where c.user_id = auth.uid() and i.product_id = p_product and o.status = 'Delivered')
$$ language sql stable security definer set search_path = public, pg_temp;

create or replace function submit_review(p_product uuid, p_rating int, p_title text, p_body text) returns void as $$
declare v_name text; farm uuid;
begin
  if not can_review(p_product) then raise exception 'You can review a product once it has been delivered to you.'; end if;
  if p_rating is null or p_rating not between 1 and 5 then raise exception 'Choose 1 to 5 stars.'; end if;
  select farm_id into farm from products where id = p_product;
  select split_part(btrim(name), ' ', 1) into v_name from customers where farm_id = farm and user_id = auth.uid() limit 1;
  insert into product_reviews (farm_id, product_id, user_id, reviewer_name, rating, title, body)
  values (farm, p_product, auth.uid(), coalesce(nullif(v_name,''), 'Customer'), p_rating, btrim(coalesce(p_title,'')), btrim(coalesce(p_body,'')))
  on conflict (product_id, user_id) do update set rating = excluded.rating, title = excluded.title, body = excluded.body, created_at = now();
end;
$$ language plpgsql security definer set search_path = public, pg_temp;

create or replace function moderate_review(p_id uuid, p_hidden boolean, p_reply text) returns void as $$
declare r product_reviews%rowtype;
begin
  select * into r from product_reviews where id = p_id;
  if not found or auth.uid() is null or not has_permission(r.farm_id, 'reviews.moderate') then raise exception 'You don''t have permission to moderate reviews.'; end if;
  update product_reviews set hidden = p_hidden, farm_reply = nullif(btrim(coalesce(p_reply,'')), '') where id = p_id;
end;
$$ language plpgsql security definer set search_path = public, pg_temp;

create or replace function get_product_reviews(p_product uuid)
returns table (reviewer_name text, rating int, title text, body text, farm_reply text, created_at timestamptz) as $$
  select r.reviewer_name, r.rating, r.title, r.body, r.farm_reply, r.created_at from product_reviews r
  join products p on p.id = r.product_id and p.status = 'Active'
  where r.product_id = p_product and not r.hidden order by r.created_at desc limit 50
$$ language sql stable security definer set search_path = public, pg_temp;
create or replace function get_rating_summaries() returns table (product_id uuid, average numeric, reviews int) as $$
  select r.product_id, round(avg(r.rating), 1), count(*)::int from product_reviews r where not r.hidden group by r.product_id
$$ language sql stable security definer set search_path = public, pg_temp;
grant execute on function get_product_reviews(uuid), get_rating_summaries() to anon, authenticated;

-- Returns.
create table return_requests (
  id uuid primary key default gen_random_uuid(),
  farm_id uuid not null references farms(id) on delete cascade,
  order_id uuid not null references orders(id) on delete cascade,
  reason text not null check (reason in ('Damaged','Spoiled or not fresh','Wrong item','Missing items','Other')),
  details text not null check (char_length(details) between 5 and 800),
  items jsonb not null,
  amount numeric(10,2) not null,
  status text not null default 'Requested' check (status in ('Requested','Approved','Rejected','Refunded')),
  staff_note text,
  created_at timestamptz not null default now(),
  decided_at timestamptz
);
create unique index return_requests_one_open on return_requests (order_id) where status in ('Requested','Approved');
alter table return_requests enable row level security;
create policy return_requests_read on return_requests for select using (
  has_permission(farm_id, 'orders.view') or exists (select 1 from orders o join customers c on c.id = o.customer_id where o.id = order_id and c.user_id = auth.uid()));
revoke all on return_requests from anon, authenticated; grant select on return_requests to authenticated;

create or replace function request_return(p_order uuid, p_reason text, p_details text, p_items jsonb) returns void as $$
declare uid uuid := auth.uid(); o orders%rowtype; days int; delivered timestamptz; value numeric := 0; e jsonb; i order_items%rowtype; q numeric; seen uuid[] := '{}';
begin
  select o2.* into o from orders o2 join customers c on c.id = o2.customer_id where o2.id = p_order and c.user_id = uid for update of o2;
  if uid is null or not found then raise exception 'That order doesn''t exist.'; end if;
  if o.status <> 'Delivered' or o.payment_status <> 'Paid' then raise exception 'Only a delivered order can be returned.'; end if;
  select coalesce((select return_days from delivery_settings where farm_id = o.farm_id), 7) into days;
  select max(created_at) into delivered from order_events where order_id = o.id and event = 'Delivered';
  if days = 0 or delivered is null or delivered < now() - make_interval(days => days) then raise exception 'The return period for this order has ended.'; end if;
  if exists (select 1 from return_requests where order_id = o.id and status <> 'Rejected') then raise exception 'There is already a return for this order.'; end if;
  if p_items is null or jsonb_typeof(p_items) <> 'array' or jsonb_array_length(p_items) not between 1 and 20 then raise exception 'Choose what you are returning.'; end if;
  for e in select * from jsonb_array_elements(p_items) loop
    select * into i from order_items where id = (e->>'order_item_id')::uuid and order_id = o.id;
    q := (e->>'quantity')::numeric;
    if not found or i.id = any(seen) or q is null or q <= 0 or q > i.quantity then raise exception 'Check the items and quantities you are returning.'; end if;
    seen := seen || i.id;
    value := value + round(q * i.unit_price, 2);
  end loop;
  -- a discount given on the order is taken off in proportion
  if o.subtotal > 0 then value := round(value * least((o.total - o.delivery_fee) / o.subtotal, 1), 2); end if;
  insert into return_requests (farm_id, order_id, reason, details, items, amount)
  values (o.farm_id, o.id, p_reason, btrim(p_details), p_items, greatest(value, 0));
  perform notify_permission_holders(o.farm_id, 'orders.refund', null, 'order_attention', 'warning',
    'Return requested on ' || o.order_number, p_reason, 'order', o.id, '/dashboard/orders/' || o.id, null, 'return:' || o.id || ':' || extract(epoch from now()));
end;
$$ language plpgsql security definer set search_path = public, pg_temp;

create or replace function decide_return(p_id uuid, p_action text, p_note text, p_restock boolean) returns void as $$
declare r return_requests%rowtype; o orders%rowtype; uid uuid := auth.uid(); t record; e jsonb; back numeric;
begin
  select * into r from return_requests where id = p_id for update;
  if uid is null or not found or not has_permission(r.farm_id, 'orders.refund') then raise exception 'You don''t have permission to decide returns.'; end if;
  select * into o from orders where id = r.order_id for update;
  if p_action = 'approve' and r.status = 'Requested' then
    update return_requests set status = 'Approved', staff_note = nullif(btrim(coalesce(p_note,'')),''), decided_at = now() where id = r.id;
  elsif p_action = 'reject' and r.status in ('Requested','Approved') then
    if char_length(btrim(coalesce(p_note,''))) < 3 then raise exception 'Tell the customer why.'; end if;
    update return_requests set status = 'Rejected', staff_note = btrim(p_note), decided_at = now() where id = r.id;
  elsif p_action = 'refund' and r.status = 'Approved' then
    if o.payment_status <> 'Paid' then raise exception 'This order is no longer marked paid.'; end if;
    back := least(r.amount, o.total - o.refunded_amount);
    perform set_config('app.order_system', 'on', true);
    if p_restock then
      for e in select * from jsonb_array_elements(r.items) loop
        for t in select s.inventory_item_id, s.units_per_product * (e->>'quantity')::numeric as qty
                 from order_items i join product_inventory_sources s on s.product_id = i.product_id where i.id = (e->>'order_item_id')::uuid loop
          insert into inventory_transactions (farm_id, inventory_item_id, transaction_type, quantity_change, reference, reference_type, reference_id, created_by)
          values (r.farm_id, t.inventory_item_id, 'Adjustment', t.qty, 'Return ' || o.order_number, 'order', o.id, uid);
        end loop;
      end loop;
    end if;
    update orders set refunded_amount = refunded_amount + back,
      payment_status = case when refunded_amount + back >= total then 'Refunded' else payment_status end where id = o.id;
    update return_requests set status = 'Refunded', amount = back, staff_note = coalesce(nullif(btrim(coalesce(p_note,'')),''), staff_note), decided_at = now() where id = r.id;
    insert into order_events (farm_id, order_id, event, actor_id, note) values (o.farm_id, o.id, 'Return refunded', uid, 'GHS ' || back);
    perform set_config('app.order_system', 'off', true);
  else
    raise exception 'That step isn''t possible for this return.';
  end if;
end;
$$ language plpgsql security definer set search_path = public, pg_temp;

-- Customer messages: written by the database, sent by the server.
create table customer_messages (
  id uuid primary key default gen_random_uuid(),
  farm_id uuid not null references farms(id) on delete cascade,
  order_id uuid references orders(id) on delete cascade,
  channel text not null check (channel in ('email','sms')),
  recipient text not null,
  subject text not null default '',
  body text not null,
  status text not null default 'Pending' check (status in ('Pending','Sending','Sent','Failed')),
  attempts int not null default 0,
  error text,
  created_at timestamptz not null default now(),
  claimed_at timestamptz,
  sent_at timestamptz
);
create index customer_messages_queue on customer_messages (created_at) where status in ('Pending','Sending');
alter table customer_messages enable row level security;
create policy customer_messages_staff on customer_messages for select using (has_permission(farm_id, 'orders.view'));
revoke all on customer_messages from anon, authenticated; grant select on customer_messages to authenticated;

create or replace function queue_message(p_order uuid, p_subject text, p_text text, p_sms boolean) returns void as $$
declare o record;
begin
  select o2.farm_id, o2.contact_phone, u.email, f.name as farm into o from orders o2
    join customers c on c.id = o2.customer_id join auth.users u on u.id = c.user_id join farms f on f.id = o2.farm_id where o2.id = p_order;
  if not found then return; end if;
  if coalesce(o.email,'') <> '' then
    insert into customer_messages (farm_id, order_id, channel, recipient, subject, body) values (o.farm_id, p_order, 'email', o.email, p_subject, p_text || E'\n\n' || o.farm);
  end if;
  if p_sms and coalesce(o.contact_phone,'') <> '' then
    insert into customer_messages (farm_id, order_id, channel, recipient, body) values (o.farm_id, p_order, 'sms', o.contact_phone, left(o.farm || ': ' || p_text, 300));
  end if;
end;
$$ language plpgsql security definer set search_path = public, pg_temp;

create or replace function message_on_order() returns trigger as $$
declare n text := new.order_number;
begin
  if new.status is distinct from old.status then
    if new.status = 'Confirmed' then
      perform queue_message(new.id, 'Order ' || n || ' confirmed', 'Your order ' || n || ' is confirmed. Total GHS ' || to_char(new.total,'FM999999990.00')
        || case when new.payment_method = 'OnDelivery' then ', payable on delivery.' else ', paid.' end, true);
    elsif new.status = 'Ready' then
      perform queue_message(new.id, 'Order ' || n || case when new.delivery_method = 'Pickup' then ' is ready to collect' else ' is on its way' end,
        case when new.delivery_method = 'Pickup'
          then 'Order ' || n || ' is ready at ' || coalesce(new.delivery_details->>'name','the pickup station') || '. Collection code ' || coalesce(new.pickup_code,'-') || '.'
          else 'Order ' || n || ' is out for delivery. Please keep your phone on.' end, true);
    elsif new.status = 'Delivered' then
      perform queue_message(new.id, 'Order ' || n || ' delivered', 'Order ' || n || ' is complete. You can rate the products from your account.', false);
    elsif new.status = 'Cancelled' then
      perform queue_message(new.id, 'Order ' || n || ' cancelled', 'Order ' || n || ' was cancelled.', false);
    end if;
  end if;
  if new.payment_status = 'Refunded' and old.payment_status <> 'Refunded' then
    perform queue_message(new.id, 'Refund for order ' || n, 'A refund has been recorded for order ' || n || '.', true);
  end if;
  return new;
end;
$$ language plpgsql security definer set search_path = public, pg_temp;
create trigger orders_messages after update on orders for each row execute function message_on_order();

create or replace function message_on_return() returns trigger as $$
begin
  if new.status is distinct from old.status then
    perform queue_message(new.order_id, 'Your return: ' || lower(new.status), 'Your return was ' || lower(new.status) || '.' || coalesce(' ' || new.staff_note, ''), new.status <> 'Refunded');
  end if;
  return new;
end;
$$ language plpgsql security definer set search_path = public, pg_temp;
create trigger return_messages after update on return_requests for each row execute function message_on_return();

create or replace function claim_messages(p_channels text[], p_limit int) returns setof customer_messages as $$
  update customer_messages m set status = 'Sending', attempts = attempts + 1, claimed_at = now()
  where m.id in (select id from customer_messages where channel = any(p_channels) and attempts < 3 and created_at > now() - interval '3 days'
                   and (status = 'Pending' or (status = 'Sending' and claimed_at < now() - interval '10 minutes'))
                 order by created_at limit least(p_limit, 50) for update skip locked)
  returning m.*
$$ language sql security definer set search_path = public, pg_temp;
create or replace function finish_message(p_id uuid, p_ok boolean, p_error text) returns void as $$
  update customer_messages set status = case when p_ok then 'Sent' when attempts >= 3 then 'Failed' else 'Pending' end,
    sent_at = case when p_ok then now() end, error = left(p_error, 300) where id = p_id
$$ language sql security definer set search_path = public, pg_temp;

revoke execute on function queue_message(uuid,text,text,boolean), message_on_order(), message_on_return(), claim_messages(text[],int), finish_message(uuid,boolean,text) from public, anon, authenticated;
grant execute on function claim_messages(text[],int), finish_message(uuid,boolean,text) to service_role;
revoke execute on function choose_pay_on_delivery(uuid), record_cod_collection(uuid,text,text), quote_voucher(text,numeric,numeric), apply_voucher(uuid,text),
  can_review(uuid), submit_review(uuid,int,text,text), moderate_review(uuid,boolean,text), request_return(uuid,text,text,jsonb), decide_return(uuid,text,text,boolean) from public, anon;
grant execute on function choose_pay_on_delivery(uuid), record_cod_collection(uuid,text,text), quote_voucher(text,numeric,numeric), apply_voucher(uuid,text),
  can_review(uuid), submit_review(uuid,int,text,text), moderate_review(uuid,boolean,text), request_return(uuid,text,text,jsonb), decide_return(uuid,text,text,boolean) to authenticated;

-- What the customer's order page needs beyond get_my_order / get_my_delivery.
create or replace function get_my_order_extras(p_order uuid) returns jsonb as $$
  select jsonb_build_object('payment_method', o.payment_method, 'discount', o.discount, 'voucher_code', o.voucher_code, 'refunded_amount', o.refunded_amount,
    'pickup_code', case when o.status <> 'Cancelled' and (o.payment_status = 'Paid' or o.payment_method = 'OnDelivery') then o.pickup_code end,
    'items', (select coalesce(jsonb_agg(jsonb_build_object('id', i.id, 'product_id', i.product_id, 'name', i.product_name_snapshot, 'quantity', i.quantity) order by i.created_at), '[]'::jsonb) from order_items i where i.order_id = o.id),
    'return', (select jsonb_build_object('status', r.status, 'amount', r.amount, 'note', r.staff_note) from return_requests r where r.order_id = o.id order by r.created_at desc limit 1),
    'return_until', (select max(e.created_at) + make_interval(days => coalesce((select return_days from delivery_settings s where s.farm_id = o.farm_id), 7))
                     from order_events e where e.order_id = o.id and e.event = 'Delivered'))
  from orders o join customers c on c.id = o.customer_id where o.id = p_order and c.user_id = auth.uid() and auth.uid() is not null
$$ language sql stable security definer set search_path = public, pg_temp;
revoke execute on function get_my_order_extras(uuid) from public, anon;
grant execute on function get_my_order_extras(uuid) to authenticated;

-- Flash sales: the same three functions, now pricing through effective_price().
create or replace function cart_summary(p_items jsonb) returns table (farm_id uuid, size_rank int, subtotal numeric) as $$
  select p.farm_id,
         max(array_position(array['Small','Medium','Large','Bulky'], p.delivery_size)),
         sum(round(c.quantity * effective_price(p.id), 2))
  from (select (e ->> 'product_id')::uuid as product_id, round(sum((e ->> 'quantity')::numeric), 2) as quantity
        from jsonb_array_elements(p_items) e group by 1) c
  join products p on p.id = c.product_id and p.status = 'Active' and not p.price_on_request
  join farms f on f.id = p.farm_id and f.status = 'active'
  group by p.farm_id
$$ language sql stable security definer set search_path = public, pg_temp;

create or replace function place_order(p_items jsonb, p_address uuid, p_option text, p_station uuid, p_notes text)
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
  select oid, p.id, p.name, p.unit, x.quantity, effective_price(p.id) from _cart x join products p on p.id = x.product_id;
  perform reserve_order_stock(oid);
  perform set_config('app.order_system', 'off', true);
  return (select jsonb_build_object('order_id', o.id, 'order_number', o.order_number, 'total', o.total) from orders o where o.id = oid);
end;
$$ language plpgsql security definer set search_path = public, pg_temp;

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
  select p.id, p.slug, p.name, p.description, effective_price(p.id), p.price_on_request, p.unit, p.badge, c.slug, c.name,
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
