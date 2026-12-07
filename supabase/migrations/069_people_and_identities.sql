-- 069_people_and_identities.sql - board row 101, lyra-architecture/2026-12-07-person-record-design.md
-- One record per person, and the proven ways of reaching them. Additive: no existing column is
-- changed except a new nullable briefing_subscribers.person_id. Idempotent (safe to re-run).

create table if not exists public.people (
  id uuid primary key default gen_random_uuid(),
  -- The account, when there is one. Deleting the account deletes the person and all that hangs off them.
  auth_user_id uuid unique references public.profiles(id) on delete cascade,
  display_name text check (display_name is null or char_length(display_name) <= 64),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- Only PROVEN identities: a session, a chat id the bot learnt itself, a confirmed address.
create table if not exists public.identities (
  id uuid primary key default gen_random_uuid(),
  person_id uuid not null references public.people(id) on delete cascade,
  kind text not null check (kind in ('account', 'telegram', 'email', 'whatsapp', 'device')),
  value text not null check (char_length(value) between 1 and 320),
  verified_at timestamptz not null default now(),
  created_at timestamptz not null default now(),
  unique (kind, value)
);
create index if not exists idx_identities_person on public.identities (person_id);

create or replace function public.ensure_person_for_account(uid uuid) returns uuid
language plpgsql security definer set search_path = public as $$
declare pid uuid;
begin
  insert into public.people (auth_user_id) values (uid) on conflict (auth_user_id) do nothing;
  select id into pid from public.people where auth_user_id = uid;
  insert into public.identities (person_id, kind, value) values (pid, 'account', uid::text)
    on conflict (kind, value) do nothing;
  return pid;
end $$;

alter table public.briefing_subscribers
  add column if not exists person_id uuid references public.people(id) on delete cascade;

-- The one way records are joined. Call it only with PROOF: p_user is given only when the same act
-- proves both the account and the identity (a pairing code, a confirmed sign-in address).
create or replace function public.link_identity(p_kind text, p_value text, p_user uuid default null) returns uuid
language plpgsql security definer set search_path = public as $$
declare target uuid; found uuid; found_account uuid;
begin
  perform pg_advisory_xact_lock(hashtextextended(p_kind || ':' || p_value, 0));
  if p_user is not null then target := public.ensure_person_for_account(p_user); end if;
  select i.person_id, p.auth_user_id into found, found_account
    from public.identities i join public.people p on p.id = i.person_id
   where i.kind = p_kind and i.value = p_value;

  if found is null then
    if target is null then insert into public.people default values returning id into target; end if;
    insert into public.identities (person_id, kind, value) values (target, p_kind, p_value);
    return target;
  end if;
  if target is null or target = found then return found; end if;

  if found_account is null then
    -- Someone without an account turns out to be this one: everything of theirs moves across.
    update public.identities set person_id = target where person_id = found;
    update public.briefing_subscribers set person_id = target where person_id = found;
    delete from public.people where id = found;
  else
    -- Another account held it. Only this identity moves; the proof says it is this person's now.
    update public.identities set person_id = target, verified_at = now() where kind = p_kind and value = p_value;
  end if;
  return target;
end $$;

-- /leave: forget a chat's person when nothing else hangs off them.
create or replace function public.forget_chat_person(p_chat text) returns void
language sql security definer set search_path = public as $$
  delete from public.people p
   where p.auth_user_id is null
     and exists (select 1 from public.identities i where i.person_id = p.id and i.kind = 'telegram' and i.value = p_chat)
     and not exists (select 1 from public.identities i where i.person_id = p.id and not (i.kind = 'telegram' and i.value = p_chat))
     and not exists (select 1 from public.briefing_subscribers s where s.person_id = p.id and s.status = 'active')
$$;

create or replace function public.current_person_id() returns uuid
language sql stable security definer set search_path = public as $$
  select id from public.people where auth_user_id = auth.uid()
$$;

-- New accounts and newly proven subscribers get their person without any app code. Neither may ever
-- fail the write that fired it.
create or replace function public.profile_gets_person() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  perform public.ensure_person_for_account(new.id);
  return new;
exception when others then
  raise warning 'profile_gets_person: %', sqlstate;
  return new;
end $$;
drop trigger if exists trg_profile_gets_person on public.profiles;
create trigger trg_profile_gets_person after insert on public.profiles
  for each row execute function public.profile_gets_person();

-- A subscriber's user_id is not proof that the address or chat is that account's (anyone signed in
-- can type an address), so it is not used here.
create or replace function public.subscriber_gets_person() returns trigger
language plpgsql security definer set search_path = public as $$
declare v text;
begin
  v := case when new.channel = 'telegram' then new.telegram_chat_id else lower(new.email) end;
  if new.status = 'active' and v is not null then new.person_id := public.link_identity(new.channel, v); end if;
  return new;
exception when others then
  raise warning 'subscriber_gets_person: %', sqlstate;
  return new;
end $$;
drop trigger if exists trg_subscriber_gets_person on public.briefing_subscribers;
create trigger trg_subscriber_gets_person before insert or update of status, telegram_chat_id, email
  on public.briefing_subscribers for each row execute function public.subscriber_gets_person();

revoke all on function public.ensure_person_for_account(uuid) from public, anon, authenticated;
revoke all on function public.link_identity(text, text, uuid) from public, anon, authenticated;
revoke all on function public.forget_chat_person(text) from public, anon, authenticated;
revoke all on function public.profile_gets_person() from public, anon, authenticated;
revoke all on function public.subscriber_gets_person() from public, anon, authenticated;
revoke all on function public.current_person_id() from public, anon;
grant execute on function public.ensure_person_for_account(uuid) to service_role;
grant execute on function public.link_identity(text, text, uuid) to service_role;
grant execute on function public.forget_chat_person(text) to service_role;
grant execute on function public.current_person_id() to authenticated, service_role;

alter table public.people enable row level security;
drop policy if exists people_own_select on public.people;
create policy people_own_select on public.people for select to authenticated
  using (auth_user_id = auth.uid());

alter table public.identities enable row level security;
drop policy if exists identities_own_select on public.identities;
create policy identities_own_select on public.identities for select to authenticated
  using (person_id = public.current_person_id());
-- No write policies on either: linking happens on the server, after proof.

-- Backfill ----------------------------------------------------------------------------------------

select public.ensure_person_for_account(id) from public.profiles;

-- Confirmed sign-in addresses only. profiles.email is typed by the user, so it proves nothing.
do $$ begin
  if exists (select 1 from information_schema.columns
             where table_schema = 'auth' and table_name = 'users' and column_name = 'email_confirmed_at') then
    execute $q$
      select public.link_identity('email', lower(u.email), u.id)
        from auth.users u join public.profiles p on p.id = u.id
       where u.email is not null and u.email_confirmed_at is not null
    $q$;
  end if;
end $$;

-- Chats paired by code. A channel marked verified is not enough: a signed-in person can verify any
-- chat that accepts a message. A chat claimed by more than one account is left unlinked.
select public.link_identity('telegram', c.destination, min(c.user_id::text)::uuid)
  from public.notification_channels c
 where c.channel_type = 'telegram' and c.is_active and c.is_verified and c.destination is not null
   and c.channel_label = 'Telegram (connected from the app)'
   and exists (select 1 from public.channel_pairing_codes k where k.user_id = c.user_id and k.channel_type = 'telegram' and k.used_at is not null)
 group by c.destination
having count(distinct c.user_id) = 1;

update public.briefing_subscribers set status = status where status = 'active' and person_id is null;
