-- 127_read_claims.sql
-- One row per copy of a scheduled read that has been claimed for sending: the friends read (one per
-- chat and read) and the account read (one per chat, slot and day).
--
-- Why: the claim that stops a second firing sending the same copy lived only in the shared cache
-- (Upstash). The friends list has no expiry there and the claims do, so a store that drops expiring
-- keys first loses exactly the claims, and the next firing of the slot sends everyone a second copy.
-- The claim is now written here before the send, with the cache key kept as the fast path.
--
-- What a row holds: a SHA-256 of the claim key, whether it is held or was given back, and when. No
-- message text, no chat id, no account id, nothing about a person. The hash cannot be turned back
-- into the key.
--
-- A claim given back (the send failed and cannot have arrived) is marked 'released', never deleted,
-- so the retry firing can take it again. Service role only: no policy is created.
-- Idempotent + additive. Until it is applied the app's insert is refused and the cache claim alone
-- decides, exactly as before.
create table if not exists public.read_claims (
  claim_hash text primary key check (char_length(claim_hash) = 64),
  state text not null default 'held' check (state in ('held', 'released')),
  claimed_at timestamptz not null default now()
);
create index if not exists idx_read_claims_claimed_at on public.read_claims (claimed_at);

alter table public.read_claims enable row level security;
-- No policies: the service role only.
