-- Mark forum threads read without opening them. Run after 0010 (it's safe to run again).
--
-- The notification centre's "mark all read" for replies in threads you follow. Only your own marks
-- change, and only their read time: nothing is counted as a view.

create or replace function public.forum_mark_read(p_threads bigint[])
returns void language plpgsql security definer set search_path = '' as $$
declare me uuid := auth.uid();
begin
  if me is null then raise exception 'Sign in first'; end if;
  if coalesce(array_length(p_threads, 1), 0) > 200 then raise exception 'That''s too many threads'; end if;
  update public.forum_marks set read_at = now() where user_id = me and thread = any(p_threads);
end;
$$;

revoke all on function public.forum_mark_read(bigint[]) from public, anon;
grant execute on function public.forum_mark_read(bigint[]) to authenticated;
