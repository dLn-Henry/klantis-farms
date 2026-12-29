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

revoke execute on function post_harvest_stock(uuid,uuid,numeric), harvest_to_stock_on_approval(), guard_harvest_stock_status(), make_harvest_batch(uuid), batch_on_stocked() from public, anon, authenticated;

\echo '== harvest to stock'
select set_config('request.jwt.claim.sub','',false);
select id as item from inventory_items where farm_id=:'FA' order by name limit 1 \gset
select id as maize from crop_types where name='Maize' \gset
insert into crop_cycles (farm_id, crop_type_id, code) values (:'FA', :'maize', 'CC-T') returning id as cyc \gset
insert into harvests (farm_id, crop_cycle_id, code, harvest_date, quantity, unit, recorded_by)
  select :'FA', :'cyc', 'HAR-T' || n, current_date, 10, 'Bags', :'WRK' from generate_series(1,3) n;
select id as h1 from harvests where code='HAR-T1' \gset
select id as h2 from harvests where code='HAR-T2' \gset
select id as h3 from harvests where code='HAR-T3' \gset
create temp table chk (x int); insert into chk values (1); grant select, update on chk to authenticated;
create or replace function pg_temp.q(p uuid) returns numeric language sql security definer as $f$ select quantity from public.inventory_items where id=p $f$;
create or replace function pg_temp.s(p uuid) returns text language sql security definer as $f$ select status from public.harvests where id=p $f$;
grant execute on function pg_temp.q(uuid), pg_temp.s(uuid) to authenticated;
\set A 'update chk set x=x where '
select pg_temp.q(:'item') as q0 \gset
select t_as(:'OWN');
select t_affects('approval without a rule still works', format($q$update harvests set status='Approved' where id=%L$q$, :'h1'), 1);
select t_affects('and moves no stock', :'A' || format($q$pg_temp.q(%L)=%s and pg_temp.s(%L)='Approved'$q$, :'item', :'q0', :'h1'), 1);
select t_fail('cannot be marked added by hand', format($q$update harvests set status='Added to Inventory' where id=%L$q$, :'h1'), 'from its page');
reset role; select t_as(:'WRK');
select t_fail('a worker cannot add to stock', format($q$select add_harvest_to_stock(%L,%L,500,true)$q$, :'h1', :'item'), 'permission');
reset role; select t_as(:'OWN');
select add_harvest_to_stock(:'h1', :'item', 500, true);
select t_affects('added once, status follows', :'A' || format($q$pg_temp.q(%L)=%s+500 and pg_temp.s(%L)='Added to Inventory'$q$, :'item', :'q0', :'h1'), 1);
select t_fail('never twice', format($q$select add_harvest_to_stock(%L,%L,500,false)$q$, :'h1', :'item'), 'approved harvest');
select t_affects('the rule was remembered', :'A' || $q$(select factor=50 and harvest_unit='bags' from harvest_stock_rules limit 1)$q$, 1);
select t_affects('approving the next one', format($q$update harvests set status='Approved' where id=%L$q$, :'h2'), 1);
select t_affects('adds stock by itself', :'A' || format($q$pg_temp.q(%L)=%s+1000 and pg_temp.s(%L)='Added to Inventory'$q$, :'item', :'q0', :'h2'), 1);
reset role; select t_as(:'C1');
select t_rows('customers see no rules', 'select 1 from harvest_stock_rules', 0);
reset role; select set_config('request.jwt.claim.sub','',false);

\echo '== traceability'
select id as b1, code as code from harvest_batches order by created_at limit 1 \gset
select t_rows('a batch per stocked harvest', 'select 1 from harvest_batches', 2);
select t_rows('private until published', format('select 1 where get_public_batch(%L) is not null', :'code'), 0);
select t_as(:'WRK');
select t_affects('a worker cannot publish', format('update harvest_batches set is_public=true where id=%L', :'b1'), 0);
reset role; select t_as(:'OWN');
select t_fail('codes cannot be rewritten', format($q$update harvest_batches set code='ABC-123456' where id=%L$q$, :'b1'), 'permission denied');
select t_affects('an approver publishes', format('update harvest_batches set is_public=true where id=%L', :'b1'), 1);
reset role; select set_config('request.jwt.claim.sub','',false);
select t_rows('published page shows crop, no quantities', format($q$select 1 where get_public_batch(lower(%L))->>'crop'='Maize' and get_public_batch(%L)::text not ilike '%%quantity%%' and jsonb_array_length(get_public_batch(%L)->'activities')=0$q$, :'code', :'code', :'code'), 1);
