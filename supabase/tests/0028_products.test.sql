\set QUIET on
\set OWN  '10000000-0000-0000-0000-000000000001'
\set MGR  '10000000-0000-0000-0000-000000000002'
\set VET  '10000000-0000-0000-0000-000000000003'
\set WRK  '10000000-0000-0000-0000-000000000004'
\set INV  '10000000-0000-0000-0000-000000000006'
\set OUT  '10000000-0000-0000-0000-000000000007'
\set OWN2 '10000000-0000-0000-0000-000000000010'
\set SALES '10000000-0000-0000-0000-000000000016'
\set FA 'f0000000-0000-0000-0000-000000000001'
\set FB 'f0000000-0000-0000-0000-000000000002'
\set EGG 'b2000000-0000-0000-0000-000000000001'
\set CRT 'b2000000-0000-0000-0000-000000000002'
\set FBI 'b2000000-0000-0000-0000-000000000003'

-- harness grants EXECUTE on everything; restore the real privileges
revoke execute on function add_product_image(uuid,text,text,text), remove_product_image(uuid), set_primary_product_image(uuid),
  get_product_stock(uuid), get_products_availability(uuid), list_linkable_inventory(uuid) from public, anon;
select set_config('request.jwt.claim.sub','',false);

\echo '== 1 who may manage products'
select t_as(:'SALES');
select t_ok('sales manager creates a product (and tries to publish immediately)', format($q$ insert into products(farm_id,slug,sku,name,unit,price,status) values (%L,'egg-tray','','Farm eggs (tray of 30)','tray',45,'Active') returning id $q$, :'FA'));
select id as p1 from products where slug='egg-tray' \gset
select t_rows('it was created as a Draft, unpublished', format($q$ select 1 from products where id=%L and status='Draft' and published_at is null $q$, :'p1'), 1);
select t_rows('a SKU was generated', format($q$ select 1 from products where id=%L and sku like 'PRD-%%' $q$, :'p1'), 1);
select t_as(:'WRK');
select t_fail('a worker cannot create products', format($q$ insert into products(farm_id,slug,name,unit,price) values (%L,'w','Worker thing','kg',1) $q$, :'FA'), 'row-level security');
select t_as(:'INV');
select t_fail('inventory officer cannot create products', format($q$ insert into products(farm_id,slug,name,unit,price) values (%L,'i','Inv thing','kg',1) $q$, :'FA'), 'row-level security');
select t_as(:'VET');
select t_rows('vet sees no products', 'select 1 from products', 0);
select t_as(:'OWN2');
select t_rows('another farm''s owner sees none of them', 'select 1 from products', 0);
select t_fail('and cannot create products in this farm', format($q$ insert into products(farm_id,slug,name,unit,price) values (%L,'x','Bad','kg',1) $q$, :'FA'), 'row-level security');

\echo '== 2 field rules'
select t_as(:'SALES');
select t_fail('web address must be lowercase words', format($q$ insert into products(farm_id,slug,name,unit,price) values (%L,'Bad Slug!','Name ok','kg',1) $q$, :'FA'), 'lowercase');
select t_fail('name too short', format($q$ insert into products(farm_id,slug,name,unit,price) values (%L,'short','x','kg',1) $q$, :'FA'), '2 to 120');
select t_fail('a unit is required', format($q$ insert into products(farm_id,slug,name,unit,price) values (%L,'nounit','Fine name','  ',1) $q$, :'FA'), 'sold by');
select t_fail('negative price refused', format($q$ insert into products(farm_id,slug,name,unit,price) values (%L,'neg','Fine name','kg',-1) $q$, :'FA'), 'check');
select t_fail('duplicate web address in the same farm', format($q$ insert into products(farm_id,slug,name,unit,price) values (%L,'egg-tray','Another','kg',1) $q$, :'FA'), 'duplicate');
select t_fail('overlong badge', format($q$ insert into products(farm_id,slug,name,unit,price,badge) values (%L,'badgey','Fine name','kg',1,repeat('x',31)) $q$, :'FA'), 'check');

\echo '== 3 you cannot publish a product with nothing behind it'
select t_fail('no price', format($q$ update products set status='Active', price=0 where id=%L $q$, :'p1'), 'price');
select t_fail('price set but no inventory behind it', format($q$ update products set status='Active' where id=%L $q$, :'p1'), 'inventory');
select t_fail('link an item from another farm', format($q$ insert into product_inventory_sources(product_id,inventory_item_id,units_per_product) values (%L,%L,30) $q$, :'p1', :'FBI'), 'another farm');
select t_fail('units per product must be positive', format($q$ insert into product_inventory_sources(product_id,inventory_item_id,units_per_product) values (%L,%L,0) $q$, :'p1', :'EGG'), 'check');
select t_ok('link the eggs: 30 per tray', format($q$ insert into product_inventory_sources(product_id,inventory_item_id,units_per_product) values (%L,%L,30) $q$, :'p1', :'EGG'));
select t_fail('the same item cannot be linked twice', format($q$ insert into product_inventory_sources(product_id,inventory_item_id,units_per_product) values (%L,%L,12) $q$, :'p1', :'EGG'), 'duplicate');
select t_fail('inventory is there, but no photo yet', format($q$ update products set status='Active' where id=%L $q$, :'p1'), 'photo');
select t_ok('"price on request" also counts as priced', format($q$ update products set price=0, price_on_request=true where id=%L $q$, :'p1'));
select t_ok('back to a normal price', format($q$ update products set price=45, price_on_request=false where id=%L $q$, :'p1'));
select t_as(:'WRK');
select t_rows('a worker cannot see the links', 'select 1 from product_inventory_sources', 0);
select t_fail('a worker cannot add one', format($q$ insert into product_inventory_sources(product_id,inventory_item_id,units_per_product) values (%L,%L,1) $q$, :'p1', :'CRT'), 'row-level security');

\echo '== 4 photos: upload confinement and registration'
select t_as(:'SALES');
select t_ok('sales manager uploads into their product''s folder', format($q$ insert into storage.objects(bucket_id,name,owner,metadata) values ('site-media', %L || '/products/' || %L || '/a.jpg', auth.uid(), '{"mimetype":"image/jpeg","size":"120000"}') $q$, :'FA', :'p1'));
select t_fail('cannot upload to the general media folder', format($q$ insert into storage.objects(bucket_id,name,owner) values ('site-media', %L || '/media/x.jpg', auth.uid()) $q$, :'FA'), 'row-level security');
select t_fail('cannot upload into another farm', format($q$ insert into storage.objects(bucket_id,name,owner) values ('site-media', %L || '/products/' || %L || '/x.jpg', auth.uid()) $q$, :'FB', :'p1'), 'row-level security');
select t_fail('cannot upload to the private bucket', format($q$ insert into storage.objects(bucket_id,name,owner) values ('private-media', %L || '/products/' || %L || '/x.jpg', auth.uid()) $q$, :'FA', :'p1'), 'row-level security');
select t_fail('the product folder must be a real id', format($q$ insert into storage.objects(bucket_id,name,owner) values ('site-media', %L || '/products/not-an-id/x.jpg', auth.uid()) $q$, :'FA'), 'row-level security');
select t_as(:'WRK');
select t_fail('a worker cannot upload product photos', format($q$ insert into storage.objects(bucket_id,name,owner) values ('site-media', %L || '/products/' || %L || '/w.jpg', auth.uid()) $q$, :'FA', :'p1'), 'row-level security');
select t_fail('a worker cannot register a photo', format($q$ select add_product_image(%L, %L || '/products/' || %L || '/a.jpg', 'a.jpg', 'x') $q$, :'p1', :'FA', :'p1'), 'permission');
select t_as(:'SALES');
select t_fail('path outside the product''s folder is refused', format($q$ select add_product_image(%L, %L || '/products/' || gen_random_uuid() || '/a.jpg', 'a.jpg', 'x') $q$, :'p1', :'FA'), 'folder');
select t_fail('a file that was never uploaded', format($q$ select add_product_image(%L, %L || '/products/' || %L || '/missing.jpg', 'm.jpg', 'x') $q$, :'p1', :'FA', :'p1'), 'upload didn');
reset role; select set_config('request.jwt.claim.sub','',false);
insert into storage.objects(bucket_id,name,owner,metadata) values
 ('site-media', :'FA' || '/products/' || :'p1' || '/svg.svg', :'SALES', '{"mimetype":"image/svg+xml","size":"500"}'),
 ('site-media', :'FA' || '/products/' || :'p1' || '/big.jpg', :'SALES', '{"mimetype":"image/jpeg","size":"9999999"}'),
 ('site-media', :'FA' || '/products/' || :'p1' || '/theirs.jpg', :'MGR', '{"mimetype":"image/jpeg","size":"1000"}');
select t_as(:'SALES');
select t_fail('SVG is not an allowed photo type', format($q$ select add_product_image(%L, %L || '/products/' || %L || '/svg.svg', 's', 'x') $q$, :'p1', :'FA', :'p1'), 'JPG, PNG or WebP');
select t_fail('over 5 MB refused', format($q$ select add_product_image(%L, %L || '/products/' || %L || '/big.jpg', 'b', 'x') $q$, :'p1', :'FA', :'p1'), '5 MB');
select t_fail('cannot register someone else''s upload', format($q$ select add_product_image(%L, %L || '/products/' || %L || '/theirs.jpg', 't', 'x') $q$, :'p1', :'FA', :'p1'), 'upload didn');
select t_ok('register the good photo', format($q$ select add_product_image(%L, %L || '/products/' || %L || '/a.jpg', 'a.jpg', 'A tray of eggs') $q$, :'p1', :'FA', :'p1'));
select t_rows('the product has one photo', format($q$ select 1 from product_images where product_id=%L and alt_text='A tray of eggs' and sort_order=0 $q$, :'p1'), 1);
select t_rows('the sales manager still cannot browse the media library', 'select 1 from media', 0);
select t_as(:'OWN');
select t_rows('the owner sees the photo in the media library', format($q$ select 1 from media where path = %L || '/products/' || %L || '/a.jpg' and uploaded_by=%L $q$, :'FA', :'p1', :'SALES'), 1);
select t_fail('the library will not delete a photo a product uses', format($q$ delete from media where path = %L || '/products/' || %L || '/a.jpg' $q$, :'FA', :'p1'), 'product photo');

\echo '== 5 publishing'
select t_as(:'SALES');
select t_ok('now it can be published', format($q$ update products set status='Active' where id=%L $q$, :'p1'));
select t_rows('published_at was set by the database', format($q$ select 1 from products where id=%L and published_at is not null $q$, :'p1'), 1);
select t_fail('a published web address cannot change', format($q$ update products set slug='renamed' where id=%L $q$, :'p1'), 'web address');
select t_ok('the price can change', format($q$ update products set price=48 where id=%L $q$, :'p1'));
select t_fail('cannot publish at a zero price', format($q$ update products set price=0 where id=%L $q$, :'p1'), 'price');
select t_fail('cannot delete the last inventory link of a published product', format($q$ delete from product_inventory_sources where product_id=%L $q$, :'p1'), 'at least one inventory');
select t_fail('cannot remove the last photo of a published product', format($q$ select remove_product_image(id) from product_images where product_id=%L $q$, :'p1'), 'at least one photo');
select t_as(:'OWN');
select t_rows('creation and publishing are in the audit log', $q$ select 1 where (select count(*) from audit_log where entity_type='Product') >= 2 $q$, 1);
select t_as(:'SALES');

\echo '== 6 availability is derived from inventory'
select t_rows('100 eggs / 30 per tray = 3 trays: Low Stock, with the count', format($q$ select 1 from get_public_products(null, 'egg-tray') where stock_status='Low Stock' and available_quantity=3 $q$), 1);
reset role; select set_config('request.jwt.claim.sub','',false);
update inventory_items set quantity = 600 where id = :'EGG';
select t_rows('600 eggs = 20 trays: In Stock, exact number not revealed', $q$ select 1 from get_public_products(null, 'egg-tray') where stock_status='In Stock' and available_quantity is null $q$, 1);
select t_as(:'SALES');
select t_ok('add the crates: 2 per tray', format($q$ insert into product_inventory_sources(product_id,inventory_item_id,units_per_product) values (%L,%L,2) $q$, :'p1', :'CRT'));
select t_rows('20 crates / 2 = 10 trays, the scarcest source limits it', format($q$ select 1 where (get_product_stock(%L)->>'available')::int = 10 $q$, :'p1'), 1);
select t_rows('the breakdown names the sources', format($q$ select 1 where jsonb_array_length(get_product_stock(%L)->'sources') = 2 $q$, :'p1'), 1);
select t_rows('no raw inventory quantities are exposed to product managers', format($q$ select 1 where get_product_stock(%L)::text like '%%"quantity"%%' $q$, :'p1'), 0);
reset role; select set_config('request.jwt.claim.sub','',false);
update inventory_items set quantity = 0 where id = :'CRT';
select t_rows('no crates left: Out of Stock', $q$ select 1 from get_public_products(null, 'egg-tray') where stock_status='Out of Stock' $q$, 1);
select t_fail('stock cannot be set below zero', format($q$ update inventory_items set quantity = -5 where id = %L $q$, :'CRT'), 'non_negative');
select t_rows('negative stock is treated as none', $q$ select 1 from get_public_products(null, 'egg-tray') where stock_status='Out of Stock' $q$, 1);
update inventory_items set quantity = 20 where id = :'CRT';
update product_inventory_sources set units_per_product = 0.5 where inventory_item_id = :'CRT';
select t_rows('fractions work: 20 crates at 0.5 each = 40, eggs limit it to 20', format($q$ select 1 where (get_product_stock(%L)->>'available')::int is null $q$, :'p1'), 1);   -- no session: null
select t_as(:'SALES');
select t_rows('...as the sales manager: 20', format($q$ select 1 where (get_product_stock(%L)->>'available')::int = 20 $q$, :'p1'), 1);
select t_as(:'WRK');
select t_rows('a worker gets no stock detail', format($q$ select 1 where get_product_stock(%L) is not null $q$, :'p1'), 0);
select t_as(:'OUT');
select t_rows('nor does an outsider', format($q$ select 1 where get_product_stock(%L) is not null $q$, :'p1'), 0);

select t_as(:'SALES');
select t_rows('the product list gets availability in one call', format($q$ select 1 from get_products_availability(%L) where product_id=%L and available=20 $q$, :'FA', :'p1'), 1);
select t_as(:'WRK');
select t_rows('a worker gets nothing from it', format($q$ select 1 from get_products_availability(%L) $q$, :'FA'), 0);
select t_as(:'OWN2');
select t_rows('another farm''s owner gets nothing', format($q$ select 1 from get_products_availability(%L) $q$, :'FA'), 0);
select t_anon();
select t_fail('anon cannot call it', format($q$ select * from get_products_availability(%L) $q$, :'FA'), 'permission denied');

\echo '== 7 the public surface'
select t_anon();
select t_rows('anon cannot read the raw products table', 'select 1 from products', 0);
select t_rows('anon cannot read inventory links', 'select 1 from product_inventory_sources', 0);
select t_rows('anon cannot read the photo table directly', 'select 1 from product_images', 0);
select t_rows('anon can use the public catalogue', $q$ select 1 from get_public_products() $q$, 1);
select t_rows('the public row has a price, unit and a photo path', $q$ select 1 from get_public_products(null,'egg-tray') where price=48 and unit='tray' and jsonb_array_length(images)=1 and images->0->>'path' like '%/a.jpg' $q$, 1);
select t_rows('the public function returns no SKU, farm or inventory columns', $q$ select 1 where pg_get_function_result('get_public_products(text,text)'::regprocedure) ~* '(sku|inventory|farm_id|[ (]quantity )' $q$, 0);
select t_fail('anon cannot call the stock function', format($q$ select get_product_stock(%L) $q$, :'p1'), 'permission denied');
select t_fail('anon cannot list linkable inventory', format($q$ select * from list_linkable_inventory(%L) $q$, :'FA'), 'permission denied');
select t_as(:'OUT');
select t_rows('a signed-in customer sees the same catalogue', $q$ select 1 from get_public_products() $q$, 1);
select t_as(:'SALES');
select t_ok('assign a category', $q$ update products set category_id = (select id from product_categories where slug='eggs') where slug='egg-tray' $q$);
select t_anon();
select t_rows('filter by category', $q$ select 1 from get_public_products('eggs') $q$, 1);
select t_rows('another category is empty', $q$ select 1 from get_public_products('fish') $q$, 0);
select t_rows('only categories that have products are listed, with real counts', $q$ select 1 from get_public_categories() where slug='eggs' and product_count=1 $q$, 1);
select t_rows('empty categories are not listed', $q$ select 1 from get_public_categories() where slug='fish' $q$, 0);

\echo '== 8 what stays hidden from the public'
select t_as(:'SALES');
select t_ok('unpublish to Draft', format($q$ update products set status='Draft' where id=%L $q$, :'p1'));
select t_anon();
select t_rows('a draft is not public', $q$ select 1 from get_public_products() $q$, 0);
select t_as(:'SALES');
select t_ok('publish again', format($q$ update products set status='Active' where id=%L $q$, :'p1'));
select t_ok('archive it', format($q$ update products set status='Archived' where id=%L $q$, :'p1'));
select t_fail('an archived product must go back to Draft before publishing', format($q$ update products set status='Active' where id=%L $q$, :'p1'), 'back to Draft');
select t_anon();
select t_rows('an archived product is not public', $q$ select 1 from get_public_products() $q$, 0);
select t_as(:'SALES');
select t_ok('back to Draft', format($q$ update products set status='Draft' where id=%L $q$, :'p1'));
select t_ok('and published again', format($q$ update products set status='Active' where id=%L $q$, :'p1'));
reset role; select set_config('request.jwt.claim.sub','',false);
update farms set status='suspended' where id=:'FA';
select t_anon();
select t_rows('a suspended farm''s products disappear from the public site', $q$ select 1 from get_public_products() $q$, 0);
reset role; update farms set status='active' where id=:'FA';
select t_anon();
select t_rows('and return when it is active again', $q$ select 1 from get_public_products() $q$, 1);

\echo '== 9 linkable inventory without the inventory module'
select t_as(:'SALES');
select t_rows('the sales manager has no inventory module...', 'select 1 from inventory_items', 0);
select t_rows('...but can pick from this farm''s items', format($q$ select 1 from list_linkable_inventory(%L) $q$, :'FA'), 3);   -- FEED-1, Eggs, Egg crates
select t_rows('only this farm''s items', format($q$ select 1 from list_linkable_inventory(%L) where name='Other farm item' $q$, :'FA'), 0);
select t_as(:'WRK');
select t_rows('a worker gets nothing', format($q$ select 1 from list_linkable_inventory(%L) $q$, :'FA'), 0);
select t_as(:'OWN2');
select t_rows('another farm''s owner gets nothing for this farm', format($q$ select 1 from list_linkable_inventory(%L) $q$, :'FA'), 0);

\echo '== 10 photo order and removal'
reset role; select set_config('request.jwt.claim.sub','',false);
insert into storage.objects(bucket_id,name,owner,metadata) values
 ('site-media', :'FA' || '/products/' || :'p1' || '/b.png', :'SALES', '{"mimetype":"image/png","size":"2000"}');
select t_as(:'SALES');
select t_ok('add a second photo', format($q$ select add_product_image(%L, %L || '/products/' || %L || '/b.png', 'b.png', 'Second') $q$, :'p1', :'FA', :'p1'));
select t_rows('it comes second', format($q$ select 1 from product_images where product_id=%L and alt_text='Second' and sort_order=1 $q$, :'p1'), 1);
select t_ok('make it the main photo', format($q$ select set_primary_product_image(id) from product_images where alt_text='Second' $q$));
select t_rows('now it is first publicly', $q$ select 1 from get_public_products(null,'egg-tray') where images->0->>'alt'='Second' $q$, 0 + 1);
select id as img1 from product_images where alt_text='A tray of eggs' \gset
select t_as(:'WRK');
select t_fail('a worker cannot reorder', format($q$ select set_primary_product_image(%L) $q$, :'img1'), 'permission');
select t_fail('a worker cannot remove', format($q$ select remove_product_image(%L) $q$, :'img1'), 'permission');
select t_as(:'SALES');
select t_ok('remove one photo (not the last)', format($q$ select remove_product_image(%L) $q$, :'img1'));
select t_rows('its library record went with it', format($q$ select 1 from product_images where product_id=%L $q$, :'p1'), 1);

\echo '== 11 deleting'
select t_affects('a sales manager cannot delete products', $q$ delete from products $q$, 0);
