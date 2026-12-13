-- Your settings and progress reach your other devices at once. Run after 0001 (it's safe to run
-- again).
--
-- Each game, and the launcher, keeps a copy of what you chose and how far you got in your
-- account (`game_saves`, slot "device-data"). Until now another device only picked up a change
-- the next time it opened the page. With game_saves sent live, a change made on one device (a
-- new background scene, sounds off, a game's settings) shows on your other devices straight away.
-- Supabase Realtime still applies the table's rules: you only hear about your own saves.

do $$
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime')
     and not exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'game_saves') then
    alter publication supabase_realtime add table public.game_saves;
  end if;
end;
$$;
