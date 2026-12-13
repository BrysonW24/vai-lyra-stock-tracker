-- person-facts-limits.sql - run by migrate-from-zero.sh after the migrations (109). A reader writing to
-- person_facts directly, not through the API, still meets the 40-fact cap and the one-year life.

set client_min_messages = warning;

begin;

insert into auth.users (id, email) values ('33500000-0000-4000-8000-000000000335', 'facts-335@example.test');
grant select, insert, delete on public.person_facts to authenticated;
select set_config('request.jwt.claim.sub', '33500000-0000-4000-8000-000000000335', true);
set local role authenticated;

do $$
declare
  uid uuid := '33500000-0000-4000-8000-000000000335';
  kept timestamptz;
  made timestamptz;
begin
  insert into public.person_facts (user_id, fact, created_at, expires_at)
    values (uid, 'asks to live forever', '2099-01-01', '2199-01-01') returning created_at, expires_at into made, kept;
  if made > now() or kept > now() + interval '365 days' then raise exception 'a fact outlived its year'; end if;

  begin
    insert into public.person_facts (user_id, fact, expires_at) values (uid, 'already over', now() - interval '1 day');
    raise exception 'an expired fact was accepted';
  exception when check_violation then
    if sqlerrm <> 'person_facts_expired' then raise; end if;
  end;

  insert into public.person_facts (user_id, fact) select uid, 'fact ' || i from generate_series(1, 39) as s(i);
  begin
    insert into public.person_facts (user_id, fact) values (uid, 'the forty first');
    raise exception 'a 41st fact was accepted';
  exception when check_violation then
    if sqlerrm <> 'person_facts_full' then raise; end if;
  end;

  -- Forgetting one makes room again.
  delete from public.person_facts where user_id = uid and fact = 'fact 1';
  insert into public.person_facts (user_id, fact) values (uid, 'room again');
  if (select count(*) from public.person_facts where user_id = uid) <> 40 then raise exception 'expected 40 facts'; end if;
end;
$$;

reset role;

-- An expired fact does not count against the cap.
alter table public.person_facts disable trigger person_facts_limits;
update public.person_facts set expires_at = now() - interval '1 day'
  where user_id = '33500000-0000-4000-8000-000000000335' and fact = 'fact 2';
alter table public.person_facts enable trigger person_facts_limits;
set local role authenticated;
insert into public.person_facts (user_id, fact) values ('33500000-0000-4000-8000-000000000335', 'in place of the expired one');

rollback;
