-- Row 313 (audit V2-A53): channel_pairing_codes is written by the server only.
--
-- Migration 020 gave the owner insert, update and delete on their own pairing-code rows, like every
-- user-owned table. But a code is minted by the server (service role, startTelegramPairing) and
-- completed by the webhook (also service role). Nothing in the app lets the account write one, and
-- the account being able to means it can set expires_at years ahead, so the ten-minute expiry is
-- not a control. The code now also refuses an expiry later than ten minutes ahead, but this is the
-- real fix: no client write at all. The owner keeps read of their own rows.
--
-- Applied to the live database on 10 Dec 2026. Safe to re-run. Applied by hand (Supabase SQL editor or psql
-- against the pooler); no worker does.

do $$
begin
  if exists (select 1 from information_schema.tables where table_schema = 'public' and table_name = 'channel_pairing_codes') then
    drop policy if exists channel_pairing_codes_owner_ins on public.channel_pairing_codes;
    drop policy if exists channel_pairing_codes_owner_upd on public.channel_pairing_codes;
    drop policy if exists channel_pairing_codes_owner_del on public.channel_pairing_codes;
  end if;
end $$;
