-- 092_trade_functions_not_public.sql
-- Board row 495. Postgres grants EXECUTE on a new function to PUBLIC by default, and Supabase's
-- default privileges add anon and authenticated on top, so `anon` could call the trade functions
-- (migrations 023/026/027/088 granted authenticated but never took the default away). They refuse
-- inside - they read auth.uid() and are not security definer - so nothing was exposed, but a door
-- that is not meant to be open should not be on the latch. Only signed-in accounts may call them.
-- Safe to re-run: revoking what is already revoked, and granting what is already granted, change nothing.

revoke all on function public.log_buy_trade(text, numeric, numeric, numeric, text, text, text) from public, anon;
revoke all on function public.undo_trade_log(uuid) from public, anon;

grant execute on function public.log_buy_trade(text, numeric, numeric, numeric, text, text, text) to authenticated;
grant execute on function public.undo_trade_log(uuid) to authenticated;
