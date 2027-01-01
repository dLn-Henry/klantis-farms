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

revoke execute on function hits_in(text,text,interval), add_hit(text,text), limit_customer_orders(), limit_payment_attempts(), effective_price(uuid), voucher_discount(uuid,text,uuid,numeric,numeric), submit_contact(text,text,text,text,text,text,text), record_error(text,text,text) from public, anon, authenticated;
grant execute on function submit_contact(text,text,text,text,text,text,text), record_error(text,text,text) to service_role;

\echo '== setup'
select set_config('request.jwt.claim.sub','',false);
update inventory_items set quantity = 10000 where farm_id = :'FA';
select jsonb_build_array(jsonb_build_object('product_id', :'PE', 'quantity', 1))::text as cart \gset
insert into pickup_stations (farm_id,name,region,city,address,fee_small) values (:'FA','Gate','Greater Accra','Madina','Test address one',10);
select id as station from pickup_stations where name='Gate' \gset
insert into vouchers (farm_id,code,kind,value) values (:'FA','TEN','percent',10);
\echo '== voucher guessing'
select t_as(:'C1');
select t_rows('a good code quotes', $q$ select 1 where (quote_voucher('ten',100,0)->>'discount')::numeric = 10 $q$, 1);
select t_rows('a wrong code is returned, not raised', $q$ select 1 where quote_voucher('NOPE',100,0) ? 'error' $q$, 1);
select quote_voucher('X' || n, 100, 0) from generate_series(1,9) n \g /dev/null
select t_rows('after ten misses even a good code waits', $q$ select 1 where quote_voucher('TEN',100,0)->>'error' like 'Too many%' $q$, 1);
\echo '== orders'
select t_affects('address', $q$insert into customer_addresses (full_name,phone,region,city,address) values ('Ama Buyer','0241234567','Greater Accra','Madina','12 Test Street')$q$, 1);
select id as addr from customer_addresses limit 1 \gset
select (place_order(:'cart', :'addr', 'Station', :'station', '') ->> 'order_id') as o1 \gset
select t_rows('apply is limited too', format($q$ select 1 where apply_voucher(%L,'TEN') like 'Too many%%' $q$, :'o1'), 1);
select place_order(:'cart', :'addr', 'Station', :'station', '') from generate_series(1,4) \g /dev/null
select t_fail('a sixth unpaid order is refused', format($q$select place_order(%L, %L, 'Station', %L, '')$q$, :'cart', :'addr', :'station'), 'unpaid orders');
\echo '== enquiries and errors'
select t_fail('visitors cannot call the inbox function directly', $q$select submit_contact('Enquiry','a','1','','','hello there','k')$q$, 'permission denied');
select t_fail('nor record errors', $q$select record_error('m','/p',null)$q$, 'permission denied');
reset role; select set_config('request.jwt.claim.sub','',false);
select t_rows('an enquiry is saved', $q$ select 1 where submit_contact('Enquiry','Kofi','0241234567','','Bulk','I need 20 crates','ip1') is null $q$, 1);
select t_rows('one without contact details is not', $q$ select 1 where submit_contact('Enquiry','Kofi','','','','I need 20 crates','ip1') is not null $q$, 1);
select submit_contact('Newsletter','','','a@b.co','','','ip2') from generate_series(1,5) \g /dev/null
select t_rows('one newsletter row per email', $q$ select 1 from contact_messages where kind='Newsletter' $q$, 1);
select t_rows('sixth from the same visitor waits', $q$ select 1 where submit_contact('Newsletter','','','c@d.co','','','ip2') like 'Too many%' $q$, 1);
select record_error('boom', '/shop', 'd1'), record_error('boom', '/shop', 'd2') \g /dev/null
select t_rows('repeats are counted, not duplicated', $q$ select 1 from app_errors where times = 2 $q$, 1);
select t_rows('owners were told once', $q$ select distinct type_key from notifications where type_key in ('contact_message','system_error') $q$, 2);
select t_as(:'WRK');
select t_rows('a worker sees no enquiries', 'select 1 from contact_messages', 0);
reset role; select t_as(:'OWN');
select t_affects('the owner marks one handled', $q$update contact_messages set handled = true where kind='Enquiry'$q$, 1);
select t_fail('but cannot rewrite it', $q$update contact_messages set message = 'x' where true$q$, 'permission denied');
reset role; select set_config('request.jwt.claim.sub','',false);
