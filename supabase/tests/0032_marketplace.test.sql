\set QUIET on
\set OWN  '10000000-0000-0000-0000-000000000001'
\set MGR  '10000000-0000-0000-0000-000000000002'
\set WRK  '10000000-0000-0000-0000-000000000004'
\set INV  '10000000-0000-0000-0000-000000000006'
\set C1   '10000000-0000-0000-0000-000000000007'
\set C2   '10000000-0000-0000-0000-000000000017'
\set OWN2 '10000000-0000-0000-0000-000000000010'
\set SALES '10000000-0000-0000-0000-000000000016'
\set FA 'f0000000-0000-0000-0000-000000000001'
\set EGG 'b3000000-0000-0000-0000-000000000001'
\set TOM 'b3000000-0000-0000-0000-000000000002'
\set PE 'a3000000-0000-0000-0000-000000000001'
\set PT 'a3000000-0000-0000-0000-000000000002'
\set PD 'a3000000-0000-0000-0000-000000000003'
\set PR 'a3000000-0000-0000-0000-000000000004'
\set PB 'a3000000-0000-0000-0000-000000000005'

-- harness grants EXECUTE on everything; restore the real privileges
revoke execute on function confirm_payment(text,bigint,text,text,jsonb), fail_payment(text,jsonb), mark_order_paid(uuid),
  reserve_order_stock(uuid), order_stock_needs(uuid) from public, anon, authenticated;
revoke execute on function place_order(jsonb,uuid,text,uuid,text), get_my_delivery(uuid), begin_payment(uuid), record_manual_payment(uuid,text,text),
  record_refund(uuid,text,boolean), cancel_my_order(uuid), get_my_order(uuid), expire_stale_orders() from public, anon;
revoke execute on function notify(uuid,uuid,text,text,text,text,text,uuid,text,uuid,text,boolean),
  notify_permission_holders(uuid,text,uuid,text,text,text,text,text,uuid,text,uuid,text) from public, anon, authenticated;
grant execute on function confirm_payment(text,bigint,text,text,jsonb), fail_payment(text,jsonb) to service_role;
truncate notifications;
revoke execute on function cart_summary(jsonb), guard_customer_address() from public, anon, authenticated;
select set_config('request.jwt.claim.sub','',false);

revoke execute on function effective_price(uuid), take_order_stock(uuid), restock_order(uuid,text), voucher_discount(uuid,text,uuid,numeric,numeric),
  queue_message(uuid,text,text,boolean), claim_messages(text[],int), finish_message(uuid,boolean,text), guard_variant() from public, anon, authenticated;
grant execute on function claim_messages(text[],int), finish_message(uuid,boolean,text) to service_role;

\echo '== setup'
select set_config('request.jwt.claim.sub','',false);
update inventory_items set quantity = 1000 where farm_id = :'FA';
select jsonb_build_array(jsonb_build_object('product_id', :'PE', 'quantity', 2))::text as cart \gset
insert into pickup_stations (farm_id,name,region,city,address,fee_small,fee_medium,fee_large,fee_bulky) values (:'FA','Gate','Greater Accra','Madina','Test address one',10,10,10,10);
select id as station from pickup_stations where name='Gate' \gset
insert into delivery_settings (farm_id) values (:'FA') on conflict do nothing;
create temp table chk (x int); insert into chk values (1); grant select, update on chk to authenticated, anon;
create or replace function pg_temp.stock() returns numeric language sql security definer as $f$ select sum(quantity) from inventory_items $f$;
create or replace function pg_temp.o(p uuid) returns public.orders language sql security definer as $f$ select * from public.orders where id = p $f$;
grant execute on function pg_temp.stock(), pg_temp.o(uuid) to authenticated;
select t_as(:'C1');
select t_affects('address saved', $q$insert into customer_addresses (full_name,phone,region,city,address) values ('Ama Buyer','0241234567','Greater Accra','Madina','12 Test Street')$q$, 1);
select id as addr from customer_addresses limit 1 \gset
-- assert(label, sql boolean)
\set A 'update chk set x=x where '

\echo '== 1 pay on delivery'
select (place_order(:'cart', :'addr', 'Station', :'station', '') ->> 'order_id') as c1 \gset
select t_fail('off by default', format('select choose_pay_on_delivery(%L)', :'c1'), 'isn''t available');
reset role; select set_config('request.jwt.claim.sub','',false); update delivery_settings set cod_enabled=true, cod_max=1 where farm_id=:'FA';
select t_as(:'C1');
select t_fail('over the limit', format('select choose_pay_on_delivery(%L)', :'c1'), 'only for orders up to');
reset role; select set_config('request.jwt.claim.sub','',false); update delivery_settings set cod_max=null where farm_id=:'FA';
select pg_temp.stock() as s0 \gset
select t_as(:'C2');
select t_fail('not somebody else''s order', format('select choose_pay_on_delivery(%L)', :'c1'), 'doesn''t exist');
reset role; select t_as(:'C1');
select choose_pay_on_delivery(:'c1');
select t_affects('confirmed, unpaid, stock taken', :'A' || format($q$(pg_temp.o(%L)).status='Confirmed' and (pg_temp.o(%L)).payment_status='Pending Payment' and pg_temp.stock() < %s$q$, :'c1', :'c1', :'s0'), 1);
select t_fail('no online payment afterwards', format('select begin_payment(%L)', :'c1'), '');
reset role; select t_as(:'OWN');
select t_affects('can be prepared unpaid', format($q$update orders set status='Processing' where id=%L$q$, :'c1'), 1);
select t_affects('and made ready', format($q$update orders set status='Ready' where id=%L$q$, :'c1'), 1);
select t_fail('not delivered without the money', format($q$update orders set status='Delivered' where id=%L$q$, :'c1'), 'money');
select t_fail('staff cannot switch method', format($q$update orders set payment_method='Online' where id=%L$q$, :'c1'), '');
select record_cod_collection(:'c1', 'Cash', 'paid at gate');
select t_affects('collected: paid and delivered', :'A' || format($q$(pg_temp.o(%L)).status='Delivered' and (pg_temp.o(%L)).payment_status='Paid'$q$, :'c1', :'c1'), 1);
reset role; select t_as(:'C1');
select pg_temp.stock() as s1 \gset
select (place_order(:'cart', :'addr', 'Station', :'station', '') ->> 'order_id') as c2 \gset
select choose_pay_on_delivery(:'c2');
select cancel_my_order(:'c2');
select t_affects('cancelling returns the stock', :'A' || format('pg_temp.stock() = %s', :'s1'), 1);

\echo '== 2 vouchers and sales'
reset role; select t_as(:'OWN');
select t_affects('owner creates a voucher', format($q$insert into vouchers (farm_id,code,kind,value) values (%L,'TEN','percent',10)$q$, :'FA'), 1);
reset role; select t_as(:'C2');
select t_fail('customers cannot create vouchers', format($q$insert into vouchers (farm_id,code,kind,value) values (%L,'FREE','percent',90)$q$, :'FA'), 'row-level');
reset role; select t_as(:'C1');
select (place_order(:'cart', :'addr', 'Station', :'station', '') ->> 'order_id') as v1 \gset
select t_fail('wrong code', format($q$select apply_voucher(%L,'NOPE')$q$, :'v1'), 'isn''t valid');
select apply_voucher(:'v1', 'ten');
select t_affects('10 percent off items, total follows', :'A' || format($q$(pg_temp.o(%L)).discount = round((pg_temp.o(%L)).subtotal*0.1,2) and (pg_temp.o(%L)).total = (pg_temp.o(%L)).subtotal + 10 - (pg_temp.o(%L)).discount$q$, :'v1',:'v1',:'v1',:'v1',:'v1'), 1);
select t_fail('not twice on one order', format($q$select apply_voucher(%L,'TEN')$q$, :'v1'), 'can''t be added');
select (place_order(:'cart', :'addr', 'Station', :'station', '') ->> 'order_id') as v2 \gset
select t_fail('once per customer', format($q$select apply_voucher(%L,'TEN')$q$, :'v2'), 'already used');
reset role; select set_config('request.jwt.claim.sub','',false);
select t_fail('sale needs an end', format($q$update products set sale_price = 1 where id=%L$q$, :'PE'), 'products_sale_window');
update products set sale_price = 1, sale_ends_at = now() + interval '1 day' where id=:'PE';
select t_as(:'C1');
select (place_order(:'cart', :'addr', 'Station', :'station', '') ->> 'order_id') as f1 \gset
select t_affects('sale price is charged and shown', :'A' || format($q$(pg_temp.o(%L)).subtotal = 2 and (select price from get_public_products() where id=%L) = 1$q$, :'f1', :'PE'), 1);
reset role; select set_config('request.jwt.claim.sub','',false);
update products set sale_ends_at = now() - interval '1 minute' where id=:'PE';
select t_as(:'C1');
select t_affects('expired sale stops by itself', :'A' || format($q$(select price from get_public_products() where id=%L) <> 1$q$, :'PE'), 1);

\echo '== 3 reviews'
select t_affects('delivered buyer may review', :'A' || format('can_review(%L)', :'PE'), 1);
select submit_review(:'PE', 4, 'Good', 'Fresh');
select submit_review(:'PE', 5, 'Better', 'Very fresh');
select t_affects('one review each, updated', :'A' || format($q$(select reviews=1 and average=5 from get_rating_summaries() where product_id=%L)$q$, :'PE'), 1);
reset role; select t_as(:'C2');
select t_fail('no purchase, no review', format($q$select submit_review(%L,5,'','')$q$, :'PE'), 'delivered to you');
reset role; select set_config('request.jwt.claim.sub','',false);
select id as rev from product_reviews limit 1 \gset
select t_as(:'WRK');
select t_fail('a worker cannot moderate', format($q$select moderate_review(%L,true,'')$q$, :'rev'), 'permission');
reset role; select t_as(:'OWN');
select moderate_review(:'rev', true, '');
select t_affects('hidden reviews are not public', :'A' || format('not exists (select 1 from get_product_reviews(%L))', :'PE'), 1);

\echo '== 4 returns'
reset role; select set_config('request.jwt.claim.sub','',false);
select id as item from order_items where order_id=:'c1' limit 1 \gset
select jsonb_build_array(jsonb_build_object('order_item_id', :'item', 'quantity', 1))::text as ret \gset
select jsonb_build_array(jsonb_build_object('order_item_id', :'item', 'quantity', 99))::text as toomany \gset
select t_as(:'C1');
select t_fail('cannot return more than bought', format($q$select request_return(%L,'Damaged','cracked shells',%L)$q$, :'c1', :'toomany'), 'Check the items');
select request_return(:'c1', 'Damaged', 'cracked shells', :'ret');
select t_fail('one return per order', format($q$select request_return(%L,'Damaged','cracked shells',%L)$q$, :'c1', :'ret'), 'already a return');
reset role; select set_config('request.jwt.claim.sub','',false);
select id as rr from return_requests limit 1 \gset
select t_as(:'C1');
select t_fail('customer cannot approve', format($q$select decide_return(%L,'approve','',false)$q$, :'rr'), 'permission');
reset role; select t_as(:'OWN');
select t_fail('refund only after approval', format($q$select decide_return(%L,'refund','',false)$q$, :'rr'), 'isn''t possible');
select decide_return(:'rr', 'approve', '', false);
select pg_temp.stock() as s2 \gset
select decide_return(:'rr', 'refund', '', true);
select t_affects('partial refund recorded, restocked, still paid', :'A' || format($q$(pg_temp.o(%L)).refunded_amount > 0 and (pg_temp.o(%L)).payment_status='Paid' and pg_temp.stock() > %s$q$, :'c1', :'c1', :'s2'), 1);
select record_refund(:'c1', 'rest of it', true);
select t_affects('full refund restocks only what is left', :'A' || format($q$pg_temp.stock() = %s$q$, :'s0'), 1);

\echo '== 5 messages and variants'
reset role; select set_config('request.jwt.claim.sub','',false);
select t_affects('messages were queued', :'A' || $q$(select count(*) from customer_messages where channel='sms') > 0 and (select count(*) from customer_messages where channel='email') > 0$q$, 1);
select t_as(:'C1');
select t_fail('customers cannot claim the queue', $q$select * from claim_messages(array['email'],5)$q$, 'permission denied');
select t_affects('nor read it', 'select 1 from customer_messages', 0);
reset role; select set_config('request.jwt.claim.sub','',false);
select t_affects('a claimed message is not claimed twice', :'A' || $q$(select count(*) from claim_messages(array['sms'],50)) > 0 and (select count(*) from claim_messages(array['sms'],50)) = 0$q$, 1);
select t_fail('variant cannot point at itself', format($q$update products set variant_of=%L, variant_label='x' where id=%L$q$, :'PE', :'PE'), 'variants');
