-- tuckzed: friends, messages between friends, and who's online.
-- Run once, after 0001: Dashboard → SQL Editor → paste this file → Run. It's safe to run again.
--
-- Players only ever see their own friendships and conversations. Friend requests, accepting and
-- removing go through the functions below (security definer), so the rules live in one place.
-- Messages can only be sent between friends. Who's online is only shown to friends.

-- ---------------------------------------------------------------------------
-- Friendships: a request from one player to another, then accepted (or removed).
-- ---------------------------------------------------------------------------
create table if not exists public.friendships (
  id bigint generated always as identity primary key,
  requester uuid not null references public.profiles (id) on delete cascade,
  addressee uuid not null references public.profiles (id) on delete cascade,
  status text not null default 'pending' check (status in ('pending', 'accepted')),
  created_at timestamptz not null default now(),
  accepted_at timestamptz,
  check (requester <> addressee)
);

-- One friendship per pair, whichever of the two asked.
create unique index if not exists friendships_pair on public.friendships (least(requester, addressee), greatest(requester, addressee));
create index if not exists friendships_addressee on public.friendships (addressee);

alter table public.friendships enable row level security;

drop policy if exists "Players see their own friendships" on public.friendships;
create policy "Players see their own friendships" on public.friendships
  for select using (auth.uid() = requester or auth.uid() = addressee);

-- Whether two players are friends (used by the rules below; reads past row-level security).
create or replace function public.are_friends(a uuid, b uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.friendships f
    where f.status = 'accepted'
      and least(f.requester, f.addressee) = least(a, b)
      and greatest(f.requester, f.addressee) = greatest(a, b)
  );
$$;

-- Ask someone to be your friend, by username. If they already asked you, you're friends now.
-- Returns 'requested', 'accepted', 'already-friends' or 'already-requested'.
create or replace function public.add_friend(p_username text)
returns text language plpgsql security definer set search_path = '' as $$
declare
  me uuid := auth.uid();
  them uuid;
  existing public.friendships;
begin
  if me is null then raise exception 'Sign in to add friends'; end if;
  select id into them from public.profiles where lower(username) = lower(btrim(p_username));
  if them is null then raise exception 'No player is called %', btrim(p_username); end if;
  if them = me then raise exception 'That''s you!'; end if;

  select * into existing from public.friendships f
  where least(f.requester, f.addressee) = least(me, them) and greatest(f.requester, f.addressee) = greatest(me, them);

  if found then
    if existing.status = 'accepted' then return 'already-friends'; end if;
    if existing.addressee = me then
      update public.friendships set status = 'accepted', accepted_at = now() where id = existing.id;
      return 'accepted';
    end if;
    return 'already-requested';
  end if;

  if (select count(*) from public.friendships where requester = me and status = 'pending') >= 50 then
    raise exception 'You have lots of requests waiting. Wait for some answers first';
  end if;
  insert into public.friendships (requester, addressee) values (me, them);
  return 'requested';
end;
$$;

-- Accept a request someone sent you.
create or replace function public.accept_friend(p_id bigint)
returns void language plpgsql security definer set search_path = '' as $$
begin
  update public.friendships set status = 'accepted', accepted_at = now()
  where id = p_id and addressee = auth.uid() and status = 'pending';
  if not found then raise exception 'That request is gone'; end if;
end;
$$;

-- Decline a request, take back one you sent, or stop being friends: either side can.
create or replace function public.remove_friend(p_id bigint)
returns void language plpgsql security definer set search_path = '' as $$
begin
  delete from public.friendships where id = p_id and auth.uid() in (requester, addressee);
end;
$$;

-- ---------------------------------------------------------------------------
-- Messages: a conversation between two friends.
-- ---------------------------------------------------------------------------
create table if not exists public.messages (
  id bigint generated always as identity primary key,
  sender uuid not null references public.profiles (id) on delete cascade,
  recipient uuid not null references public.profiles (id) on delete cascade,
  body text not null check (char_length(btrim(body)) between 1 and 1000),
  created_at timestamptz not null default now(),
  read_at timestamptz
);

create index if not exists messages_pair on public.messages (least(sender, recipient), greatest(sender, recipient), created_at desc);
create index if not exists messages_unread on public.messages (recipient) where read_at is null;

alter table public.messages enable row level security;

drop policy if exists "Players read their own conversations" on public.messages;
create policy "Players read their own conversations" on public.messages
  for select using (auth.uid() = sender or auth.uid() = recipient);

drop policy if exists "Players write to their friends" on public.messages;
create policy "Players write to their friends" on public.messages
  for insert with check (auth.uid() = sender and public.are_friends(sender, recipient));

-- The server keeps the time and the read mark honest, and slows down anyone sending very fast.
create or replace function public.check_message()
returns trigger language plpgsql set search_path = '' as $$
begin
  new.created_at := now();
  new.read_at := null;
  new.body := btrim(new.body);
  if (select count(*) from public.messages where sender = new.sender and created_at > now() - interval '1 minute') >= 20 then
    raise exception 'Slow down a little: too many messages in a minute';
  end if;
  return new;
end;
$$;

drop trigger if exists messages_check on public.messages;
create trigger messages_check before insert on public.messages
  for each row execute function public.check_message();

-- Mark everything a friend sent you as read.
create or replace function public.mark_read(p_friend uuid)
returns void language sql security definer set search_path = '' as $$
  update public.messages set read_at = now()
  where recipient = auth.uid() and sender = p_friend and read_at is null;
$$;

-- ---------------------------------------------------------------------------
-- Presence: when each player was last around, and what they're playing. Friends only.
-- ---------------------------------------------------------------------------
create table if not exists public.presence (
  user_id uuid primary key references public.profiles (id) on delete cascade,
  last_seen timestamptz not null default now(),
  playing text check (playing is null or char_length(playing) <= 40)
);

alter table public.presence enable row level security;

drop policy if exists "Friends see each other" on public.presence;
create policy "Friends see each other" on public.presence
  for select using (auth.uid() = user_id or public.are_friends(auth.uid(), user_id));

-- "I'm here" (and what I'm playing, or null in the launcher), sent every minute or so.
create or replace function public.heartbeat(p_playing text default null)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if auth.uid() is null then return; end if;
  insert into public.presence (user_id, last_seen, playing) values (auth.uid(), now(), left(p_playing, 40))
  on conflict (user_id) do update set last_seen = now(), playing = left(excluded.playing, 40);
end;
$$;

-- ---------------------------------------------------------------------------
-- What the website's key may touch, and live updates.
-- ---------------------------------------------------------------------------
grant select on public.friendships to authenticated;
grant select, insert on public.messages to authenticated;
grant select on public.presence to authenticated;

revoke all on function public.add_friend(text) from public, anon;
revoke all on function public.accept_friend(bigint) from public, anon;
revoke all on function public.remove_friend(bigint) from public, anon;
revoke all on function public.mark_read(uuid) from public, anon;
revoke all on function public.heartbeat(text) from public, anon;
revoke all on function public.are_friends(uuid, uuid) from public, anon;
grant execute on function public.add_friend(text) to authenticated;
grant execute on function public.accept_friend(bigint) to authenticated;
grant execute on function public.remove_friend(bigint) to authenticated;
grant execute on function public.mark_read(uuid) to authenticated;
grant execute on function public.heartbeat(text) to authenticated;
grant execute on function public.are_friends(uuid, uuid) to authenticated;

-- New messages and friend requests reach the page as they happen (Supabase Realtime, which still
-- applies the rules above to each player). Who's online is read every minute instead.
do $$
declare t text;
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    foreach t in array array['friendships', 'messages'] loop
      if not exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = t) then
        execute format('alter publication supabase_realtime add table public.%I', t);
      end if;
    end loop;
  end if;
end;
$$;
