-- 0030: checkout failed on Supabase with "DELETE requires a WHERE clause".
-- Only that one line of place_order() changes. Grants are kept by "create or replace".
do $$ begin
  if to_regprocedure('place_order(jsonb,text,text,text,text,text)') is null then
    raise exception 'Run migration 0029 first.';
  end if;
end $$;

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
  delete from _cart where true;      -- Supabase refuses a DELETE with no WHERE on API requests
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
