-- 0038: rate limits, an inbox for the contact and newsletter forms, and server error records.
do $$ begin
  if to_regclass('farm_documents') is null then raise exception 'Run migration 0037 first.'; end if;
end $$;

insert into permissions (key, module, action, description) values
  ('messages.manage', 'messages', 'manage', 'Read and answer website enquiries') on conflict (key) do nothing;
insert into role_permissions (role_id, permission_key)
select r.id, 'messages.manage' from roles r where r.name in ('Farm Owner','Farm Manager') on conflict do nothing;

-- ---------- a small counter ----------
create table rate_hits (bucket text not null, key text not null, at timestamptz not null default now());
create index rate_hits_lookup on rate_hits (bucket, key, at);
alter table rate_hits enable row level security;             -- no policies: functions only
revoke all on rate_hits from anon, authenticated;

create or replace function hits_in(p_bucket text, p_key text, p_window interval) returns int as $$
  delete from rate_hits where at < now() - interval '1 day';
  select count(*)::int from rate_hits where bucket = p_bucket and key = p_key and at > now() - p_window
$$ language sql security definer set search_path = public, pg_temp;
create or replace function add_hit(p_bucket text, p_key text) returns void as $$
  insert into rate_hits (bucket, key) values (p_bucket, p_key)
$$ language sql security definer set search_path = public, pg_temp;
revoke execute on function hits_in(text,text,interval), add_hit(text,text) from public, anon, authenticated;

-- ---------- voucher guessing ----------
-- A raised error would roll back the count, so a wrong code is RETURNED, not raised.
drop function quote_voucher(text, numeric, numeric);
create function quote_voucher(p_code text, p_subtotal numeric, p_fee numeric) returns jsonb as $$
declare farm uuid; d numeric;
begin
  if auth.uid() is null then raise exception 'Please sign in to use a voucher.'; end if;
  if hits_in('voucher', auth.uid()::text, interval '1 hour') >= 10 then
    return jsonb_build_object('error', 'Too many wrong codes. Please try again in an hour.');
  end if;
  select id into farm from farms where status = 'active' order by created_at, id limit 1;
  begin
    select x.discount into d from voucher_discount(farm, p_code,
      (select id from customers where farm_id = farm and user_id = auth.uid() limit 1), p_subtotal, p_fee) x;
  exception when raise_exception then
    perform add_hit('voucher', auth.uid()::text);
    return jsonb_build_object('error', sqlerrm);
  end;
  return jsonb_build_object('discount', d);
end;
$$ language plpgsql security definer set search_path = public, pg_temp;

drop function apply_voucher(uuid, text);
create function apply_voucher(p_order uuid, p_code text) returns text as $$      -- null = applied
declare uid uuid := auth.uid(); o orders%rowtype; d record;
begin
  select o2.* into o from orders o2 join customers c on c.id = o2.customer_id where o2.id = p_order and c.user_id = uid for update of o2;
  if uid is null or not found then raise exception 'That order doesn''t exist.'; end if;
  if o.status <> 'Pending' or o.payment_status <> 'Pending Payment' or o.voucher_id is not null or exists (select 1 from payments where order_id = o.id) then
    raise exception 'A voucher can''t be added to this order any more.';
  end if;
  if hits_in('voucher', uid::text, interval '1 hour') >= 10 then return 'Too many wrong codes. Please try again in an hour.'; end if;
  begin
    select * into d from voucher_discount(o.farm_id, p_code, o.customer_id, o.subtotal, o.delivery_fee);
  exception when raise_exception then
    perform add_hit('voucher', uid::text);
    return sqlerrm;
  end;
  perform set_config('app.order_system', 'on', true);
  update orders set voucher_id = d.voucher_id, voucher_code = upper(btrim(p_code)), discount = d.discount,
         total = greatest(subtotal + delivery_fee - d.discount, 0) where id = o.id;
  perform set_config('app.order_system', 'off', true);
  return null;
end;
$$ language plpgsql security definer set search_path = public, pg_temp;
revoke execute on function quote_voucher(text,numeric,numeric), apply_voucher(uuid,text) from public, anon;
grant execute on function quote_voucher(text,numeric,numeric), apply_voucher(uuid,text) to authenticated;

-- ---------- fake orders and payment hammering ----------
create or replace function limit_customer_orders() returns trigger as $$
begin
  if auth.uid() is not null and exists (select 1 from customers where id = new.customer_id and user_id = auth.uid()) then
    if (select count(*) from orders where customer_id = new.customer_id and order_date >= current_date - 1 and created_at > now() - interval '1 hour') >= 10 then
      raise exception 'Too many orders in a short time. Please try again later.';
    end if;
    if (select count(*) from orders where customer_id = new.customer_id and status = 'Pending' and payment_status = 'Pending Payment') >= 5 then
      raise exception 'You have 5 unpaid orders. Pay or cancel one before placing another.';
    end if;
  end if;
  return new;
end;
$$ language plpgsql security definer set search_path = public, pg_temp;
create trigger orders_limit before insert on orders for each row execute function limit_customer_orders();

create or replace function limit_payment_attempts() returns trigger as $$
begin
  if new.provider = 'paystack' and (select count(*) from payments where order_id = new.order_id and created_at > now() - interval '1 hour') >= 10 then
    raise exception 'Too many payment attempts. Please wait an hour or contact the farm.';
  end if;
  return new;
end;
$$ language plpgsql security definer set search_path = public, pg_temp;
create trigger payments_limit before insert on payments for each row execute function limit_payment_attempts();
revoke execute on function limit_customer_orders(), limit_payment_attempts() from public, anon, authenticated;

-- ---------- enquiries ----------
create table contact_messages (
  id uuid primary key default gen_random_uuid(),
  farm_id uuid not null references farms(id) on delete cascade,
  kind text not null check (kind in ('Enquiry','Newsletter')),
  name text not null default '' check (char_length(name) <= 80),
  phone text not null default '' check (char_length(phone) <= 30),
  email text not null default '' check (char_length(email) <= 160),
  subject text not null default '' check (char_length(subject) <= 120),
  message text not null default '' check (char_length(message) <= 2000),
  handled boolean not null default false,
  created_at timestamptz not null default now()
);
create unique index newsletter_once on contact_messages (farm_id, lower(email)) where kind = 'Newsletter';
alter table contact_messages enable row level security;
create policy contact_messages_read on contact_messages for select using (has_permission(farm_id, 'messages.manage'));
create policy contact_messages_update on contact_messages for update using (has_permission(farm_id, 'messages.manage')) with check (has_permission(farm_id, 'messages.manage'));
create policy contact_messages_delete on contact_messages for delete using (has_permission(farm_id, 'messages.manage'));
revoke all on contact_messages from anon, authenticated;
grant select, delete on contact_messages to authenticated;
grant update (handled) on contact_messages to authenticated;

alter table notification_types drop constraint notification_types_category_check;
alter table notification_types add constraint notification_types_category_check
  check (category in ('Tasks', 'Approvals', 'Health', 'Inventory', 'Workforce', 'Orders', 'Documents', 'Messages', 'System'));
insert into notification_types (key, label, category, description, can_mute, sort_order) values
  ('contact_message', 'New website enquiry', 'Messages', 'Someone wrote through the contact form.', true, 240),
  ('system_error', 'Something failed on the website', 'System', 'A page or action hit a server error.', true, 250);

-- Server only: the server knows the visitor's address, which the browser can't be trusted to send.
create or replace function submit_contact(p_kind text, p_name text, p_phone text, p_email text, p_subject text, p_message text, p_key text)
returns text as $$                                               -- null = saved
declare farm uuid; mid uuid;
begin
  p_email := btrim(coalesce(p_email,'')); p_phone := btrim(coalesce(p_phone,'')); p_message := btrim(coalesce(p_message,''));
  if p_email <> '' and p_email !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' then return 'Check the email address.'; end if;
  if p_kind = 'Newsletter' then
    if p_email = '' then return 'Enter your email address.'; end if;
  elsif btrim(coalesce(p_name,'')) = '' or char_length(p_message) < 5 or (p_email = '' and p_phone = '') then
    return 'Enter your name, a message, and a phone number or email.';
  end if;
  if hits_in('contact', p_key, interval '1 hour') >= 5 or hits_in('contact', 'everyone', interval '1 hour') >= 100 then
    return 'Too many messages just now. Please try again later.';
  end if;
  perform add_hit('contact', p_key); perform add_hit('contact', 'everyone');
  select id into farm from farms where status = 'active' order by created_at, id limit 1;
  if p_kind = 'Newsletter' then
    insert into contact_messages (farm_id, kind, email) values (farm, 'Newsletter', left(p_email,160)) on conflict do nothing;
    return null;
  end if;
  insert into contact_messages (farm_id, kind, name, phone, email, subject, message)
  values (farm, 'Enquiry', left(btrim(p_name),80), left(p_phone,30), left(p_email,160), left(btrim(coalesce(p_subject,'')),120), left(p_message,2000))
  returning id into mid;
  perform notify_permission_holders(farm, 'messages.manage', null, 'contact_message', 'info', 'New enquiry from ' || left(btrim(p_name),80),
    left(p_message, 140), 'contact', mid, '/dashboard/messages', null, 'contact:' || mid);
  return null;
end;
$$ language plpgsql security definer set search_path = public, pg_temp;

-- ---------- server errors ----------
create table app_errors (
  id uuid primary key default gen_random_uuid(),
  farm_id uuid not null references farms(id) on delete cascade,
  fingerprint text not null unique,
  message text not null, path text not null, digest text,
  times int not null default 1,
  first_seen timestamptz not null default now(),
  last_seen timestamptz not null default now()
);
alter table app_errors enable row level security;
create policy app_errors_read on app_errors for select using (has_permission(farm_id, 'audit.view'));
create policy app_errors_clear on app_errors for delete using (has_permission(farm_id, 'settings.edit'));
revoke all on app_errors from anon, authenticated;
grant select, delete on app_errors to authenticated;

create or replace function record_error(p_message text, p_path text, p_digest text) returns void as $$
declare farm uuid; fp text; eid uuid; fresh boolean;
begin
  select id into farm from farms where status = 'active' order by created_at, id limit 1;
  fp := md5(left(p_message, 300) || '|' || left(p_path, 200));
  if (select count(*) from app_errors) >= 500 and not exists (select 1 from app_errors where fingerprint = fp) then return; end if;
  insert into app_errors (farm_id, fingerprint, message, path, digest) values (farm, fp, left(p_message, 500), left(p_path, 200), p_digest)
  on conflict (fingerprint) do update set times = app_errors.times + 1, last_seen = now(), digest = excluded.digest
  returning id, (times = 1) into eid, fresh;
  if fresh and hits_in('error_alert', 'all', interval '1 hour') < 5 then
    perform add_hit('error_alert', 'all');
    perform notify_permission_holders(farm, 'settings.edit', null, 'system_error', 'warning', 'Something failed on ' || left(p_path, 80),
      left(p_message, 140), 'error', eid, '/dashboard/health', null, 'error:' || eid);
  end if;
end;
$$ language plpgsql security definer set search_path = public, pg_temp;
revoke execute on function submit_contact(text,text,text,text,text,text,text), record_error(text,text,text) from public, anon, authenticated;
grant execute on function submit_contact(text,text,text,text,text,text,text), record_error(text,text,text) to service_role;

notify pgrst, 'reload schema';
