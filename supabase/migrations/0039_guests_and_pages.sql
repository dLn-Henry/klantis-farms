-- 0039: buying without signing up, order tracking links, and editable website pages.
do $$ begin
  if to_regclass('app_errors') is null then raise exception 'Run migration 0038 first.'; end if;
end $$;

-- ---------- guests ----------
-- A guest is a Supabase "anonymous" user: the same ownership rules apply, but there is no
-- email on the account, so checkout asks for one and the order keeps it.
alter table customer_addresses add column email text not null default ''
  check (email = '' or (email ~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' and char_length(email) <= 160));
alter table orders add column contact_email text;
alter table orders add column track_token text not null default replace(gen_random_uuid()::text, '-', '');
create unique index orders_track_token on orders (track_token);
alter table delivery_settings add column cod_guests boolean not null default false;

update orders o set contact_email = c.email from customers c where c.id = o.customer_id and o.contact_email is null;

create or replace function order_contact_email() returns trigger as $$
begin
  if new.contact_email is null then select email into new.contact_email from customers where id = new.customer_id; end if;
  return new;
end;
$$ language plpgsql security definer set search_path = public, pg_temp;
create trigger orders_contact_email before insert on orders for each row execute function order_contact_email();

-- Limits tied to an account are useless when a new guest account is free, so count by phone too.
create or replace function limit_by_phone() returns trigger as $$
declare v vouchers%rowtype; r delivery_settings%rowtype; guest boolean;
begin
  if tg_op = 'INSERT' then
    if auth.uid() is not null and exists (select 1 from customers where id = new.customer_id and user_id = auth.uid()) then
      if (select count(*) from orders where contact_phone = new.contact_phone and created_at > now() - interval '1 hour') >= 10
         or (select count(*) from orders where contact_phone = new.contact_phone and status = 'Pending' and payment_status = 'Pending Payment') >= 5 then
        raise exception 'There are too many unpaid orders for this phone number. Pay or cancel one first.';
      end if;
    end if;
    return new;
  end if;
  if new.voucher_id is not null and old.voucher_id is distinct from new.voucher_id then
    select * into v from vouchers where id = new.voucher_id;
    if (select count(*) from orders where voucher_id = v.id and contact_phone = new.contact_phone and id <> new.id and status <> 'Cancelled') >= v.per_customer_limit then
      raise exception 'You have already used that voucher.';
    end if;
  end if;
  if new.payment_method = 'OnDelivery' and old.payment_method <> 'OnDelivery' then
    select * into r from delivery_settings where farm_id = new.farm_id;
    select coalesce(u.is_anonymous, false) into guest from auth.users u where u.id = auth.uid();
    if guest and not coalesce(r.cod_guests, false) then raise exception 'Pay on delivery needs an account. Please pay online.'; end if;
    if (select count(*) from orders where contact_phone = new.contact_phone and id <> new.id and payment_method = 'OnDelivery'
          and payment_status = 'Pending Payment' and status <> 'Cancelled') >= 3 then
      raise exception 'There are already 3 unpaid pay-on-delivery orders for this phone number.';
    end if;
  end if;
  return new;
end;
$$ language plpgsql security definer set search_path = public, pg_temp;
create trigger orders_phone_limits before insert or update of voucher_id, payment_method on orders for each row execute function limit_by_phone();

create or replace function queue_message(p_order uuid, p_subject text, p_text text, p_sms boolean) returns void as $$
declare o record;
begin
  select o2.farm_id, o2.contact_phone, o2.contact_email as email, o2.track_token, f.name as farm into o
    from orders o2 join farms f on f.id = o2.farm_id where o2.id = p_order;
  if not found then return; end if;
  if coalesce(o.email,'') <> '' then          -- {track:...} becomes a full link when the server sends it
    insert into customer_messages (farm_id, order_id, channel, recipient, subject, body)
    values (o.farm_id, p_order, 'email', o.email, p_subject, p_text || E'\n\nTrack your order: {track:' || o.track_token || E'}\n\n' || o.farm);
  end if;
  if p_sms and coalesce(o.contact_phone,'') <> '' then
    insert into customer_messages (farm_id, order_id, channel, recipient, body) values (o.farm_id, p_order, 'sms', o.contact_phone, left(o.farm || ': ' || p_text, 300));
  end if;
end;
$$ language plpgsql security definer set search_path = public, pg_temp;

-- Anyone holding the unguessable link from their email may follow that one order.
create or replace function track_order(p_token text) returns jsonb as $$
  select jsonb_build_object('order_number', o.order_number, 'status', o.status, 'payment_status', o.payment_status, 'payment_method', o.payment_method,
    'delivery_method', o.delivery_method, 'total', o.total, 'eta_from', o.eta_from, 'eta_to', o.eta_to, 'station', o.delivery_details,
    'pickup_code', case when o.status <> 'Cancelled' and (o.payment_status = 'Paid' or o.payment_method = 'OnDelivery') then o.pickup_code end,
    'items', (select jsonb_agg(jsonb_build_object('name', i.product_name_snapshot, 'quantity', i.quantity)) from order_items i where i.order_id = o.id))
  from orders o where o.track_token = p_token and char_length(p_token) = 32
$$ language sql stable security definer set search_path = public, pg_temp;
grant execute on function track_order(text) to anon, authenticated;

-- Order number + phone or email shows progress only: no address, items or collection code.
create or replace function track_lookup(p_number text, p_contact text, p_key text) returns jsonb as $$
declare r jsonb; c text := lower(regexp_replace(coalesce(p_contact,''), '[ \-()]', '', 'g'));
begin
  if hits_in('track', p_key, interval '1 hour') >= 10 then return jsonb_build_object('error', 'Too many tries. Please wait an hour.'); end if;
  perform add_hit('track', p_key);
  select jsonb_build_object('order_number', order_number, 'status', status, 'payment_status', payment_status, 'eta_from', eta_from, 'eta_to', eta_to) into r
    from orders where upper(order_number) = upper(btrim(p_number)) and c <> '' and (contact_phone = c or lower(contact_email) = c);
  return coalesce(r, jsonb_build_object('error', 'We couldn''t find an order with those details.'));
end;
$$ language plpgsql security definer set search_path = public, pg_temp;
revoke execute on function track_lookup(text,text,text), order_contact_email(), limit_by_phone() from public, anon, authenticated;
grant execute on function track_lookup(text,text,text) to service_role;

create or replace function get_checkout_rules() returns jsonb as $$
  select jsonb_build_object('cod_enabled', coalesce(s.cod_enabled,false), 'cod_max', s.cod_max, 'return_days', coalesce(s.return_days,7), 'cod_guests', coalesce(s.cod_guests,false))
  from (select id from farms where status='active' order by created_at, id limit 1) f left join delivery_settings s on s.farm_id = f.id
$$ language sql stable security definer set search_path = public, pg_temp;

-- ---------- editable pages ----------
insert into permissions (key, module, action, description) values
  ('pages.manage', 'pages', 'manage', 'Edit and publish website pages') on conflict (key) do nothing;
insert into role_permissions (role_id, permission_key)
select r.id, 'pages.manage' from roles r where r.name in ('Farm Owner','Farm Manager') on conflict do nothing;

create table site_pages (
  id uuid primary key default gen_random_uuid(),
  farm_id uuid not null references farms(id) on delete cascade,
  slug text not null check (slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$' and char_length(slug) <= 60),
  title text not null check (char_length(btrim(title)) between 2 and 100),
  body text not null default '' check (char_length(body) <= 40000),
  is_published boolean not null default false,
  show_in_footer boolean not null default true,
  updated_at timestamptz not null default now(),
  unique (farm_id, slug)
);
create table site_page_versions (
  id uuid primary key default gen_random_uuid(),
  page_id uuid not null references site_pages(id) on delete cascade,
  farm_id uuid not null references farms(id) on delete cascade,
  title text not null, body text not null,
  saved_by uuid, created_at timestamptz not null default now()
);
alter table site_pages enable row level security;
alter table site_page_versions enable row level security;
create policy site_pages_manage on site_pages for all using (has_permission(farm_id,'pages.manage')) with check (has_permission(farm_id,'pages.manage'));
create policy site_page_versions_read on site_page_versions for select using (has_permission(farm_id,'pages.manage'));
revoke all on site_pages, site_page_versions from anon, authenticated;
grant select, insert, update, delete on site_pages to authenticated;
grant select on site_page_versions to authenticated;

create or replace function guard_site_page() returns trigger as $$
begin
  -- [blanks] left from the starter wording must be filled in before anyone can read the page
  if new.is_published and new.body ~ '\[[^]\n]+\]([^(]|$)' then
    raise exception 'Fill in or remove the [bracketed] parts before publishing.';
  end if;
  if new.is_published and btrim(new.body) = '' then raise exception 'Write something before publishing.'; end if;
  new.updated_at := now();
  if tg_op = 'UPDATE' and (new.body, new.title) is distinct from (old.body, old.title) then
    insert into site_page_versions (page_id, farm_id, title, body, saved_by) values (old.id, old.farm_id, old.title, old.body, auth.uid());
  end if;
  return new;
end;
$$ language plpgsql security definer set search_path = public, pg_temp;
create trigger site_pages_guard before insert or update on site_pages for each row execute function guard_site_page();
revoke execute on function guard_site_page() from public, anon, authenticated;

create or replace function get_public_page(p_slug text) returns table (title text, body text, updated_at timestamptz) as $$
  select p.title, p.body, p.updated_at from site_pages p join farms f on f.id = p.farm_id and f.status = 'active'
  where p.slug = p_slug and p.is_published order by f.created_at, f.id limit 1
$$ language sql stable security definer set search_path = public, pg_temp;
create or replace function get_footer_pages() returns table (slug text, title text) as $$
  select p.slug, p.title from site_pages p where p.is_published and p.show_in_footer
    and p.farm_id = (select id from farms where status = 'active' order by created_at, id limit 1) order by p.title
$$ language sql stable security definer set search_path = public, pg_temp;
grant execute on function get_public_page(text), get_footer_pages() to anon, authenticated;

-- Starter drafts. Nothing is public until someone reads, completes and publishes it.
insert into site_pages (farm_id, slug, title, body)
select f.id, d.slug, d.title, d.body from farms f cross join (values
('privacy', 'Privacy Policy', $md$
[Legal business name] ("we") runs this website and shop. This policy says what personal information we collect and why.

## What we collect
- **Orders:** your name, phone numbers, email address, delivery address or chosen pickup station, what you bought and what you paid.
- **Accounts:** your email address and saved addresses. You can also order without creating an account.
- **Messages:** what you send through our contact form, and your email address if you join our newsletter.
- **Reviews:** your first name, rating and comments, which are shown publicly.

## How we use it
To take and deliver your order, send you updates about it, handle returns, answer you, prevent misuse, and keep the records the law requires.

## Payments
Online payments are processed by Paystack. We do not see or store your card number or Mobile Money PIN.

## Who else handles it
We use service providers to run the shop: Supabase (database), Vercel (website hosting), Paystack (payments), Brevo (email) and Arkesel (text messages). Our delivery staff and pickup stations receive what they need to hand over your order. We do not sell your information.

## Cookies and your browser
We use cookies to keep you signed in, including while ordering as a guest, and your browser stores your cart. We do not use advertising cookies.

## How long we keep it
[How long you keep order records, enquiries and inactive accounts]

## Your rights
Under Ghana's Data Protection Act, 2012 (Act 843) you may ask to see, correct or delete your information, or object to how we use it. Contact us at [privacy contact email]. Our Data Protection Commission registration number is [registration number].
$md$),
('terms', 'Terms and Conditions', $md$
These terms apply when you use this website or order from [legal business name], [business address].

## Orders
An order is accepted when we confirm it. If we cannot supply something, we will tell you and refund anything you paid for it.

## Prices and payment
Prices are in Ghana cedis and include [say whether taxes are included]. Delivery fees are shown before you confirm. You pay online through Paystack, or on delivery where we offer it.

## Fresh produce
Natural products vary in size, weight and appearance.

## Delivery and collection
Dates shown are estimates. Please collect from a pickup station within [number] days of being told your order is ready.

## Cancellations and returns
You may cancel an unpaid order from your account. To cancel a paid order, contact us before it is prepared. See our Returns and Refunds policy.

## Responsibility
Nothing in these terms limits rights you have under Ghanaian law. [Any limits your lawyer advises]

## Contact
[Contact email and phone]
$md$),
('returns', 'Returns and Refunds', $md$
## When you can return
Tell us within [number of days, matching your Delivery settings] days of delivery if something arrived damaged, spoiled, wrong or missing.

For fresh produce, please tell us within [number] hours and keep the item and a photo if you can.

## How to ask
Open the order in your account and choose **Return items**, or contact us with your order number at [phone or email].

## Refunds
Once we approve a return, we refund to [how you refund: Mobile Money, card or cash] within [number] working days. [Say whether delivery fees are refunded]
$md$),
('delivery', 'Delivery and Pickup', $md$
## Pickup stations
Choose a station at checkout. We tell you when your order is ready and give you a collection code.

## Door delivery
Available in the areas shown at checkout. Please keep your phone on.

## Fees and dates
Both depend on your location and the size of your order, and are shown before you confirm.

## If you miss it
[What happens when an order is not collected or nobody is home]
$md$),
('faq', 'Frequently Asked Questions', $md$
### Do I need an account to order?
No. You can check out as a guest. An account keeps your addresses and order history.

### How do I pay?
With Mobile Money or a bank card through Paystack, and on delivery where we offer it.

### How do I track my order?
Use the link in your order email, or the Track order page with your order number and phone number.

### Can I visit the farm?
[Your answer]

### Do you sell in bulk?
[Your answer]
$md$)) d(slug, title, body)
on conflict (farm_id, slug) do nothing;

-- The same two functions as before, except that the email can come from the delivery details.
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

  select coalesce(nullif(u.email, ''), nullif(a.email, '')) into v_email from auth.users u where u.id = uid;
  if v_email is null or v_email = '' then raise exception 'Add an email address to your delivery details for the receipt.'; end if;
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

  select coalesce(o.contact_email, u.email) into v_email from auth.users u where u.id = uid;
  ref := 'KF' || upper(substr(replace(o.id::text, '-', ''), 1, 8)) || upper(substr(md5(gen_random_uuid()::text), 1, 8));
  minor := round(o.total * 100)::bigint;
  insert into payments (farm_id, order_id, reference, provider, amount_minor, currency, status)
  values (o.farm_id, o.id, ref, 'paystack', minor, o.currency, 'Pending');
  return jsonb_build_object('reference', ref, 'amount_minor', minor, 'currency', o.currency, 'email', v_email, 'order_number', o.order_number, 'order_id', o.id);
end;
$$ language plpgsql security definer set search_path = public, pg_temp;

notify pgrst, 'reload schema';
