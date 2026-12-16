-- Gamercards, trophy rarity and "nice!" reactions. Run after 0013 (it's safe to run again).
--
-- 1. Your gamercard: a short motto, a favourite game and a card colour, on your own profile row
--    (anyone can read profiles; only you can change yours, as before).
-- 2. trophy_rarity(): for each trophy, how many players have it out of everyone who has played
--    that game, so the launcher can say "12% of players have this".
-- 3. reactions: a "nice!" on a friend's trophy, badge or forum post in the activity feed. Only
--    friends can react, and only the two of you (and your friends) can see it.

-- ——— 1. gamercards ———
alter table public.profiles add column if not exists motto text;
alter table public.profiles add column if not exists fav_game text;
alter table public.profiles add column if not exists card_color text;

alter table public.profiles drop constraint if exists profiles_motto_check;
alter table public.profiles add constraint profiles_motto_check
  check (motto is null or char_length(motto) <= 60);
alter table public.profiles drop constraint if exists profiles_fav_game_check;
alter table public.profiles add constraint profiles_fav_game_check
  check (fav_game is null or fav_game ~ '^[a-z0-9-]{1,32}$');
alter table public.profiles drop constraint if exists profiles_card_color_check;
alter table public.profiles add constraint profiles_card_color_check
  check (card_color is null or card_color ~ '^[a-z0-9-]{1,20}$');

-- ——— 2. how rare each trophy is ———
create or replace function public.trophy_rarity()
returns table (game text, trophy text, holders integer, players integer)
language sql stable security definer set search_path = '' as $$
  with players as (
    select p.game, count(distinct p.user_id)::integer as n from (
      select s.game, s.user_id from public.game_stats s
      union
      select t.game, t.user_id from public.trophies t
    ) p group by p.game
  )
  select t.game, t.trophy, count(*)::integer as holders, coalesce(max(pl.n), 0) as players
  from public.trophies t left join players pl on pl.game = t.game
  group by t.game, t.trophy;
$$;

revoke all on function public.trophy_rarity() from public, anon;
grant execute on function public.trophy_rarity() to authenticated;

-- ——— 3. reactions ———
create table if not exists public.reactions (
  id bigint generated always as identity primary key,
  user_id uuid not null references public.profiles (id) on delete cascade,
  owner uuid not null references public.profiles (id) on delete cascade,
  -- what it's on: "trophy:<game>:<id>", "badge:<id>" or "post:<id>"
  target text not null check (target ~ '^(trophy|badge|post):[a-z0-9:_-]{1,80}$'),
  created_at timestamptz not null default now(),
  unique (user_id, owner, target),
  check (user_id <> owner)
);
create index if not exists reactions_owner on public.reactions (owner, created_at desc);

alter table public.reactions enable row level security;
drop policy if exists "Friends see reactions" on public.reactions;
create policy "Friends see reactions" on public.reactions
  for select to authenticated using (
    auth.uid() = user_id or auth.uid() = owner or public.are_friends(auth.uid(), owner)
  );

-- Reacting (or taking it back) goes through this, so it's only ever on a friend's thing.
create or replace function public.react(p_owner uuid, p_target text, p_on boolean)
returns void language plpgsql security definer set search_path = '' as $$
declare me uuid := auth.uid();
begin
  if me is null then raise exception 'Sign in first'; end if;
  if p_owner = me then raise exception 'That''s yours'; end if;
  if not public.are_friends(me, p_owner) then raise exception 'Only friends can do that'; end if;
  if p_on then
    insert into public.reactions (user_id, owner, target) values (me, p_owner, p_target)
      on conflict (user_id, owner, target) do nothing;
  else
    delete from public.reactions where user_id = me and owner = p_owner and target = p_target;
  end if;
end;
$$;

revoke all on function public.react(uuid, text, boolean) from public, anon;
grant execute on function public.react(uuid, text, boolean) to authenticated;
grant select on public.reactions to authenticated;
