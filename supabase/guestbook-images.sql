-- Existing guestbooks: run this entire file in Supabase SQL Editor BEFORE deploying.
-- New projects: run guestbook.sql first, then this file.
-- Existing messages are preserved. This migration can be run more than once.
begin;

alter table public.guestbook_entries add column if not exists image_path text;

do $$
begin
  if not exists (
    select 1 from pg_constraint
    where conrelid = 'public.guestbook_entries'::regclass
      and conname = 'guestbook_entries_image_path_check'
  ) then
    alter table public.guestbook_entries
      add constraint guestbook_entries_image_path_check
      check (
        image_path is null or (
          image_path ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.(jpg|png|webp|gif)$'
          and split_part(image_path, '/', 1) = id::text
        )
      );
  end if;
end $$;

-- Keep the existing public-read/public-insert RLS policies and extend the
-- insert column grant to the new attachment path. No update/delete grant.
grant insert (image_path) on public.guestbook_entries to anon, authenticated;

-- Dedicated public bucket: images attached to public guestbook posts are public.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'guestbook-images',
  'guestbook-images',
  true,
  5242880,
  array['image/jpeg', 'image/png', 'image/webp', 'image/gif']
)
on conflict (id) do update set
  public = excluded.public,
  file_size_limit = excluded.file_size_limit,
  allowed_mime_types = excluded.allowed_mime_types;

-- Anonymous visitors may add images, but cannot overwrite or delete other files.
-- Public downloads work without a SELECT/list policy on storage.objects.
drop policy if exists "Anyone can attach guestbook images" on storage.objects;
create policy "Anyone can attach guestbook images"
  on storage.objects for insert to anon, authenticated
  with check (
    bucket_id = 'guestbook-images'
    and name ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.(jpg|png|webp|gif)$'
  );

commit;
