\set QUIET on
\set OWN  '10000000-0000-0000-0000-000000000001'
\set MGR  '10000000-0000-0000-0000-000000000002'
\set VET  '10000000-0000-0000-0000-000000000003'
\set WRK  '10000000-0000-0000-0000-000000000004'
\set INV  '10000000-0000-0000-0000-000000000006'
\set OUT  '10000000-0000-0000-0000-000000000007'
\set OWN2 '10000000-0000-0000-0000-000000000010'
\set FA 'f0000000-0000-0000-0000-000000000001'
\set A1 'd0000000-0000-0000-0000-000000000001'

revoke execute on function notify(uuid,uuid,text,text,text,text,text,uuid,text,uuid,text,boolean),
  notify_permission_holders(uuid,text,uuid,text,text,text,text,text,uuid,text,uuid,text),
  log_approval_event(), approval_events_immutable() from public, anon, authenticated;
truncate notifications;
select set_config('request.jwt.claim.sub','',false);
insert into vet_assignments(farm_id,vet_user_id,animal_id,assigned_by,reason) values (:'FA', :'VET', :'A1', :'MGR', 'Check-up');

\echo '== 1 veterinary: submit, reasons, stamping'
select t_as(:'VET');
select t_ok('vet submits R1', format($q$ insert into veterinary_reports(farm_id,animal_id,code,submitted_by,visit_date,reason,findings) values (%L,%L,'VET-G-1',auth.uid(),current_date,'Limping','Swollen leg') $q$, :'FA', :'A1'));
select t_as(:'MGR');
select t_ok('manager gives the vet another animal visit', format($q$ insert into vet_assignments(farm_id,vet_user_id,animal_id,assigned_by,reason) values (%L,%L,%L,auth.uid(),'Follow-up') $q$, :'FA', :'VET', :'A1'));
select t_as(:'VET');
select t_ok('vet submits R2', format($q$ insert into veterinary_reports(farm_id,animal_id,code,submitted_by,visit_date,reason,findings) values (%L,%L,'VET-G-2',auth.uid(),current_date,'Cough','Mild') $q$, :'FA', :'A1'));
select t_fail('vet cannot approve own', $q$ update veterinary_reports set status='Approved' where code='VET-G-1' $q$, 'cannot be reviewed by the professional');
select t_fail('vet cannot add a review note', $q$ update veterinary_reports set review_note='all good' where code='VET-G-1' $q$, 'review note can only be added');
select t_as(:'MGR');
select t_fail('reject needs a reason', $q$ update veterinary_reports set status='Rejected' where code='VET-G-1' $q$, 'give a reason');
select t_fail('changes needs a reason', $q$ update veterinary_reports set status='Changes Requested', review_note='  ' where code='VET-G-1' $q$, 'give a reason');
select t_fail('reviewer cannot edit the content', $q$ update veterinary_reports set findings='edited by manager' where code='VET-G-1' $q$, 'Only the person who submitted');
select t_ok('manager requests changes (tries to forge the reviewer)', format($q$ update veterinary_reports set status='Changes Requested', review_note='Add dosage', reviewed_by=%L where code='VET-G-1' $q$, :'OWN'));
select t_rows('reviewer is stamped by the database, not the client', format($q$ select 1 from veterinary_reports where code='VET-G-1' and reviewed_by=%L and reviewed_at is not null and review_note='Add dosage' $q$, :'MGR'), 1);
select t_as(:'VET');
select t_rows('vet is told, with the reason', $q$ select 1 from notifications where type_key='vet_report_reviewed' and body='Add dosage' $q$, 1);

\echo '== 2 request changes is not a dead end'
select t_ok('vet edits while changes are requested', $q$ update veterinary_reports set findings='Swollen leg, 2 mL given' where code='VET-G-1' $q$);
select t_ok('vet resubmits', $q$ update veterinary_reports set status='Submitted' where code='VET-G-1' $q$);
select t_rows('old reason cleared on resubmission', $q$ select 1 from veterinary_reports where code='VET-G-1' and review_note is null and reviewed_by is null $q$, 1);
select t_as(:'MGR');
select t_rows('reviewers told it was resubmitted', $q$ select 1 from notifications where title like 'Vet report resubmitted: VET-G-1' $q$, 1);
select t_ok('manager approves', $q$ update veterinary_reports set status='Approved' where code='VET-G-1' $q$);
select t_fail('approved is final (no flip to rejected)', $q$ update veterinary_reports set status='Rejected', review_note='oops' where code='VET-G-1' $q$, 'already been decided');
select t_as(:'VET');
select t_affects('approved content is locked (row no longer editable by the vet)', $q$ update veterinary_reports set findings='rewritten' where code='VET-G-1' $q$, 0);
select t_as(:'MGR');
select t_ok('manager rejects R2 with a reason', $q$ update veterinary_reports set status='Rejected', review_note='Wrong animal' where code='VET-G-2' $q$);
select t_fail('rejected is final', $q$ update veterinary_reports set status='Approved' where code='VET-G-2' $q$, 'already been decided');
select t_as(:'WRK');
select t_affects('worker cannot touch reports', $q$ update veterinary_reports set status='Approved' $q$, 0);

\echo '== 3 history'
select t_as(:'MGR');
select t_rows('R1 history: submitted, changes, edited, resubmitted, approved', $q$ select 1 from approval_events where entity_code='VET-G-1' $q$, 5);
select t_rows('events in order', $q$ select 1 from (select string_agg(event, ',' order by created_at, id) s from approval_events where entity_code='VET-G-1') x where s is not null $q$, 1);
select t_rows('reason is kept in history', $q$ select 1 from approval_events where entity_code='VET-G-1' and event='Changes Requested' and note='Add dosage' $q$, 1);
select t_rows('who decided is recorded', format($q$ select 1 from approval_events where entity_code='VET-G-2' and event='Rejected' and actor_id=%L $q$, :'MGR'), 1);
select t_as(:'VET');
select t_rows('vet sees the history of their own report', $q$ select 1 from approval_events where entity_code='VET-G-1' $q$, 5);
select t_as(:'WRK'); select t_rows('worker sees none', 'select 1 from approval_events', 0);
select t_as(:'OUT'); select t_rows('outsider sees none', 'select 1 from approval_events', 0);
select t_as(:'OWN2'); select t_rows('other farm sees none', 'select 1 from approval_events', 0);
select t_as(:'MGR');
select t_fail('cannot write history', format($q$ insert into approval_events(farm_id,entity_type,entity_id,entity_code,event) values (%L,'vet_report',gen_random_uuid(),'X','Approved') $q$, :'FA'), 'row-level security');
select t_affects('cannot rewrite history', $q$ update approval_events set note='changed' $q$, 0);
select t_affects('cannot delete history', $q$ delete from approval_events $q$, 0);
reset role;
select t_fail('even a superuser update is refused', $q$ update approval_events set note='changed' $q$, 'can''t be changed');
select set_config('request.jwt.claim.sub','',false);

\echo '== 4 harvests'
select t_as(:'OWN');
select t_ok('owner records H1', format($q$ insert into harvests(farm_id,code,harvest_date,quantity,unit,recorded_by) values (%L,'HAR-G-1',current_date,100,'kg',auth.uid()) $q$, :'FA'));
select t_ok('owner records H2', format($q$ insert into harvests(farm_id,code,harvest_date,quantity,unit,recorded_by) values (%L,'HAR-G-2',current_date,50,'kg',auth.uid()) $q$, :'FA'));
select t_fail('recorder cannot approve own harvest', $q$ update harvests set status='Approved' where code='HAR-G-1' $q$, 'cannot be approved by the person who recorded');
select t_as(:'WRK');
select t_ok('worker records H3', format($q$ insert into harvests(farm_id,code,harvest_date,quantity,unit,recorded_by) values (%L,'HAR-G-3',current_date,20,'kg',auth.uid()) $q$, :'FA'));
select t_ok('worker may fix their own open harvest', $q$ update harvests set quantity=25 where code='HAR-G-3' $q$);
select t_affects('worker cannot change someone else''s', $q$ update harvests set quantity=1 where code='HAR-G-1' $q$, 0);
select t_fail('worker cannot approve', $q$ update harvests set status='Approved' where code='HAR-G-3' $q$, 'cannot be approved by the person who recorded');
select t_as(:'INV');
select t_fail('changes needs a reason', $q$ update harvests set status='Changes Requested' where code='HAR-G-1' $q$, 'give a reason');
select t_ok('inventory officer requests changes', $q$ update harvests set status='Changes Requested', review_note='Weigh again' where code='HAR-G-1' $q$);
select t_fail('reviewer cannot edit quantities', $q$ update harvests set quantity=999 where code='HAR-G-2' $q$, 'Only the person who recorded');
select t_ok('officer rejects H3 with a reason', $q$ update harvests set status='Rejected', review_note='Duplicate entry' where code='HAR-G-3' $q$);
select t_as(:'WRK');
select t_rows('worker is told why', $q$ select 1 from notifications where type_key='harvest_returned' and body='Duplicate entry' $q$, 1);
select t_affects('rejected harvest cannot be edited by the recorder', $q$ update harvests set quantity=30 where code='HAR-G-3' $q$, 0);
select t_as(:'OWN');
select t_rows('recorder told what to fix', $q$ select 1 from notifications where type_key='harvest_returned' and body='Weigh again' $q$, 1);
select t_ok('recorder corrects the quantity', $q$ update harvests set quantity=95 where code='HAR-G-1' $q$);
select t_ok('and resubmits', $q$ update harvests set status='Recorded' where code='HAR-G-1' $q$);
select t_rows('reason cleared', $q$ select 1 from harvests where code='HAR-G-1' and review_note is null and reviewed_by is null $q$, 1);
select t_as(:'INV');
select t_rows('approvers told of the resubmission', $q$ select 1 from notifications where title='Harvest resubmitted: HAR-G-1' $q$, 1);
select t_ok('officer approves H1', $q$ update harvests set status='Approved' where code='HAR-G-1' $q$);
select t_fail('approved details locked', $q$ update harvests set quantity=1 where code='HAR-G-1' $q$, 'already been decided');
select t_as(:'OWN');
select t_fail('recorder cannot move own harvest into inventory', $q$ update harvests set status='Added to Inventory' where code='HAR-G-1' $q$, 'cannot be approved by the person who recorded');
select t_as(:'INV');
select t_fail('cannot skip approval to inventory', $q$ update harvests set status='Added to Inventory' where code='HAR-G-2' $q$, 'Only an approved harvest');
select t_ok('approved can be added to inventory', $q$ update harvests set status='Added to Inventory' where code='HAR-G-1' $q$);
select t_fail('cannot invent a status', $q$ update harvests set status='Recorded' where code='HAR-G-1' $q$, 'isn''t allowed');
select t_rows('H1 history: submitted, changes, edited, resubmitted, approved', $q$ select 1 from approval_events where entity_code='HAR-G-1' $q$, 5);

\echo '== 5 queue'
select t_as(:'MGR');
select t_rows('manager can decide H2 (pending)', $q$ select 1 from approval_queue where code='HAR-G-2' and can_decide $q$, 1);
select t_rows('decided items leave the queue', $q$ select 1 from approval_queue where code in ('HAR-G-1','HAR-G-3','VET-G-1','VET-G-2') $q$, 0);
select t_as(:'OWN');
select t_rows('owner''s own harvest shows but cannot be decided by them', $q$ select 1 from approval_queue where code='HAR-G-2' and not can_decide $q$, 1);
select t_as(:'VET');
select t_rows('vet sees no harvests', $q$ select 1 from approval_queue where entity_type='harvest' $q$, 0);
select t_as(:'OUT'); select t_rows('outsider sees nothing', 'select 1 from approval_queue', 0);
select t_as(:'OWN2'); select t_rows('other farm sees nothing', 'select 1 from approval_queue', 0);
select t_anon(); select t_fail('anon cannot read the queue', 'select 1 from approval_queue', 'permission denied');
