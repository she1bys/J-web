-- Checks that every migration (0001 to 0012) is in place. It only reads: nothing is changed.
-- Paste it all into the Supabase SQL editor and run it. Every row should say OK; a row that says
-- MISSING names what to look at, and the migration that adds it.

with
tables(migration, name) as (values
  ('0001', 'profiles'), ('0001', 'game_saves'), ('0001', 'game_stats'),
  ('0002', 'friendships'), ('0002', 'messages'), ('0002', 'presence'),
  ('0007', 'parties'), ('0007', 'party_members'),
  ('0008', 'trophies'),
  ('0009', 'chess_games'),
  ('0010', 'forum_boards'), ('0010', 'forum_mods'), ('0010', 'forum_threads'), ('0010', 'forum_posts'),
  ('0010', 'forum_likes'), ('0010', 'forum_reports'), ('0010', 'forum_marks'),
  ('0011', 'player_badges')
),
functions(migration, name) as (values
  ('0001', 'handle_new_user'), ('0001', 'keep_username'), ('0001', 'limit_saves'),
  ('0001', 'add_play_time'), ('0001', 'delete_own_account'),
  ('0002', 'add_friend'), ('0002', 'accept_friend'), ('0002', 'remove_friend'), ('0002', 'are_friends'),
  ('0002', 'check_message'), ('0002', 'mark_read'), ('0002', 'heartbeat'),
  ('0003', 'sign_off'),
  ('0004', 'player_stats'),
  ('0006', 'edit_message'), ('0006', 'delete_message'), ('0006', 'react_message'),
  ('0007', 'create_party'), ('0007', 'join_party'), ('0007', 'leave_party'), ('0007', 'my_party'),
  ('0009', 'chess_challenge'), ('0009', 'chess_answer'), ('0009', 'chess_move'), ('0009', 'chess_end'),
  ('0010', 'is_forum_mod'), ('0010', 'forum_overview'), ('0010', 'forum_search'), ('0010', 'forum_new_thread'),
  ('0010', 'forum_reply'), ('0010', 'forum_edit_post'), ('0010', 'forum_delete_post'), ('0010', 'forum_like'),
  ('0010', 'forum_view'), ('0010', 'forum_follow'), ('0010', 'forum_answer'), ('0010', 'forum_report'),
  ('0010', 'forum_moderate'), ('0010', 'forum_close_report'),
  ('0011', 'give_badge'), ('0011', 'take_badge'),
  ('0012', 'arrange_badges')
),
live(migration, name) as (values
  ('0003', 'friendships'), ('0003', 'messages'), ('0003', 'profiles'), ('0003', 'presence'),
  ('0005', 'game_saves'), ('0007', 'party_members'), ('0009', 'chess_games'), ('0011', 'player_badges')
),
columns(migration, tbl, col) as (values
  ('0006', 'messages', 'edited_at'), ('0006', 'messages', 'deleted_at'),
  ('0006', 'messages', 'reply_to'), ('0006', 'messages', 'reactions'),
  ('0012', 'player_badges', 'place')
),
checks(migration, what, ok) as (
  select migration, 'table ' || name, to_regclass('public.' || name) is not null from tables
  union all
  select migration, 'row level security on ' || name,
    coalesce((select relrowsecurity from pg_class where oid = to_regclass('public.' || name)), false) from tables
  union all
  select f.migration, 'function ' || f.name,
    exists (select 1 from pg_proc p join pg_namespace n on n.oid = p.pronamespace where n.nspname = 'public' and p.proname = f.name)
  from functions f
  union all
  select migration, 'column ' || tbl || '.' || col,
    exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = tbl and column_name = col)
  from columns
  union all
  select migration, 'live updates for ' || name,
    exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = name)
  from live
  union all
  select '0001', 'new accounts get a profile (trigger on auth.users)',
    exists (select 1 from pg_trigger where tgname = 'on_auth_user_created' and tgrelid = 'auth.users'::regclass)
  union all
  select '0010', 'the 9 forum boards are there',
    case when to_regclass('public.forum_boards') is null then false
         else (xpath('//n/text()', query_to_xml('select count(*) as n from public.forum_boards', false, false, '')))[1]::text::int >= 9 end
  union all
  select '0010', 'guests can read the forums (forum_overview)',
    exists (select 1 from pg_proc p join pg_namespace n on n.oid = p.pronamespace
            where n.nspname = 'public' and p.proname = 'forum_overview' and has_function_privilege('anon', p.oid, 'execute'))
  union all
  select '0010', 'guests cannot post (forum_new_thread, forum_reply)',
    exists (select 1 from pg_proc p join pg_namespace n on n.oid = p.pronamespace where n.nspname = 'public' and p.proname = 'forum_new_thread')
    and not exists (select 1 from pg_proc p join pg_namespace n on n.oid = p.pronamespace
            where n.nspname = 'public' and p.proname in ('forum_new_thread', 'forum_reply') and has_function_privilege('anon', p.oid, 'execute'))
  union all
  select '0010', 'nobody writes forum tables directly (no insert/update/delete policies)',
    to_regclass('public.forum_threads') is not null and not exists (
      select 1 from pg_policies where schemaname = 'public' and tablename like 'forum\_%' and cmd in ('INSERT', 'UPDATE', 'DELETE', 'ALL'))
  union all
  select '0011', 'only signed-in players can call give_badge (it checks for a moderator)',
    exists (select 1 from pg_proc p join pg_namespace n on n.oid = p.pronamespace where n.nspname = 'public' and p.proname = 'give_badge')
    and not exists (select 1 from pg_proc p join pg_namespace n on n.oid = p.pronamespace
            where n.nspname = 'public' and p.proname in ('give_badge', 'take_badge', 'arrange_badges') and has_function_privilege('anon', p.oid, 'execute'))
  union all
  select '0011', 'nobody writes player_badges directly',
    to_regclass('public.player_badges') is not null and not exists (
      select 1 from pg_policies where schemaname = 'public' and tablename = 'player_badges' and cmd in ('INSERT', 'UPDATE', 'DELETE', 'ALL'))
)
select migration, what, case when ok then 'OK' else 'MISSING' end as status
from checks
order by ok, migration, what;
