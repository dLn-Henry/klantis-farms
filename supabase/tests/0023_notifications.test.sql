\set QUIET on
\set OWN  '10000000-0000-0000-0000-000000000001'
\set MGR  '10000000-0000-0000-0000-000000000002'
\set VET  '10000000-0000-0000-0000-000000000003'
\set WRK  '10000000-0000-0000-0000-000000000004'
\set INV  '10000000-0000-0000-0000-000000000006'
\set OUT  '10000000-0000-0000-0000-000000000007'
\set SUSP '10000000-0000-0000-0000-000000000009'
\set OWN2 '10000000-0000-0000-0000-000000000010'
\set WRK2 '10000000-0000-0000-0000-000000000014'
\set FA 'f0000000-0000-0000-0000-000000000001'
\set T3 'e1000000-0000-0000-0000-000000000003'
\set T4 'e1000000-0000-0000-0000-000000000004'
\set T5 'e1000000-0000-0000-0000-000000000005'
\set A1 'd0000000-0000-0000-0000-000000000001'
\set ITEM 'b1000000-0000-0000-0000-000000000001'

-- harness.sql grants EXECUTE on every function (a test convenience); restore the
-- real privileges of the internal functions so the permission tests are truthful.
revoke execute on function notify(uuid,uuid,text,text,text,text,text,uuid,text,uuid,text,boolean),
  notify_permission_holders(uuid,text,uuid,text,text,text,text,text,uuid,text,uuid,text) from public, anon, authenticated;
revoke execute on function refresh_my_notifications() from public, anon;
truncate notifications;  -- ignore whatever the seed data produced

\echo '== 1 assignment notifications'
select t_as(:'MGR');
select t_ok('manager assigns INV to T5', format($q$ insert into task_assignees(task_id,user_id,assigned_by) values (%L,%L,auth.uid()) $q$, :'T5', :'INV'));
select t_ok('manager assigns themselves (no ping)', format($q$ insert into task_assignees(task_id,user_id,assigned_by) values (%L,%L,auth.uid()) $q$, :'T5', :'MGR'));
select t_as(:'INV');
select t_rows('INV got one task_assigned', $q$ select 1 from notifications where type_key='task_assigned' $q$, 1);
select t_rows('link points to the task', format($q$ select 1 from notifications where link='/dashboard/tasks/%s' $q$, :'T5'), 1);
select t_as(:'MGR');
select t_rows('self-assignment produced nothing for manager', $q$ select 1 from notifications where type_key='task_assigned' $q$, 0);
select t_ok('assignee removed', format($q$ delete from task_assignees where task_id=%L and user_id=%L $q$, :'T5', :'INV'));
select t_ok('assigned again', format($q$ insert into task_assignees(task_id,user_id,assigned_by) values (%L,%L,auth.uid()) $q$, :'T5', :'INV'));
select t_as(:'INV');
select t_rows('de-duplicated: still one unread', $q$ select 1 from notifications where type_key='task_assigned' $q$, 1);

\echo '== 2 privacy and forgery'
select t_as(:'WRK');
select t_rows('worker does not see INV''s notification', $q$ select 1 from notifications $q$, 0);
select t_fail('cannot insert a notification', format($q$ insert into notifications(farm_id,recipient_id,type_key,severity,title) values (%L,%L,'task_assigned','info','hi') $q$, :'FA', :'WRK'), 'row-level security');
select t_fail('cannot call notify()', format($q$ select notify(%L,%L,'task_assigned','info','x',null,null,null,null,null,null) $q$, :'FA', :'WRK'), 'permission denied');
select t_as(:'INV');
select t_fail('cannot edit a notification''s text', $q$ update notifications set title='forged' $q$, 'marked read or unread');
select t_fail('cannot repoint a link', $q$ update notifications set link='/dashboard/media' $q$, 'marked read or unread');
select t_fail('cannot hand it to someone else', format($q$ update notifications set recipient_id=%L $q$, :'WRK'), '');
select t_affects('INV marks theirs read', $q$ update notifications set read_at=now() $q$, 1);
select t_affects('...and unread again', $q$ update notifications set read_at=null $q$, 1);
select t_as(:'WRK');
select t_affects('worker cannot mark INV''s read', $q$ update notifications set read_at=now() $q$, 0);
select t_affects('worker cannot delete INV''s', $q$ delete from notifications $q$, 0);
select t_as(:'OUT'); select t_rows('outsider sees none', $q$ select 1 from notifications $q$, 0);
select t_as(:'OWN2'); select t_rows('other farm''s owner sees none', $q$ select 1 from notifications $q$, 0);
select t_anon();     select t_rows('anon sees none', $q$ select 1 from notifications $q$, 0);
select t_fail('anon cannot refresh', $q$ select refresh_my_notifications() $q$, 'permission denied');
reset role;
select t_rows('suspended or non-members are never notified', format($q$ select 1 where notify(%L,%L,'task_assigned','info','x',null,null,null,null,null,null) is not null $q$, :'FA', :'OUT'), 0);

\echo '== 3 verification workflow (T4 needs verification, assigned to the owner)'
select t_as(:'OWN');
select t_ok('owner submits T4 for verification', format($q$ update tasks set status='Awaiting Verification' where id=%L $q$, :'T4'));
select t_rows('submitter is not told', $q$ select 1 from notifications where type_key='task_awaiting_verification' $q$, 0);
select t_as(:'MGR');
select t_rows('manager is asked to verify', $q$ select 1 from notifications where type_key='task_awaiting_verification' $q$, 1);
select t_ok('manager approves', format($q$ update tasks set status='Completed' where id=%L $q$, :'T4'));
select t_as(:'OWN');
select t_rows('submitter hears it was verified', $q$ select 1 from notifications where type_key='task_verified' and severity='success' $q$, 1);

select t_as(:'MGR');
select t_ok('manager creates T6 needing verification', $q$ insert into tasks(id,farm_id,title,created_by,requires_verification) values ('e1000000-0000-0000-0000-000000000006','f0000000-0000-0000-0000-000000000001','T6 for rejection',auth.uid(),true) $q$);
select t_ok('assigns worker', $q$ insert into task_assignees(task_id,user_id,assigned_by) values ('e1000000-0000-0000-0000-000000000006','10000000-0000-0000-0000-000000000004',auth.uid()) $q$);
select t_as(:'WRK');
select t_ok('worker submits', $q$ update tasks set status='Awaiting Verification' where id='e1000000-0000-0000-0000-000000000006' $q$);
select t_as(:'MGR');
select t_ok('manager sends it back with a note', $q$ update tasks set status='In Progress', rejection_note='Count again' where id='e1000000-0000-0000-0000-000000000006' $q$);
select t_as(:'WRK');
select t_rows('worker is told, with the reason', $q$ select 1 from notifications where type_key='task_rejected' and body='Count again' and severity='warning' $q$, 1);

\echo '== 4 cancelled task'
select t_as(:'MGR');
select t_ok('manager cancels T3 (vet is assignee)', format($q$ update tasks set status='Cancelled' where id=%L $q$, :'T3'));
select t_as(:'VET');
select t_rows('vet told', $q$ select 1 from notifications where type_key='task_cancelled' $q$, 1);

\echo '== 5 veterinary'
select t_as(:'MGR');
select t_ok('manager assigns VET to animal', format($q$ insert into vet_assignments(farm_id,vet_user_id,animal_id,assigned_by,reason) values (%L,%L,%L,auth.uid(),'Limping') $q$, :'FA', :'VET', :'A1'));
select t_as(:'VET');
select t_rows('vet notified of assignment', $q$ select 1 from notifications where type_key='vet_assignment' $q$, 1);
select t_ok('vet submits a report', format($q$ insert into veterinary_reports(farm_id,animal_id,code,submitted_by,visit_date) values (%L,%L,'VET-N-1',auth.uid(),current_date) $q$, :'FA', :'A1'));
select t_rows('vet is not told about their own submission', $q$ select 1 from notifications where type_key='vet_report_submitted' $q$, 0);
select t_as(:'MGR');
select t_rows('manager asked to review', $q$ select 1 from notifications where type_key='vet_report_submitted' $q$, 1);
select t_as(:'WRK');
select t_rows('worker (no review permission) is not asked', $q$ select 1 from notifications where type_key='vet_report_submitted' $q$, 0);
select t_as(:'MGR');
select t_ok('manager approves', $q$ update veterinary_reports set status='Approved', reviewed_by=auth.uid(), reviewed_at=now() where code='VET-N-1' $q$);
select t_as(:'VET');
select t_rows('vet hears the outcome', $q$ select 1 from notifications where type_key='vet_report_reviewed' and severity='success' $q$, 1);

\echo '== 6 harvests'
select t_as(:'OWN');
select t_ok('owner records a harvest', format($q$ insert into harvests(farm_id,code,harvest_date,quantity,unit,recorded_by) values (%L,'H-N-1',current_date,100,'kg',auth.uid()) $q$, :'FA'));
select t_rows('recorder not asked to approve', $q$ select 1 from notifications where type_key='harvest_awaiting_approval' $q$, 0);
select t_as(:'MGR');
select t_rows('manager asked to approve', $q$ select 1 from notifications where type_key='harvest_awaiting_approval' $q$, 1);
select t_ok('manager approves', $q$ update harvests set status='Approved' where code='H-N-1' $q$);
select t_as(:'OWN');
select t_rows('recorder told', $q$ select 1 from notifications where type_key='harvest_approved' $q$, 1);

\echo '== 7 stock'
select t_as(:'INV');
select t_ok('use 35 kg', format($q$ insert into inventory_transactions(farm_id,inventory_item_id,transaction_type,quantity_change,created_by) values (%L,%L,'Consumption',-35,auth.uid()) $q$, :'FA', :'ITEM'));
select t_rows('low-stock warning', $q$ select 1 from notifications where type_key='low_stock' and severity='warning' $q$, 1);
select t_as(:'WRK');
select t_rows('worker (cannot adjust stock) not told', $q$ select 1 from notifications where type_key in ('low_stock','out_of_stock') $q$, 0);
select t_as(:'INV');
select t_ok('use the rest', format($q$ insert into inventory_transactions(farm_id,inventory_item_id,transaction_type,quantity_change,created_by) values (%L,%L,'Consumption',-15,auth.uid()) $q$, :'FA', :'ITEM'));
select t_rows('out-of-stock is critical', $q$ select 1 from notifications where type_key='out_of_stock' and severity='critical' $q$, 1);

\echo '== 8 preferences'
select t_as(:'WRK');
select t_ok('worker mutes "task assigned"', $q$ insert into notification_preferences(user_id,type_key,in_app) values (auth.uid(),'task_assigned',false) $q$);
select t_fail('cannot mute task_overdue', $q$ insert into notification_preferences(user_id,type_key,in_app) values (auth.uid(),'task_overdue',false) $q$, 'needs your attention');
select t_fail('cannot mute out_of_stock', $q$ insert into notification_preferences(user_id,type_key,in_app) values (auth.uid(),'out_of_stock',false) $q$, 'needs your attention');
select t_fail('cannot set someone else''s preference', format($q$ insert into notification_preferences(user_id,type_key,in_app) values (%L,'task_assigned',false) $q$, :'INV'), 'row-level security');
select t_fail('unknown type rejected', $q$ insert into notification_preferences(user_id,type_key,in_app) values (auth.uid(),'nope',false) $q$, 'foreign key');
select t_as(:'MGR');
select t_ok('manager creates T10', $q$ insert into tasks(id,farm_id,title,created_by) values ('e1000000-0000-0000-0000-000000000010','f0000000-0000-0000-0000-000000000001','T10 muted test',auth.uid()) $q$);
select t_ok('manager assigns WRK to T10', $q$ insert into task_assignees(task_id,user_id,assigned_by) values ('e1000000-0000-0000-0000-000000000010','10000000-0000-0000-0000-000000000004',auth.uid()) $q$);
select t_as(:'WRK');
select t_rows('muted: nothing arrives', $q$ select 1 from notifications where entity_id='e1000000-0000-0000-0000-000000000010' $q$, 0);
select t_as(:'INV');
select t_ok('INV mutes low_stock', $q$ insert into notification_preferences(user_id,type_key,in_app) values (auth.uid(),'low_stock',false) $q$);
select t_rows('others cannot read INV''s preferences', 'select 1 from notification_preferences', 1);
select t_as(:'WRK'); select t_rows('worker sees only their own preference', 'select 1 from notification_preferences', 1);

\echo '== 9 time-based reminders'
reset role;
select set_config('request.jwt.claim.sub','',false);  -- superuser seeding = no user session
insert into tasks(id,farm_id,title,created_by,due_date) values
 ('e1000000-0000-0000-0000-000000000007','f0000000-0000-0000-0000-000000000001','Overdue job','10000000-0000-0000-0000-000000000001', current_date - 3),
 ('e1000000-0000-0000-0000-000000000008','f0000000-0000-0000-0000-000000000001','Tomorrow job','10000000-0000-0000-0000-000000000001', current_date + 1),
 ('e1000000-0000-0000-0000-000000000009','f0000000-0000-0000-0000-000000000001','Far job','10000000-0000-0000-0000-000000000001', current_date + 20);
insert into task_assignees(task_id,user_id) values
 ('e1000000-0000-0000-0000-000000000007','10000000-0000-0000-0000-000000000014'),
 ('e1000000-0000-0000-0000-000000000008','10000000-0000-0000-0000-000000000014'),
 ('e1000000-0000-0000-0000-000000000009','10000000-0000-0000-0000-000000000014');
select t_as(:'WRK2');
select t_ok('refresh runs', $q$ select refresh_my_notifications() $q$);
select t_rows('one overdue', $q$ select 1 from notifications where type_key='task_overdue' $q$, 1);
select t_rows('one due soon', $q$ select 1 from notifications where type_key='task_due_soon' $q$, 1);
select t_ok('refresh again', $q$ select refresh_my_notifications() $q$);
select t_rows('no duplicates', $q$ select 1 from notifications where type_key in ('task_overdue','task_due_soon') $q$, 2);
select t_ok('read them all', $q$ update notifications set read_at=now() where read_at is null $q$);
select t_ok('refresh after reading', $q$ select refresh_my_notifications() $q$);
select t_rows('reminders do not nag again after being read', $q$ select 1 from notifications where type_key in ('task_overdue','task_due_soon') and read_at is not null $q$, 2);
select t_rows('and nothing new unread of those kinds', $q$ select 1 from notifications where type_key in ('task_overdue','task_due_soon') and read_at is null $q$, 0);
select t_ok('dismiss one', $q$ delete from notifications where type_key='task_due_soon' $q$);
select t_as(:'OUT'); select t_ok('outsider refresh creates nothing', $q$ select refresh_my_notifications() $q$);
select t_rows('...really nothing', $q$ select 1 from notifications $q$, 0);
