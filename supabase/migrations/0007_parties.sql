-- Parties: voice chat with friends. Run after 0002_social.sql and 0003_realtime.sql (it's safe to
-- run again).
--
-- A party is up to 6 players talking together, in the launcher and in every game. The voice itself
-- goes straight from player to player (WebRTC): it never passes through this database. What's here
-- is who's in which party, and the rules for the little messages the players' browsers exchange to
-- find each other (Supabase Realtime, on a private channel per party: "party:<id>").
--
--   - parties, party_members: a player is in one party at a time. Members see their party; friends
--     of a member see that it exists (so a party invite in a chat can say who's in it).
--   - create_party(), join_party(id), leave_party(): the only way in or out. You can join a party
--     that has a friend of yours in it, while it has room. The last one out ends it. Someone who
--     hasn't been on the site for 15 minutes (presence, 0002) is taken out when someone joins.
--   - Realtime: only a party's members may send or hear on its channel.

create table if not exists public.parties (
  id uuid primary key default gen_random_uuid(),
  created_by uuid not null references public.profiles (id) on delete cascade,
  created_at timestamptz not null default now()
);

create table if not exists public.party_members (
  party_id uuid not null references public.parties (id) on delete cascade,
  user_id uuid not null references public.profiles (id) on delete cascade,
  joined_at timestamptz not null default now(),
  primary key (party_id, user_id)
);
-- one party at a time
create unique index if not exists party_members_one_each on public.party_members (user_id);

alter table public.parties enable row level security;
alter table public.party_members enable row level security;

-- The party you're in (null if none). Reads past the rules, so the rules can use it.
create or replace function public.my_party()
returns uuid language sql stable security definer set search_path = '' as $$
  select party_id from public.party_members where user_id = auth.uid();
$$;

drop policy if exists "Members and their friends see party members" on public.party_members;
create policy "Members and their friends see party members" on public.party_members
  for select using (
    user_id = auth.uid() or party_id = public.my_party() or public.are_friends(auth.uid(), user_id)
  );

drop policy if exists "Members and their friends see parties" on public.parties;
create policy "Members and their friends see parties" on public.parties
  for select using (
    id = public.my_party()
    or exists (select 1 from public.party_members m where m.party_id = parties.id and public.are_friends(auth.uid(), m.user_id))
  );

-- Out of your party (if you're in one). The last one out ends it.
create or replace function public.leave_party()
returns void language plpgsql security definer set search_path = '' as $$
declare p uuid;
begin
  if auth.uid() is null then return; end if;
  delete from public.party_members where user_id = auth.uid() returning party_id into p;
  if p is not null and not exists (select 1 from public.party_members where party_id = p) then
    delete from public.parties where id = p;
  end if;
end;
$$;

-- A new party with just you in it (leaving the one you were in).
create or replace function public.create_party()
returns uuid language plpgsql security definer set search_path = '' as $$
declare p uuid;
begin
  if auth.uid() is null then raise exception 'Sign in first'; end if;
  perform public.leave_party();
  insert into public.parties (created_by) values (auth.uid()) returning id into p;
  insert into public.party_members (party_id, user_id) values (p, auth.uid());
  return p;
end;
$$;

-- Join a party that has a friend of yours in it (leaving the one you were in).
create or replace function public.join_party(p_party uuid)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if auth.uid() is null then raise exception 'Sign in first'; end if;
  if exists (select 1 from public.party_members where party_id = p_party and user_id = auth.uid()) then return; end if;
  -- (players who left the site long ago without leaving the party make room)
  delete from public.party_members m
  where m.party_id = p_party
    and not exists (select 1 from public.presence s where s.user_id = m.user_id and s.last_seen > now() - interval '15 minutes');
  if not exists (select 1 from public.party_members where party_id = p_party) then
    delete from public.parties where id = p_party;
    raise exception 'That party has ended';
  end if;
  if not exists (select 1 from public.party_members m where m.party_id = p_party and public.are_friends(auth.uid(), m.user_id)) then
    raise exception 'You can only join a party with a friend of yours in it';
  end if;
  if (select count(*) from public.party_members where party_id = p_party) >= 6 then
    raise exception 'That party is full (6 people at most)';
  end if;
  perform public.leave_party();
  insert into public.party_members (party_id, user_id) values (p_party, auth.uid());
end;
$$;

grant select on public.parties to authenticated;
grant select on public.party_members to authenticated;
revoke all on function public.my_party() from public, anon;
revoke all on function public.leave_party() from public, anon;
revoke all on function public.create_party() from public, anon;
revoke all on function public.join_party(uuid) from public, anon;
grant execute on function public.my_party() to authenticated;
grant execute on function public.leave_party() to authenticated;
grant execute on function public.create_party() to authenticated;
grant execute on function public.join_party(uuid) to authenticated;

-- Live: who comes and goes, for everyone in the party (and their friends).
do $$
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime')
     and not exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'party_members') then
    alter publication supabase_realtime add table public.party_members;
  end if;
end;
$$;

-- The party's private channel ("party:<id>"): only its members may send to it and hear it.
do $$
begin
  if to_regclass('realtime.messages') is not null then
    execute 'drop policy if exists "Party members hear their party" on realtime.messages';
    execute $p$
      create policy "Party members hear their party" on realtime.messages
        for select to authenticated
        using (
          realtime.messages.extension in ('broadcast', 'presence')
          and (select realtime.topic()) = 'party:' || (select public.my_party())::text
        )
    $p$;
    execute 'drop policy if exists "Party members talk in their party" on realtime.messages';
    execute $p$
      create policy "Party members talk in their party" on realtime.messages
        for insert to authenticated
        with check (
          realtime.messages.extension in ('broadcast', 'presence')
          and (select realtime.topic()) = 'party:' || (select public.my_party())::text
        )
    $p$;
  end if;
end;
$$;
