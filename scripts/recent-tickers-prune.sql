-- recent-tickers-prune.sql - run by migrate-from-zero.sh after the migrations (111). A reader's recent
-- views and searches stay at 100 and 90 days; another reader's rows and other events are untouched.

set client_min_messages = warning;

begin;

insert into auth.users (id, email) values
  ('11100000-0000-4000-8000-000000000001', 'recent-a@example.test'),
  ('11100000-0000-4000-8000-000000000002', 'recent-b@example.test');
grant select, insert, delete on public.interaction_events to authenticated;
-- Seeded with the trigger off: another reader's row already past 90 days must survive this reader's prune.
alter table public.interaction_events disable trigger interaction_events_prune_recent;
insert into public.interaction_events (user_id, event_type, entity_type, entity_id, created_at) values
  ('11100000-0000-4000-8000-000000000002', 'ticker_open', 'ticker', 'OTHER', now() - interval '400 days'),
  ('11100000-0000-4000-8000-000000000001', 'theme_open', 'theme', 'kept', now() - interval '400 days');
alter table public.interaction_events enable trigger interaction_events_prune_recent;

select set_config('request.jwt.claim.sub', '11100000-0000-4000-8000-000000000001', true);
set local role authenticated;

do $$
declare
  uid uuid := '11100000-0000-4000-8000-000000000001';
begin
  insert into public.interaction_events (user_id, event_type, entity_type, entity_id, created_at)
    values (uid, 'ticker_open', 'ticker', 'OLD', now() - interval '91 days');
  if exists (select 1 from public.interaction_events where entity_id = 'OLD') then raise exception 'a view past 90 days was kept'; end if;

  for i in 1..105 loop
    insert into public.interaction_events (user_id, event_type, entity_type, entity_id, created_at)
      values (uid, case when i % 2 = 0 then 'ticker_search' else 'ticker_open' end, 'ticker', 'T' || i, now() - make_interval(mins => 200 - i));
  end loop;
  if (select count(*) from public.interaction_events where event_type in ('ticker_open', 'ticker_search')) <> 100 then
    raise exception 'the record was not capped at 100';
  end if;
  if exists (select 1 from public.interaction_events where entity_id = 'T5') or not exists (select 1 from public.interaction_events where entity_id = 'T105') then
    raise exception 'the wrong end was pruned';
  end if;
  if not exists (select 1 from public.interaction_events where entity_id = 'kept') then raise exception 'another kind of event was pruned'; end if;
end;
$$;

reset role;

do $$
begin
  if not exists (select 1 from public.interaction_events where entity_id = 'OTHER') then raise exception 'another reader was pruned'; end if;
end;
$$;

rollback;
