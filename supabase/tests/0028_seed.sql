-- a Sales Manager (manages products, has NO inventory or media access)
insert into auth.users(id,email) values ('10000000-0000-0000-0000-000000000016','sales@x.com') on conflict do nothing;
insert into profiles(id) select id from auth.users on conflict do nothing;
insert into farm_members(id,farm_id,user_id) values ('c0000000-0000-0000-0000-000000000016','f0000000-0000-0000-0000-000000000001','10000000-0000-0000-0000-000000000016');
insert into farm_member_roles(member_id,role_id) select 'c0000000-0000-0000-0000-000000000016', id from roles where name='Sales Manager';
-- inventory behind the products
insert into inventory_items(id,farm_id,sku,name,category,quantity,unit,reorder_level) values
 ('b2000000-0000-0000-0000-000000000001','f0000000-0000-0000-0000-000000000001','EGG','Eggs','Produce',100,'pcs',0),
 ('b2000000-0000-0000-0000-000000000002','f0000000-0000-0000-0000-000000000001','CRT','Egg crates','Packaging',20,'pcs',0),
 ('b2000000-0000-0000-0000-000000000003','f0000000-0000-0000-0000-000000000002','FB-1','Other farm item','Produce',500,'kg',0);
