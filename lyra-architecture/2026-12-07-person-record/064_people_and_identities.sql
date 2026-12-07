-- 064_people_and_identities.sql (DRAFT - see ../2026-12-07-person-record-design.md)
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
revoke all on function public.ensure_person_for_account(uuid) from public, anon, authenticated;
grant execute on function public.ensure_person_for_account(uuid) to service_role;

create or replace function public.current_person_id() returns uuid
language sql stable security definer set search_path = public as $$
  select id from public.people where auth_user_id = auth.uid()
$$;
revoke all on function public.current_person_id() from public, anon;
grant execute on function public.current_person_id() to authenticated, service_role;

create or replace function public.profile_gets_person() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  perform public.ensure_person_for_account(new.id);
  return new;
end $$;
drop trigger if exists trg_profile_gets_person on public.profiles;
create trigger trg_profile_gets_person after insert on public.profiles
  for each row execute function public.profile_gets_person();

alter table public.people enable row level security;
drop policy if exists people_own_select on public.people;
create policy people_own_select on public.people for select to authenticated
  using (auth_user_id = auth.uid());

alter table public.identities enable row level security;
drop policy if exists identities_own_select on public.identities;
create policy identities_own_select on public.identities for select to authenticated
  using (person_id = public.current_person_id());
-- No write policies on either: linking happens on the server, after proof.

alter table public.briefing_subscribers
  add column if not exists person_id uuid references public.people(id) on delete cascade;

-- Backfill ----------------------------------------------------------------------------------------

select public.ensure_person_for_account(id) from public.profiles;

-- Confirmed sign-in addresses only. profiles.email is typed by the user, so it proves nothing.
do $$ begin
  if exists (select 1 from information_schema.columns
             where table_schema = 'auth' and table_name = 'users' and column_name = 'email_confirmed_at') then
    execute $q$
      insert into public.identities (person_id, kind, value)
      select p.id, 'email', lower(u.email)
        from auth.users u join public.people p on p.auth_user_id = u.id
       where u.email is not null and u.email_confirmed_at is not null
      on conflict (kind, value) do nothing
    $q$;
  end if;
end $$;

insert into public.identities (person_id, kind, value)
select p.id, 'telegram', c.destination
  from public.notification_channels c
  join public.people p on p.auth_user_id = c.user_id
 where c.channel_type = 'telegram' and c.is_verified and c.is_active and c.destination is not null
 order by c.verified_at desc nulls last
on conflict (kind, value) do nothing;

-- Subscribers: an account link wins, then an identity already proven, else a new person.
do $$
declare s record; pid uuid; k text; v text;
begin
  for s in select * from public.briefing_subscribers where status = 'active' and person_id is null loop
    k := s.channel;
    v := case when s.channel = 'telegram' then s.telegram_chat_id else lower(s.email) end;
    continue when v is null;
    pid := null;
    if s.user_id is not null then pid := public.ensure_person_for_account(s.user_id); end if;
    if pid is null then select person_id into pid from public.identities where kind = k and value = v; end if;
    if pid is null then insert into public.people default values returning id into pid; end if;
    insert into public.identities (person_id, kind, value) values (pid, k, v) on conflict (kind, value) do nothing;
    update public.briefing_subscribers set person_id = pid where id = s.id;
  end loop;
end $$;
