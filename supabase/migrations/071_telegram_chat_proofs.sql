-- 071_telegram_chat_proofs.sql - which account a Telegram chat has confirmed.
-- Written by the server when the bot receives the app's own connect link, and read by the account
-- download and deletion. Idempotent (safe to re-run). Nothing is copied in from earlier records.

create table if not exists public.telegram_chat_proofs (
  -- One account per chat: connecting the chat again moves it.
  chat_id text primary key check (chat_id ~ '^[0-9]{1,20}$'),
  user_id uuid not null references public.profiles(id) on delete cascade,
  proven_at timestamptz not null default now()
);
create index if not exists idx_telegram_chat_proofs_user on public.telegram_chat_proofs (user_id);

-- No policy for anyone: only the service role reads or writes it.
alter table public.telegram_chat_proofs enable row level security;
revoke all on public.telegram_chat_proofs from public, anon, authenticated;
grant select, insert, update, delete on public.telegram_chat_proofs to service_role;
