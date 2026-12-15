-- Badges in an order of a player's choosing. Run after 0011 (it's safe to run again).
--
-- A player arranges the badges on their profile, and a moderator can arrange anyone's. Each badge
-- keeps its place; one given later (with no place yet) goes after the arranged ones, senior first.
-- Nobody writes player_badges directly: arrange_badges checks who's asking.

alter table public.player_badges add column if not exists place int;

-- The player (or a moderator): put these badges in this order. Badges left out lose their place.
create or replace function public.arrange_badges(p_user uuid, p_badges text[])
returns void language plpgsql security definer set search_path = '' as $$
declare me uuid := auth.uid();
begin
  if me is null then raise exception 'Sign in first'; end if;
  if me <> p_user and not public.is_forum_mod(me) then
    raise exception 'Only the player or a moderator can arrange these badges';
  end if;
  if coalesce(array_length(p_badges, 1), 0) > 200 then raise exception 'That''s too many badges'; end if;
  update public.player_badges set place = null where user_id = p_user and place is not null;
  update public.player_badges b set place = x.n::int
  from unnest(p_badges) with ordinality as x(badge, n)
  where b.user_id = p_user and b.badge = x.badge;
end;
$$;

revoke all on function public.arrange_badges(uuid, text[]) from public, anon;
grant execute on function public.arrange_badges(uuid, text[]) to authenticated;
