-- Run this entire file once in your Supabase project's SQL Editor.
-- Re-running is safe for the table and policies created by this file.
-- For image attachments, also run guestbook-images.sql afterwards.
begin;

create table if not exists public.guestbook_entries (
  id uuid primary key default gen_random_uuid(),
  name text not null check (char_length(name) between 1 and 30 and name !~ '^[[:space:]]*$'),
  message text not null check (char_length(message) between 1 and 500 and message !~ '^[[:space:]]*$'),
  created_at timestamptz not null default now(),
  image_path text
);

alter table public.guestbook_entries add column if not exists image_path text;

create index if not exists guestbook_entries_created_at_id_idx
  on public.guestbook_entries (created_at desc, id desc);

alter table public.guestbook_entries enable row level security;

-- Public visitors may only read and create messages, never edit or delete.
-- Column grants prevent clients from setting a false creation date.
revoke all on table public.guestbook_entries from anon, authenticated;
grant usage on schema public to anon, authenticated;
grant select on table public.guestbook_entries to anon, authenticated;
grant insert (id, name, message, image_path) on public.guestbook_entries to anon, authenticated;

drop policy if exists "Anyone can read guestbook" on public.guestbook_entries;
create policy "Anyone can read guestbook"
  on public.guestbook_entries for select to anon, authenticated
  using (true);

drop policy if exists "Anyone can leave a guestbook entry" on public.guestbook_entries;
create policy "Anyone can leave a guestbook entry"
  on public.guestbook_entries for insert to anon, authenticated
  with check (true);

-- Publish inserts to Supabase Realtime, without adding the same table twice.
do $$
begin
  if not exists (
    select 1 from pg_publication_tables
    where pubname = 'supabase_realtime'
      and schemaname = 'public' and tablename = 'guestbook_entries'
  ) then
    alter publication supabase_realtime add table public.guestbook_entries;
  end if;
end $$;

commit;
