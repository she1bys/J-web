-- Group chats, "is typing…", and group pictures. Run after 0014 (it's safe to run again).
--
-- 1. Groups: a chat for up to 20 people. Whoever makes one is its owner; the owner and the admins
--    they choose can add friends, remove people, make others admins, and change the group's name
--    and picture. Being added is an invite: you join when you accept it (or decline it). Anyone can
--    leave; when the owner leaves, the oldest admin (or else the longest member) takes over, and a
--    group with nobody left in it goes.
-- 2. Group messages: like messages between friends (reply, edit, delete for everyone, reactions),
--    plus a line in the chat when something happens ("Ruby added Leo", "Ruby renamed the group").
--    You see what was said from when you joined. Every change goes through the functions below.
-- 3. "Is typing…": a private Realtime channel per player ("inbox:<id>") that their friends may
--    send to, and one per group ("group:<id>") for its members. Nothing typed is stored.
-- 4. Group pictures: a picture from the avatar library, or one uploaded by an admin to the
--    group-pics bucket (public to read, under a folder named after the group).

-- ——— 1. groups and who's in them ———
create table if not exists public.chat_groups (
  id uuid primary key default gen_random_uuid(),
  name text not null check (char_length(btrim(name)) between 1 and 40),
  pic integer not null default 1 check (pic between 1 and 9999),
  image_url text check (image_url is null or char_length(image_url) <= 400),
  created_by uuid references public.profiles (id) on delete set null,
  created_at timestamptz not null default now(),
  -- when something was last said (the list of chats is newest first)
  last_at timestamptz not null default now()
);

create table if not exists public.chat_group_members (
  group_id uuid not null references public.chat_groups (id) on delete cascade,
  user_id uuid not null references public.profiles (id) on delete cascade,
  role text not null default 'member' check (role in ('owner', 'admin', 'member')),
  invited_by uuid references public.profiles (id) on delete set null,
  invited_at timestamptz not null default now(),
  -- null: invited, not joined yet
  joined_at timestamptz,
  -- when they last read the chat ("Seen by")
  read_at timestamptz,
  primary key (group_id, user_id)
);
create index if not exists chat_group_members_user on public.chat_group_members (user_id);

create table if not exists public.group_messages (
  id bigint generated always as identity primary key,
  group_id uuid not null references public.chat_groups (id) on delete cascade,
  sender uuid references public.profiles (id) on delete set null,
  -- 'event': something that happened, e.g. 'renamed:<name>', 'admin:<player id>' (sender: who did it)
  kind text not null default 'text' check (kind in ('text', 'event')),
  body text not null,
  created_at timestamptz not null default now(),
  edited_at timestamptz,
  deleted_at timestamptz,
  reply_to bigint references public.group_messages (id) on delete set null,
  reactions jsonb not null default '{}'::jsonb,
  constraint group_messages_body_ok check (deleted_at is not null or char_length(btrim(body)) between 1 and 1000)
);
create index if not exists group_messages_group on public.group_messages (group_id, created_at desc);
create index if not exists group_messages_sender on public.group_messages (sender, created_at desc);

-- Your role in a group you've joined (null: not in it).
create or replace function public.group_role(p_group uuid)
returns text language sql stable security definer set search_path = '' as $$
  select m.role from public.chat_group_members m
  where m.group_id = p_group and m.user_id = auth.uid() and m.joined_at is not null;
$$;

-- When you joined a group (null: not in it). You read its messages from then on.
create or replace function public.group_joined_at(p_group uuid)
returns timestamptz language sql stable security definer set search_path = '' as $$
  select m.joined_at from public.chat_group_members m where m.group_id = p_group and m.user_id = auth.uid();
$$;

-- In a group, or invited to it: you may see its name, picture and members.
create or replace function public.group_visible(p_group uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.chat_group_members m where m.group_id = p_group and m.user_id = auth.uid());
$$;

alter table public.chat_groups enable row level security;
alter table public.chat_group_members enable row level security;
alter table public.group_messages enable row level security;

drop policy if exists "Members see their groups" on public.chat_groups;
create policy "Members see their groups" on public.chat_groups
  for select using (public.group_visible(id));

drop policy if exists "Members see who's in their groups" on public.chat_group_members;
create policy "Members see who's in their groups" on public.chat_group_members
  for select using (public.group_visible(group_id));

drop policy if exists "Members read their groups' messages" on public.group_messages;
create policy "Members read their groups' messages" on public.group_messages
  for select using (created_at >= public.group_joined_at(group_id));

-- Tell a player's pages something changed for them (an invite, being removed), over Realtime.
-- Quietly does nothing where Realtime can't send from the database.
create or replace function public.chat_notify(p_user uuid, p_event text, p_payload jsonb)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if to_regprocedure('realtime.send(jsonb, text, text, boolean)') is not null then
    execute 'select realtime.send($1, $2, $3, true)' using p_payload, p_event, 'inbox:' || p_user::text;
  end if;
exception when others then
  null;
end;
$$;

-- A line in the chat about something that happened (not for calling from the site).
create or replace function public.group_event(p_group uuid, p_actor uuid, p_body text)
returns void language plpgsql security definer set search_path = '' as $$
begin
  insert into public.group_messages (group_id, sender, kind, body) values (p_group, p_actor, 'event', left(p_body, 200));
  update public.chat_groups set last_at = now() where id = p_group;
end;
$$;

-- Make a group, inviting friends to it. Returns its id.
create or replace function public.create_group(p_name text, p_members uuid[], p_pic integer default 1)
returns uuid language plpgsql security definer set search_path = '' as $$
declare
  me uuid := auth.uid();
  n text := btrim(coalesce(p_name, ''));
  g uuid;
  m uuid;
begin
  if me is null then raise exception 'Sign in first'; end if;
  if char_length(n) < 1 then raise exception 'Give the group a name'; end if;
  if char_length(n) > 40 then raise exception 'Keep the name under 40 characters'; end if;
  if coalesce(array_length(p_members, 1), 0) > 19 then raise exception 'A group can have up to 20 people'; end if;
  if (select count(*) from public.chat_groups where created_by = me and created_at > now() - interval '1 day') >= 10 then
    raise exception 'You''ve made lots of groups today. Try again tomorrow';
  end if;
  insert into public.chat_groups (name, pic, created_by)
  values (n, case when p_pic between 1 and 9999 then p_pic else 1 end, me)
  returning id into g;
  insert into public.chat_group_members (group_id, user_id, role, joined_at, read_at) values (g, me, 'owner', now(), now());
  perform public.group_event(g, me, 'created:' || n);
  foreach m in array coalesce(p_members, '{}'::uuid[]) loop
    if m is not null and m <> me and public.are_friends(me, m) then
      insert into public.chat_group_members (group_id, user_id, invited_by) values (g, m, me) on conflict do nothing;
      if found then
        perform public.group_event(g, me, 'invited:' || m::text);
        perform public.chat_notify(m, 'groups', jsonb_build_object('group', g, 'what', 'invited'));
      end if;
    end if;
  end loop;
  return g;
end;
$$;

-- Invite more friends to a group (admins). Returns how many were invited.
create or replace function public.invite_to_group(p_group uuid, p_members uuid[])
returns integer language plpgsql security definer set search_path = '' as $$
declare
  me uuid := auth.uid();
  m uuid;
  k integer := 0;
begin
  if coalesce(public.group_role(p_group), '') not in ('owner', 'admin') then raise exception 'Only the group''s admins can add people'; end if;
  foreach m in array coalesce(p_members, '{}'::uuid[]) loop
    if m is null or m = me or not public.are_friends(me, m) then continue; end if;
    if (select count(*) from public.chat_group_members where group_id = p_group) >= 20 then
      raise exception 'A group can have up to 20 people';
    end if;
    insert into public.chat_group_members (group_id, user_id, invited_by) values (p_group, m, me) on conflict do nothing;
    if found then
      k := k + 1;
      perform public.group_event(p_group, me, 'invited:' || m::text);
      perform public.chat_notify(m, 'groups', jsonb_build_object('group', p_group, 'what', 'invited'));
    end if;
  end loop;
  return k;
end;
$$;

-- Accept (or decline) an invite to a group.
create or replace function public.answer_group_invite(p_group uuid, p_accept boolean)
returns void language plpgsql security definer set search_path = '' as $$
declare me uuid := auth.uid();
begin
  if me is null then raise exception 'Sign in first'; end if;
  if not p_accept then
    delete from public.chat_group_members where group_id = p_group and user_id = me and joined_at is null;
    return;
  end if;
  if (select count(*) from public.chat_group_members where group_id = p_group and joined_at is not null) >= 20 then
    raise exception 'That group is full';
  end if;
  update public.chat_group_members set joined_at = now(), read_at = now()
  where group_id = p_group and user_id = me and joined_at is null;
  if not found then raise exception 'That invite isn''t there any more'; end if;
  perform public.group_event(p_group, me, 'joined');
end;
$$;

-- Leave a group (or decline its invite). The owner's place goes to the oldest admin, or else the
-- longest member; a group with nobody left in it goes.
create or replace function public.leave_group(p_group uuid)
returns void language plpgsql security definer set search_path = '' as $$
declare
  me uuid := auth.uid();
  was text;
  joined timestamptz;
  heir uuid;
begin
  if me is null then raise exception 'Sign in first'; end if;
  delete from public.chat_group_members where group_id = p_group and user_id = me returning role, joined_at into was, joined;
  if not found or joined is null then return; end if;
  if not exists (select 1 from public.chat_group_members where group_id = p_group and joined_at is not null) then
    delete from public.chat_groups where id = p_group;
    return;
  end if;
  perform public.group_event(p_group, me, 'left');
  if was = 'owner' then
    select m.user_id into heir from public.chat_group_members m
    where m.group_id = p_group and m.joined_at is not null
    order by (m.role = 'admin') desc, m.joined_at asc limit 1;
    update public.chat_group_members set role = 'owner' where group_id = p_group and user_id = heir;
    perform public.group_event(p_group, heir, 'owner:' || heir::text);
  end if;
end;
$$;

-- Take someone out of a group, or take back their invite (admins; never the owner).
create or replace function public.remove_from_group(p_group uuid, p_user uuid)
returns void language plpgsql security definer set search_path = '' as $$
declare
  me uuid := auth.uid();
  r text;
  joined timestamptz;
begin
  if coalesce(public.group_role(p_group), '') not in ('owner', 'admin') then raise exception 'Only the group''s admins can remove people'; end if;
  if p_user = me then raise exception 'To go, leave the group'; end if;
  select role, joined_at into r, joined from public.chat_group_members where group_id = p_group and user_id = p_user;
  if not found then return; end if;
  if r = 'owner' then raise exception 'The group''s owner can''t be removed'; end if;
  delete from public.chat_group_members where group_id = p_group and user_id = p_user;
  if joined is not null then perform public.group_event(p_group, me, 'removed:' || p_user::text); end if;
  perform public.chat_notify(p_user, 'groups', jsonb_build_object('group', p_group, 'what', 'removed'));
end;
$$;

-- Make someone an admin, or not (admins; the owner always stays one).
create or replace function public.set_group_admin(p_group uuid, p_user uuid, p_admin boolean)
returns void language plpgsql security definer set search_path = '' as $$
declare
  me uuid := auth.uid();
  r text;
  joined timestamptz;
begin
  if coalesce(public.group_role(p_group), '') not in ('owner', 'admin') then raise exception 'Only the group''s admins can choose admins'; end if;
  select role, joined_at into r, joined from public.chat_group_members where group_id = p_group and user_id = p_user;
  if not found or joined is null then raise exception 'They aren''t in the group'; end if;
  if r = 'owner' then raise exception 'The group''s owner is always an admin'; end if;
  update public.chat_group_members set role = case when p_admin then 'admin' else 'member' end
  where group_id = p_group and user_id = p_user and role <> case when p_admin then 'admin' else 'member' end;
  if found then perform public.group_event(p_group, me, case when p_admin then 'admin:' else 'unadmin:' end || p_user::text); end if;
end;
$$;

-- Rename a group (admins).
create or replace function public.rename_group(p_group uuid, p_name text)
returns void language plpgsql security definer set search_path = '' as $$
declare n text := btrim(coalesce(p_name, ''));
begin
  if coalesce(public.group_role(p_group), '') not in ('owner', 'admin') then raise exception 'Only the group''s admins can rename it'; end if;
  if char_length(n) < 1 then raise exception 'Give the group a name'; end if;
  if char_length(n) > 40 then raise exception 'Keep the name under 40 characters'; end if;
  update public.chat_groups set name = n where id = p_group and name <> n;
  if found then perform public.group_event(p_group, auth.uid(), 'renamed:' || n); end if;
end;
$$;

-- Change a group's picture (admins): one from the avatar library, or one uploaded to the group's
-- folder in the group-pics bucket (p_image, its public address).
create or replace function public.set_group_pic(p_group uuid, p_pic integer, p_image text default null)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if coalesce(public.group_role(p_group), '') not in ('owner', 'admin') then raise exception 'Only the group''s admins can change its picture'; end if;
  if p_image is not null and p_image !~ ('^https?://[A-Za-z0-9.:-]+/storage/v1/object/public/group-pics/' || p_group::text || '/[A-Za-z0-9._-]{1,80}$') then
    raise exception 'That picture can''t be used';
  end if;
  update public.chat_groups
  set pic = case when p_pic between 1 and 9999 then p_pic else pic end, image_url = p_image
  where id = p_group;
  perform public.group_event(p_group, auth.uid(), 'pic');
end;
$$;

-- ——— 2. group messages ———
create or replace function public.send_group_message(p_group uuid, p_body text, p_reply_to bigint default null)
returns public.group_messages language plpgsql security definer set search_path = '' as $$
declare
  me uuid := auth.uid();
  t text := btrim(coalesce(p_body, ''));
  r public.group_messages;
  answer bigint := p_reply_to;
begin
  if me is null then raise exception 'Sign in first'; end if;
  if public.group_role(p_group) is null then raise exception 'You aren''t in this group any more'; end if;
  if char_length(t) < 1 then raise exception 'Write something first'; end if;
  if char_length(t) > 1000 then raise exception 'Keep it under 1000 characters'; end if;
  if (select count(*) from public.group_messages where sender = me and kind = 'text' and created_at > now() - interval '1 minute') >= 20 then
    raise exception 'Slow down a little: too many messages in a minute';
  end if;
  if answer is not null and not exists (select 1 from public.group_messages where id = answer and group_id = p_group and kind = 'text') then
    answer := null;
  end if;
  insert into public.group_messages (group_id, sender, body, reply_to) values (p_group, me, t, answer) returning * into r;
  update public.chat_groups set last_at = r.created_at where id = p_group;
  -- (writing counts as reading everything before it)
  update public.chat_group_members set read_at = r.created_at where group_id = p_group and user_id = me;
  return r;
end;
$$;

create or replace function public.edit_group_message(p_id bigint, p_body text)
returns void language plpgsql security definer set search_path = '' as $$
declare t text := btrim(coalesce(p_body, ''));
begin
  if char_length(t) < 1 then raise exception 'Write something first'; end if;
  if char_length(t) > 1000 then raise exception 'Keep it under 1000 characters'; end if;
  update public.group_messages set body = t, edited_at = now()
  where id = p_id and sender = auth.uid() and kind = 'text' and deleted_at is null and body is distinct from t
    and public.group_role(group_id) is not null;
  if not found and not exists (select 1 from public.group_messages where id = p_id and sender = auth.uid() and kind = 'text' and deleted_at is null) then
    raise exception 'You can only edit your own messages';
  end if;
end;
$$;

create or replace function public.delete_group_message(p_id bigint)
returns void language plpgsql security definer set search_path = '' as $$
begin
  update public.group_messages set deleted_at = now(), body = '', reactions = '{}'::jsonb, edited_at = null
  where id = p_id and sender = auth.uid() and kind = 'text' and deleted_at is null;
  if not found and not exists (select 1 from public.group_messages where id = p_id and sender = auth.uid()) then
    raise exception 'You can only delete your own messages';
  end if;
end;
$$;

create or replace function public.react_group_message(p_id bigint, p_emoji text)
returns void language plpgsql security definer set search_path = '' as $$
declare e text := btrim(coalesce(p_emoji, ''));
begin
  if auth.uid() is null then raise exception 'Sign in first'; end if;
  if char_length(e) > 16 then raise exception 'That reaction is too long'; end if;
  update public.group_messages
  set reactions = case when e = '' then reactions - auth.uid()::text else reactions || jsonb_build_object(auth.uid()::text, e) end
  where id = p_id and kind = 'text' and deleted_at is null and public.group_role(group_id) is not null;
  if not found then raise exception 'That message isn''t there any more'; end if;
end;
$$;

-- You've read a group's chat up to now.
create or replace function public.group_mark_read(p_group uuid)
returns void language sql security definer set search_path = '' as $$
  update public.chat_group_members set read_at = now()
  where group_id = p_group and user_id = auth.uid() and joined_at is not null;
$$;

-- Your groups and invites, newest chat first: with your role, how many are in each, how many
-- messages you haven't read, and the latest thing said.
create or replace function public.my_groups()
returns table (
  id uuid, name text, pic integer, image_url text, role text, joined boolean, invited_by uuid,
  created_at timestamptz, last_at timestamptz, members integer, unread integer,
  last_body text, last_kind text, last_sender uuid, last_deleted boolean, last_created timestamptz
)
language sql stable security definer set search_path = '' as $$
  select g.id, g.name, g.pic, g.image_url, m.role, m.joined_at is not null, m.invited_by,
    g.created_at, g.last_at,
    (select count(*) from public.chat_group_members x where x.group_id = g.id and x.joined_at is not null)::integer,
    case when m.joined_at is null then 0 else (
      select count(*) from public.group_messages gm
      where gm.group_id = g.id and gm.kind = 'text' and gm.deleted_at is null and gm.sender is distinct from auth.uid()
        and gm.created_at > coalesce(m.read_at, m.joined_at)
    )::integer end,
    l.body, l.kind, l.sender, l.deleted_at is not null, l.created_at
  from public.chat_group_members m
  join public.chat_groups g on g.id = m.group_id
  left join lateral (
    select gm.body, gm.kind, gm.sender, gm.deleted_at, gm.created_at from public.group_messages gm
    where gm.group_id = g.id and m.joined_at is not null and gm.created_at >= m.joined_at
    order by gm.created_at desc, gm.id desc limit 1
  ) l on true
  where m.user_id = auth.uid()
  order by g.last_at desc;
$$;

-- Who's in a group (and who's invited), for its members and invitees.
create or replace function public.group_members(p_group uuid)
returns table (
  user_id uuid, username text, display_name text, avatar jsonb, role text,
  invited_by uuid, joined_at timestamptz, read_at timestamptz
)
language sql stable security definer set search_path = '' as $$
  select m.user_id, p.username, p.display_name, p.avatar, m.role, m.invited_by, m.joined_at, m.read_at
  from public.chat_group_members m join public.profiles p on p.id = m.user_id
  where m.group_id = p_group and public.group_visible(p_group)
  order by m.joined_at is null, case m.role when 'owner' then 0 when 'admin' then 1 else 2 end, m.joined_at, p.display_name;
$$;

-- ——— what the website's key may touch ———
grant select on public.chat_groups to authenticated;
grant select on public.chat_group_members to authenticated;
grant select on public.group_messages to authenticated;

do $$
declare f text;
begin
  foreach f in array array[
    'public.group_role(uuid)', 'public.group_joined_at(uuid)', 'public.group_visible(uuid)',
    'public.create_group(text, uuid[], integer)', 'public.invite_to_group(uuid, uuid[])',
    'public.answer_group_invite(uuid, boolean)', 'public.leave_group(uuid)', 'public.remove_from_group(uuid, uuid)',
    'public.set_group_admin(uuid, uuid, boolean)', 'public.rename_group(uuid, text)', 'public.set_group_pic(uuid, integer, text)',
    'public.send_group_message(uuid, text, bigint)', 'public.edit_group_message(bigint, text)',
    'public.delete_group_message(bigint)', 'public.react_group_message(bigint, text)',
    'public.group_mark_read(uuid)', 'public.my_groups()', 'public.group_members(uuid)'
  ] loop
    execute format('revoke all on function %s from public, anon', f);
    execute format('grant execute on function %s to authenticated', f);
  end loop;
  -- (only for the functions above)
  revoke all on function public.group_event(uuid, uuid, text) from public, anon, authenticated;
  revoke all on function public.chat_notify(uuid, text, jsonb) from public, anon, authenticated;
end;
$$;

-- Live: new messages, joins and changes reach every member as they happen.
do $$
declare t text;
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    foreach t in array array['chat_groups', 'chat_group_members', 'group_messages'] loop
      if not exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = t) then
        execute format('alter publication supabase_realtime add table public.%I', t);
      end if;
    end loop;
  end if;
end;
$$;

-- ——— 3. "is typing…" ———
-- Whether you may use a private chat channel: your own inbox (to hear), a friend's inbox (to send),
-- or a group you're in (both).
create or replace function public.chat_topic_ok(p_topic text, p_send boolean)
returns boolean language plpgsql stable security definer set search_path = '' as $$
declare
  me uuid := auth.uid();
  rest text;
begin
  if me is null or p_topic is null then return false; end if;
  if p_topic like 'inbox:%' then
    rest := substr(p_topic, 7);
    if rest = me::text then return true; end if;
    return p_send and rest ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' and public.are_friends(me, rest::uuid);
  elsif p_topic like 'group:%' then
    rest := substr(p_topic, 7);
    return rest ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' and public.group_role(rest::uuid) is not null;
  end if;
  return false;
end;
$$;
revoke all on function public.chat_topic_ok(text, boolean) from public, anon;
grant execute on function public.chat_topic_ok(text, boolean) to authenticated;

do $$
begin
  if to_regclass('realtime.messages') is not null then
    execute 'drop policy if exists "Players hear their chat channels" on realtime.messages';
    execute $p$
      create policy "Players hear their chat channels" on realtime.messages
        for select to authenticated
        using (realtime.messages.extension = 'broadcast' and (select public.chat_topic_ok((select realtime.topic()), false)))
    $p$;
    execute 'drop policy if exists "Players send to their chat channels" on realtime.messages';
    execute $p$
      create policy "Players send to their chat channels" on realtime.messages
        for insert to authenticated
        with check (realtime.messages.extension = 'broadcast' and (select public.chat_topic_ok((select realtime.topic()), true)))
    $p$;
  end if;
end;
$$;

-- ——— 4. uploaded group pictures ———
-- Whether you may put a file at this place in the group-pics bucket: "<group id>/<file>", for a
-- group you're an admin of.
create or replace function public.can_edit_group_pic(p_name text)
returns boolean language plpgsql stable security definer set search_path = '' as $$
declare g text := split_part(coalesce(p_name, ''), '/', 1);
begin
  if g !~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' then return false; end if;
  return coalesce(public.group_role(g::uuid) in ('owner', 'admin'), false);
end;
$$;
revoke all on function public.can_edit_group_pic(text) from public, anon;
grant execute on function public.can_edit_group_pic(text) to authenticated;

do $$
begin
  if to_regclass('storage.buckets') is null then return; end if;
  insert into storage.buckets (id, name, public) values ('group-pics', 'group-pics', true)
  on conflict (id) do update set public = true;
  begin
    update storage.buckets set file_size_limit = 524288, allowed_mime_types = array['image/webp', 'image/jpeg', 'image/png']
    where id = 'group-pics';
  exception when undefined_column then
    null;
  end;
  execute 'drop policy if exists "Anyone sees group pictures" on storage.objects';
  execute $p$
    create policy "Anyone sees group pictures" on storage.objects
      for select using (bucket_id = 'group-pics')
  $p$;
  execute 'drop policy if exists "Group admins upload pictures" on storage.objects';
  execute $p$
    create policy "Group admins upload pictures" on storage.objects
      for insert to authenticated with check (bucket_id = 'group-pics' and public.can_edit_group_pic(name))
  $p$;
  execute 'drop policy if exists "Group admins replace pictures" on storage.objects';
  execute $p$
    create policy "Group admins replace pictures" on storage.objects
      for update to authenticated
      using (bucket_id = 'group-pics' and public.can_edit_group_pic(name))
      with check (bucket_id = 'group-pics' and public.can_edit_group_pic(name))
  $p$;
  execute 'drop policy if exists "Group admins remove pictures" on storage.objects';
  execute $p$
    create policy "Group admins remove pictures" on storage.objects
      for delete to authenticated using (bucket_id = 'group-pics' and public.can_edit_group_pic(name))
  $p$;
end;
$$;
