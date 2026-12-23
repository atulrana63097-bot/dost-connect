-- Run once in Supabase > SQL Editor
begin;
create table public.profiles (
  id uuid primary key references auth.users on delete cascade,
  username text not null unique check (username ~ '^[a-z0-9_]{3,20}$'),
  full_name text not null default '' check (char_length(full_name) <= 50),
  avatar_url text
);
create table public.friendships (
  id bigint generated always as identity primary key,
  requester_id uuid not null references public.profiles on delete cascade,
  addressee_id uuid not null references public.profiles on delete cascade,
  status text not null default 'pending' check (status in ('pending','accepted')),
  check (requester_id <> addressee_id)
);
create unique index one_pair on public.friendships
  (least(requester_id,addressee_id), greatest(requester_id,addressee_id));
create table public.messages (
  id bigint generated always as identity primary key,
  sender_id uuid not null references public.profiles on delete cascade,
  receiver_id uuid not null references public.profiles on delete cascade,
  body text not null check (char_length(btrim(body)) between 1 and 2000),
  created_at timestamptz not null default now(),
  read_at timestamptz
);
create index on public.messages (sender_id, receiver_id, id desc);
create index on public.messages (receiver_id) where read_at is null;

create function public.handle_new_user() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  insert into public.profiles (id, username, full_name) values (new.id,
    lower(new.raw_user_meta_data->>'username'),
    left(coalesce(new.raw_user_meta_data->>'full_name',''),50));
  return new;
end $$;
create trigger on_auth_user_created after insert on auth.users
  for each row execute function public.handle_new_user();

create function public.username_available(u text) returns boolean
language sql security definer set search_path = '' as
$$ select not exists(select 1 from public.profiles where username = lower(u)) $$;

create function public.are_friends(a uuid, b uuid) returns boolean
language sql stable security definer set search_path = '' as $$
select exists(select 1 from public.friendships where status='accepted'
  and ((requester_id=a and addressee_id=b) or (requester_id=b and addressee_id=a))) $$;
revoke execute on function public.are_friends(uuid,uuid) from public, anon;
grant execute on function public.are_friends(uuid,uuid) to authenticated;

-- column-level grants: clients cannot edit message text, senders or timestamps
revoke all on public.profiles, public.friendships, public.messages from anon, authenticated;
grant select on public.profiles, public.friendships, public.messages to authenticated;
grant update (full_name, avatar_url) on public.profiles to authenticated;
grant insert (requester_id, addressee_id), update (status), delete on public.friendships to authenticated;
grant insert (sender_id, receiver_id, body), update (read_at) on public.messages to authenticated;

alter table public.profiles enable row level security;
alter table public.friendships enable row level security;
alter table public.messages enable row level security;

create policy p_read on public.profiles for select to authenticated using (true);
create policy p_edit on public.profiles for update to authenticated
  using (id = auth.uid()) with check (id = auth.uid());
create policy f_read on public.friendships for select to authenticated
  using (auth.uid() in (requester_id, addressee_id));
create policy f_add on public.friendships for insert to authenticated
  with check (requester_id = auth.uid());
create policy f_accept on public.friendships for update to authenticated
  using (addressee_id = auth.uid()) with check (addressee_id = auth.uid() and status='accepted');
create policy f_remove on public.friendships for delete to authenticated
  using (auth.uid() in (requester_id, addressee_id));
create policy m_read on public.messages for select to authenticated
  using (auth.uid() in (sender_id, receiver_id));
create policy m_send on public.messages for insert to authenticated
  with check (sender_id = auth.uid() and public.are_friends(sender_id, receiver_id));
create policy m_mark on public.messages for update to authenticated
  using (receiver_id = auth.uid()) with check (receiver_id = auth.uid());

alter publication supabase_realtime add table public.messages, public.friendships;

-- private presence channel: signed-in users only
create policy online_read on realtime.messages for select to authenticated
  using (realtime.topic() = 'online');
create policy online_write on realtime.messages for insert to authenticated
  with check (realtime.topic() = 'online');

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('avatars','avatars',true,2097152,'{image/jpeg,image/png,image/webp}');
create policy a_read on storage.objects for select to authenticated
  using (bucket_id='avatars' and (storage.foldername(name))[1] = auth.uid()::text);
create policy a_add on storage.objects for insert to authenticated
  with check (bucket_id='avatars' and (storage.foldername(name))[1] = auth.uid()::text);
create policy a_edit on storage.objects for update to authenticated
  using (bucket_id='avatars' and (storage.foldername(name))[1] = auth.uid()::text);
commit;

-- Media messages and 24-hour photo stories
alter table public.messages
  add column if not exists attachment_path text,
  add column if not exists attachment_type text;
grant insert (sender_id, receiver_id, body, attachment_path, attachment_type)
on public.messages to authenticated;

create table if not exists public.stories (
  id bigint generated always as identity primary key,
  user_id uuid not null references public.profiles(id) on delete cascade,
  image_path text not null,
  created_at timestamptz not null default now(),
  expires_at timestamptz not null default (now() + interval '24 hours')
);
create index if not exists stories_expiry_idx on public.stories (expires_at desc);
alter table public.stories enable row level security;
revoke all on public.stories from anon, authenticated;
grant select, insert, delete on public.stories to authenticated;
grant usage, select on sequence public.stories_id_seq to authenticated;
create policy stories_read_friends on public.stories for select to authenticated
using (expires_at > now() and (user_id = auth.uid() or public.are_friends(user_id, auth.uid())));
create policy stories_add_own on public.stories for insert to authenticated
with check (user_id = auth.uid() and expires_at > now());
create policy stories_delete_own on public.stories for delete to authenticated
using (user_id = auth.uid());

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('chat-media','chat-media',false,5242880,'{image/jpeg,image/png,image/webp}')
on conflict (id) do update set public=false, file_size_limit=5242880,
  allowed_mime_types='{image/jpeg,image/png,image/webp}';
create policy chat_media_upload_own on storage.objects for insert to authenticated
with check (bucket_id='chat-media' and (storage.foldername(name))[1]=auth.uid()::text);
create policy chat_media_read_shared on storage.objects for select to authenticated
using (
  bucket_id='chat-media' and (
    (storage.foldername(name))[1]=auth.uid()::text
    or exists (select 1 from public.messages m where m.attachment_path=storage.objects.name and auth.uid() in (m.sender_id,m.receiver_id))
    or exists (select 1 from public.stories s where s.image_path=storage.objects.name and s.expires_at>now()
      and (s.user_id=auth.uid() or public.are_friends(s.user_id,auth.uid())))
  )
);
create policy chat_media_delete_own on storage.objects for delete to authenticated
using (bucket_id='chat-media' and (storage.foldername(name))[1]=auth.uid()::text);

