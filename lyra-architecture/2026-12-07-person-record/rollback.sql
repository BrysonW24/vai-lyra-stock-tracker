-- Rollback for the 064-066 drafts, newest first. Everything dropped here was added by them.
-- The preference_profiles step REFUSES while a preference belongs to someone with no account,
-- because going back would delete it.

drop table if exists public.message_events;
drop table if exists public.message_log;
drop table if exists public.circle_feedback;
drop table if exists public.circle_members;

do $$ begin
  if exists (select 1 from public.preference_profiles where user_id is null) then
    raise exception 'preference_profiles holds rows with no account; export them before rolling back';
  end if;
end $$;
drop trigger if exists trg_preference_profile_person on public.preference_profiles;
drop function if exists public.preference_profile_person();
alter table public.preference_profiles drop constraint if exists preference_profiles_pkey;
alter table public.preference_profiles drop column if exists person_id;
alter table public.preference_profiles alter column user_id set not null;
alter table public.preference_profiles add primary key (user_id);
drop index if exists public.idx_preference_profiles_user;

alter table public.briefing_subscribers drop column if exists person_id;
drop trigger if exists trg_profile_gets_person on public.profiles;
drop function if exists public.profile_gets_person();
drop table if exists public.identities;
drop table if exists public.people cascade;
drop function if exists public.current_person_id();
drop function if exists public.ensure_person_for_account(uuid);
