-- a second customer (a signed-in user who is NOT a farm member)
insert into auth.users(id,email) values ('10000000-0000-0000-0000-000000000017','cust2@x.com') on conflict do nothing;
insert into profiles(id) select id from auth.users on conflict do nothing;
-- stock and published products
insert into inventory_items(id,farm_id,sku,name,category,quantity,unit,reorder_level) values
 ('b3000000-0000-0000-0000-000000000001','f0000000-0000-0000-0000-000000000001','C-EGG','Eggs','Produce',100,'pcs',0),
 ('b3000000-0000-0000-0000-000000000002','f0000000-0000-0000-0000-000000000001','C-TOM','Tomatoes','Produce',50,'kg',0),
 ('b3000000-0000-0000-0000-000000000003','f0000000-0000-0000-0000-000000000002','C-OTH','Other farm stock','Produce',500,'kg',0);
insert into products(id,farm_id,slug,sku,name,unit,price,status,price_on_request) values
 ('a3000000-0000-0000-0000-000000000001','f0000000-0000-0000-0000-000000000001','egg-tray','C-1','Farm eggs (tray of 30)','tray',45,'Active',false),
 ('a3000000-0000-0000-0000-000000000002','f0000000-0000-0000-0000-000000000001','tomatoes','C-2','Fresh tomatoes','kg',12.5,'Active',false),
 ('a3000000-0000-0000-0000-000000000003','f0000000-0000-0000-0000-000000000001','draft-thing','C-3','A draft','kg',5,'Draft',false),
 ('a3000000-0000-0000-0000-000000000004','f0000000-0000-0000-0000-000000000001','goat','C-4','Boer goat','head',0,'Active',true),
 ('a3000000-0000-0000-0000-000000000005','f0000000-0000-0000-0000-000000000002','other-farm-thing','C-5','Other farm product','kg',9,'Active',false);
insert into product_inventory_sources(product_id,inventory_item_id,units_per_product) values
 ('a3000000-0000-0000-0000-000000000001','b3000000-0000-0000-0000-000000000001',30),
 ('a3000000-0000-0000-0000-000000000002','b3000000-0000-0000-0000-000000000002',1),
 ('a3000000-0000-0000-0000-000000000003','b3000000-0000-0000-0000-000000000002',1),
 ('a3000000-0000-0000-0000-000000000004','b3000000-0000-0000-0000-000000000002',1),
 ('a3000000-0000-0000-0000-000000000005','b3000000-0000-0000-0000-000000000003',1);
