-- 065_person_preferences_and_circle.sql (DRAFT - needs 062 and 064)
-- Preferences become keyed by person, and the circle gets a home in Postgres. Idempotent.

alter table public.preference_profiles
  add column if not exists person_id uuid references public.people(id) on delete cascade;
update public.preference_profiles set person_id = public.ensure_person_for_account(user_id)
 where person_id is null and user_id is not null;

-- For a row with an account, person_id is ALWAYS derived from it. The owner policy from 062 only
-- checks user_id, so without this a signed-in session could write someone else's person_id.
create or replace function public.preference_profile_person() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if new.user_id is not null then new.person_id := public.ensure_person_for_account(new.user_id); end if;
  return new;
end $$;
drop trigger if exists trg_preference_profile_person on public.preference_profiles;
create trigger trg_preference_profile_person before insert or update on public.preference_profiles
  for each row execute function public.preference_profile_person();

-- Key by person; user_id stays unique so the app's upsert on user_id keeps working.
create unique index if not exists idx_preference_profiles_user on public.preference_profiles (user_id);
do $$ begin
  if not exists (
    select 1 from pg_index i join pg_attribute a on a.attrelid = i.indrelid and a.attnum = any (i.indkey)
     where i.indrelid = 'public.preference_profiles'::regclass and i.indisprimary and a.attname = 'person_id'
  ) then
    alter table public.preference_profiles drop constraint preference_profiles_pkey;
    alter table public.preference_profiles add primary key (person_id);
    alter table public.preference_profiles alter column user_id drop not null;
  end if;
end $$;

create table if not exists public.circle_members (
  person_id uuid primary key references public.people(id) on delete cascade,
  chat_id text not null unique,
  role text not null default 'member' check (role in ('member', 'owner')),
  joined_at timestamptz not null default now(),
  topics text[] not null default '{}',
  cap_tiers text[] not null default '{}',
  holdings text[] not null default '{}' check (cardinality(holdings) <= 20),
  requests jsonb not null default '[]'::jsonb check (pg_column_size(requests) <= 16384),
  read_morning boolean not null default true,
  read_evening boolean not null default true,
  paused boolean not null default false,
  paused_by text check (paused_by in ('blocked')),
  updated_at timestamptz not null default now()
);

-- No name is stored with a note: after someone leaves, their note stays and nothing says whose it was.
create table if not exists public.circle_feedback (
  id uuid primary key default gen_random_uuid(),
  person_id uuid references public.people(id) on delete set null,
  via text not null check (via in ('command', 'conversation', 'rating', 'reply')),
  about text,
  read_id text,
  body text not null check (char_length(body) <= 1000),
  created_at timestamptz not null default now()
);
create index if not exists idx_circle_feedback_time on public.circle_feedback (created_at desc);

alter table public.circle_members enable row level security;
drop policy if exists circle_members_own_select on public.circle_members;
create policy circle_members_own_select on public.circle_members for select to authenticated
  using (person_id = public.current_person_id());

alter table public.circle_feedback enable row level security;
-- No policies: service role only.
