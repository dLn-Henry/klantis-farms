\set QUIET on
\set OWN  '10000000-0000-0000-0000-000000000001'
\set MGR  '10000000-0000-0000-0000-000000000002'
\set VET  '10000000-0000-0000-0000-000000000003'
\set WRK  '10000000-0000-0000-0000-000000000004'
\set INV  '10000000-0000-0000-0000-000000000006'
\set OUT  '10000000-0000-0000-0000-000000000007'
\set OWN2 '10000000-0000-0000-0000-000000000010'
\set FA 'f0000000-0000-0000-0000-000000000001'
\set FB 'f0000000-0000-0000-0000-000000000002'

revoke execute on function get_farm_overview(uuid) from public, anon;   -- harness grants everything; restore the real privilege
select set_config('request.jwt.claim.sub','',false);

\echo '== 1 who gets which sections'
select t_as(:'MGR');
select t_rows('manager gets every section', format($q$ select 1 where get_farm_overview(%L) ?& array['animals','crops','inventory','tasks','orders','equipment','finance','approvals'] $q$, :'FA'), 1);
select t_as(:'OWN');
select t_rows('owner too', format($q$ select 1 where get_farm_overview(%L) ?& array['animals','crops','inventory','tasks','finance','approvals'] $q$, :'FA'), 1);
select t_as(:'INV');
select t_rows('inventory officer: inventory present', format($q$ select 1 where get_farm_overview(%L) ? 'inventory' $q$, :'FA'), 1);
select t_rows('inventory officer: no finance (absent, not zero)', format($q$ select 1 where get_farm_overview(%L) ? 'finance' $q$, :'FA'), 0);
select t_rows('inventory officer: no tasks section', format($q$ select 1 where get_farm_overview(%L) ? 'tasks' $q$, :'FA'), 0);
select t_as(:'WRK');
select t_rows('worker: no finance', format($q$ select 1 where get_farm_overview(%L) ? 'finance' $q$, :'FA'), 0);
select t_rows('worker: no approvals', format($q$ select 1 where get_farm_overview(%L) ? 'approvals' $q$, :'FA'), 0);
select t_as(:'VET');
select t_rows('vet: no finance, no inventory', format($q$ select 1 where get_farm_overview(%L) ?| array['finance','inventory','orders'] $q$, :'FA'), 0);
select t_as(:'OUT');
select t_rows('outsider gets nothing', format($q$ select 1 where get_farm_overview(%L) <> '{}'::jsonb $q$, :'FA'), 0);
select t_as(:'OWN2');
select t_rows('another farm''s owner gets nothing for this farm', format($q$ select 1 where get_farm_overview(%L) <> '{}'::jsonb $q$, :'FA'), 0);
select t_rows('...and sees their own farm', format($q$ select 1 where get_farm_overview(%L) ? 'animals' $q$, :'FB'), 1);
select t_anon();
select t_fail('anon cannot call it', format($q$ select get_farm_overview(%L) $q$, :'FA'), 'permission denied');

\echo '== 2 the numbers: change the data, watch the right number move'
select t_as(:'MGR');
select (get_farm_overview(:'FA')->'animals'->>'total')::int as a0, (get_farm_overview(:'FA')->'animals'->>'unwell')::int as u0,
       (get_farm_overview(:'FA')->'inventory'->>'items')::int as i0, (get_farm_overview(:'FA')->'inventory'->>'low')::int as l0,
       (get_farm_overview(:'FA')->'inventory'->>'out')::int as o0,
       (get_farm_overview(:'FA')->'tasks'->>'open')::int as t0, (get_farm_overview(:'FA')->'tasks'->>'overdue')::int as od0,
       (get_farm_overview(:'FA')->'tasks'->>'due_today')::int as dt0,
       (get_farm_overview(:'FA')->'finance'->>'expense_month')::numeric as e0,
       (get_farm_overview(:'FA')->'finance'->>'income_month')::numeric as inc0,
       (get_farm_overview(:'FA')->'equipment'->>'attention')::int as q0,
       (get_farm_overview(:'FA')->'crops'->>'active')::int as c0,
       (get_farm_overview(:'FA')->'orders'->>'today')::int as ot0,
       (get_farm_overview(:'FA')->'orders'->>'to_fulfil')::int as of0 \gset
reset role;
select set_config('request.jwt.claim.sub','',false);
-- animals: one active, one sick, one sold (sold must NOT count)
insert into animals(farm_id,tag,status) values (:'FA','N-ACTIVE','Active'),(:'FA','N-SICK','Sick'),(:'FA','N-SOLD','Sold');
-- stock: low, exactly at level, out, healthy, and "no level set"
insert into inventory_items(farm_id,sku,name,category,quantity,unit,reorder_level) values
 (:'FA','O-LOW','Low','Input',5,'kg',10),(:'FA','O-AT','At','Input',10,'kg',10),(:'FA','O-OUT','Out','Input',0,'kg',10),
 (:'FA','O-OK','OK','Input',50,'kg',10),(:'FA','O-NOLVL','NoLevel','Input',1,'kg',0);
-- tasks: overdue, due today, due tomorrow, completed-but-past-due (must NOT count)
insert into tasks(farm_id,title,created_by,due_date,status) values
 (:'FA','ov',:'OWN',current_date-2,'Pending'),(:'FA','today',:'OWN',current_date,'In Progress'),
 (:'FA','tmrw',:'OWN',current_date+1,'Pending'),(:'FA','done',:'OWN',current_date-5,'Completed');
insert into expenses(farm_id,category,amount,expense_date) values (:'FA','Feed',40,current_date),(:'FA','Feed',999,current_date - interval '3 months');
insert into income_records(farm_id,category,amount,income_date) values (:'FA','Sales',250,current_date);
insert into equipment(farm_id,code,name,category,status) values (:'FA','E-1','Tractor','Vehicle','Maintenance Due'),(:'FA','E-2','Pump','Pump','Operational');
insert into expenses(farm_id,category,amount,expense_date) values (:'FB','Feed',7777,current_date);   -- other farm: must never leak

select t_as(:'MGR');
select t_rows('animals: +2 (sold excluded)', format($q$ select 1 where (get_farm_overview(%L)->'animals'->>'total')::int = %s $q$, :'FA', :a0 + 2), 1);
select t_rows('unwell: +1', format($q$ select 1 where (get_farm_overview(%L)->'animals'->>'unwell')::int = %s $q$, :'FA', :u0 + 1), 1);
select t_rows('inventory items: +5', format($q$ select 1 where (get_farm_overview(%L)->'inventory'->>'items')::int = %s $q$, :'FA', :i0 + 5), 1);
select t_rows('low stock: +2 (below and exactly at level; not "no level")', format($q$ select 1 where (get_farm_overview(%L)->'inventory'->>'low')::int = %s $q$, :'FA', :l0 + 2), 1);
select t_rows('out of stock: +1', format($q$ select 1 where (get_farm_overview(%L)->'inventory'->>'out')::int = %s $q$, :'FA', :o0 + 1), 1);
select t_rows('open tasks: +3 (completed excluded)', format($q$ select 1 where (get_farm_overview(%L)->'tasks'->>'open')::int = %s $q$, :'FA', :t0 + 3), 1);
select t_rows('overdue: +1', format($q$ select 1 where (get_farm_overview(%L)->'tasks'->>'overdue')::int = %s $q$, :'FA', :od0 + 1), 1);
select t_rows('due today: +1', format($q$ select 1 where (get_farm_overview(%L)->'tasks'->>'due_today')::int = %s $q$, :'FA', :dt0 + 1), 1);
select t_rows('expenses this month: +40 only (old and other-farm excluded)', format($q$ select 1 where (get_farm_overview(%L)->'finance'->>'expense_month')::numeric = %s $q$, :'FA', :e0 + 40), 1);
select t_rows('income this month: +250', format($q$ select 1 where (get_farm_overview(%L)->'finance'->>'income_month')::numeric = %s $q$, :'FA', :inc0 + 250), 1);
select t_rows('equipment needing attention: +1', format($q$ select 1 where (get_farm_overview(%L)->'equipment'->>'attention')::int = %s $q$, :'FA', :q0 + 1), 1);
select t_rows('six months of finance, oldest first', format($q$ select 1 where jsonb_array_length(get_farm_overview(%L)->'finance'->'months') = 6 and (get_farm_overview(%L)->'finance'->'months'->0->>'month') < (get_farm_overview(%L)->'finance'->'months'->5->>'month') $q$, :'FA', :'FA', :'FA'), 1);
select t_rows('the old expense lands in its own month, not this one', format($q$ select 1 where (select sum((m->>'expenses')::numeric) from jsonb_array_elements(get_farm_overview(%L)->'finance'->'months') m) >= 1039 $q$, :'FA'), 1);

\echo '== 3 orders and approvals'
reset role;
select set_config('request.jwt.claim.sub','',false);
insert into customers(id,farm_id,name,email) values ('c1000000-0000-0000-0000-0000000000a1',:'FA','Cust','c@x.com') on conflict do nothing;
insert into orders(farm_id,order_number,customer_id,order_date,status,payment_status,delivery_method) values
 (:'FA','O-T1','c1000000-0000-0000-0000-0000000000a1',current_date,'Pending','Pending Payment','Pickup'),
 (:'FA','O-T2','c1000000-0000-0000-0000-0000000000a1',current_date,'Cancelled','Refunded','Pickup'),
 (:'FA','O-T3','c1000000-0000-0000-0000-0000000000a1',current_date-1,'Processing','Paid','Delivery');
select t_as(:'MGR');
select t_rows('orders today: cancelled excluded', format($q$ select 1 where (get_farm_overview(%L)->'orders'->>'today')::int = %s $q$, :'FA', :ot0 + 1), 1);
select t_rows('orders to fulfil: pending + processing', format($q$ select 1 where (get_farm_overview(%L)->'orders'->>'to_fulfil')::int = %s $q$, :'FA', :of0 + 2), 1);

reset role;
select set_config('request.jwt.claim.sub','',false);
insert into harvests(farm_id,code,harvest_date,quantity,unit,recorded_by) values (:'FA','OV-H1',current_date,10,'kg',:'WRK'),(:'FA','OV-H2',current_date,10,'kg',:'MGR');
select t_as(:'MGR');
select t_rows('manager can decide on the worker''s harvest but not their own', format($q$ select 1 where (get_farm_overview(%L)->'approvals'->>'to_decide')::int = 1 $q$, :'FA'), 1);
select t_as(:'OWN');
select t_rows('owner can decide on both', format($q$ select 1 where (get_farm_overview(%L)->'approvals'->>'to_decide')::int = 2 $q$, :'FA'), 1);
