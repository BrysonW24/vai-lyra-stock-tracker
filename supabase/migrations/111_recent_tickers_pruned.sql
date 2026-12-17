-- 111: the record of tickers a reader recently opened or searched, kept small.
--
-- It is the ticker_open and ticker_search rows of interaction_events (035), written only while the
-- reader's capture switch is on. Each new one prunes that reader's own: nothing older than 90 days and
-- no more than the newest 100. Other events are untouched.

-- Owner-only, like the reads and writes: the prune runs as the reader, and so may only reach their rows.
drop policy if exists interaction_events_owner_del on public.interaction_events;
create policy interaction_events_owner_del on public.interaction_events
  for delete using (auth.uid() = user_id);

create or replace function public.prune_recent_tickers() returns trigger
language plpgsql set search_path = public as $$
begin
  delete from public.interaction_events
   where user_id = new.user_id
     and event_type in ('ticker_open', 'ticker_search')
     and (
       created_at < now() - interval '90 days'
       or id in (
         select id from public.interaction_events
          where user_id = new.user_id and event_type in ('ticker_open', 'ticker_search')
          order by created_at desc, id
          offset 100
       )
     );
  return null;
end;
$$;

drop trigger if exists interaction_events_prune_recent on public.interaction_events;
create trigger interaction_events_prune_recent after insert on public.interaction_events
  for each row when (new.event_type in ('ticker_open', 'ticker_search'))
  execute function public.prune_recent_tickers();

-- The switch gets a third state, "not chosen yet" (null), so its default lives in one place in the app
-- (src/lib/twin/consent.ts). The app has never had a control that turns it on, so a stored false is the
-- column's old default rather than a choice. Two exceptions stay off: an account with something already
-- kept (it had it on once, by the account API), and one that turned the app's switch off before this ran
-- (the app marks the account, src/lib/twin/consent.ts). Runs once: a re-run finds the
-- column already nullable and leaves every later choice alone.
do $$
begin
  if exists (
    select 1 from information_schema.columns
     where table_schema = 'public' and table_name = 'user_settings' and column_name = 'twin_capture_enabled' and is_nullable = 'NO'
  ) then
    alter table public.user_settings alter column twin_capture_enabled drop not null;
    alter table public.user_settings alter column twin_capture_enabled drop default;
    update public.user_settings s set twin_capture_enabled = null
     where s.twin_capture_enabled is false
       and not exists (select 1 from public.interaction_events e where e.user_id = s.user_id)
       and not exists (select 1 from public.chat_turns c where c.user_id = s.user_id)
       and not exists (select 1 from auth.users u where u.id = s.user_id and u.raw_user_meta_data ->> 'keeps_activity' = 'false');
  end if;
end;
$$;

comment on column public.user_settings.twin_capture_enabled is
  'Keep what the reader opens, searches and asks. Null = not chosen; the app decides (lib/twin/consent).';
