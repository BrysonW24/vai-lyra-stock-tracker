-- chat-turns-prune.sql - run by migrate-from-zero.sh after the migrations (112). A reader's chat turns
-- stay at 200, turns past 90 days go except the newest 8, and another reader's rows are untouched.

set client_min_messages = warning;

begin;

insert into auth.users (id, email) values
  ('11200000-0000-4000-8000-000000000001', 'chat-a@example.test'),
  ('11200000-0000-4000-8000-000000000002', 'chat-b@example.test');
grant select, insert, delete on public.chat_turns to authenticated;
-- Seeded with the trigger off: ten old turns each, as if from before the cap.
alter table public.chat_turns disable trigger chat_turns_prune;
insert into public.chat_turns (user_id, role, content, created_at)
  select u.id, 'user', 'old-' || i, now() - interval '200 days' + make_interval(mins => i)
    from auth.users u, generate_series(1, 10) i
   where u.id in ('11200000-0000-4000-8000-000000000001', '11200000-0000-4000-8000-000000000002');
alter table public.chat_turns enable trigger chat_turns_prune;

select set_config('request.jwt.claim.sub', '11200000-0000-4000-8000-000000000001', true);
set local role authenticated;

do $$
declare
  uid uuid := '11200000-0000-4000-8000-000000000001';
begin
  insert into public.chat_turns (user_id, role, content) values (uid, 'user', 'back');
  if (select count(*) from public.chat_turns) <> 8 then raise exception 'old turns beyond the newest 8 were kept'; end if;
  if exists (select 1 from public.chat_turns where content = 'old-3') or not exists (select 1 from public.chat_turns where content = 'old-4') then
    raise exception 'the wrong old turns were pruned';
  end if;

  for i in 1..205 loop
    insert into public.chat_turns (user_id, role, content, created_at)
      values (uid, 'user', 'new-' || i, now() - make_interval(mins => 300 - i));
  end loop;
  if (select count(*) from public.chat_turns) <> 200 then raise exception 'turns were not capped at 200'; end if;
  if exists (select 1 from public.chat_turns where content = 'new-5') or not exists (select 1 from public.chat_turns where content = 'new-205') then
    raise exception 'the wrong end was pruned';
  end if;
end;
$$;

reset role;

do $$
begin
  if (select count(*) from public.chat_turns where user_id = '11200000-0000-4000-8000-000000000002') <> 10 then
    raise exception 'another reader was pruned';
  end if;
end;
$$;

rollback;
