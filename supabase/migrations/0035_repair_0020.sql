-- 0035: repair for databases where 0020 (blog featured images, image guards) never ran.
-- Do NOT run 0020 late: it would replace newer versions of guard_settings() and
-- guard_media_in_use(). This adds only what is missing, and is safe to run more than once.
do $$ begin
  if to_regprocedure('guard_settings()') is null or to_regprocedure('guard_media_in_use()') is null then
    raise exception 'Run migrations 0028 and 0029 first.';
  end if;
end $$;

alter table blog_posts add column if not exists featured_image_path text;
alter table blog_posts add column if not exists featured_image_alt text;
alter table blog_posts drop constraint if exists blog_featured_alt_len;
alter table blog_posts add constraint blog_featured_alt_len check (char_length(featured_image_alt) <= 300);
alter table blog_posts drop constraint if exists blog_featured_needs_alt;
alter table blog_posts add constraint blog_featured_needs_alt
  check (featured_image_path is null or char_length(trim(coalesce(featured_image_alt, ''))) > 0);

create or replace function guard_blog_featured_image()
returns trigger as $$
begin
  if new.featured_image_path is not null
     and (tg_op = 'INSERT' or new.featured_image_path is distinct from old.featured_image_path) then
    if not exists (select 1 from media m
                   where m.farm_id = new.farm_id and m.bucket = 'site-media'
                     and m.path = new.featured_image_path and m.mime_type like 'image/%') then
      raise exception 'Choose a featured image from your media library.';
    end if;
  end if;
  return new;
end;
$$ language plpgsql security definer set search_path = public, pg_temp;
revoke execute on function guard_blog_featured_image() from public, anon, authenticated;

drop trigger if exists guard_blog_featured_image_trigger on blog_posts;
create trigger guard_blog_featured_image_trigger before insert or update on blog_posts
  for each row execute function guard_blog_featured_image();
drop trigger if exists guard_media_in_use_trigger on media;
create trigger guard_media_in_use_trigger before delete on media
  for each row execute function guard_media_in_use();
drop trigger if exists guard_settings_trigger on settings;
create trigger guard_settings_trigger before insert or update on settings
  for each row execute function guard_settings();

notify pgrst, 'reload schema';
