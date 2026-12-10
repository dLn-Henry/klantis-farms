-- stock item for the low-stock tests (inserted with no user session)
insert into inventory_items(id,farm_id,sku,name,category,quantity,unit,reorder_level) values
 ('b1000000-0000-0000-0000-000000000001','f0000000-0000-0000-0000-000000000001','FEED-1','Broiler feed','Input',50,'kg',20);
insert into auth.users(id,email) values ('10000000-0000-0000-0000-000000000009','suspended@x.com') on conflict do nothing;
