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

revoke execute on function apply_weight(), apply_flock_log(), flock_start() from public, anon, authenticated;

\echo '== livestock records and flocks'
select set_config('request.jwt.claim.sub','',false);
select id as sp from species where name='Poultry' \gset
insert into animals (farm_id, tag, species_id, sex) values (:'FA','T-001',:'sp','Female') returning id as an \gset
insert into inventory_items (farm_id,sku,name,category,unit,quantity) values (:'FA','T-EGG','Test eggs','Produce','pieces',0) returning id as eggs \gset
insert into inventory_items (farm_id,sku,name,category,unit,quantity) values (:'FA','T-FEED','Test feed','Input','kg',100) returning id as feed \gset
create temp table chk (x int); insert into chk values (1); grant select, update on chk to authenticated;
create or replace function pg_temp.q(p uuid) returns numeric language sql security definer as $f$ select quantity from public.inventory_items where id=p $f$;
grant execute on function pg_temp.q(uuid) to authenticated;
\set A 'update chk set x=x where '
select t_as(:'OWN');
select t_affects('manager creates a linked flock', format($q$insert into flocks (farm_id,name,species_id,opening_count,current_count,output_item_id,feed_item_id) values (%L,'Layers A',%L,100,0,%L,%L)$q$, :'FA', :'sp', :'eggs', :'feed'), 1);
reset role; select set_config('request.jwt.claim.sub','',false); select id as fl from flocks limit 1 \gset
select t_as(:'WRK');
select t_fail('a worker cannot create flocks', format($q$insert into flocks (farm_id,name,species_id,opening_count,current_count) values (%L,'Mine',%L,5,5)$q$, :'FA', :'sp'), 'row-level');
select t_affects('a worker records the day', format($q$insert into flock_logs (farm_id,flock_id,deaths,output_qty,feed_qty,recorded_by) values (%L,%L,2,80,10,%L)$q$, :'FA', :'fl', :'WRK'), 1);
select t_fail('once per day', format($q$insert into flock_logs (farm_id,flock_id,recorded_by) values (%L,%L,%L)$q$, :'FA', :'fl', :'WRK'), 'duplicate');
select t_fail('not as someone else', format($q$insert into flock_logs (farm_id,flock_id,log_date,recorded_by) values (%L,%L,current_date-1,%L)$q$, :'FA', :'fl', :'OWN'), 'row-level');
select t_fail('cannot feed more than in stock', format($q$insert into flock_logs (farm_id,flock_id,log_date,feed_qty,recorded_by) values (%L,%L,current_date-1,5000,%L)$q$, :'FA', :'fl', :'WRK'), 'Not enough stock');
select t_fail('cannot lose more birds than exist', format($q$insert into flock_logs (farm_id,flock_id,log_date,deaths,recorded_by) values (%L,%L,current_date-2,500,%L)$q$, :'FA', :'fl', :'WRK'), 'more than');
select t_affects('a worker records a vaccination', format($q$insert into animal_records (farm_id,animal_id,kind,name,next_due,recorded_by) values (%L,%L,'Vaccination','Newcastle',current_date+10,%L)$q$, :'FA', :'an', :'WRK'), 1);
select t_affects('and a weight', format($q$insert into animal_records (farm_id,animal_id,kind,weight,recorded_by) values (%L,%L,'Weight',3.5,%L)$q$, :'FA', :'an', :'WRK'), 1);
select t_affects('a worker cannot erase a log', format('delete from flock_logs where flock_id=%L', :'fl'), 0);
reset role; select t_as(:'OWN');
select t_affects('head count, eggs, feed and weight all moved', :'A' || format($q$(select current_count=98 from flocks where id=%L) and pg_temp.q(%L)=80 and pg_temp.q(%L)=90 and (select current_weight=3.5 from animals where id=%L)$q$, :'fl', :'eggs', :'feed', :'an'), 1);
select t_fail('head count cannot be typed over', format('update flocks set current_count=1000 where id=%L', :'fl'), 'permission denied');
select t_affects('manager removes a wrong log', format('delete from flock_logs where flock_id=%L', :'fl'), 1);
select t_affects('everything is put back', :'A' || format($q$(select current_count=100 from flocks where id=%L) and pg_temp.q(%L)=0 and pg_temp.q(%L)=100$q$, :'fl', :'eggs', :'feed'), 1);
reset role; select t_as(:'C1');
select t_rows('customers see no records', 'select 1 from animal_records', 0);
reset role; select set_config('request.jwt.claim.sub','',false);
