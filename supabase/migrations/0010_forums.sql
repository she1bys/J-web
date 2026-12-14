-- Forums: boards of threads that anyone can read and signed-in players can post in. Run after
-- 0001 (it's safe to run again).
--
-- Boards are set here (one per game, plus general ones). A thread is a title and its posts; the
-- first post is the thread's opening. Everyone, signed in or not, can read the forums. Nobody
-- writes to the tables directly: posting, replying, editing, deleting, likes and reports go
-- through the functions below, which check who's asking, keep the counts right and stop floods.
--
-- Moderators are listed in forum_mods. Add one in the SQL editor:
--   insert into public.forum_mods (user_id) select id from public.profiles where lower(username) = 'yourname';
-- Moderators can post in read-only boards (announcements), pin, lock and move threads, delete
-- any post, and see and close reports.

-- ---------------------------------------------------------------------------
-- Boards
-- ---------------------------------------------------------------------------
create table if not exists public.forum_boards (
  id text primary key check (id ~ '^[a-z0-9-]{2,40}$'),
  title text not null check (char_length(title) between 2 and 40),
  blurb text not null default '' check (char_length(blurb) <= 140),
  -- an icon name from the launcher's set
  icon text not null default 'chat',
  -- the game this board is about (its id), or null
  game text,
  -- only moderators start threads here (announcements)
  mods_only boolean not null default false,
  position integer not null default 0
);

insert into public.forum_boards (id, title, blurb, icon, game, mods_only, position) values
  ('announcements', 'Announcements', 'News from tuckzed: new games, updates and events.', 'megaphone', null, true, 0),
  ('general', 'General', 'Anything about tuckzed and playing together.', 'chat', null, false, 1),
  ('help', 'Help', 'Stuck, or something not working? Ask here.', 'help', null, false, 2),
  ('pocket-stars', 'Pocket Stars', 'Shots, challenges, the Cup and the League.', 'game', 'pocket-stars', false, 3),
  ('chess', 'Midnight Chess', 'Openings, puzzles and online games.', 'game', 'chess', false, 4),
  ('kickoff', 'KICKOFF', 'Goals, saves and car tricks.', 'game', 'kickoff', false, 5),
  ('gracia', 'Gracia', 'Builds, worlds and survival tips.', 'game', 'gracia', false, 6),
  ('ideas', 'Ideas', 'What should tuckzed do next?', 'bulb', null, false, 7),
  ('off-topic', 'Off topic', 'Everything else. Be kind.', 'coffee', null, false, 8)
on conflict (id) do nothing;

alter table public.forum_boards enable row level security;
drop policy if exists "Boards are public" on public.forum_boards;
create policy "Boards are public" on public.forum_boards for select using (true);

-- ---------------------------------------------------------------------------
-- Moderators
-- ---------------------------------------------------------------------------
create table if not exists public.forum_mods (
  user_id uuid primary key references public.profiles (id) on delete cascade,
  added_at timestamptz not null default now()
);
alter table public.forum_mods enable row level security;
-- (who the moderators are is public: their posts carry a badge)
drop policy if exists "Moderators are public" on public.forum_mods;
create policy "Moderators are public" on public.forum_mods for select using (true);

create or replace function public.is_forum_mod(p_user uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select p_user is not null and exists (select 1 from public.forum_mods m where m.user_id = p_user);
$$;

-- ---------------------------------------------------------------------------
-- Threads and posts
-- ---------------------------------------------------------------------------
create table if not exists public.forum_threads (
  id bigint generated always as identity primary key,
  board text not null references public.forum_boards (id) on update cascade,
  author uuid references public.profiles (id) on delete set null,
  title text not null check (char_length(title) between 3 and 120),
  created_at timestamptz not null default now(),
  last_post_at timestamptz not null default now(),
  last_post_by uuid references public.profiles (id) on delete set null,
  -- replies, not counting the opening post
  reply_count integer not null default 0,
  view_count integer not null default 0,
  -- likes on the opening post (to sort by)
  like_count integer not null default 0,
  pinned boolean not null default false,
  locked boolean not null default false,
  -- the reply the thread's author (or a moderator) marked as the answer
  answer bigint,
  deleted_at timestamptz
);
create index if not exists forum_threads_board on public.forum_threads (board, pinned desc, last_post_at desc);
create index if not exists forum_threads_recent on public.forum_threads (last_post_at desc);
create index if not exists forum_threads_author on public.forum_threads (author);

create table if not exists public.forum_posts (
  id bigint generated always as identity primary key,
  thread bigint not null references public.forum_threads (id) on delete cascade,
  author uuid references public.profiles (id) on delete set null,
  body text not null check (char_length(body) <= 10000),
  created_at timestamptz not null default now(),
  edited_at timestamptz,
  deleted_at timestamptz,
  -- the post this one quotes or answers
  reply_to bigint references public.forum_posts (id) on delete set null,
  like_count integer not null default 0,
  -- the thread's opening post
  first boolean not null default false
);
create index if not exists forum_posts_thread on public.forum_posts (thread, id);
create index if not exists forum_posts_author on public.forum_posts (author, created_at desc);

alter table public.forum_threads enable row level security;
alter table public.forum_posts enable row level security;
drop policy if exists "Threads are public" on public.forum_threads;
create policy "Threads are public" on public.forum_threads for select using (deleted_at is null or public.is_forum_mod(auth.uid()));
drop policy if exists "Posts are public" on public.forum_posts;
create policy "Posts are public" on public.forum_posts for select using (
  exists (select 1 from public.forum_threads t where t.id = forum_posts.thread and (t.deleted_at is null or public.is_forum_mod(auth.uid())))
);

-- ---------------------------------------------------------------------------
-- Likes, reports, and each player's marks on a thread (following it, when they last read it)
-- ---------------------------------------------------------------------------
create table if not exists public.forum_likes (
  post bigint not null references public.forum_posts (id) on delete cascade,
  user_id uuid not null references public.profiles (id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (post, user_id)
);
create index if not exists forum_likes_user on public.forum_likes (user_id);
alter table public.forum_likes enable row level security;
drop policy if exists "Players see their own likes" on public.forum_likes;
create policy "Players see their own likes" on public.forum_likes for select using (auth.uid() = user_id);

create table if not exists public.forum_reports (
  id bigint generated always as identity primary key,
  post bigint not null references public.forum_posts (id) on delete cascade,
  reporter uuid not null references public.profiles (id) on delete cascade,
  reason text not null check (char_length(reason) between 1 and 300),
  created_at timestamptz not null default now(),
  closed_at timestamptz,
  closed_by uuid references public.profiles (id) on delete set null
);
create unique index if not exists forum_reports_once on public.forum_reports (post, reporter) where closed_at is null;
alter table public.forum_reports enable row level security;
drop policy if exists "Moderators see reports" on public.forum_reports;
create policy "Moderators see reports" on public.forum_reports for select using (public.is_forum_mod(auth.uid()));

create table if not exists public.forum_marks (
  user_id uuid not null references public.profiles (id) on delete cascade,
  thread bigint not null references public.forum_threads (id) on delete cascade,
  following boolean not null default false,
  read_at timestamptz,
  primary key (user_id, thread)
);
alter table public.forum_marks enable row level security;
drop policy if exists "Players see their own marks" on public.forum_marks;
create policy "Players see their own marks" on public.forum_marks for select using (auth.uid() = user_id);

-- ---------------------------------------------------------------------------
-- The boards with their counts and latest thread, for the forums' front page
-- ---------------------------------------------------------------------------
create or replace function public.forum_overview()
returns table (
  id text, title text, blurb text, icon text, game text, mods_only boolean, "position" integer,
  threads bigint, posts bigint, last_thread bigint, last_title text, last_at timestamptz, last_by uuid
) language sql stable security definer set search_path = '' as $$
  select b.id, b.title, b.blurb, b.icon, b.game, b.mods_only, b.position,
    (select count(*) from public.forum_threads t where t.board = b.id and t.deleted_at is null),
    (select coalesce(sum(t.reply_count + 1), 0)::bigint from public.forum_threads t where t.board = b.id and t.deleted_at is null),
    l.id, l.title, l.last_post_at, l.last_post_by
  from public.forum_boards b
  left join lateral (
    select t.id, t.title, t.last_post_at, t.last_post_by from public.forum_threads t
    where t.board = b.id and t.deleted_at is null order by t.last_post_at desc limit 1
  ) l on true
  order by b.position, b.title;
$$;

-- Threads whose title or posts have these words (at most 40, the busiest first).
create or replace function public.forum_search(p_query text, p_board text default null)
returns setof public.forum_threads language sql stable security definer set search_path = '' as $$
  select t.* from public.forum_threads t
  where t.deleted_at is null
    and (p_board is null or t.board = p_board)
    and char_length(btrim(p_query)) >= 2
    and (
      t.title ilike '%' || replace(replace(replace(btrim(p_query), '\', '\\'), '%', '\%'), '_', '\_') || '%'
      or exists (
        select 1 from public.forum_posts p
        where p.thread = t.id and p.deleted_at is null
          and p.body ilike '%' || replace(replace(replace(btrim(p_query), '\', '\\'), '%', '\%'), '_', '\_') || '%'
      )
    )
  order by t.last_post_at desc
  limit 40;
$$;

-- ---------------------------------------------------------------------------
-- Posting
-- ---------------------------------------------------------------------------

-- Start a thread: its title and opening post. Returns the thread's id.
create or replace function public.forum_new_thread(p_board text, p_title text, p_body text)
returns bigint language plpgsql security definer set search_path = '' as $$
declare
  me uuid := auth.uid();
  b public.forum_boards;
  t bigint;
  v_title text := btrim(regexp_replace(coalesce(p_title, ''), '\s+', ' ', 'g'));
  v_body text := btrim(coalesce(p_body, ''));
begin
  if me is null then raise exception 'Sign in to post'; end if;
  select * into b from public.forum_boards where id = p_board;
  if not found then raise exception 'There''s no board called %', p_board; end if;
  if b.mods_only and not public.is_forum_mod(me) then raise exception 'Only moderators can start threads here'; end if;
  if char_length(v_title) < 3 then raise exception 'Give your thread a title'; end if;
  if char_length(v_title) > 120 then raise exception 'That title is too long'; end if;
  if char_length(v_body) < 1 then raise exception 'Write something first'; end if;
  if char_length(v_body) > 10000 then raise exception 'That''s too long for one post'; end if;
  if (select count(*) from public.forum_threads where author = me and created_at > now() - interval '10 minutes') >= 3 then
    raise exception 'You''ve started a few threads just now. Try again in a little while';
  end if;
  insert into public.forum_threads (board, author, title, last_post_by) values (b.id, me, v_title, me) returning id into t;
  insert into public.forum_posts (thread, author, body, first) values (t, me, v_body, true);
  insert into public.forum_marks (user_id, thread, following, read_at) values (me, t, true, now())
    on conflict (user_id, thread) do update set following = true, read_at = now();
  return t;
end;
$$;

-- Reply to a thread (quoting or answering one of its posts). Returns the new post's id.
create or replace function public.forum_reply(p_thread bigint, p_body text, p_reply_to bigint default null)
returns bigint language plpgsql security definer set search_path = '' as $$
declare
  me uuid := auth.uid();
  t public.forum_threads;
  p bigint;
  v_body text := btrim(coalesce(p_body, ''));
begin
  if me is null then raise exception 'Sign in to reply'; end if;
  select * into t from public.forum_threads where id = p_thread and deleted_at is null;
  if not found then raise exception 'That thread is gone'; end if;
  if t.locked and not public.is_forum_mod(me) then raise exception 'This thread is locked'; end if;
  if char_length(v_body) < 1 then raise exception 'Write something first'; end if;
  if char_length(v_body) > 10000 then raise exception 'That''s too long for one post'; end if;
  if p_reply_to is not null and not exists (select 1 from public.forum_posts where id = p_reply_to and thread = p_thread) then
    raise exception 'That post isn''t in this thread';
  end if;
  if (select count(*) from public.forum_posts where author = me and created_at > now() - interval '2 minutes') >= 8 then
    raise exception 'Slow down a little: you''ve posted a lot just now';
  end if;
  insert into public.forum_posts (thread, author, body, reply_to) values (p_thread, me, v_body, p_reply_to) returning id into p;
  update public.forum_threads set reply_count = reply_count + 1, last_post_at = now(), last_post_by = me where id = p_thread;
  insert into public.forum_marks (user_id, thread, following, read_at) values (me, p_thread, true, now())
    on conflict (user_id, thread) do update set following = true, read_at = now();
  return p;
end;
$$;

-- Change what a post says (its author, or a moderator). The opening post can change the title too.
create or replace function public.forum_edit_post(p_post bigint, p_body text, p_title text default null)
returns void language plpgsql security definer set search_path = '' as $$
declare
  me uuid := auth.uid();
  p public.forum_posts;
  v_body text := btrim(coalesce(p_body, ''));
  v_title text := btrim(regexp_replace(coalesce(p_title, ''), '\s+', ' ', 'g'));
begin
  select * into p from public.forum_posts where id = p_post and deleted_at is null;
  if not found then raise exception 'That post is gone'; end if;
  if me is null or (p.author is distinct from me and not public.is_forum_mod(me)) then raise exception 'You can only change your own posts'; end if;
  if char_length(v_body) < 1 then raise exception 'Write something first'; end if;
  if char_length(v_body) > 10000 then raise exception 'That''s too long for one post'; end if;
  update public.forum_posts set body = v_body, edited_at = now() where id = p_post;
  if p.first and p_title is not null then
    if char_length(v_title) < 3 or char_length(v_title) > 120 then raise exception 'A title is 3 to 120 letters'; end if;
    update public.forum_threads set title = v_title where id = p.thread;
  end if;
end;
$$;

-- Delete a post (its author, or a moderator). Deleting the opening post deletes the thread.
create or replace function public.forum_delete_post(p_post bigint)
returns void language plpgsql security definer set search_path = '' as $$
declare
  me uuid := auth.uid();
  p public.forum_posts;
begin
  select * into p from public.forum_posts where id = p_post and deleted_at is null;
  if not found then return; end if;
  if me is null or (p.author is distinct from me and not public.is_forum_mod(me)) then raise exception 'You can only delete your own posts'; end if;
  if p.first then
    update public.forum_threads set deleted_at = now() where id = p.thread;
  else
    update public.forum_posts set deleted_at = now(), body = '' where id = p_post;
    update public.forum_threads set reply_count = greatest(reply_count - 1, 0),
      answer = case when answer = p_post then null else answer end
      where id = p.thread;
  end if;
  update public.forum_reports set closed_at = now(), closed_by = me where post = p_post and closed_at is null;
end;
$$;

-- Like a post (p_on) or take the like back. Not your own posts.
create or replace function public.forum_like(p_post bigint, p_on boolean)
returns integer language plpgsql security definer set search_path = '' as $$
declare
  me uuid := auth.uid();
  p public.forum_posts;
  n integer;
begin
  if me is null then raise exception 'Sign in to like posts'; end if;
  select * into p from public.forum_posts where id = p_post and deleted_at is null;
  if not found then raise exception 'That post is gone'; end if;
  if p.author = me then raise exception 'You can''t like your own post'; end if;
  if p_on then
    insert into public.forum_likes (post, user_id) values (p_post, me) on conflict do nothing;
  else
    delete from public.forum_likes where post = p_post and user_id = me;
  end if;
  select count(*) into n from public.forum_likes where post = p_post;
  update public.forum_posts set like_count = n where id = p_post;
  if p.first then update public.forum_threads set like_count = n where id = p.thread; end if;
  return n;
end;
$$;

-- Count a visit to a thread (once per visit; the launcher asks once each time it opens one).
-- Signed in, it also marks the thread as read up to now.
create or replace function public.forum_view(p_thread bigint)
returns void language plpgsql security definer set search_path = '' as $$
declare me uuid := auth.uid();
begin
  update public.forum_threads set view_count = view_count + 1 where id = p_thread and deleted_at is null;
  if me is not null and found then
    insert into public.forum_marks (user_id, thread, read_at) values (me, p_thread, now())
      on conflict (user_id, thread) do update set read_at = now();
  end if;
end;
$$;

-- Follow a thread (it shows on your front page, bold when there's something new) or stop.
create or replace function public.forum_follow(p_thread bigint, p_on boolean)
returns void language plpgsql security definer set search_path = '' as $$
declare me uuid := auth.uid();
begin
  if me is null then raise exception 'Sign in to follow threads'; end if;
  insert into public.forum_marks (user_id, thread, following, read_at) values (me, p_thread, p_on, now())
    on conflict (user_id, thread) do update set following = p_on;
end;
$$;

-- Mark a reply as the answer to the thread (its author or a moderator); null takes it away.
create or replace function public.forum_answer(p_thread bigint, p_post bigint)
returns void language plpgsql security definer set search_path = '' as $$
declare
  me uuid := auth.uid();
  t public.forum_threads;
begin
  select * into t from public.forum_threads where id = p_thread and deleted_at is null;
  if not found then raise exception 'That thread is gone'; end if;
  if me is null or (t.author is distinct from me and not public.is_forum_mod(me)) then raise exception 'Only whoever started the thread can choose its answer'; end if;
  if p_post is not null and not exists (select 1 from public.forum_posts where id = p_post and thread = p_thread and not first and deleted_at is null) then
    raise exception 'That reply isn''t in this thread';
  end if;
  update public.forum_threads set answer = p_post where id = p_thread;
end;
$$;

-- Tell the moderators about a post.
create or replace function public.forum_report(p_post bigint, p_reason text)
returns void language plpgsql security definer set search_path = '' as $$
declare
  me uuid := auth.uid();
  v_reason text := btrim(coalesce(p_reason, ''));
begin
  if me is null then raise exception 'Sign in to report posts'; end if;
  if char_length(v_reason) < 1 then raise exception 'Say what''s wrong with it'; end if;
  if not exists (select 1 from public.forum_posts where id = p_post and deleted_at is null) then raise exception 'That post is gone'; end if;
  if (select count(*) from public.forum_reports where reporter = me and created_at > now() - interval '1 hour') >= 10 then
    raise exception 'You''ve sent a lot of reports. The moderators will look at them';
  end if;
  insert into public.forum_reports (post, reporter, reason) values (p_post, me, left(v_reason, 300))
    on conflict do nothing;
end;
$$;

-- Moderators: pin, lock or move a thread (null leaves that as it is).
create or replace function public.forum_moderate(p_thread bigint, p_pinned boolean default null, p_locked boolean default null, p_board text default null)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if not public.is_forum_mod(auth.uid()) then raise exception 'Only moderators can do that'; end if;
  if p_board is not null and not exists (select 1 from public.forum_boards where id = p_board) then raise exception 'There''s no board called %', p_board; end if;
  update public.forum_threads set
    pinned = coalesce(p_pinned, pinned),
    locked = coalesce(p_locked, locked),
    board = coalesce(p_board, board)
  where id = p_thread;
end;
$$;

-- Moderators: close a report (after dealing with it, or when the post is fine).
create or replace function public.forum_close_report(p_report bigint)
returns void language plpgsql security definer set search_path = '' as $$
declare me uuid := auth.uid();
begin
  if not public.is_forum_mod(me) then raise exception 'Only moderators can do that'; end if;
  update public.forum_reports set closed_at = now(), closed_by = me where id = p_report and closed_at is null;
end;
$$;

-- ---------------------------------------------------------------------------
-- Who may do what
-- ---------------------------------------------------------------------------
grant select on public.forum_boards, public.forum_mods, public.forum_threads, public.forum_posts to anon, authenticated;
grant select on public.forum_likes, public.forum_reports, public.forum_marks to authenticated;

revoke all on function public.forum_overview() from public;
grant execute on function public.forum_overview() to anon, authenticated;
revoke all on function public.forum_search(text, text) from public;
grant execute on function public.forum_search(text, text) to anon, authenticated;
revoke all on function public.forum_view(bigint) from public;
grant execute on function public.forum_view(bigint) to anon, authenticated;
revoke all on function public.is_forum_mod(uuid) from public;
grant execute on function public.is_forum_mod(uuid) to anon, authenticated;

revoke all on function public.forum_new_thread(text, text, text) from public, anon;
grant execute on function public.forum_new_thread(text, text, text) to authenticated;
revoke all on function public.forum_reply(bigint, text, bigint) from public, anon;
grant execute on function public.forum_reply(bigint, text, bigint) to authenticated;
revoke all on function public.forum_edit_post(bigint, text, text) from public, anon;
grant execute on function public.forum_edit_post(bigint, text, text) to authenticated;
revoke all on function public.forum_delete_post(bigint) from public, anon;
grant execute on function public.forum_delete_post(bigint) to authenticated;
revoke all on function public.forum_like(bigint, boolean) from public, anon;
grant execute on function public.forum_like(bigint, boolean) to authenticated;
revoke all on function public.forum_follow(bigint, boolean) from public, anon;
grant execute on function public.forum_follow(bigint, boolean) to authenticated;
revoke all on function public.forum_answer(bigint, bigint) from public, anon;
grant execute on function public.forum_answer(bigint, bigint) to authenticated;
revoke all on function public.forum_report(bigint, text) from public, anon;
grant execute on function public.forum_report(bigint, text) to authenticated;
revoke all on function public.forum_moderate(bigint, boolean, boolean, text) from public, anon;
grant execute on function public.forum_moderate(bigint, boolean, boolean, text) to authenticated;
revoke all on function public.forum_close_report(bigint) from public, anon;
grant execute on function public.forum_close_report(bigint) to authenticated;
