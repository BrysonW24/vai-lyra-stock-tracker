-- unjoined-person.sql - run by migrate-from-zero.sh after the migrations (078). Ending a subscription
-- removes a person record that is not joined to an account, and keeps one that is.

set client_min_messages = warning;

begin;

do $$
declare
  uid uuid := '33333333-3333-3333-3333-333333333333';
  loose uuid; joined uuid; member uuid;
begin
  insert into auth.users (id, email) values (uid, 'unjoined-c@example.test');
  insert into public.profiles (id, email) values (uid, 'unjoined-c@example.test') on conflict (id) do nothing;

  -- Email unsubscribe, no account.
  insert into public.briefing_subscribers (token, channel, email, status) values ('t-loose', 'email', 'loose@example.test', 'active');
  select person_id into loose from public.briefing_subscribers where token = 't-loose';
  if loose is null then raise exception 'an active subscriber got no person record'; end if;
  update public.briefing_subscribers set status = 'unsubscribed' where token = 't-loose';
  if exists (select 1 from public.people where id = loose) or exists (select 1 from public.identities where person_id = loose) then
    raise exception 'the unjoined record outlived the unsubscribe';
  end if;
  if not exists (select 1 from public.briefing_subscribers where token = 't-loose' and status = 'unsubscribed' and person_id is null) then
    raise exception 'the unsubscribed row did not stay';
  end if;

  -- The same address joined to an account stays.
  perform public.link_identity('email', 'joined@example.test', uid);
  insert into public.briefing_subscribers (token, channel, email, status) values ('t-joined', 'email', 'joined@example.test', 'active');
  select person_id into joined from public.briefing_subscribers where token = 't-joined';
  update public.briefing_subscribers set status = 'unsubscribed' where token = 't-joined';
  if not exists (select 1 from public.people where id = joined and auth_user_id = uid)
     or not exists (select 1 from public.identities where person_id = joined and value = 'joined@example.test') then
    raise exception 'a record joined to an account was removed';
  end if;

  -- STOP from a chat that is also a circle member kept in the database: the record stays until /leave.
  insert into public.briefing_subscribers (token, channel, telegram_chat_id, status) values ('t-member', 'telegram', '424242', 'active');
  select person_id into member from public.briefing_subscribers where token = 't-member';
  perform public.save_circle_member('{"chatId": "424242", "name": "Test"}'::jsonb);
  update public.briefing_subscribers set status = 'unsubscribed' where token = 't-member';
  if not exists (select 1 from public.people where id = member) then raise exception 'a circle member lost their record on STOP'; end if;
  perform public.remove_circle_member('424242');
  if exists (select 1 from public.people where id = member) then raise exception '/leave did not remove the record'; end if;

  -- STOP from a chat with nothing else.
  insert into public.briefing_subscribers (token, channel, telegram_chat_id, status) values ('t-chat', 'telegram', '434343', 'active');
  update public.briefing_subscribers set status = 'unsubscribed' where telegram_chat_id = '434343' and status = 'active';
  if exists (select 1 from public.identities where kind = 'telegram' and value = '434343') then raise exception 'the chat id outlived STOP'; end if;

  -- STOP in a chat joined to an account: the chat comes off the record, the account's record stays.
  perform public.link_identity('telegram', '454545', uid);
  perform public.link_identity('telegram', '464646', uid);
  perform public.save_circle_member('{"chatId": "464646", "name": "Test"}'::jsonb);
  if not public.unlink_chat('454545') then raise exception 'unlink_chat did not report the link'; end if;
  if exists (select 1 from public.identities where kind = 'telegram' and value = '454545') then raise exception 'the chat stayed linked after STOP'; end if;
  if not exists (select 1 from public.people where auth_user_id = uid) then raise exception 'the account lost its record'; end if;
  perform public.unlink_chat('464646');
  if exists (select 1 from public.circle_members m join public.people p on p.id = m.person_id where m.chat_id = '464646' and p.auth_user_id is not null) then
    raise exception 'a circle member stayed on the account after STOP';
  end if;
  if not exists (select 1 from public.circle_members where chat_id = '464646' and person_id is not null) then raise exception 'the member lost their record'; end if;
  if public.unlink_chat('454545') then raise exception 'unlinking twice reported a link'; end if;
end $$;

rollback;
