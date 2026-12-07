-- 078_forget_unjoined_person.sql - board row 101. Needs 069 and 070; apply it with them. Idempotent.
-- When a briefing subscription ends (the unsubscribe link, STOP, or the row going), the person record
-- behind it is removed with its identities, unless it is joined to an account, still has a live
-- subscription, or carries a circle membership. The subscription row itself stays: it is how an
-- unsubscribe is remembered.

create or replace function public.forget_unjoined_person(p_person uuid) returns void
language plpgsql security definer set search_path = public as $$
begin
  if p_person is null then return; end if;
  if not exists (select 1 from public.people where id = p_person and auth_user_id is null) then return; end if;
  if exists (select 1 from public.briefing_subscribers where person_id = p_person and status = 'active') then return; end if;
  if exists (select 1 from public.circle_members where person_id = p_person) then return; end if;
  -- Unlink first: deleting the person would otherwise take the subscription rows with it.
  update public.briefing_subscribers set person_id = null where person_id = p_person;
  delete from public.people where id = p_person;
end $$;

-- Never fails the write that fired it: an unsubscribe must always go through.
create or replace function public.subscription_ended() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  perform public.forget_unjoined_person(old.person_id);
  return null;
exception when others then
  raise warning 'subscription_ended: %', sqlstate;
  return null;
end $$;

drop trigger if exists trg_subscription_stopped on public.briefing_subscribers;
create trigger trg_subscription_stopped after update of status on public.briefing_subscribers
  for each row when (old.status = 'active' and new.status <> 'active') execute function public.subscription_ended();
drop trigger if exists trg_subscription_removed on public.briefing_subscribers;
create trigger trg_subscription_removed after delete on public.briefing_subscribers
  for each row execute function public.subscription_ended();

revoke all on function public.forget_unjoined_person(uuid) from public, anon, authenticated;
revoke all on function public.subscription_ended() from public, anon, authenticated;
grant execute on function public.forget_unjoined_person(uuid) to service_role;
