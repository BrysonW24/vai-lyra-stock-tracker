-- 123_feedback_issues.sql
-- "Your feedback": which public GitHub issues an account raised from the feedback box, so the reader
-- finds them again on any device with their number, state and link.
--
-- Why a table: the issue itself says nothing about who sent it, on purpose, so nothing on GitHub can
-- answer "which are mine". Kept here: the number, the link, the kind, the first words and the time GitHub
-- opened it. The full words are on GitHub, and open or closed is read from there each time.
--
-- Small on purpose: one row each time a signed-in reader posts (at most 20 a day). Owner-only RLS, and
-- every row goes when the account is deleted; the public issue stays on GitHub. Kept with no time limit.
--
-- Until this is applied the app keeps the list on the reader's device and nothing errors.
-- Idempotent + additive.

create table if not exists public.feedback_issues (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  issue_number integer not null check (issue_number > 0),
  -- The link as GitHub gave it. A renamed repository keeps old links working.
  url text not null check (url ~ '^https://github[.]com/[A-Za-z0-9_.-]{1,60}/[A-Za-z0-9_.-]{1,100}/issues/[0-9]{1,9}$'),
  kind text not null check (kind in ('idea', 'bug', 'other')),
  title text not null check (char_length(title) between 1 and 120),
  -- When GitHub opened it, by GitHub's clock: the app matches a state to its row by number and this time.
  created_at timestamptz not null,
  unique (user_id, url)
);

create index if not exists idx_feedback_issues_user_time
  on public.feedback_issues (user_id, created_at desc);

alter table public.feedback_issues enable row level security;

drop policy if exists feedback_issues_owner_sel on public.feedback_issues;
create policy feedback_issues_owner_sel on public.feedback_issues
  for select using (auth.uid() = user_id);

drop policy if exists feedback_issues_owner_ins on public.feedback_issues;
create policy feedback_issues_owner_ins on public.feedback_issues
  for insert with check (auth.uid() = user_id);

drop policy if exists feedback_issues_owner_del on public.feedback_issues;
create policy feedback_issues_owner_del on public.feedback_issues
  for delete using (auth.uid() = user_id);
