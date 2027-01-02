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

revoke execute on function track_lookup(text,text,text), order_contact_email(), limit_by_phone(), guard_site_page(), hits_in(text,text,interval), add_hit(text,text), limit_customer_orders(), limit_payment_attempts() from public, anon, authenticated;
grant execute on function track_lookup(text,text,text) to service_role;

\echo '== guests'
select set_config('request.jwt.claim.sub','',false);
update inventory_items set quantity = 10000 where farm_id = :'FA';
select jsonb_build_array(jsonb_build_object('product_id', :'PE', 'quantity', 1))::text as cart \gset
insert into pickup_stations (farm_id,name,region,city,address,fee_small) values (:'FA','Gate','Greater Accra','Madina','Test address one',10);
select id as station from pickup_stations where name='Gate' \gset
insert into delivery_settings (farm_id, cod_enabled) values (:'FA', true);
insert into auth.users (is_anonymous) values (true) returning id as g1 \gset
insert into auth.users (is_anonymous) values (true) returning id as g2 \gset
create temp table chk (x int); insert into chk values (1); grant select, update on chk to authenticated;
create or replace function pg_temp.o(p uuid) returns public.orders language sql security definer as $f$ select * from public.orders where id = p $f$;
grant execute on function pg_temp.o(uuid) to authenticated;
\set A 'update chk set x=x where '
select t_as(:'g1');
select t_affects('a guest saves delivery details', $q$insert into customer_addresses (full_name,phone,region,city,address) values ('Guest One','0200000001','Greater Accra','Madina','12 Test Street')$q$, 1);
select id as a1 from customer_addresses limit 1 \gset
select t_fail('an email is needed', format($q$select place_order(%L, %L, 'Station', %L, '')$q$, :'cart', :'a1', :'station'), 'email address');
select t_affects('add it', format($q$update customer_addresses set email='guest@example.com' where id=%L$q$, :'a1'), 1);
select (place_order(:'cart', :'a1', 'Station', :'station', '') ->> 'order_id') as o1 \gset
select t_affects('the order keeps the email', :'A' || format($q$(pg_temp.o(%L)).contact_email='guest@example.com'$q$, :'o1'), 1);
select t_rows('payment uses it', format($q$select 1 where begin_payment(%L)->>'email'='guest@example.com'$q$, :'o1'), 1);
select t_rows('a guest has no farm data', 'select 1 from inventory_items', 0);
select (place_order(:'cart', :'a1', 'Station', :'station', '') ->> 'order_id') as o2 \gset
select t_fail('guests cannot pay on delivery by default', format('select choose_pay_on_delivery(%L)', :'o2'), 'needs an account');
reset role; select set_config('request.jwt.claim.sub','',false); update delivery_settings set cod_guests = true where farm_id=:'FA';
select t_as(:'g1');
select choose_pay_on_delivery(:'o2');
\echo '== a new guest session does not reset limits'
select place_order(:'cart', :'a1', 'Station', :'station', '') from generate_series(1,4) \g /dev/null
reset role; select t_as(:'g2');
select t_affects('second guest, same phone', $q$insert into customer_addresses (full_name,phone,email,region,city,address) values ('Guest Two','0200000001','two@example.com','Greater Accra','Madina','12 Test Street')$q$, 1);
select id as a2 from customer_addresses limit 1 \gset
select t_fail('still counted', format($q$select place_order(%L, %L, 'Station', %L, '')$q$, :'cart', :'a2', :'station'), 'phone number');
select t_rows('cannot read the first guest''s order', format('select 1 from orders where id=%L', :'o1'), 0);
\echo '== tracking'
reset role; select set_config('request.jwt.claim.sub','',false);
select track_token as tok, order_number as num from orders where id=:'o2' \gset
select t_rows('the link shows the order and its code', format($q$select 1 where track_order(%L)->>'order_number'=%L and track_order(%L)->>'pickup_code' is not null$q$, :'tok', :'num', :'tok'), 1);
select t_rows('a wrong token shows nothing', $q$select 1 where track_order('nope') is not null$q$, 0);
select t_rows('number plus phone shows progress only', format($q$select 1 where track_lookup(%L,'020 000 0001','k')->>'status'='Confirmed' and not track_lookup(%L,'0200000001','k') ? 'pickup_code'$q$, :'num', :'num'), 1);
select t_rows('wrong phone finds nothing', format($q$select 1 where track_lookup(%L,'0299999999','k') ? 'error'$q$, :'num'), 1);
select track_lookup('X','1','k2') from generate_series(1,10) \g /dev/null
select t_rows('lookups are limited', $q$select 1 where track_lookup('X','1','k2')->>'error' like 'Too many%'$q$, 1);
select t_rows('messages carry the tracking link', $q$select 1 where exists (select 1 from customer_messages where body like '%{track:%')$q$, 1);
\echo '== pages'
select t_rows('drafts are not public', $q$select 1 from get_public_page('privacy')$q$, 0);
select t_as(:'WRK');
select t_rows('a worker cannot see drafts', 'select 1 from site_pages', 0);
reset role; select t_as(:'OWN');
select t_fail('blanks block publishing', format($q$update site_pages set is_published=true where farm_id=%L and slug='privacy'$q$, :'FA'), 'bracketed');
select t_affects('a finished page publishes, links are fine', format($q$update site_pages set body='Read [our terms](/terms).', is_published=true where farm_id=%L and slug='privacy'$q$, :'FA'), 1);
select t_rows('the old wording is kept', 'select 1 from site_page_versions', 1);
reset role; select set_config('request.jwt.claim.sub','',false);
select t_rows('now it is public', $q$select 1 from get_public_page('privacy')$q$, 1);
