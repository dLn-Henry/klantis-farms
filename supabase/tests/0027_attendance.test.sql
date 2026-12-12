\set QUIET on
\set OWN  '10000000-0000-0000-0000-000000000001'
\set MGR  '10000000-0000-0000-0000-000000000002'
\set VET  '10000000-0000-0000-0000-000000000003'
\set WRK  '10000000-0000-0000-0000-000000000004'
\set ACCT '10000000-0000-0000-0000-000000000005'
\set INV  '10000000-0000-0000-0000-000000000006'
\set OUT  '10000000-0000-0000-0000-000000000007'
\set OWN2 '10000000-0000-0000-0000-000000000010'
\set WRK2 '10000000-0000-0000-0000-000000000014'
\set AUD  '10000000-0000-0000-0000-000000000015'
\set FA 'f0000000-0000-0000-0000-000000000001'

-- harness grants EXECUTE on everything; restore the real privileges of internal functions
revoke execute on function notify(uuid,uuid,text,text,text,text,text,uuid,text,uuid,text,boolean),
  notify_permission_holders(uuid,text,uuid,text,text,text,text,text,uuid,text,uuid,text),
  week_is_locked(uuid,uuid,timestamptz), check_shift_times(uuid,uuid,timestamptz,timestamptz,uuid) from public, anon, authenticated;
revoke execute on function clock_in(uuid), clock_out(uuid), submit_timesheet(uuid,date),
  add_manual_attendance(uuid,uuid,timestamptz,timestamptz,text), adjust_attendance(uuid,timestamptz,timestamptz,text),
  refresh_my_notifications(), get_farm_overview(uuid) from public, anon;
truncate notifications;
select set_config('request.jwt.claim.sub','',false);
select week_start_of(current_date - 7) as LW \gset
select week_start_of(current_date) as TW \gset

\echo '== 1 week arithmetic'
select t_rows('Monday stays Monday', $q$ select 1 where week_start_of(date '2026-08-10') = date '2026-08-10' $q$, 1);
select t_rows('Sunday belongs to the week before', $q$ select 1 where week_start_of(date '2026-08-16') = date '2026-08-10' $q$, 1);
select t_rows('week_start is always a Monday', $q$ select 1 where extract(isodow from week_start_of(current_date - 3)) = 1 $q$, 1);

\echo '== 2 who may clock'
select t_as(:'VET');
select t_fail('a vet cannot clock in', format($q$ select clock_in(%L) $q$, :'FA'), 'permission');
select t_as(:'AUD');
select t_fail('an auditor cannot clock in', format($q$ select clock_in(%L) $q$, :'FA'), 'permission');
select t_as(:'OUT');
select t_fail('an outsider cannot clock in', format($q$ select clock_in(%L) $q$, :'FA'), 'permission');
select t_anon();
select t_fail('anon cannot call clock_in', format($q$ select clock_in(%L) $q$, :'FA'), 'permission denied');
select t_as(:'OWN2');
select t_fail('another farm''s owner cannot clock in here', format($q$ select clock_in(%L) $q$, :'FA'), 'permission');

\echo '== 3 clocking in and out (database time)'
select t_as(:'WRK');
select t_ok('worker clocks in', format($q$ select clock_in(%L) $q$, :'FA'));
select t_fail('cannot clock in twice', format($q$ select clock_in(%L) $q$, :'FA'), 'already clocked in');
select t_rows('the start time is the database''s now', $q$ select 1 from attendance_records where user_id=auth.uid() and clock_out is null and clock_in > now() - interval '2 minutes' and clock_in <= now() and source='Clocked' $q$, 1);
select t_affects('cannot edit times directly', $q$ update attendance_records set clock_in = now() - interval '5 hours' $q$, 0);
select t_affects('cannot delete a shift', $q$ delete from attendance_records $q$, 0);
select t_fail('cannot insert a shift directly', format($q$ insert into attendance_records(farm_id,user_id,clock_in,clock_out) values (%L,auth.uid(),now()-interval '3 hours',now()-interval '1 hour') $q$, :'FA'), 'row-level security');
select t_ok('worker clocks out', format($q$ select clock_out(%L) $q$, :'FA'));
select t_fail('cannot clock out twice', format($q$ select clock_out(%L) $q$, :'FA'), 'not clocked in');
select t_rows('the shift is closed', $q$ select 1 from attendance_records where user_id=auth.uid() and clock_out is not null $q$, 1);
select t_ok('worker can clock in again after clocking out', format($q$ select clock_in(%L) $q$, :'FA'));
select t_ok('and out', format($q$ select clock_out(%L) $q$, :'FA'));

\echo '== 4 privacy'
select t_rows('worker sees their own shifts', 'select 1 from attendance_records', 2);
select t_as(:'ACCT'); select t_rows('another worker sees none of them', 'select 1 from attendance_records', 0);
select t_as(:'VET'); select t_rows('vet sees none', 'select 1 from attendance_records', 0);
select t_as(:'MGR'); select t_rows('manager sees everyone''s', 'select 1 from attendance_records', 2);
select t_as(:'AUD'); select t_rows('auditor sees everyone''s (read only)', 'select 1 from attendance_records', 2);
select t_affects('auditor cannot change anything', $q$ update attendance_records set clock_out = now() $q$, 0);
select t_as(:'OUT'); select t_rows('outsider sees none', 'select 1 from attendance_records', 0);
select t_as(:'OWN2'); select t_rows('other farm sees none', 'select 1 from attendance_records', 0);
select t_anon(); select t_rows('anon sees none', 'select 1 from attendance_records', 0);

\echo '== 5 forgotten clock-out'
reset role; select set_config('request.jwt.claim.sub','',false);
insert into attendance_records(farm_id,user_id,clock_in,source) values (:'FA', :'WRK2', now() - interval '20 hours', 'Clocked');
select t_as(:'WRK2');
select t_fail('a shift open for over 16 hours cannot simply be closed', format($q$ select clock_out(%L) $q$, :'FA'), '16 hours');
select t_ok('refresh creates a reminder', $q$ select refresh_my_notifications() $q$);
select t_rows('"still clocked in" reminder', $q$ select 1 from notifications where type_key='shift_still_open' $q$, 1);
select t_ok('refresh again', $q$ select refresh_my_notifications() $q$);
select t_rows('only once', $q$ select 1 from notifications where type_key='shift_still_open' $q$, 1);
select set_config('t.open_id', (select id::text from attendance_records where user_id = :'WRK2' and clock_out is null), false);

\echo '== 6 manager corrections'
select t_as(:'MGR');
select t_fail('a reason is required', format($q$ select adjust_attendance(%L::uuid, now()-interval '20 hours', now()-interval '14 hours', '') $q$, current_setting('t.open_id')), 'reason');
select t_ok('manager closes the forgotten shift', format($q$ select adjust_attendance(%L::uuid, now()-interval '20 hours', now()-interval '14 hours', 'Forgot to clock out') $q$, current_setting('t.open_id')));
select t_rows('the correction is recorded with old and new values', format($q$ select 1 from attendance_adjustments where record_id=%L and kind='Adjusted' and old_clock_out is null and new_clock_out is not null and reason='Forgot to clock out' $q$, current_setting('t.open_id')), 1);
select t_as(:'WRK2');
select t_rows('the person can see the correction to their own shift', 'select 1 from attendance_adjustments', 1);
select t_as(:'ACCT'); select t_rows('another worker cannot', 'select 1 from attendance_adjustments', 0);
select t_as(:'WRK');
select t_fail('a worker cannot add hours for anyone', format($q$ select add_manual_attendance(%L,%L,now()-interval '30 hours',now()-interval '24 hours','x y z') $q$, :'FA', :'WRK2'), 'permission');
select t_fail('a worker cannot adjust a shift', format($q$ select adjust_attendance(%L::uuid, now()-interval '20 hours', now()-interval '15 hours', 'self serve') $q$, current_setting('t.open_id')), 'permission');
select t_as(:'MGR');
select t_fail('cannot add hours for yourself', format($q$ select add_manual_attendance(%L,%L,now()-interval '30 hours',now()-interval '24 hours','my own') $q$, :'FA', :'MGR'), 'your own');
select t_fail('cannot add a shift in the future', format($q$ select add_manual_attendance(%L,%L,now()-interval '1 hour',now()+interval '3 hours','future') $q$, :'FA', :'WRK2'), 'future');
select t_fail('cannot add a shift over 16 hours', format($q$ select add_manual_attendance(%L,%L,now()-interval '40 hours',now()-interval '20 hours','too long') $q$, :'FA', :'WRK2'), '16 hours');
select t_fail('cannot add a shift that ends before it starts', format($q$ select add_manual_attendance(%L,%L,now()-interval '5 hours',now()-interval '9 hours','backwards') $q$, :'FA', :'WRK2'), 'end after');
select t_fail('cannot add a shift over 90 days old', format($q$ select add_manual_attendance(%L,%L,now()-interval '100 days',now()-interval '100 days' + interval '4 hours','ancient') $q$, :'FA', :'WRK2'), '90 days');
select t_fail('cannot add for someone outside the farm', format($q$ select add_manual_attendance(%L,%L,now()-interval '30 hours',now()-interval '24 hours','not a member') $q$, :'FA', :'OUT'), 'active member');
select t_fail('cannot overlap an existing shift', format($q$ select add_manual_attendance(%L,%L,now()-interval '18 hours',now()-interval '16 hours','overlaps') $q$, :'FA', :'WRK2'), 'overlaps');
select t_fail('a reason is required to add hours', format($q$ select add_manual_attendance(%L,%L,now()-interval '60 hours',now()-interval '54 hours','') $q$, :'FA', :'WRK2'), 'reason');

\echo '== 7 last week: add missed shifts, then submit'
select t_ok('manager adds Monday 08:00-16:00 for the worker', format($q$ select add_manual_attendance(%L,%L,(%L || ' 08:00+00')::timestamptz,(%L || ' 16:00+00')::timestamptz,'Forgot to clock in') $q$, :'FA', :'WRK', :'lw', :'lw'));
select t_ok('and Tuesday 08:00-15:30', format($q$ select add_manual_attendance(%L,%L,((%L::date + 1)::text || ' 08:00+00')::timestamptz,((%L::date + 1)::text || ' 15:30+00')::timestamptz,'Forgot to clock in') $q$, :'FA', :'WRK', :'lw', :'lw'));
select t_rows('manual shifts are marked Manual', format($q$ select 1 from attendance_records where user_id=%L and source='Manual' $q$, :'WRK'), 2);
select t_as(:'WRK');
select t_fail('must submit the Monday of a week', format($q$ select submit_timesheet(%L, %L::date + 1) $q$, :'FA', :'lw'), 'Monday');
select t_fail('cannot submit a week that has not started', format($q$ select submit_timesheet(%L, %L::date + 14) $q$, :'FA', :'tw'), 'started');
select t_fail('cannot submit a week with no hours', format($q$ select submit_timesheet(%L, %L::date - 14) $q$, :'FA', :'lw'), 'no recorded hours');
select t_ok('worker submits last week', format($q$ select submit_timesheet(%L, %L::date) $q$, :'FA', :'lw'));
select t_rows('total is 15h30 = 930 minutes, status Submitted, code TS-', format($q$ select 1 from timesheets where user_id=auth.uid() and week_start=%L and total_minutes=930 and status='Submitted' and code like 'TS-%%' $q$, :'lw'), 1);
select t_fail('cannot submit the same week twice', format($q$ select submit_timesheet(%L, %L::date) $q$, :'FA', :'lw'), 'already been submitted');
select t_affects('cannot edit the hours', $q$ update timesheets set total_minutes = 9999 $q$, 0);
select t_affects('cannot delete the timesheet', $q$ delete from timesheets $q$, 0);
select t_as(:'MGR');
select t_fail('a submitted week is locked: no added shift', format($q$ select add_manual_attendance(%L,%L,((%L::date + 2)::text || ' 08:00+00')::timestamptz,((%L::date + 2)::text || ' 12:00+00')::timestamptz,'late add') $q$, :'FA', :'WRK', :'lw', :'lw'), 'locked');
select t_fail('...and no correction', format($q$ select adjust_attendance(id, clock_in, clock_out - interval '1 hour', 'trim') from attendance_records where user_id=%L and source='Manual' and clock_in::date=%L::date $q$, :'WRK', :'lw'), 'locked');
select t_fail('cannot edit the total even as a reviewer', $q$ update timesheets set total_minutes = 1000 $q$, 'can''t be edited');

\echo '== 8 the approval queue'
select t_rows('manager sees it and can decide', format($q$ select 1 from approval_queue where entity_type='timesheet' and can_decide and summary like '%%15h 30m%%' $q$), 1);
select t_as(:'WRK');
select t_rows('the worker sees their own, but cannot decide', $q$ select 1 from approval_queue where entity_type='timesheet' and not can_decide $q$, 1);
select t_affects('the worker cannot approve their own (no row they may update)', $q$ update timesheets set status='Approved' $q$, 0);
select t_as(:'ACCT'); select t_rows('another worker sees nothing', $q$ select 1 from approval_queue where entity_type='timesheet' $q$, 0);
select t_as(:'INV'); select t_rows('inventory officer sees nothing', $q$ select 1 from approval_queue where entity_type='timesheet' $q$, 0);
select t_as(:'OWN');
select t_rows('owners were told it was submitted', $q$ select 1 from notifications where type_key='timesheet_submitted' $q$, 1);
select t_as(:'MGR');
select t_rows('managers were told too', $q$ select 1 from notifications where type_key='timesheet_submitted' $q$, 1);
select t_as(:'WRK');
select t_rows('the submitter was not told about their own', $q$ select 1 from notifications where type_key='timesheet_submitted' $q$, 0);

\echo '== 9 decisions: reason, stamp, request changes, resubmit, approve, final'
select t_as(:'MGR');
select t_fail('changes need a reason', $q$ update timesheets set status='Changes Requested' $q$, 'reason');
select t_fail('reject needs a reason', $q$ update timesheets set status='Rejected' $q$, 'reason');
select t_ok('manager requests changes (and tries to forge the reviewer)', format($q$ update timesheets set status='Changes Requested', review_note='Tuesday ended at 17:00', reviewed_by=%L $q$, :'OWN'));
select t_rows('reviewer stamped by the database', format($q$ select 1 from timesheets where status='Changes Requested' and reviewed_by=%L and reviewed_at is not null $q$, :'MGR'), 1);
select t_as(:'WRK');
select t_rows('worker told, with the reason', $q$ select 1 from notifications where type_key='timesheet_reviewed' and body='Tuesday ended at 17:00' and severity='warning' $q$, 1);
select t_as(:'MGR');
select t_ok('changes requested unlocks the week: manager fixes Tuesday', format($q$ select adjust_attendance(id, clock_in, ((%L::date + 1)::text || ' 17:00+00')::timestamptz, 'Per the worker, finished at 17:00') from attendance_records where user_id=%L and clock_in::date=(%L::date + 1) $q$, :'lw', :'WRK', :'lw'));
select t_as(:'WRK');
select t_ok('worker resubmits', format($q$ select submit_timesheet(%L, %L::date) $q$, :'FA', :'lw'));
select t_rows('total recomputed (8h + 9h = 1020 min), note cleared', format($q$ select 1 from timesheets where week_start=%L and total_minutes=1020 and status='Submitted' and review_note is null and reviewed_by is null $q$, :'lw'), 1);
select t_as(:'MGR');
select t_rows('reviewers told of the resubmission', $q$ select 1 from notifications where title like 'Timesheet resubmitted:%' $q$, 1);
select t_as(:'OWN');
select t_ok('owner approves', $q$ update timesheets set status='Approved' $q$);
select t_as(:'WRK');
select t_rows('worker told it was approved', $q$ select 1 from notifications where type_key='timesheet_reviewed' and severity='success' $q$, 1);
select t_as(:'MGR');
select t_fail('approved is final', $q$ update timesheets set status='Rejected', review_note='oops' $q$, 'not waiting');
select t_fail('approved week stays locked', format($q$ select add_manual_attendance(%L,%L,((%L::date + 3)::text || ' 08:00+00')::timestamptz,((%L::date + 3)::text || ' 12:00+00')::timestamptz,'late add') $q$, :'FA', :'WRK', :'lw', :'lw'), 'locked');

\echo '== 10 history'
select t_as(:'WRK');
select t_rows('worker sees their timesheet history (submitted, changes, resubmitted, approved)', $q$ select 1 from approval_events where entity_type='timesheet' $q$, 4);
select t_rows('the reason is kept', $q$ select 1 from approval_events where entity_type='timesheet' and event='Changes Requested' and note='Tuesday ended at 17:00' $q$, 1);
select t_as(:'ACCT'); select t_rows('another worker sees none', $q$ select 1 from approval_events where entity_type='timesheet' $q$, 0);
select t_as(:'MGR'); select t_rows('manager sees it', $q$ select 1 from approval_events where entity_type='timesheet' $q$, 4);
select t_as(:'AUD'); select t_rows('auditor sees it', $q$ select 1 from approval_events where entity_type='timesheet' $q$, 4);
select t_as(:'MGR');
select t_affects('attendance history cannot be rewritten', $q$ update attendance_adjustments set reason='changed' $q$, 0);
select t_affects('or deleted', $q$ delete from attendance_adjustments $q$, 0);
reset role; select set_config('request.jwt.claim.sub','',false);
select t_fail('even a superuser cannot', $q$ update attendance_adjustments set reason='changed' $q$, 'can''t be changed');

\echo '== 11 a manager''s own hours need someone else'
select t_as(:'OWN');
select t_ok('owner adds a shift for the manager', format($q$ select add_manual_attendance(%L,%L,(%L || ' 09:00+00')::timestamptz,(%L || ' 13:00+00')::timestamptz,'Manager worked a half day') $q$, :'FA', :'MGR', :'lw', :'lw'));
select t_as(:'MGR');
select t_fail('manager cannot adjust their own shift', format($q$ select adjust_attendance(id, clock_in, clock_out + interval '1 hour', 'more hours') from attendance_records where user_id=%L $q$, :'MGR'), 'your own');
select t_ok('manager submits their own week', format($q$ select submit_timesheet(%L, %L::date) $q$, :'FA', :'lw'));
select t_affects('manager cannot approve their own', format($q$ update timesheets set status='Approved' where user_id=%L $q$, :'MGR'), 0);
select t_rows('and sees it as not decidable', format($q$ select 1 from approval_queue where submitted_by=%L and not can_decide $q$, :'MGR'), 1);
select t_as(:'OWN');
select t_rows('the owner can decide it', format($q$ select 1 from approval_queue where submitted_by=%L and can_decide $q$, :'MGR'), 1);

\echo '== 12 locked current week blocks clocking in'
select t_as(:'INV');
select t_ok('inventory officer clocks in and out', format($q$ select clock_in(%L) $q$, :'FA'));
select t_fail('cannot submit while still clocked in', format($q$ select submit_timesheet(%L, %L::date) $q$, :'FA', :'tw'), 'still clocked in');
select t_ok('clocks out', format($q$ select clock_out(%L) $q$, :'FA'));
select t_fail('a zero-minute week has no hours to submit', format($q$ select submit_timesheet(%L, %L::date) $q$, :'FA', :'tw'), 'no recorded hours');
select t_as(:'MGR');
select t_ok('manager adds a short real shift for them', format($q$ select add_manual_attendance(%L,%L,now()-interval '4 minutes',now()-interval '2 minutes','Short job') $q$, :'FA', :'INV'));
select t_as(:'INV');
select t_ok('submits this week early', format($q$ select submit_timesheet(%L, %L::date) $q$, :'FA', :'tw'));
select t_fail('now cannot clock in again this week', format($q$ select clock_in(%L) $q$, :'FA'), 'already been submitted');

\echo '== 13 the overview'
select t_as(:'MGR');
select t_rows('manager sees the workforce section', format($q$ select 1 where get_farm_overview(%L) ? 'workforce' $q$, :'FA'), 1);
select t_as(:'WRK');
select t_rows('worker does not', format($q$ select 1 where get_farm_overview(%L) ? 'workforce' $q$, :'FA'), 0);
select t_as(:'OWN');
select t_rows('owner: approvals include the timesheets waiting', format($q$ select 1 where (get_farm_overview(%L)->'approvals'->>'to_decide')::int >= 2 $q$, :'FA'), 1);
