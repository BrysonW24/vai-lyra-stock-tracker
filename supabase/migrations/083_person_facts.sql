-- 083: things a reader has asked Lyra to remember (row 106).
--
-- Written only by the reader's own act - no model and no worker adds a row. Owner-only: the reader
-- reads, adds and removes their own, and there is no update (forget it and say it again). Every row
-- expires, and cascades away on account delete. Context for answers, never instructions.

create table if not exists public.person_facts (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  fact text not null check (char_length(fact) between 1 and 200),
  source text not null default 'settings' check (source in ('chat', 'settings')),
  created_at timestamptz not null default now(),
  expires_at timestamptz not null default (now() + interval '365 days')
);

create index if not exists idx_person_facts_user_time
  on public.person_facts(user_id, created_at desc);

alter table public.person_facts enable row level security;

drop policy if exists person_facts_owner_ins on public.person_facts;
create policy person_facts_owner_ins on public.person_facts
  for insert with check (auth.uid() = user_id);

drop policy if exists person_facts_owner_sel on public.person_facts;
create policy person_facts_owner_sel on public.person_facts
  for select using (auth.uid() = user_id);

drop policy if exists person_facts_owner_del on public.person_facts;
create policy person_facts_owner_del on public.person_facts
  for delete using (auth.uid() = user_id);
