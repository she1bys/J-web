-- Chat options: edit and delete your own messages, reply to a message, and react to one with an
-- emoji. Run after 0002_social.sql and 0003_realtime.sql (it's safe to run again).
--
--   - edited_at: when the sender last changed the text (the chat shows "Edited").
--   - deleted_at: the sender deleted it for both of you. The text is wiped on the server, and both
--     chats show "Message deleted" in its place, live.
--   - reply_to: the message this one answers (the chat quotes it above). Only a message from the
--     same conversation; anything else is dropped.
--   - reactions: one emoji per player, { "<player id>": "❤️" }.
--
-- Changes go through edit_message(), delete_message() and react_message(), which check who's
-- asking. Nobody gets a plain UPDATE on messages, so the read mark and the sender stay honest.
-- Realtime already sends message updates (0002/0003), so both of you see each change at once.

alter table public.messages add column if not exists edited_at timestamptz;
alter table public.messages add column if not exists deleted_at timestamptz;
alter table public.messages add column if not exists reply_to bigint references public.messages (id) on delete set null;
alter table public.messages add column if not exists reactions jsonb not null default '{}'::jsonb;

-- A deleted message keeps its row (so replies and the "Seen" mark still line up) but not its text.
alter table public.messages drop constraint if exists messages_body_check;
alter table public.messages drop constraint if exists messages_body_ok;
alter table public.messages add constraint messages_body_ok
  check (deleted_at is not null or char_length(btrim(body)) between 1 and 1000);

-- Sending: the server keeps the time, the read mark and the new columns honest.
create or replace function public.check_message()
returns trigger language plpgsql set search_path = '' as $$
begin
  new.created_at := now();
  new.read_at := null;
  new.edited_at := null;
  new.deleted_at := null;
  new.reactions := '{}'::jsonb;
  new.body := btrim(new.body);
  if new.reply_to is not null and not exists (
    select 1 from public.messages m
    where m.id = new.reply_to
      and ((m.sender = new.sender and m.recipient = new.recipient) or (m.sender = new.recipient and m.recipient = new.sender))
  ) then
    new.reply_to := null;
  end if;
  if (select count(*) from public.messages where sender = new.sender and created_at > now() - interval '1 minute') >= 20 then
    raise exception 'Slow down a little: too many messages in a minute';
  end if;
  return new;
end;
$$;

-- Change the text of a message you sent (not a deleted one).
create or replace function public.edit_message(p_id bigint, p_body text)
returns void language plpgsql security definer set search_path = '' as $$
declare t text := btrim(coalesce(p_body, ''));
begin
  if auth.uid() is null then raise exception 'Sign in first'; end if;
  if char_length(t) < 1 then raise exception 'Write something first'; end if;
  if char_length(t) > 1000 then raise exception 'Keep it under 1000 characters'; end if;
  update public.messages set body = t, edited_at = now()
  where id = p_id and sender = auth.uid() and deleted_at is null and body is distinct from t;
  if not found and not exists (select 1 from public.messages where id = p_id and sender = auth.uid() and deleted_at is null) then
    raise exception 'You can only edit your own messages';
  end if;
end;
$$;

-- Delete a message you sent, for both of you.
create or replace function public.delete_message(p_id bigint)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if auth.uid() is null then raise exception 'Sign in first'; end if;
  update public.messages set deleted_at = now(), body = '', reactions = '{}'::jsonb, edited_at = null
  where id = p_id and sender = auth.uid() and deleted_at is null;
  if not found and not exists (select 1 from public.messages where id = p_id and sender = auth.uid()) then
    raise exception 'You can only delete your own messages';
  end if;
end;
$$;

-- React to a message in one of your conversations (an empty or null emoji takes yours away).
create or replace function public.react_message(p_id bigint, p_emoji text)
returns void language plpgsql security definer set search_path = '' as $$
declare e text := btrim(coalesce(p_emoji, ''));
begin
  if auth.uid() is null then raise exception 'Sign in first'; end if;
  if char_length(e) > 16 then raise exception 'That reaction is too long'; end if;
  update public.messages
  set reactions = case when e = '' then reactions - auth.uid()::text
                       else reactions || jsonb_build_object(auth.uid()::text, e) end
  where id = p_id and deleted_at is null and auth.uid() in (sender, recipient);
  if not found then raise exception 'That message isn''t there any more'; end if;
end;
$$;

revoke all on function public.edit_message(bigint, text) from public, anon;
revoke all on function public.delete_message(bigint) from public, anon;
revoke all on function public.react_message(bigint, text) from public, anon;
grant execute on function public.edit_message(bigint, text) to authenticated;
grant execute on function public.delete_message(bigint) to authenticated;
grant execute on function public.react_message(bigint, text) to authenticated;
