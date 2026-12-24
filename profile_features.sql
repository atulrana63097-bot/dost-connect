-- WORLD CONNECT profile tab features
-- Run once in Supabase SQL Editor after the existing schema.sql.
alter table public.profiles
  add column if not exists bio text not null default '',
  add column if not exists is_private boolean not null default false;
grant update (bio, is_private) on public.profiles to authenticated;

create table if not exists public.posts (
  id bigint generated always as identity primary key,
  user_id uuid not null references public.profiles(id) on delete cascade,
  body text not null check (char_length(btrim(body)) between 1 and 500),
  created_at timestamptz not null default now()
);
create index if not exists posts_user_created_idx on public.posts(user_id, created_at desc);
alter table public.posts enable row level security;
revoke all on public.posts from anon, authenticated;
grant select, insert, delete on public.posts to authenticated;
grant usage, select on sequence public.posts_id_seq to authenticated;
create policy posts_read on public.posts for select to authenticated
using (user_id = (select auth.uid()) or public.are_friends(user_id, (select auth.uid())));
create policy posts_add_own on public.posts for insert to authenticated
with check (user_id = (select auth.uid()));
create policy posts_delete_own on public.posts for delete to authenticated
using (user_id = (select auth.uid()));

create table if not exists public.saved_posts (
  user_id uuid not null references public.profiles(id) on delete cascade,
  post_id bigint not null references public.posts(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key(user_id, post_id)
);
alter table public.saved_posts enable row level security;
revoke all on public.saved_posts from anon, authenticated;
grant select, insert, delete on public.saved_posts to authenticated;
create policy saved_posts_read_own on public.saved_posts for select to authenticated
using (user_id = (select auth.uid()));
create policy saved_posts_add_own on public.saved_posts for insert to authenticated
with check (user_id = (select auth.uid()));
create policy saved_posts_delete_own on public.saved_posts for delete to authenticated
using (user_id = (select auth.uid()));

-- Respect private-account setting when another signed-in user reads a profile.
drop policy if exists p_read on public.profiles;
create policy p_read on public.profiles for select to authenticated
using (
  id = (select auth.uid())
  or is_private = false
  or public.are_friends(id, (select auth.uid()))
);
