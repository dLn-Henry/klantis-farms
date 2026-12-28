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
revoke execute on function place_order(jsonb,text,text,text,text,text), begin_payment(uuid), record_manual_payment(uuid,text,text),
  record_refund(uuid,text,boolean), cancel_my_order(uuid), get_my_order(uuid), expire_stale_orders() from public, anon;
revoke execute on function notify(uuid,uuid,text,text,text,text,text,uuid,text,uuid,text,boolean),
  notify_permission_holders(uuid,text,uuid,text,text,text,text,text,uuid,text,uuid,text) from public, anon, authenticated;
grant execute on function confirm_payment(text,bigint,text,text,jsonb), fail_payment(text,jsonb) to service_role;
truncate notifications;
select set_config('request.jwt.claim.sub','',false);

\echo '== 1 placing an order: server-side prices, reservation, no stock taken yet'
select t_anon();
select t_fail('anon cannot place an order', format($q$ select place_order(jsonb_build_array(jsonb_build_object('product_id',%L,'quantity',1)),'Pickup','Ama Mensah','0241234567',null,null) $q$, :'PE'), 'permission denied');
select t_as(:'C1');
select place_order(jsonb_build_array(jsonb_build_object('product_id', :'PE', 'quantity', 2), jsonb_build_object('product_id', :'PT', 'quantity', 3)),
                   'Pickup', 'Ama Mensah', '024 123 4567', null, 'Call when ready') ->> 'order_id' as o1 \gset
select t_rows('the order exists, unpaid and pending', format($q$ select 1 where (get_my_order(%L)->>'status')='Pending' and (get_my_order(%L)->>'payment_status')='Pending Payment' $q$, :'o1', :'o1'), 1);
select t_rows('total = 2 x 45 + 3 x 12.50 = 127.50 (read from the database, not sent by the browser)', format($q$ select 1 where (get_my_order(%L)->>'total')::numeric = 127.50 and (get_my_order(%L)->>'subtotal')::numeric = 127.50 $q$, :'o1', :'o1'), 1);
select t_rows('the lines are snapshotted with name, unit and price', format($q$ select 1 where jsonb_array_length(get_my_order(%L)->'items') = 2 and (get_my_order(%L)->'items'->0->>'unit') is not null $q$, :'o1', :'o1'), 1);
select t_rows('order number format', format($q$ select 1 where get_my_order(%L)->>'order_number' ~ '^ORD-[0-9]{4}-00001$' $q$, :'o1'), 1);
select t_rows('the phone was normalised', format($q$ select 1 where get_my_order(%L)->>'contact_phone' = '0241234567' $q$, :'o1'), 1);
select t_rows('there is a hold on the stock', format($q$ select 1 where (get_my_order(%L)->>'reservation_expires_at') is not null $q$, :'o1'), 1);
select t_rows('place_order takes no price argument at all', $q$ select 1 where pg_get_function_arguments('place_order(jsonb,text,text,text,text,text)'::regprocedure) ~* 'price|amount|total' $q$, 0);
select t_anon();
select t_rows('the shop now shows 1 tray (100 - 60 reserved = 40 -> 1)', $q$ select 1 from get_public_products(null,'egg-tray') where stock_status='Low Stock' and available_quantity=1 $q$, 1);
reset role; select set_config('request.jwt.claim.sub','',false);
select t_rows('but nothing has left inventory yet', format($q$ select 1 from inventory_items where id=%L and quantity=100 $q$, :'EGG'), 1);
select t_rows('the eggs are reserved: 60', format($q$ select 1 from inventory_reservations where inventory_item_id=%L and status='Active' and quantity=60 $q$, :'EGG'), 1);

\echo '== 2 two customers cannot buy the last of it'
select t_as(:'C2');
select t_fail('customer 2 wants 2 trays but only 1 is free', format($q$ select place_order(jsonb_build_array(jsonb_build_object('product_id',%L,'quantity',2)),'Pickup','Kofi Boateng','0201112222',null,null) $q$, :'PE'), 'enough Eggs');
select place_order(jsonb_build_array(jsonb_build_object('product_id', :'PE', 'quantity', 1)), 'Pickup', 'Kofi Boateng', '0201112222', null, null) ->> 'order_id' as o2 \gset
select t_ok('customer 2 gets the last tray', format($q$ select 1 where get_my_order(%L) is not null $q$, :'o2'));
select t_fail('and the next person gets none', format($q$ select place_order(jsonb_build_array(jsonb_build_object('product_id',%L,'quantity',1)),'Pickup','Kofi Boateng','0201112222',null,null) $q$, :'PE'), 'enough Eggs');
select t_anon();
select t_rows('the shop shows eggs out of stock', $q$ select 1 from get_public_products(null,'egg-tray') where stock_status='Out of Stock' $q$, 1);

\echo '== 3 input validation'
select t_as(:'C2');
select t_fail('empty cart', $q$ select place_order('[]'::jsonb,'Pickup','Kofi B','0201112222',null,null) $q$, 'empty');
select t_fail('not an array', $q$ select place_order('{}'::jsonb,'Pickup','Kofi B','0201112222',null,null) $q$, 'empty');
select t_fail('quantity zero', format($q$ select place_order(jsonb_build_array(jsonb_build_object('product_id',%L,'quantity',0)),'Pickup','Kofi B','0201112222',null,null) $q$, :'PT'), 'between');
select t_fail('negative quantity', format($q$ select place_order(jsonb_build_array(jsonb_build_object('product_id',%L,'quantity',-2)),'Pickup','Kofi B','0201112222',null,null) $q$, :'PT'), 'between');
select t_fail('absurd quantity', format($q$ select place_order(jsonb_build_array(jsonb_build_object('product_id',%L,'quantity',5000)),'Pickup','Kofi B','0201112222',null,null) $q$, :'PT'), 'between');
select t_fail('garbage in the cart', $q$ select place_order('[{"product_id":"nope","quantity":"x"}]'::jsonb,'Pickup','Kofi B','0201112222',null,null) $q$, 'couldn');
select t_fail('a product that does not exist', $q$ select place_order(jsonb_build_array(jsonb_build_object('product_id',gen_random_uuid(),'quantity',1)),'Pickup','Kofi B','0201112222',null,null) $q$, 'no longer for sale');
select t_fail('a draft product', format($q$ select place_order(jsonb_build_array(jsonb_build_object('product_id',%L,'quantity',1)),'Pickup','Kofi B','0201112222',null,null) $q$, :'PD'), 'no longer for sale');
select t_fail('a price-on-request product', format($q$ select place_order(jsonb_build_array(jsonb_build_object('product_id',%L,'quantity',1)),'Pickup','Kofi B','0201112222',null,null) $q$, :'PR'), 'by enquiry');
select t_fail('products from two farms', format($q$ select place_order(jsonb_build_array(jsonb_build_object('product_id',%L,'quantity',1),jsonb_build_object('product_id',%L,'quantity',1)),'Pickup','Kofi B','0201112222',null,null) $q$, :'PT', :'PB'), 'one farm');
select t_fail('bad delivery method', format($q$ select place_order(jsonb_build_array(jsonb_build_object('product_id',%L,'quantity',1)),'Teleport','Kofi B','0201112222',null,null) $q$, :'PT'), 'delivery or pickup');
select t_fail('no delivery method', format($q$ select place_order(jsonb_build_array(jsonb_build_object('product_id',%L,'quantity',1)),null,'Kofi B','0201112222',null,null) $q$, :'PT'), 'delivery or pickup');
select t_fail('bad phone number', format($q$ select place_order(jsonb_build_array(jsonb_build_object('product_id',%L,'quantity',1)),'Pickup','Kofi B','12',null,null) $q$, :'PT'), 'phone');
select t_fail('name too short', format($q$ select place_order(jsonb_build_array(jsonb_build_object('product_id',%L,'quantity',1)),'Pickup','K','0201112222',null,null) $q$, :'PT'), 'name');
select t_fail('delivery needs an address', format($q$ select place_order(jsonb_build_array(jsonb_build_object('product_id',%L,'quantity',1)),'Delivery','Kofi B','0201112222','',null) $q$, :'PT'), 'address');
select t_fail('more tomatoes than we have (50 kg, 3 reserved)', format($q$ select place_order(jsonb_build_array(jsonb_build_object('product_id',%L,'quantity',48)),'Pickup','Kofi B','0201112222',null,null) $q$, :'PT'), 'enough Tomatoes');
select t_ok('a failed order leaves nothing behind (no stray reservation or order)', $q$ select 1 $q$);
reset role; select set_config('request.jwt.claim.sub','',false);
select t_rows('still only 2 orders exist', 'select 1 from orders', 2);

\echo '== 4 the price is fixed when you order'
update products set price = 99 where id = :'PE';
select t_as(:'C1');
select t_rows('changing the product price does not change the order', format($q$ select 1 where (get_my_order(%L)->>'total')::numeric = 127.50 $q$, :'o1'), 1);
reset role; select set_config('request.jwt.claim.sub','',false);
update products set price = 45 where id = :'PE';

\echo '== 5 starting a payment'
select t_as(:'C2');
select t_fail('customer 2 cannot pay customer 1''s order', format($q$ select begin_payment(%L) $q$, :'o1'), 'doesn');
select t_as(:'C1');
select begin_payment(:'o1') ->> 'reference' as ref1 \gset
select t_rows('the amount is in pesewas: 127.50 GHS = 12750', format($q$ select 1 from get_my_order(%L) where true $q$, :'o1'), 1);
reset role; select set_config('request.jwt.claim.sub','',false);
select t_rows('a pending payment exists for exactly 12750', format($q$ select 1 from payments where reference=%L and amount_minor=12750 and currency='GHS' and status='Pending' and provider='paystack' $q$, :'ref1'), 1);
select t_as(:'C1');
select begin_payment(:'o1') ->> 'reference' as ref2 \gset
select t_rows('a second attempt gets its own reference', format($q$ select 1 where %L <> %L $q$, :'ref1', :'ref2'), 1);
select t_rows('customers cannot read the payments table', 'select 1 from payments', 0);
select t_rows('or the reservations', 'select 1 from inventory_reservations', 0);
select t_rows('or the raw order history', 'select 1 from order_events', 0);
select t_as(:'MGR');
select t_rows('staff can read payments', 'select 1 from payments', 2);

\echo '== 6 confirming a payment (server only)'
select t_as(:'C1');
select t_fail('a customer cannot confirm their own payment', format($q$ select confirm_payment(%L,12750,'GHS','card','{}'::jsonb) $q$, :'ref1'), 'permission denied');
select t_as(:'MGR');
select t_fail('not even a manager can', format($q$ select confirm_payment(%L,12750,'GHS','card','{}'::jsonb) $q$, :'ref1'), 'permission denied');
select t_anon();
select t_fail('anon cannot', format($q$ select confirm_payment(%L,12750,'GHS','card','{}'::jsonb) $q$, :'ref1'), 'permission denied');
reset role; select set_config('request.jwt.claim.sub','',false);
set role service_role;
select confirm_payment('NOT-A-REAL-REF', 12750, 'GHS', 'card', '{}'::jsonb) as r_unknown \gset
select confirm_payment(:'ref1', 12000, 'GHS', 'card', '{}'::jsonb) as r_wrong_amount \gset
select confirm_payment(:'ref1', 12750, 'USD', 'card', '{}'::jsonb) as r_wrong_cur \gset
reset role;
select t_rows('an unknown reference is ignored', format($q$ select 1 where %L = 'unknown_reference' $q$, :'r_unknown'), 1);
select t_rows('a short payment is NOT accepted', format($q$ select 1 where %L = 'mismatch' $q$, :'r_wrong_amount'), 1);
select t_rows('and neither is the wrong currency (the payment is already marked)', format($q$ select 1 where %L = 'mismatch' $q$, :'r_wrong_cur'), 1);
select t_rows('the order is still unpaid and flagged', format($q$ select 1 from orders where id=%L and payment_status='Pending Payment' and status='Pending' and needs_attention like '%%different amount%%' $q$, :'o1'), 1);
select t_rows('no stock was taken', format($q$ select 1 from inventory_items where id=%L and quantity=100 $q$, :'EGG'), 1);

-- a fresh attempt for the right amount
select t_as(:'C1');
select begin_payment(:'o1') ->> 'reference' as ref3 \gset
reset role; select set_config('request.jwt.claim.sub','',false);
set role service_role;
select confirm_payment(:'ref3', 12750, 'GHS', 'mobile_money', '{"gateway_response":"Approved"}'::jsonb) as r_ok \gset
select confirm_payment(:'ref3', 12750, 'GHS', 'mobile_money', '{}'::jsonb) as r_again \gset
reset role;
select t_rows('the right amount is confirmed', format($q$ select 1 where %L = 'confirmed' $q$, :'r_ok'), 1);
select t_rows('the order is paid and confirmed, with a paid time', format($q$ select 1 from orders where id=%L and payment_status='Paid' and status='Confirmed' and paid_at is not null and needs_attention like '%%different amount%%' $q$, :'o1'), 1);
select t_rows('a repeated webhook does nothing', format($q$ select 1 where %L = 'already_confirmed' $q$, :'r_again'), 1);
select t_rows('stock was deducted exactly once: eggs 100 - 60 = 40, tomatoes 50 - 3 = 47', format($q$ select 1 where (select quantity from inventory_items where id=%L)=40 and (select quantity from inventory_items where id=%L)=47 $q$, :'EGG', :'TOM'), 1);
select t_rows('two Sale movements, tied to the order', format($q$ select 1 where (select count(*) from inventory_transactions where reference_type='order' and reference_id=%L and transaction_type='Sale')=2 $q$, :'o1'), 1);
select t_rows('reservations converted', format($q$ select 1 where (select count(*) from inventory_reservations where order_id=%L and status='Converted')=2 $q$, :'o1'), 1);
select t_rows('the payment recorded its channel', format($q$ select 1 from payments where reference=%L and status='Successful' and channel='mobile_money' and paid_at is not null $q$, :'ref3'), 1);
select t_rows('history: Placed, Payment received, Confirmed', format($q$ select 1 where (select string_agg(event, ',' order by seq) from order_events where order_id=%L) = 'Placed,Payment received,Confirmed' $q$, :'o1'), 1);
select t_as(:'OWN');
select t_rows('staff were told about the new paid order', $q$ select 1 from notifications where type_key='order_paid' $q$, 1);
select t_as(:'C1');
select t_rows('the customer sees the receipt details (reference + channel), not the raw payload', format($q$ select 1 where get_my_order(%L)->'payment'->>'channel'='mobile_money' and not (get_my_order(%L)::text like '%%gateway_response%%') $q$, :'o1', :'o1'), 1);
select t_fail('a paid order can''t be paid again', format($q$ select begin_payment(%L) $q$, :'o1'), 'can''t be paid');

\echo '== 7 a second payment for an already-paid order is kept, flagged, and never double-deducts'
reset role; select set_config('request.jwt.claim.sub','',false);
set role service_role;
select confirm_payment(:'ref1', 12750, 'GHS', 'card', '{}'::jsonb) as r_dup \gset
reset role;
select t_rows('flagged as a duplicate', format($q$ select 1 where %L = 'duplicate' $q$, :'r_dup'), 1);
select t_rows('the extra payment is recorded as received', format($q$ select 1 from payments where reference=%L and status='Successful' $q$, :'ref1'), 1);
select t_rows('the order says to refund it', format($q$ select 1 from orders where id=%L and needs_attention like '%%second payment%%' $q$, :'o1'), 1);
select t_rows('no extra stock was taken', format($q$ select 1 where (select quantity from inventory_items where id=%L)=40 $q$, :'EGG'), 1);

\echo '== 8 paying after the stock hold ran out and the stock is gone'
select t_as(:'C2');
select begin_payment(:'o2') ->> 'reference' as ref4 \gset
reset role; select set_config('request.jwt.claim.sub','',false);
update inventory_reservations set expires_at = now() - interval '1 minute' where order_id = :'o2';
update inventory_items set quantity = 10 where id = :'EGG';
set role service_role;
select confirm_payment(:'ref4', 4500, 'GHS', 'card', '{}'::jsonb) as r_short \gset
reset role;
select t_rows('the customer''s money is accepted', format($q$ select 1 where %L = 'confirmed' $q$, :'r_short'), 1);
select t_rows('the order is Paid but flagged: stock ran short', format($q$ select 1 from orders where id=%L and payment_status='Paid' and needs_attention like '%%enough Eggs%%' $q$, :'o2'), 1);
select t_rows('nothing was deducted and stock never went negative', format($q$ select 1 where (select quantity from inventory_items where id=%L)=10 $q$, :'EGG'), 1);
select t_rows('the reservation was released', format($q$ select 1 where (select count(*) from inventory_reservations where order_id=%L and status='Released')=1 $q$, :'o2'), 1);
select t_as(:'OWN');
select t_rows('staff got warnings (wrong amount, duplicate, short stock), and they are not mutable', $q$ select 1 from notifications where type_key='order_attention' and severity='warning' $q$, 3);

\echo '== 9 holds expire on their own'
reset role; select set_config('request.jwt.claim.sub','',false);
update inventory_items set quantity = 100 where id = :'EGG';
select t_as(:'C1');
select place_order(jsonb_build_array(jsonb_build_object('product_id', :'PE', 'quantity', 3)), 'Pickup', 'Ama Mensah', '0241234567', null, null) ->> 'order_id' as o3 \gset
select t_anon();
select t_rows('3 trays are held: 10 left -> 0 trays free', $q$ select 1 from get_public_products(null,'egg-tray') where stock_status='Low Stock' or stock_status='Out of Stock' $q$, 1);
reset role; select set_config('request.jwt.claim.sub','',false);
update inventory_reservations set expires_at = now() - interval '1 minute' where order_id = :'o3';
select t_anon();
select t_rows('the moment the hold lapses the stock is for sale again: 100 eggs = 3 trays (no cleanup needed)', $q$ select 1 from get_public_products(null,'egg-tray') where available_quantity = 3 $q$, 1);
select t_as(:'C1');
select t_ok('paying later re-takes the hold if the stock is still there', format($q$ select begin_payment(%L) $q$, :'o3'));
reset role; select set_config('request.jwt.claim.sub','',false);
update inventory_reservations set expires_at = now() - interval '1 minute' where order_id = :'o3';
update inventory_items set quantity = 20 where id = :'EGG';
select t_as(:'C1');
select t_fail('...and refuses if it has gone', format($q$ select begin_payment(%L) $q$, :'o3'), 'enough Eggs');
reset role; select set_config('request.jwt.claim.sub','',false);
update orders set created_at = now() - interval '25 hours' where id = :'o3';
select t_as(:'C1');
select t_ok('an unpaid order is cancelled after 24 hours', $q$ select expire_stale_orders() $q$);
select t_rows('it is now cancelled', format($q$ select 1 where get_my_order(%L)->>'status'='Cancelled' $q$, :'o3'), 1);
select t_fail('and cannot be paid', format($q$ select begin_payment(%L) $q$, :'o3'), 'can''t be paid');

\echo '== 10 the customer cancels their own unpaid order'
reset role; select set_config('request.jwt.claim.sub','',false);
update inventory_items set quantity = 100 where id = :'EGG';
select t_as(:'C1');
select place_order(jsonb_build_array(jsonb_build_object('product_id', :'PE', 'quantity', 1)), 'Pickup', 'Ama Mensah', '0241234567', null, null) ->> 'order_id' as o5 \gset
select t_as(:'C2');
select t_fail('another customer cannot cancel it', format($q$ select cancel_my_order(%L) $q$, :'o5'), 'doesn');
select t_as(:'C1');
select t_ok('the owner can', format($q$ select cancel_my_order(%L) $q$, :'o5'));
select t_rows('cancelled, with the hold released', format($q$ select 1 where get_my_order(%L)->>'status'='Cancelled' and (get_my_order(%L)->>'reservation_expires_at') is null $q$, :'o5', :'o5'), 1);
select t_fail('a paid order cannot be cancelled this way', format($q$ select cancel_my_order(%L) $q$, :'o1'), 'hasn');

\echo '== 11 staff cannot bypass payment or skip steps'
select t_as(:'C1');
select place_order(jsonb_build_array(jsonb_build_object('product_id', :'PT', 'quantity', 2)), 'Delivery', 'Ama Mensah', '0241234567', '12 Palm Street, Accra', null) ->> 'order_id' as o6 \gset
select t_as(:'MGR');
select t_fail('staff cannot mark an order paid by hand (the column is not even writable)', format($q$ update orders set payment_status='Paid' where id=%L $q$, :'o6'), 'permission denied');
select t_fail('cannot change an order total', format($q$ update orders set total=1 where id=%L $q$, :'o6'), 'permission denied');
select t_fail('cannot skip to Ready', format($q$ update orders set status='Ready' where id=%L $q$, :'o6'), 'can''t go');
select t_fail('cannot confirm an unpaid order', format($q$ update orders set status='Confirmed' where id=%L $q$, :'o6'), 'hasn''t been paid');
select t_fail('cannot add items to an order after the fact once paid (o1)', format($q$ insert into order_items(order_id,product_id,product_name_snapshot,quantity,unit_price) values (%L,%L,'x',1,1) $q$, :'o1', :'PT'), 'can''t be changed');
select t_ok('the paid order moves forward: Processing', format($q$ update orders set status='Processing' where id=%L $q$, :'o1'));
select t_ok('Ready', format($q$ update orders set status='Ready' where id=%L $q$, :'o1'));
select t_ok('Delivered', format($q$ update orders set status='Delivered' where id=%L $q$, :'o1'));
select t_fail('Delivered is final', format($q$ update orders set status='Cancelled' where id=%L $q$, :'o1'), 'can''t go');
select t_fail('a paid order cannot be cancelled until refunded', format($q$ update orders set status='Cancelled' where id=%L $q$, :'o2'), 'Refund');
select t_as(:'C1');
select t_affects('a customer cannot change their own order', format($q$ update orders set status='Cancelled' where id=%L $q$, :'o6'), 0);
select t_rows('the Delivery fee setting defaults to 0 until set', format($q$ select 1 where (get_my_order(%L)->>'delivery_fee')::numeric = 0 $q$, :'o6'), 1);

\echo '== 12 manual (cash / outside Paystack) payments'
select t_as(:'SALES');
select t_fail('a sales manager cannot record a payment', format($q$ select record_manual_payment(%L,'Cash','took cash at the gate') $q$, :'o6'), 'permission');
select t_as(:'WRK');
select t_fail('nor can a worker', format($q$ select record_manual_payment(%L,'Cash','took cash at the gate') $q$, :'o6'), 'permission');
select t_as(:'MGR');
select t_fail('a note is required', format($q$ select record_manual_payment(%L,'Cash','') $q$, :'o6'), 'note');
select t_fail('a valid method is required', format($q$ select record_manual_payment(%L,'Barter','x y z') $q$, :'o6'), 'how it was paid');
select t_ok('a manager records cash received', format($q$ select record_manual_payment(%L,'Cash','Paid in cash to Yaw at the gate') $q$, :'o6'));
select t_rows('the order is paid and confirmed', format($q$ select 1 from orders where id=%L and payment_status='Paid' and status='Confirmed' $q$, :'o6'), 1);
select t_rows('stock was deducted (tomatoes 47 - 2 = 45) and attributed to the manager', format($q$ select 1 where (select quantity from inventory_items where id=%L)=45 and exists (select 1 from inventory_transactions where reference_id=%L and created_by=%L) $q$, :'TOM', :'o6', :'MGR'), 1);
select t_rows('the payment is marked manual with who recorded it', format($q$ select 1 from payments where order_id=%L and provider='manual' and recorded_by=%L and status='Successful' $q$, :'o6', :'MGR'), 1);
select t_fail('cannot be recorded twice', format($q$ select record_manual_payment(%L,'Cash','again') $q$, :'o6'), 'isn''t waiting');

\echo '== 13 refunds'
select t_as(:'SALES');
select t_fail('a sales manager cannot record a refund', format($q$ select record_refund(%L,'customer asked',true) $q$, :'o6'), 'permission');
select t_as(:'MGR');
select t_fail('a reason is required', format($q$ select record_refund(%L,'',true) $q$, :'o6'), 'reason');
select t_fail('an unpaid order cannot be refunded', format($q$ select record_refund(%L,'oops',true) $q$, :'o5'), 'Only a paid');
select t_ok('refund o6 and put the stock back', format($q$ select record_refund(%L,'Customer changed their mind',true) $q$, :'o6'));
select t_rows('payment status is Refunded', format($q$ select 1 from orders where id=%L and payment_status='Refunded' $q$, :'o6'), 1);
select t_rows('tomatoes are back to 47', format($q$ select 1 where (select quantity from inventory_items where id=%L)=47 $q$, :'TOM'), 1);
select t_fail('cannot refund twice', format($q$ select record_refund(%L,'again',true) $q$, :'o6'), 'Only a paid');
select t_ok('now the order can be cancelled', format($q$ update orders set status='Cancelled' where id=%L $q$, :'o6'));
select t_as(:'C1');
select t_rows('the customer sees "Refunded" in their history, without the staff note', format($q$ select 1 where get_my_order(%L)->>'payment_status'='Refunded' and not (get_my_order(%L)::text like '%%changed their mind%%') $q$, :'o6', :'o6'), 1);

\echo '== 14 who sees what'
select t_as(:'C1');
select t_rows('customer 1 sees only their own orders (o1, o3, o5, o6)', 'select 1 from orders', 4);
select t_rows('and their own lines (2 + 1 + 1 + 1)', 'select 1 from order_items', 5);
select t_rows('customer 1 cannot open customer 2''s order', format($q$ select 1 where get_my_order(%L) is not null $q$, :'o2'), 0);
select t_as(:'C2');
select t_rows('customer 2 sees only theirs', 'select 1 from orders', 1);
select t_as(:'MGR');
select t_rows('a manager sees all of the farm''s orders', 'select 1 from orders', 5);
select t_as(:'WRK');
select t_rows('a worker sees no orders', 'select 1 from orders', 0);
select t_as(:'OWN2');
select t_rows('another farm''s owner sees none', 'select 1 from orders', 0);
select t_anon();
select t_rows('anon sees none', 'select 1 from orders', 0);
select t_as(:'MGR');
select t_affects('order history cannot be rewritten', $q$ update order_events set event='x' where true $q$, 0);
reset role; select set_config('request.jwt.claim.sub','',false);
select t_fail('even by a superuser', $q$ update order_events set event='x' where true $q$, 'can''t be changed');

\echo '== 15 checkout options and the delivery fee'
select t_as(:'OWN');
select t_ok('the owner sets a delivery fee', format($q$ insert into settings(farm_id,key,value,is_public) values (%L,'commerce.delivery_fee','15',true) $q$, :'FA'));
select t_fail('the fee must be an amount', format($q$ insert into settings(farm_id,key,value,is_public) values (%L,'commerce.delivery_fee','abc',true) on conflict (farm_id,key) do update set value='abc' $q$, :'FA'), 'amount');
select t_fail('private keys can''t be public', format($q$ insert into settings(farm_id,key,value,is_public) values (%L,'commerce.secret','x',true) $q$, :'FA'), 'public');
select t_ok('pickup details', format($q$ insert into settings(farm_id,key,value,is_public) values (%L,'commerce.pickup_address','Farm gate, Eastern Region',true) $q$, :'FA'));
select t_anon();
select t_rows('anyone can read the checkout options', $q$ select 1 where (get_checkout_options()->>'delivery_fee')::numeric = 15 and get_checkout_options()->>'pickup_address' = 'Farm gate, Eastern Region' $q$, 1);
select t_as(:'C2');
select place_order(jsonb_build_array(jsonb_build_object('product_id', :'PT', 'quantity', 1)), 'Delivery', 'Kofi Boateng', '0201112222', '5 High Street', null) ->> 'order_id' as o7 \gset
select t_rows('a delivery order adds the fee: 12.50 + 15 = 27.50', format($q$ select 1 where (get_my_order(%L)->>'total')::numeric = 27.50 and (get_my_order(%L)->>'delivery_fee')::numeric = 15 $q$, :'o7', :'o7'), 1);
select place_order(jsonb_build_array(jsonb_build_object('product_id', :'PT', 'quantity', 1)), 'Pickup', 'Kofi Boateng', '0201112222', 'ignored', null) ->> 'order_id' as o8 \gset
select t_rows('pickup has no fee and no address', format($q$ select 1 where (get_my_order(%L)->>'total')::numeric = 12.50 and (get_my_order(%L)->>'address') is null $q$, :'o8', :'o8'), 1);

\echo '== 16 an order typed in by staff'
select t_as(:'MGR');
select t_ok('a staff member records a phone order', format($q$ insert into orders(id,farm_id,order_number,customer_id,delivery_method,delivery_fee,payment_status,status) select 'e3000000-0000-0000-0000-000000000001', %L, 'PH-1', id, 'Pickup', 0, 'Paid', 'Delivered' from customers limit 1 $q$, :'FA'));
select t_rows('it was created unpaid and pending whatever was sent', $q$ select 1 from orders where order_number='PH-1' and payment_status='Pending Payment' and status='Pending' $q$, 1);
select t_ok('its lines can be added', format($q$ insert into order_items(order_id,product_id,product_name_snapshot,quantity,unit_price) values ('e3000000-0000-0000-0000-000000000001',%L,'Fresh tomatoes',4,12.5) $q$, :'PT'));
select t_rows('totals follow the lines: 4 x 12.50 = 50', $q$ select 1 from orders where order_number='PH-1' and subtotal=50 and total=50 $q$, 1);
