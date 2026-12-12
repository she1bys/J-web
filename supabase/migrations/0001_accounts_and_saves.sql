-- Joanagame: accounts, profiles, cloud saves and play time.
-- Run once in your Supabase project: Dashboard → SQL Editor → paste this file → Run.
-- Every table has row-level security, so the public "anon" key can only ever reach the
-- signed-in player's own data (and public profile fields).

-- ---------------------------------------------------------------------------
-- Profiles: the public face of an account (username, display name, avatar).
-- ---------------------------------------------------------------------------
create table if not exists public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  username text not null check (username ~ '^[A-Za-z0-9_]{3,20}$'),
  display_name text not null default '' check (char_length(display_name) <= 24),
  avatar jsonb not null default '{"skin":0,"hair":0,"outfit":0,"accent":0}'::jsonb
    check (jsonb_typeof(avatar) = 'object' and octet_length(avatar::text) < 512),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- Usernames are unique whatever their capitals ("Ana" and "ana" are the same person).
create unique index if not exists profiles_username_lower on public.profiles (lower(username));

alter table public.profiles enable row level security;

drop policy if exists "Profiles are public" on public.profiles;
create policy "Profiles are public" on public.profiles
  for select using (true);

drop policy if exists "Players edit their own profile" on public.profiles;
create policy "Players edit their own profile" on public.profiles
  for update using (auth.uid() = id) with check (auth.uid() = id);

-- Usernames can't be changed after sign-up (other players know you by them).
create or replace function public.keep_username()
returns trigger language plpgsql set search_path = '' as $$
begin
  new.username := old.username;
  new.created_at := old.created_at;
  new.updated_at := now();
  return new;
end;
$$;

drop trigger if exists profiles_keep_username on public.profiles;
create trigger profiles_keep_username before update on public.profiles
  for each row execute function public.keep_username();

-- Make the profile when someone signs up, from the details the launcher sends.
create or replace function public.handle_new_user()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  insert into public.profiles (id, username, display_name, avatar)
  values (
    new.id,
    new.raw_user_meta_data ->> 'username',
    left(coalesce(nullif(new.raw_user_meta_data ->> 'display_name', ''), new.raw_user_meta_data ->> 'username'), 24),
    coalesce(new.raw_user_meta_data -> 'avatar', '{"skin":0,"hair":0,"outfit":0,"accent":0}'::jsonb)
  );
  return new;
end;
$$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created after insert on auth.users
  for each row execute function public.handle_new_user();

-- ---------------------------------------------------------------------------
-- Cloud saves: any game can keep data per player in named slots
-- (e.g. Gracia keeps one slot per world).
-- ---------------------------------------------------------------------------
create table if not exists public.game_saves (
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  game text not null check (game ~ '^[a-z0-9-]{1,32}$'),
  slot text not null check (char_length(slot) between 1 and 64),
  data jsonb not null check (octet_length(data::text) < 5000000),
  updated_at timestamptz not null default now(),
  primary key (user_id, game, slot)
);

alter table public.game_saves enable row level security;

drop policy if exists "Players read their own saves" on public.game_saves;
create policy "Players read their own saves" on public.game_saves
  for select using (auth.uid() = user_id);

drop policy if exists "Players add their own saves" on public.game_saves;
create policy "Players add their own saves" on public.game_saves
  for insert with check (auth.uid() = user_id);

drop policy if exists "Players change their own saves" on public.game_saves;
create policy "Players change their own saves" on public.game_saves
  for update using (auth.uid() = user_id) with check (auth.uid() = user_id);

drop policy if exists "Players delete their own saves" on public.game_saves;
create policy "Players delete their own saves" on public.game_saves
  for delete using (auth.uid() = user_id);

-- A player can keep at most 200 saves per game.
create or replace function public.limit_saves()
returns trigger language plpgsql set search_path = '' as $$
begin
  if (select count(*) from public.game_saves where user_id = new.user_id and game = new.game) >= 200 then
    raise exception 'Too many saves for this game';
  end if;
  return new;
end;
$$;

drop trigger if exists game_saves_limit on public.game_saves;
create trigger game_saves_limit before insert on public.game_saves
  for each row execute function public.limit_saves();

-- ---------------------------------------------------------------------------
-- Play time per game, shown on the profile and game pages.
-- ---------------------------------------------------------------------------
create table if not exists public.game_stats (
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  game text not null check (game ~ '^[a-z0-9-]{1,32}$'),
  play_seconds bigint not null default 0 check (play_seconds >= 0),
  sessions integer not null default 0 check (sessions >= 0),
  last_played timestamptz,
  primary key (user_id, game)
);

alter table public.game_stats enable row level security;

drop policy if exists "Players read their own stats" on public.game_stats;
create policy "Players read their own stats" on public.game_stats
  for select using (auth.uid() = user_id);

-- Stats only change through this function, which adds a sensible amount at a time.
create or replace function public.add_play_time(p_game text, p_seconds integer, p_new_session boolean default false)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if auth.uid() is null then raise exception 'Sign in first'; end if;
  if p_game !~ '^[a-z0-9-]{1,32}$' then raise exception 'Unknown game'; end if;
  insert into public.game_stats as s (user_id, game, play_seconds, sessions, last_played)
  values (auth.uid(), p_game, greatest(0, least(p_seconds, 3600)), case when p_new_session then 1 else 0 end, now())
  on conflict (user_id, game) do update
    set play_seconds = s.play_seconds + greatest(0, least(p_seconds, 3600)),
        sessions = s.sessions + case when p_new_session then 1 else 0 end,
        last_played = now();
end;
$$;

revoke all on function public.add_play_time(text, integer, boolean) from public, anon;
grant execute on function public.add_play_time(text, integer, boolean) to authenticated;

-- ---------------------------------------------------------------------------
-- Delete your own account (and, through the foreign keys, everything above).
-- ---------------------------------------------------------------------------
create or replace function public.delete_own_account()
returns void language plpgsql security definer set search_path = '' as $$
begin
  if auth.uid() is null then raise exception 'Sign in first'; end if;
  delete from auth.users where id = auth.uid();
end;
$$;

revoke all on function public.delete_own_account() from public, anon;
grant execute on function public.delete_own_account() to authenticated;

-- ---------------------------------------------------------------------------------------------
-- What the website's public key may touch. New Supabase projects can be made without giving the
-- website access to new tables, so it's given here, table by table, and no more than the rules
-- above allow anyway: anyone can read profiles; a signed-in player can change their profile and
-- read and write their own saves; play time is only read (it's added through add_play_time).
grant select on public.profiles to anon, authenticated;
grant update on public.profiles to authenticated;
grant select, insert, update, delete on public.game_saves to authenticated;
grant select on public.game_stats to authenticated;
