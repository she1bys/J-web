-- Live updates for everything players see of each other. Run after 0002_social.sql (it's safe to
-- run again).
--
-- 0002 sends new messages and friend requests as they happen. This adds:
--   - profiles: a new avatar or display name reaches friends (and your other devices) at once;
--   - presence: friends see you come online, start a game and leave, as it happens, instead of
--     at the next look every minute;
--   - presence.online and sign_off(): closing the site says you've gone, so you're shown offline
--     straight away rather than a couple of minutes later.
-- Supabase Realtime still applies each table's rules: a player only hears about rows they may read.

alter table public.presence add column if not exists online boolean not null default true;

-- "I'm here" (and what I'm playing, or null in the launcher), sent every minute or so.
create or replace function public.heartbeat(p_playing text default null)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if auth.uid() is null then return; end if;
  insert into public.presence (user_id, last_seen, playing, online) values (auth.uid(), now(), left(p_playing, 40), true)
  on conflict (user_id) do update set last_seen = now(), playing = left(excluded.playing, 40), online = true;
end;
$$;

-- "I've gone" (the last page of the site was closed).
create or replace function public.sign_off()
returns void language plpgsql security definer set search_path = '' as $$
begin
  if auth.uid() is null then return; end if;
  update public.presence set online = false, last_seen = now(), playing = null where user_id = auth.uid();
end;
$$;

revoke all on function public.heartbeat(text) from public, anon;
revoke all on function public.sign_off() from public, anon;
grant execute on function public.heartbeat(text) to authenticated;
grant execute on function public.sign_off() to authenticated;

do $$
declare t text;
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    foreach t in array array['friendships', 'messages', 'profiles', 'presence'] loop
      if not exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = t) then
        execute format('alter publication supabase_realtime add table public.%I', t);
      end if;
    end loop;
  end if;
end;
$$;
