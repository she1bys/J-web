-- Player profiles: signed-in players can see another player's games and play time on their
-- profile page (names, avatars and join dates are public already, see 0001). Run after
-- 0003_realtime.sql (it's safe to run again).
--
-- game_stats stays readable only by its owner; this function hands out just the per-game totals,
-- and only to someone signed in.

create or replace function public.player_stats(p_user uuid)
returns table (game text, play_seconds bigint, sessions integer, last_played timestamptz)
language sql stable security definer set search_path = '' as $$
  select s.game, s.play_seconds, s.sessions, s.last_played
  from public.game_stats s
  where s.user_id = p_user and auth.uid() is not null
  order by s.play_seconds desc
  limit 50;
$$;

revoke all on function public.player_stats(uuid) from public, anon;
grant execute on function public.player_stats(uuid) to authenticated;
