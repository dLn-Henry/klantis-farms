-- an auditor, for read-only checks
insert into auth.users(id,email) values ('10000000-0000-0000-0000-000000000015','auditor@x.com') on conflict do nothing;
insert into profiles(id) select id from auth.users on conflict do nothing;
insert into farm_members(id,farm_id,user_id) values ('c0000000-0000-0000-0000-000000000015','f0000000-0000-0000-0000-000000000001','10000000-0000-0000-0000-000000000015');
insert into farm_member_roles(member_id,role_id) select 'c0000000-0000-0000-0000-000000000015', id from roles where name='Auditor';
