-- Badges: insignia that moderators give to players, in the style of the U.S. Army's ranks. Run
-- after 0010 (it needs forum_mods and is_forum_mod; it's safe to run again).
--
-- A player can hold several badges, one of each; beside their name show the senior rank and the
-- highest honor. Everyone can see who holds what. Nobody writes the table directly: moderators give
-- and take badges with give_badge and take_badge, which check that the one asking is a moderator
-- (listed in forum_mods).
--
-- Which badges there are is up to the site (packages/shared/src/badges.ts): the database takes any
-- well-formed id, so new badges need no change here. The site's badges, lowest to highest:
--   enlisted  pv2 pfc spc cpl sgt ssg sfc msg 1sg sgm csm sma
--   warrant   wo1 cw2 cw3 cw4 cw5
--   officers  2lt 1lt cpt maj ltc col
--   generals  bg mg ltg gen ga
--   honors    veteran heart sharp bughunt pathfind champ legend contrib og founder

create table if not exists public.player_badges (
  id bigint generated always as identity primary key,
  user_id uuid not null references public.profiles (id) on delete cascade,
  badge text not null check (badge ~ '^[a-z0-9]{2,8}$'),
  note text not null default '' check (char_length(note) <= 140),
  given_by uuid references public.profiles (id) on delete set null,
  created_at timestamptz not null default now(),
  unique (user_id, badge)
);
create index if not exists player_badges_user on public.player_badges (user_id);

alter table public.player_badges enable row level security;
drop policy if exists "Badges are public" on public.player_badges;
create policy "Badges are public" on public.player_badges for select using (true);

-- Moderators: give a player a badge, with a note to say why (giving one they hold again updates it).
create or replace function public.give_badge(p_user uuid, p_badge text, p_note text default '')
returns void language plpgsql security definer set search_path = '' as $$
declare
  me uuid := auth.uid();
  v_note text := btrim(coalesce(p_note, ''));
begin
  if me is null then raise exception 'Sign in first'; end if;
  if not public.is_forum_mod(me) then raise exception 'Only moderators can give badges'; end if;
  if p_badge is null or p_badge !~ '^[a-z0-9]{2,8}$' then
    raise exception 'There''s no badge called %', coalesce(p_badge, '(none)');
  end if;
  if not exists (select 1 from public.profiles where id = p_user) then raise exception 'That player wasn''t found'; end if;
  if char_length(v_note) > 140 then raise exception 'Keep the note to 140 characters'; end if;
  insert into public.player_badges (user_id, badge, note, given_by)
  values (p_user, p_badge, v_note, me)
  on conflict (user_id, badge) do update set note = excluded.note, given_by = excluded.given_by, created_at = now();
end;
$$;

-- Moderators: take a badge back.
create or replace function public.take_badge(p_user uuid, p_badge text)
returns void language plpgsql security definer set search_path = '' as $$
declare me uuid := auth.uid();
begin
  if me is null then raise exception 'Sign in first'; end if;
  if not public.is_forum_mod(me) then raise exception 'Only moderators can take badges'; end if;
  delete from public.player_badges where user_id = p_user and badge = p_badge;
end;
$$;

-- Live: a player hears of a new badge as it's given.
do $$
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime')
    and not exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'player_badges') then
    alter publication supabase_realtime add table public.player_badges;
  end if;
end;
$$;

-- Who may do what
grant select on public.player_badges to anon, authenticated;
revoke all on function public.give_badge(uuid, text, text) from public, anon;
grant execute on function public.give_badge(uuid, text, text) to authenticated;
revoke all on function public.take_badge(uuid, text) from public, anon;
grant execute on function public.take_badge(uuid, text) to authenticated;
