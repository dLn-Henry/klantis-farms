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

revoke execute on function send_farm_reminders(), reset_document_reminder() from public, anon, authenticated;
grant execute on function send_farm_reminders() to service_role;

\echo '== documents and reminders'
select set_config('request.jwt.claim.sub','',false);
select id as sp from species where name='Poultry' \gset
insert into animals (farm_id, tag, species_id, sex) values (:'FA','D-001',:'sp','Female') returning id as an \gset
insert into animal_records (farm_id, animal_id, kind, name, record_date, next_due) values (:'FA', :'an', 'Vaccination', 'Newcastle', current_date - 30, current_date + 3);
select t_as(:'OWN');
select t_affects('owner adds a document', format($q$insert into farm_documents (farm_id,title,category,storage_path,file_name,expires_on) values (%L,'Food permit','Permit',%L,'p.pdf',current_date+10)$q$, :'FA', :'FA' || '/a.pdf'), 1);
select t_fail('a file cannot point into another farm', format($q$insert into farm_documents (farm_id,title,category,storage_path,file_name) values (%L,'Other','Other','00000000-0000-0000-0000-000000000000/x.pdf','x.pdf')$q$, :'FA'), 'check');
select t_fail('the file path cannot be swapped', $q$update farm_documents set storage_path='x' where true$q$, 'permission denied');
select t_fail('users cannot trigger reminders', 'select send_farm_reminders()', 'permission denied');
reset role; select t_as(:'WRK');
select t_rows('a worker cannot read documents', 'select 1 from farm_documents', 0);
select t_fail('or add them', format($q$insert into farm_documents (farm_id,title,category,storage_path,file_name) values (%L,'Mine','Other',%L,'m.pdf')$q$, :'FA', :'FA' || '/m.pdf'), 'row-level');
reset role; select set_config('request.jwt.claim.sub','',false);
select t_rows('one reminder each for the permit and the vaccination', 'select 1 where send_farm_reminders() = 2', 1);
select t_rows('and never twice', 'select 1 where send_farm_reminders() = 0', 1);
select t_rows('managers were notified', $q$select distinct type_key from notifications where type_key in ('document_expiring','vaccination_due')$q$, 2);
update farm_documents set expires_on = current_date + 20 where true;
select t_rows('a new expiry date is reminded again', 'select 1 where send_farm_reminders() = 1', 1);
