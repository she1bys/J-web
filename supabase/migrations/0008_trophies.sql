-- Trophies: what each player has earned in each game, so they follow the account to every device
-- and show on the player's profile. Run after 0001 (it's safe to run again).
--
-- The games award them in the browser (packages/shared/src/trophies.ts) and send each one up as
-- it's earned. Anyone signed in can read anyone's (trophies are for showing off); a player can only
-- add their own, and nobody changes or deletes them.

create table if not exists public.trophies (
  user_id uuid not null references public.profiles (id) on delete cascade,
  game text not null check (char_length(game) between 1 and 40),
  trophy text not null check (char_length(trophy) between 1 and 40),
  tier text not null check (tier in ('bronze', 'silver', 'gold', 'platinum')),
  earned_at timestamptz not null default now(),
  primary key (user_id, game, trophy)
);

create index if not exists trophies_recent on public.trophies (user_id, earned_at desc);

alter table public.trophies enable row level security;

drop policy if exists "Signed-in players see trophies" on public.trophies;
create policy "Signed-in players see trophies" on public.trophies
  for select to authenticated using (true);

drop policy if exists "Players add their own trophies" on public.trophies;
create policy "Players add their own trophies" on public.trophies
  for insert to authenticated with check (auth.uid() = user_id and earned_at <= now() + interval '1 day');

revoke update, delete on public.trophies from anon, authenticated;
grant select, insert on public.trophies to authenticated;
