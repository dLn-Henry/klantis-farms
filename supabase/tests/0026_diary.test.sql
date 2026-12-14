\set QUIET on
\set OWN  '10000000-0000-0000-0000-000000000001'
\set MGR  '10000000-0000-0000-0000-000000000002'
\set VET  '10000000-0000-0000-0000-000000000003'
\set WRK  '10000000-0000-0000-0000-000000000004'
\set ACCT '10000000-0000-0000-0000-000000000005'
\set INV  '10000000-0000-0000-0000-000000000006'
\set OUT  '10000000-0000-0000-0000-000000000007'
\set OWN2 '10000000-0000-0000-0000-000000000010'
\set FA 'f0000000-0000-0000-0000-000000000001'
\set A1 'd0000000-0000-0000-0000-000000000001'

revoke execute on function notify(uuid,uuid,text,text,text,text,text,uuid,text,uuid,text,boolean),
  notify_permission_holders(uuid,text,uuid,text,text,text,text,text,uuid,text,uuid,text) from public, anon, authenticated;
truncate notifications;
select set_config('request.jwt.claim.sub','',false);

\echo '== 1 who may write and read'
select t_as(:'WRK');
select t_ok('worker writes an entry', format($q$ insert into diary_entries(farm_id,category,title,body) values (%L,'Observation','Field B dry','Soil is dry near the gate') $q$, :'FA'));
select t_ok('...linked to an animal', format($q$ insert into diary_entries(farm_id,category,title,body,related_type,related_id) values (%L,'Livestock','Limping goat','Left hind leg','animal',%L) $q$, :'FA', :'A1'));
select t_rows('worker reads own entries', 'select 1 from diary_entries', 2);
select t_as(:'ACCT');
select t_ok('another worker writes an entry', format($q$ insert into diary_entries(farm_id,category,title,body) values (%L,'Livestock','Herd check','Checked the herd') $q$, :'FA'));
select t_rows('they see only their own', 'select 1 from diary_entries', 1);
select t_as(:'VET');
select t_fail('a vet has no diary: cannot write', format($q$ insert into diary_entries(farm_id,category,title,body) values (%L,'Livestock','Vet note','nope nope') $q$, :'FA'), 'row-level security');
select t_rows('...and reads nothing', 'select 1 from diary_entries', 0);
select t_as(:'WRK');
select t_rows('worker still sees only theirs (not the other worker''s)', 'select 1 from diary_entries', 2);
select t_as(:'MGR');
select t_rows('manager reads everything', 'select 1 from diary_entries', 3);
select t_as(:'OWN');
select t_rows('owner reads everything', 'select 1 from diary_entries', 3);
select t_as(:'INV');
select t_fail('a role with no diary permission cannot write', format($q$ insert into diary_entries(farm_id,category,title,body) values (%L,'Other','x1','nope') $q$, :'FA'), 'row-level security');
select t_rows('...and reads nothing', 'select 1 from diary_entries', 0);
select t_as(:'OUT'); select t_rows('outsider reads nothing', 'select 1 from diary_entries', 0);
select t_as(:'OWN2'); select t_rows('other farm reads nothing', 'select 1 from diary_entries', 0);
select t_anon(); select t_rows('anon reads nothing', 'select 1 from diary_entries', 0);

\echo '== 2 authorship cannot be forged'
select t_as(:'WRK');
select t_ok('worker tries to write as the manager', format($q$ insert into diary_entries(farm_id,author_id,category,title,body) values (%L,%L,'Other','Forged?','Written by the worker') $q$, :'FA', :'MGR'));
select t_rows('the database made the worker the author', format($q$ select 1 from diary_entries where title='Forged?' and author_id=%L $q$, :'WRK'), 1);
select t_fail('cannot write into another farm', format($q$ insert into diary_entries(farm_id,category,title,body) values ('f0000000-0000-0000-0000-000000000002','Other','Other farm','nope') $q$), 'row-level security');

\echo '== 3 dates and links'
select t_fail('no future dates', format($q$ insert into diary_entries(farm_id,category,title,body,entry_date) values (%L,'Other','Future','x y z',current_date+1) $q$, :'FA'), 'future');
select t_fail('no dates older than 7 days', format($q$ insert into diary_entries(farm_id,category,title,body,entry_date) values (%L,'Other','Old','x y z',current_date-8) $q$, :'FA'), '7 days');
select t_ok('yesterday is fine', format($q$ insert into diary_entries(farm_id,category,title,body,entry_date) values (%L,'Weather','Rain','Heavy rain overnight',current_date-1) $q$, :'FA'));
select t_ok('7 days back is fine', format($q$ insert into diary_entries(farm_id,category,title,body,entry_date) values (%L,'Weather','Week','Looking back',current_date-7) $q$, :'FA'));
select t_fail('a link needs both parts', format($q$ insert into diary_entries(farm_id,category,title,body,related_type) values (%L,'Other','Half link','x y z','animal') $q$, :'FA'), 'check');
select t_fail('a link to a record that doesn''t exist', format($q$ insert into diary_entries(farm_id,category,title,body,related_type,related_id) values (%L,'Other','Bad link','x y z','animal',gen_random_uuid()) $q$, :'FA'), 'doesn''t belong');
select t_fail('unknown category', format($q$ insert into diary_entries(farm_id,category,title,body) values (%L,'Gossip','Bad cat','x y z') $q$, :'FA'), 'check');
select t_fail('empty title', format($q$ insert into diary_entries(farm_id,category,title,body) values (%L,'Other','  ','x y z') $q$, :'FA'), 'check');
select t_fail('empty body', format($q$ insert into diary_entries(farm_id,category,title,body) values (%L,'Other','Title','  ') $q$, :'FA'), 'check');
select t_fail('overlong body', format($q$ insert into diary_entries(farm_id,category,title,body) values (%L,'Other','Title',repeat('x',4001)) $q$, :'FA'), 'check');

\echo '== 4 editing: own, 24 hours, no deleting'
select t_ok('author fixes their entry', $q$ update diary_entries set body='Soil is very dry near the gate' where title='Field B dry' $q$);
select t_rows('edit is marked', $q$ select 1 from diary_entries where title='Field B dry' and edited_at is not null $q$, 1);
select t_fail('cannot change the date', $q$ update diary_entries set entry_date=current_date-2 where title='Field B dry' $q$, 'can''t be changed');
select t_fail('cannot change the author', format($q$ update diary_entries set author_id=%L where title='Field B dry' $q$, :'MGR'), 'can''t be changed');
select t_fail('cannot change the link', format($q$ update diary_entries set related_type='animal', related_id=%L where title='Field B dry' $q$, :'A1'), 'can''t be changed');
select t_affects('cannot delete', $q$ delete from diary_entries $q$, 0);
select t_as(:'MGR');
select t_affects('a manager cannot edit someone else''s entry', $q$ update diary_entries set body='edited by manager' where title='Field B dry' $q$, 0);
select t_affects('a manager cannot delete either', $q$ delete from diary_entries $q$, 0);
reset role;
select set_config('request.jwt.claim.sub','',false);
update diary_entries set created_at = now() - interval '25 hours' where title = 'Field B dry';
select t_as(:'WRK');
select t_fail('after 24 hours the entry is locked', $q$ update diary_entries set body='too late' where title='Field B dry' $q$, 'locked');

\echo '== 5 incidents notify the readers of the whole diary'
select t_as(:'WRK');
select t_ok('worker logs an incident', format($q$ insert into diary_entries(farm_id,category,title,body) values (%L,'Incident','Fence broken','Cattle got out near gate 2') $q$, :'FA'));
select t_ok('and a normal entry', format($q$ insert into diary_entries(farm_id,category,title,body) values (%L,'Observation','Quiet day','Nothing to report') $q$, :'FA'));
select t_rows('the author is not told about their own incident', $q$ select 1 from notifications where type_key='diary_incident' $q$, 0);
select t_as(:'MGR');
select t_rows('manager is told, linked to the entry', $q$ select 1 from notifications where type_key='diary_incident' and severity='warning' and link like '/dashboard/diary/%' $q$, 1);
select t_as(:'OWN');
select t_rows('owner too', $q$ select 1 from notifications where type_key='diary_incident' $q$, 1);
select t_as(:'ACCT');
select t_rows('another worker (own entries only) is not told', $q$ select 1 from notifications where type_key='diary_incident' $q$, 0);
select t_as(:'MGR');
select t_rows('normal entries send nothing', $q$ select 1 from notifications where title like '%Quiet day%' $q$, 0);

\echo '== 6 audit'
select t_as(:'OWN');
select t_rows('entries appear in the audit log (Created)', $q$ select 1 from audit_log where entity_type='Diary Entry' and action='Created' $q$, 8);
