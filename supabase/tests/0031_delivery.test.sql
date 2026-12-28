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

\echo '== setup: stations and zones'
select set_config('request.jwt.claim.sub','',false);
select id as farm from farms where status='active' order by created_at, id limit 1 \gset
select p.id as prod, p.price as price from products p where p.farm_id=:'farm' and p.status='Active' and not p.price_on_request order by p.name limit 1 \gset
update inventory_items set quantity = 100000 where farm_id = :'farm';
select jsonb_build_array(jsonb_build_object('product_id', :'prod', 'quantity', 1))::text as cart \gset

\echo '== 1 who may configure delivery'
select t_as(:'OWN');
select t_affects('owner adds a zone', format($q$insert into delivery_zones (farm_id,region,city,fee_small,fee_medium) values (%L,'Greater Accra','',20,35)$q$, :'farm'), 1);
select t_affects('owner adds a city zone', format($q$insert into delivery_zones (farm_id,region,city,fee_small,min_days,max_days) values (%L,'Greater Accra','Osu',12,0,1)$q$, :'farm'), 1);
select t_affects('owner adds a station', format($q$insert into pickup_stations (farm_id,name,region,city,address,fee_small) values (%L,'Test Station','Greater Accra','Madina','Test address one',8)$q$, :'farm'), 1);
select t_fail('a made-up region is refused', format($q$insert into delivery_zones (farm_id,region,fee_small) values (%L,'Atlantis',1)$q$, :'farm'), 'check');
select t_fail('a negative fee is refused', format($q$insert into delivery_zones (farm_id,region,fee_small) values (%L,'Volta',-1)$q$, :'farm'), 'check');
reset role;
select id as station from pickup_stations where name='Test Station' \gset
\set buyer :C1
\set other :C2
select t_as(:'buyer');
select t_fail('a customer cannot add a station', format($q$insert into pickup_stations (farm_id,name,region,city,address,fee_small) values (%L,'Mine','Volta','Ho','Somewhere here',0)$q$, :'farm'), 'row-level security');
select t_affects('a customer cannot change fees', $q$update delivery_zones set fee_small=0 where true$q$, 0);

\echo '== 2 address book'
select t_affects('saves an address', $q$insert into customer_addresses (full_name,phone,region,city,address) values ('Ama Buyer','024 123 4567','Greater Accra','Osu','12 Test Street')$q$, 1);
select id as addr, (phone='0241234567' and is_default)::text as tidy from customer_addresses limit 1 \gset
select t_affects('phone is tidied and the first is default', format($q$update customer_addresses set city=city where id=%L and %s$q$, :'addr', :'tidy'), 1);
reset role; select t_as(:'other');
select t_affects('another customer cannot touch it', format($q$update customer_addresses set city='X town' where id=%L$q$, :'addr'), 0);
select t_fail('nor order to it', format($q$select place_order(%L, %L, 'Door', null, '')$q$, :'cart', :'addr'), 'saved addresses');

\echo '== 3 quotes and orders'
reset role; select t_as(:'buyer');
select t_affects('the city rule beats the region rule', format($q$update customer_addresses set city=city where id=%L and (get_delivery_options(%L,'Greater Accra','osu')->'door'->>'fee')::numeric = 12$q$, :'addr', :'cart'), 1);
select t_affects('elsewhere in the region uses the region rule', format($q$update customer_addresses set city=city where id=%L and (get_delivery_options(%L,'Greater Accra','Tema')->'door'->>'fee')::numeric = 20$q$, :'addr', :'cart'), 1);
select (place_order(:'cart', :'addr', 'Door', null, '') ->> 'order_id') as o1 \gset
select (place_order(:'cart', :'addr', 'Station', :'station', '') ->> 'order_id') as o2 \gset
select t_fail('no station chosen', format($q$select place_order(%L, %L, 'Station', null, '')$q$, :'cart', :'addr'), 'pickup station');
select t_affects('no pickup code before payment', format($q$update customer_addresses set city=city where id=%L and get_my_delivery(%L)->>'pickup_code' is null$q$, :'addr', :'o2'), 1);
reset role; select set_config('request.jwt.claim.sub','',false);
create temp table chk as select
  (select delivery_fee = 12 and total = :price + 12 and delivery_method='Delivery' and eta_to = current_date + 1 from orders where id = :'o1') as door_ok,
  (select delivery_fee = 8 and total = :price + 8 and delivery_method='Pickup' and delivery_details->>'name'='Test Station' and length(pickup_code)=6 from orders where id = :'o2') as station_ok;
grant select on chk to authenticated;
select t_affects('door order: fee, total and estimate are set by the database', $q$update chk set door_ok=door_ok where door_ok$q$, 1);
select t_affects('station order: snapshot and collection code', $q$update chk set station_ok=station_ok where station_ok$q$, 1);

\echo '== 4 sizes and free delivery'
update products set delivery_size='Medium' where id=:'prod';
select t_as(:'buyer');
select t_fail('a size the zone does not carry is refused', format($q$select place_order(%L, %L, 'Door', null, '')$q$, :'cart', :'addr'), 'isn''t available');
select t_fail('a station that cannot take the size is refused', format($q$select place_order(%L, %L, 'Station', %L, '')$q$, :'cart', :'addr', :'station'), 'size');
reset role; select set_config('request.jwt.claim.sub','',false);
update products set delivery_size='Small' where id=:'prod';
insert into delivery_settings (farm_id, free_over) values (:'farm', 0.01);
select t_as(:'buyer');
select (place_order(:'cart', :'addr', 'Door', null, '') ->> 'order_id') as o3 \gset
select t_affects('over the threshold delivery is free', format($q$update customer_addresses set city=city where id=%L and (get_my_order(%L)->>'delivery_fee')::numeric = 0$q$, :'addr', :'o3'), 1);
reset role;
