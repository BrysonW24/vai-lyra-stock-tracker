-- 070_circle_members.sql - board row 102. Needs 069; apply after it (re-running 069 alone would put
-- back the older link_identity, so re-run this one too). Safe to run twice.

create table if not exists public.circle_members (
  chat_id text primary key,
  person_id uuid not null references public.people(id) on delete cascade,
  name text not null default '' check (char_length(name) <= 64),
  role text not null default 'member' check (role in ('member', 'owner')),
  joined_at timestamptz not null default now(),
  topics text[] not null default '{}',
  cap_tiers text[] not null default '{}',
  holdings text[] not null default '{}' check (cardinality(holdings) <= 20),
  muted text[] not null default '{}' check (cardinality(muted) <= 20),
  read_morning boolean not null default true,
  read_evening boolean not null default true,
  paused boolean not null default false,
  paused_by text check (paused_by in ('blocked')),
  updated_at timestamptz not null default now()
);
create index if not exists idx_circle_members_person on public.circle_members (person_id);

alter table public.circle_members enable row level security;
drop policy if exists circle_members_own_select on public.circle_members;
create policy circle_members_own_select on public.circle_members for select to authenticated
  using (person_id = public.current_person_id());

-- A merge or a moved chat takes the membership with it, and a member is never forgotten as a stranger.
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
    update public.circle_members set person_id = target where person_id = found;
    delete from public.people where id = found;
  else
    -- Another account held it. Only this identity moves; the proof says it is this person's now.
    update public.identities set person_id = target, verified_at = now() where kind = p_kind and value = p_value;
    if p_kind = 'telegram' then update public.circle_members set person_id = target where chat_id = p_value; end if;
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
     and not exists (select 1 from public.circle_members m where m.person_id = p.id)
     and not exists (select 1 from public.briefing_subscribers s where s.person_id = p.id and s.status = 'active')
$$;

create or replace function public.save_circle_member(p jsonb) returns void
language plpgsql security definer set search_path = public as $$
declare pid uuid := public.link_identity('telegram', p->>'chatId');
begin
  insert into public.circle_members as m
    (chat_id, person_id, name, role, joined_at, topics, cap_tiers, holdings, muted, read_morning, read_evening, paused, paused_by)
  values (
    p->>'chatId', pid, coalesce(p->>'name', ''), coalesce(p->>'role', 'member'), coalesce((p->>'joinedAt')::timestamptz, now()),
    array(select jsonb_array_elements_text(coalesce(p->'topics', '[]'))),
    array(select jsonb_array_elements_text(coalesce(p->'capTiers', '[]'))),
    array(select jsonb_array_elements_text(coalesce(p->'holdings', '[]'))),
    array(select jsonb_array_elements_text(coalesce(p->'muted', '[]'))),
    coalesce((p#>>'{reads,morning}')::boolean, true), coalesce((p#>>'{reads,evening}')::boolean, true),
    coalesce((p->>'paused')::boolean, false), p->>'pausedBy')
  on conflict (chat_id) do update set
    person_id = excluded.person_id, name = excluded.name, role = excluded.role, topics = excluded.topics,
    cap_tiers = excluded.cap_tiers, holdings = excluded.holdings, muted = excluded.muted,
    read_morning = excluded.read_morning, read_evening = excluded.read_evening,
    paused = excluded.paused, paused_by = excluded.paused_by, updated_at = now();
end $$;

create or replace function public.remove_circle_member(p_chat text) returns void
language plpgsql security definer set search_path = public as $$
begin
  delete from public.circle_members where chat_id = p_chat;
  perform public.forget_chat_person(p_chat);
end $$;

revoke all on function public.link_identity(text, text, uuid) from public, anon, authenticated;
revoke all on function public.forget_chat_person(text) from public, anon, authenticated;
revoke all on function public.save_circle_member(jsonb) from public, anon, authenticated;
revoke all on function public.remove_circle_member(text) from public, anon, authenticated;
grant execute on function public.link_identity(text, text, uuid) to service_role;
grant execute on function public.forget_chat_person(text) to service_role;
grant execute on function public.save_circle_member(jsonb) to service_role;
grant execute on function public.remove_circle_member(text) to service_role;
