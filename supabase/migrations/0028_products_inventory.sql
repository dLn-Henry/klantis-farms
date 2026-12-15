-- ============================================================================
-- 0028: Real products linked to inventory (Phase 2)
--
--  * A product's availability is DERIVED from the inventory behind it, never typed:
--    product_inventory_sources says "1 tray = 30 eggs" (units_per_product), and
--    available = the smallest whole number of products every source can supply.
--    This replaces the old single products.inventory_item_id link.
--  * The public sees products ONLY through get_public_products() /
--    get_public_categories(): a fixed list of safe columns, Active products of
--    active farms only, and a stock STATUS (In stock / Low stock / Out of stock)
--    instead of exact inventory numbers. The old policy that let anyone read the
--    raw products table (SKU, inventory link, everything) is removed.
--  * Publishing is guarded by the database: a product can only go Active when it
--    has a price (or "price on request"), at least one inventory source and at
--    least one photo. A published product's web address can't change.
--  * Photos: product managers (e.g. Sales Manager) upload photos for THEIR product
--    without being given the media library (which stays Owner / Manager only).
--    Uploads are confined to <farm>/products/<product>/ and registered through a
--    function that checks the real stored file.
--  * Customer ratings were mock data and are removed (reviews come later).
-- Run after 0027.
-- ============================================================================

do $$
begin
  if to_regclass('public.timesheets') is null then
    raise exception 'Run migration 0027 (attendance and timesheets) first, then run 0028.';
  end if;
end $$;

-- 1. Reshape products ----------------------------------------------------------------
alter table products add column description text;
alter table products add column price_on_request boolean not null default false;
alter table products add column low_stock_threshold int not null default 5;
alter table products add column published_at timestamptz;
alter table products add constraint products_description_len check (description is null or char_length(description) <= 2000);
alter table products add constraint products_low_stock_nonneg check (low_stock_threshold >= 0);
alter table products add constraint products_badge_len check (badge is null or char_length(badge) <= 30);

update products set status = 'Active' where status = 'Out of Stock';   -- stock status is derived now
alter table products drop constraint products_status_check;
alter table products add constraint products_status_check check (status in ('Active', 'Draft', 'Archived'));
update products set published_at = coalesce(published_at, created_at) where status = 'Active';

-- mock ratings are gone; reviews will come with a proper reviews table
alter table products drop constraint products_rating_range;
alter table products drop constraint products_review_count_non_negative;
alter table products drop column rating;
alter table products drop column review_count;

-- 2. Inventory sources (replaces products.inventory_item_id) --------------------------
create table product_inventory_sources (
  id uuid primary key default uuid_generate_v4(),
  farm_id uuid not null references farms(id) on delete cascade,
  product_id uuid not null references products(id) on delete cascade,
  inventory_item_id uuid not null references inventory_items(id) on delete restrict,
  units_per_product numeric not null check (units_per_product > 0 and units_per_product <= 100000),
  created_at timestamptz not null default now(),
  unique (product_id, inventory_item_id)
);
create index product_sources_product_idx on product_inventory_sources (product_id);

insert into product_inventory_sources (farm_id, product_id, inventory_item_id, units_per_product)
select farm_id, id, inventory_item_id, 1 from products where inventory_item_id is not null;
drop trigger guard_ref_products on products;
alter table products drop column inventory_item_id;

alter table product_inventory_sources enable row level security;
create policy "product_sources_select" on product_inventory_sources for select using (has_permission(farm_id, 'products.view'));
create policy "product_sources_insert" on product_inventory_sources for insert with check (has_permission(farm_id, 'products.edit'));
create policy "product_sources_update" on product_inventory_sources for update
  using (has_permission(farm_id, 'products.edit')) with check (has_permission(farm_id, 'products.edit'));
create policy "product_sources_delete" on product_inventory_sources for delete using (has_permission(farm_id, 'products.edit'));

create or replace function guard_product_source()
returns trigger as $$
declare p record;
begin
  if tg_op = 'DELETE' then
    if exists (select 1 from products where id = old.product_id and status = 'Active')
       and (select count(*) from product_inventory_sources where product_id = old.product_id) <= 1 then
      raise exception 'A published product needs at least one inventory source. Unpublish it first.';
    end if;
    return old;
  end if;
  select farm_id into p from products where id = new.product_id;
  if p.farm_id is null then raise exception 'That product doesn''t exist.'; end if;
  new.farm_id := p.farm_id;
  if not exists (select 1 from inventory_items where id = new.inventory_item_id and farm_id = p.farm_id) then
    raise exception 'That inventory item belongs to another farm.';
  end if;
  if tg_op = 'UPDATE' and (new.product_id <> old.product_id or new.inventory_item_id <> old.inventory_item_id) then
    raise exception 'Remove this link and add a new one instead.';
  end if;
  return new;
end;
$$ language plpgsql security definer set search_path = public, pg_temp;
revoke execute on function guard_product_source() from public, anon, authenticated;
create trigger product_sources_guard before insert or update or delete on product_inventory_sources
  for each row execute function guard_product_source();

-- 3. Photos ----------------------------------------------------------------------------------
create table product_images (
  id uuid primary key default uuid_generate_v4(),
  farm_id uuid not null references farms(id) on delete cascade,
  product_id uuid not null references products(id) on delete cascade,
  media_id uuid not null references media(id) on delete restrict,
  path text not null,                        -- copy of media.path so the public can build the URL without reading media
  alt_text text check (alt_text is null or char_length(alt_text) <= 200),
  sort_order int not null default 0,
  created_at timestamptz not null default now()
);
create index product_images_product_idx on product_images (product_id, sort_order);
alter table product_images enable row level security;
-- Read only. Photos are added / removed through the functions below.
create policy "product_images_select" on product_images for select using (has_permission(farm_id, 'products.view'));

-- A photo in use by a product can't be deleted from the media library.
create or replace function guard_media_in_use()
returns trigger as $$
begin
  if not exists (select 1 from farms where id = old.farm_id) then
    return old;
  end if;
  if exists (select 1 from settings s
             where s.farm_id = old.farm_id and s.value = old.path
               and s.key in ('site.logo', 'site.favicon', 'site.og_image')) then
    raise exception 'This image is used by your site settings (logo, favicon or share image). Choose another one first.';
  end if;
  if exists (select 1 from blog_posts b where b.farm_id = old.farm_id and b.featured_image_path = old.path) then
    raise exception 'This image is the featured image of a blog post. Change that post first.';
  end if;
  if exists (select 1 from product_images pi where pi.media_id = old.id) then
    raise exception 'This image is a product photo. Remove it from the product first.';
  end if;
  return old;
end;
$$ language plpgsql security definer set search_path = public, pg_temp;

-- Product managers may upload ONLY into <farm>/products/<product>/ , in the public bucket.
create policy "product_media_insert" on storage.objects for insert to authenticated with check (
  bucket_id = 'site-media'
  and storage_path_farm(name) is not null
  and split_part(name, '/', 2) = 'products'
  and split_part(name, '/', 3) ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
  and has_permission(storage_path_farm(name), 'products.edit'));
create policy "product_media_delete" on storage.objects for delete to authenticated using (
  bucket_id = 'site-media'
  and storage_path_farm(name) is not null
  and split_part(name, '/', 2) = 'products'
  and has_permission(storage_path_farm(name), 'products.edit'));

create or replace function add_product_image(p_product uuid, p_path text, p_file_name text, p_alt text)
returns uuid as $$
declare
  uid uuid := auth.uid(); p products%rowtype; obj record; mime text; bytes bigint; mid uuid; nid uuid;
begin
  if uid is null then raise exception 'You need to be signed in.'; end if;
  select * into p from products where id = p_product;
  if not found or not has_permission(p.farm_id, 'products.edit') then
    raise exception 'You don''t have permission to change this product.';
  end if;
  if p_path !~ ('^' || p.farm_id::text || '/products/' || p.id::text || '/[A-Za-z0-9._-]{1,120}$') then
    raise exception 'That file isn''t in this product''s folder.';
  end if;
  if (select count(*) from product_images where product_id = p.id) >= 8 then
    raise exception 'A product can have up to 8 photos.';
  end if;
  select * into obj from storage.objects where bucket_id = 'site-media' and name = p_path and owner = uid;
  if not found then raise exception 'The upload didn''t complete. Please try again.'; end if;
  mime := obj.metadata ->> 'mimetype';
  bytes := nullif(obj.metadata ->> 'size', '')::bigint;
  if mime is null or mime not in ('image/jpeg', 'image/png', 'image/webp') then
    raise exception 'Use a JPG, PNG or WebP photo.';
  end if;
  if bytes is null or bytes > 5242880 then raise exception 'That photo is larger than 5 MB.'; end if;

  insert into media (farm_id, bucket, path, file_name, mime_type, size_bytes, alt_text, uploaded_by)
  values (p.farm_id, 'site-media', p_path, left(coalesce(nullif(btrim(p_file_name), ''), 'photo'), 200), mime, bytes,
          nullif(left(btrim(coalesce(p_alt, '')), 200), ''), uid)
  returning id into mid;
  insert into product_images (farm_id, product_id, media_id, path, alt_text, sort_order)
  values (p.farm_id, p.id, mid, p_path, nullif(left(btrim(coalesce(p_alt, '')), 200), ''),
          coalesce((select max(sort_order) + 1 from product_images where product_id = p.id), 0))
  returning id into nid;
  return nid;
end;
$$ language plpgsql security definer set search_path = public, pg_temp;

-- Returns the storage path so the app can delete the file too.
create or replace function remove_product_image(p_image uuid)
returns text as $$
declare i product_images%rowtype; p products%rowtype;
begin
  select * into i from product_images where id = p_image;
  if not found then raise exception 'That photo doesn''t exist.'; end if;
  select * into p from products where id = i.product_id;
  if auth.uid() is null or not has_permission(p.farm_id, 'products.edit') then
    raise exception 'You don''t have permission to change this product.';
  end if;
  if p.status = 'Active' and (select count(*) from product_images where product_id = p.id) <= 1 then
    raise exception 'A published product needs at least one photo. Add another first, or unpublish it.';
  end if;
  delete from product_images where id = i.id;
  delete from media where id = i.media_id;
  return i.path;
end;
$$ language plpgsql security definer set search_path = public, pg_temp;

create or replace function set_primary_product_image(p_image uuid)
returns void as $$
declare i product_images%rowtype;
begin
  select * into i from product_images where id = p_image;
  if not found then raise exception 'That photo doesn''t exist.'; end if;
  if auth.uid() is null or not has_permission(i.farm_id, 'products.edit') then
    raise exception 'You don''t have permission to change this product.';
  end if;
  update product_images set sort_order = sort_order + 1 where product_id = i.product_id and id <> i.id;
  update product_images set sort_order = 0 where id = i.id;
end;
$$ language plpgsql security definer set search_path = public, pg_temp;

-- 4. Rules for products ------------------------------------------------------------------
create or replace function guard_product()
returns trigger as $$
begin
  new.name := btrim(new.name);
  new.unit := btrim(new.unit);
  new.description := nullif(btrim(coalesce(new.description, '')), '');
  new.badge := nullif(btrim(coalesce(new.badge, '')), '');
  if char_length(new.name) not between 2 and 120 then raise exception 'The product name must be 2 to 120 characters.'; end if;
  if char_length(new.unit) not between 1 and 40 then raise exception 'Say what the product is sold by (for example kg, tray, bunch).'; end if;
  if new.slug !~ '^[a-z0-9]+(-[a-z0-9]+)*$' or char_length(new.slug) > 80 then
    raise exception 'The web address can only use lowercase letters, numbers and dashes.';
  end if;
  if coalesce(btrim(new.sku), '') = '' then
    new.sku := 'PRD-' || upper(substr(replace(new.id::text, '-', ''), 1, 6));
  end if;
  new.sku := btrim(new.sku);

  if auth.uid() is null then return new; end if;     -- system / seed work

  if tg_op = 'INSERT' then
    new.status := 'Draft';                           -- products are created as drafts and published deliberately
    new.published_at := null;
    return new;
  end if;

  if new.farm_id <> old.farm_id then raise exception 'A product can''t move to another farm.'; end if;
  if old.published_at is not null and new.slug <> old.slug then
    raise exception 'A published product''s web address can''t change, because links to it would break.';
  end if;
  if new.published_at is distinct from old.published_at and old.published_at is not null then
    new.published_at := old.published_at;
  end if;
  if old.status = 'Archived' and new.status = 'Active' then
    raise exception 'Move an archived product back to Draft before publishing it.';
  end if;

  if new.status = 'Active' then
    if not (new.price > 0 or new.price_on_request) then
      raise exception 'Set a price (or choose "price on request") before publishing.';
    end if;
    if not exists (select 1 from product_inventory_sources where product_id = new.id) then
      raise exception 'Link at least one inventory item before publishing, so availability is real.';
    end if;
    if not exists (select 1 from product_images where product_id = new.id) then
      raise exception 'Add at least one photo before publishing.';
    end if;
    if old.status is distinct from 'Active' then new.published_at := coalesce(old.published_at, now()); end if;
  end if;
  return new;
end;
$$ language plpgsql security definer set search_path = public, pg_temp;
revoke execute on function guard_product() from public, anon, authenticated;
create trigger products_guard before insert or update on products
  for each row execute function guard_product();

create trigger audit_products after insert or update on products
  for each row execute function log_audit_event('Product', 'name');

-- 5. The public catalogue: a fixed list of safe columns, nothing else --------------------------
drop policy "Anyone can view active products" on products;   -- the public reads through the functions below

create or replace function get_public_products(p_category text default null, p_slug text default null)
returns table (
  id uuid, slug text, name text, description text, price numeric, price_on_request boolean, unit text, badge text,
  category_slug text, category_name text, stock_status text, available_quantity int, images jsonb
) as $$
  with stock as (
    select s.product_id, min(floor(greatest(i.quantity, 0) / s.units_per_product))::int as available
    from product_inventory_sources s join inventory_items i on i.id = s.inventory_item_id
    group by s.product_id)
  select p.id, p.slug, p.name, p.description, p.price, p.price_on_request, p.unit, p.badge, c.slug, c.name,
         case when coalesce(st.available, 0) <= 0 then 'Out of Stock'
              when st.available <= p.low_stock_threshold then 'Low Stock'
              else 'In Stock' end,
         case when coalesce(st.available, 0) > 0 and st.available <= p.low_stock_threshold then st.available end,
         coalesce((select jsonb_agg(jsonb_build_object('path', pi.path, 'alt', pi.alt_text) order by pi.sort_order, pi.created_at)
                   from product_images pi where pi.product_id = p.id), '[]'::jsonb)
  from products p
  join farms f on f.id = p.farm_id and f.status = 'active'
  left join product_categories c on c.id = p.category_id
  left join stock st on st.product_id = p.id
  where p.status = 'Active'
    and (p_category is null or c.slug = p_category)
    and (p_slug is null or p.slug = p_slug)
  order by p.published_at desc nulls last, p.name
$$ language sql stable security definer set search_path = public, pg_temp;

create or replace function get_public_categories()
returns table (slug text, name text, description text, product_count int) as $$
  select c.slug, c.name, c.description, count(p.id)::int
  from product_categories c
  join products p on p.category_id = c.id and p.status = 'Active'
  join farms f on f.id = p.farm_id and f.status = 'active'
  group by c.slug, c.name, c.description
  order by c.name
$$ language sql stable security definer set search_path = public, pg_temp;

grant execute on function get_public_products(text, text), get_public_categories() to anon, authenticated;

-- 6. For the people managing products ---------------------------------------------------------
-- How many can be sold right now, and what limits it. No raw stock numbers.
create or replace function get_product_stock(p_product uuid)
returns jsonb as $$
declare p products%rowtype; result jsonb;
begin
  select * into p from products where id = p_product;
  if not found or auth.uid() is null or not has_permission(p.farm_id, 'products.view') then return null; end if;
  select jsonb_build_object(
    'available', min(floor(greatest(i.quantity, 0) / s.units_per_product))::int,
    'sources', coalesce(jsonb_agg(jsonb_build_object(
        'id', s.id, 'item_id', i.id, 'item_name', i.name, 'unit', i.unit, 'units_per_product', s.units_per_product,
        'can_make', floor(greatest(i.quantity, 0) / s.units_per_product)::int) order by i.name), '[]'::jsonb))
  into result
  from product_inventory_sources s join inventory_items i on i.id = s.inventory_item_id
  where s.product_id = p.id;
  return coalesce(result, jsonb_build_object('available', null, 'sources', '[]'::jsonb));
end;
$$ language plpgsql stable security definer set search_path = public, pg_temp;

-- One call for the whole product list (instead of one per product).
create or replace function get_products_availability(p_farm uuid)
returns table (product_id uuid, available int) as $$
  select s.product_id, min(floor(greatest(i.quantity, 0) / s.units_per_product))::int
  from product_inventory_sources s
  join inventory_items i on i.id = s.inventory_item_id
  where s.farm_id = p_farm and auth.uid() is not null and has_permission(p_farm, 'products.view')
  group by s.product_id
$$ language sql stable security definer set search_path = public, pg_temp;

-- The inventory items a product manager may link, WITHOUT giving them the inventory module.
create or replace function list_linkable_inventory(p_farm uuid)
returns table (id uuid, name text, sku text, unit text) as $$
  select i.id, i.name, i.sku, i.unit from inventory_items i
  where i.farm_id = p_farm and auth.uid() is not null and has_permission(p_farm, 'products.edit')
  order by i.name
$$ language sql stable security definer set search_path = public, pg_temp;

revoke execute on function add_product_image(uuid, text, text, text), remove_product_image(uuid),
  set_primary_product_image(uuid), get_product_stock(uuid), get_products_availability(uuid), list_linkable_inventory(uuid) from public, anon;
grant execute on function add_product_image(uuid, text, text, text), remove_product_image(uuid),
  set_primary_product_image(uuid), get_product_stock(uuid), get_products_availability(uuid), list_linkable_inventory(uuid) to authenticated;

-- 7. A sensible starting set of categories (the table was empty) ---------------------------------
insert into product_categories (slug, name, description) values
  ('fresh-produce', 'Fresh Produce', 'Vegetables and fruit, harvested on the farm.'),
  ('livestock', 'Livestock', 'Cattle, goats, sheep and other animals.'),
  ('poultry', 'Poultry', 'Chickens and other birds.'),
  ('eggs', 'Eggs', 'Farm eggs.'),
  ('fish', 'Fish', 'Farmed fish.'),
  ('dairy', 'Dairy', 'Milk and dairy products.'),
  ('meat', 'Meat', 'Fresh and processed meat.'),
  ('processed-foods', 'Processed Foods', 'Value-added and packaged products.'),
  ('other', 'Other', 'Everything else the farm sells.')
on conflict (slug) do nothing;
