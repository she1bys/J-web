-- Online chess: friends play Midnight Chess against each other, each on their own device. Run after
-- 0002 and 0003 (it's safe to run again).
--
-- One row per game: who plays white and black, the moves so far (in long form, "e2e4"), and how it
-- ended. Only the two players can see a game, and nobody writes to the table directly: the
-- functions below check who's asking. A challenge goes to a friend; a move is only taken from the
-- player whose turn it is, numbered, so a move sent twice or out of turn is refused. Whether a move
-- is legal is checked by both players' games (the rules live there); the moves are told to the
-- other player live (Realtime).

create table if not exists public.chess_games (
  id uuid primary key default gen_random_uuid(),
  white uuid not null references public.profiles (id) on delete cascade,
  black uuid not null references public.profiles (id) on delete cascade,
  created_by uuid not null references public.profiles (id) on delete cascade,
  moves text[] not null default '{}',
  status text not null default 'invited' check (status in ('invited', 'playing', 'over', 'declined')),
  -- who won: 'white', 'black' or 'draw' (once over)
  result text check (result in ('white', 'black', 'draw')),
  -- why: checkmate, stalemate, fifty, repetition, material, resign, agreed
  reason text check (char_length(reason) <= 20),
  -- a draw offered by this player, until the next move
  draw_offer uuid,
  -- the game this is a rematch of
  rematch_of uuid references public.chess_games (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (white <> black),
  check (created_by in (white, black)),
  check (cardinality(moves) <= 600)
);

create index if not exists chess_games_white on public.chess_games (white, updated_at desc);
create index if not exists chess_games_black on public.chess_games (black, updated_at desc);

alter table public.chess_games enable row level security;

drop policy if exists "Players see their own chess games" on public.chess_games;
create policy "Players see their own chess games" on public.chess_games
  for select using (auth.uid() = white or auth.uid() = black);

revoke insert, update, delete on public.chess_games from anon, authenticated;
grant select on public.chess_games to authenticated;

-- Challenge a friend. p_color: the challenger's side, 'white', 'black' or 'random'. An earlier
-- challenge between the two that wasn't answered is taken back.
create or replace function public.chess_challenge(p_friend uuid, p_color text default 'random', p_rematch uuid default null)
returns uuid language plpgsql security definer set search_path = '' as $$
declare
  me uuid := auth.uid();
  white_first boolean;
  g uuid;
begin
  if me is null then raise exception 'Sign in first'; end if;
  if not public.are_friends(me, p_friend) then raise exception 'You can only challenge friends'; end if;
  white_first := case p_color when 'white' then true when 'black' then false else random() < 0.5 end;
  update public.chess_games set status = 'declined', updated_at = now()
    where status = 'invited' and created_by = me and (white = p_friend or black = p_friend);
  insert into public.chess_games (white, black, created_by, rematch_of)
    values (case when white_first then me else p_friend end, case when white_first then p_friend else me end, me,
      (select id from public.chess_games where id = p_rematch and (white = me or black = me)))
    returning id into g;
  return g;
end;
$$;

-- Answer a challenge: the friend who was challenged accepts or declines; the challenger can take it back.
create or replace function public.chess_answer(p_game uuid, p_accept boolean)
returns void language plpgsql security definer set search_path = '' as $$
declare me uuid := auth.uid();
begin
  if p_accept then
    update public.chess_games set status = 'playing', updated_at = now()
      where id = p_game and status = 'invited' and created_by <> me and (white = me or black = me);
  else
    update public.chess_games set status = 'declined', updated_at = now()
      where id = p_game and status = 'invited' and (white = me or black = me);
  end if;
  if not found then raise exception 'That challenge has gone'; end if;
end;
$$;

-- Play a move. p_ply: how many moves were played before it (so it lands only once, in its place).
create or replace function public.chess_move(p_game uuid, p_ply integer, p_move text)
returns void language plpgsql security definer set search_path = '' as $$
declare me uuid := auth.uid();
begin
  if p_move !~ '^[a-h][1-8][a-h][1-8][qrbn]?$' then raise exception 'Not a move'; end if;
  update public.chess_games
    set moves = moves || p_move, draw_offer = null, updated_at = now()
    where id = p_game and status = 'playing' and cardinality(moves) = p_ply
      and me = case when p_ply % 2 = 0 then white else black end;
  if not found then raise exception 'Not your move'; end if;
end;
$$;

-- End a game. p_reason 'resign': the caller gives up. 'draw': offers a draw, or agrees to the one the
-- other player offered. The rest (checkmate, stalemate, fifty, repetition, material) are said by a
-- player's game when the last move ends it: p_result names the winner, or 'draw'.
create or replace function public.chess_end(p_game uuid, p_reason text, p_result text default null)
returns void language plpgsql security definer set search_path = '' as $$
declare
  me uuid := auth.uid();
  g public.chess_games;
begin
  select * into g from public.chess_games where id = p_game and status = 'playing' and (white = me or black = me) for update;
  if not found then raise exception 'That game has ended'; end if;
  if p_reason = 'resign' then
    update public.chess_games set status = 'over', result = case when me = g.white then 'black' else 'white' end,
      reason = 'resign', draw_offer = null, updated_at = now() where id = p_game;
  elsif p_reason = 'draw' then
    if g.draw_offer is not null and g.draw_offer <> me then
      update public.chess_games set status = 'over', result = 'draw', reason = 'agreed', draw_offer = null, updated_at = now() where id = p_game;
    else
      update public.chess_games set draw_offer = me, updated_at = now() where id = p_game;
    end if;
  elsif p_reason in ('checkmate', 'stalemate', 'fifty', 'repetition', 'material') and p_result in ('white', 'black', 'draw')
    and (p_reason = 'checkmate') = (p_result <> 'draw') and cardinality(g.moves) > 0 then
    update public.chess_games set status = 'over', result = p_result, reason = p_reason, draw_offer = null, updated_at = now() where id = p_game;
  else
    raise exception 'Not a way to end a game';
  end if;
end;
$$;

revoke all on function public.chess_challenge(uuid, text, uuid) from public, anon;
revoke all on function public.chess_answer(uuid, boolean) from public, anon;
revoke all on function public.chess_move(uuid, integer, text) from public, anon;
revoke all on function public.chess_end(uuid, text, text) from public, anon;
grant execute on function public.chess_challenge(uuid, text, uuid) to authenticated;
grant execute on function public.chess_answer(uuid, boolean) to authenticated;
grant execute on function public.chess_move(uuid, integer, text) to authenticated;
grant execute on function public.chess_end(uuid, text, text) to authenticated;

-- Live: a move reaches the other player as it's made (only the two players hear of a game).
do $$
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime')
    and not exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'chess_games') then
    alter publication supabase_realtime add table public.chess_games;
  end if;
end;
$$;
