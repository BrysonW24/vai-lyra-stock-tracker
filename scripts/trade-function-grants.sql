-- trade-function-grants.sql - run by migrate-from-zero.sh after the migrations (092, board row 495).
-- The trade functions can be called by a signed-in account and by nobody else: not anon, not PUBLIC.
-- Written over every overload of the five functions (149 adds a sale and its undo) (not one signature) so a later migration that
-- changes the arguments (093 adds a fee and a day) cannot slip a new one past it with the default grant.

do $$
declare
  fn record;
  seen int := 0;
begin
  for fn in
    select p.oid, p.oid::regprocedure::text as sig
    from pg_proc p join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public' and p.proname in ('log_buy_trade', 'log_buy_trade_day_unknown', 'undo_trade_log', 'log_sell_trade', 'undo_sell_trade')
  loop
    seen := seen + 1;
    if has_function_privilege('anon', fn.oid, 'execute') then
      raise exception '% can be executed by anon', fn.sig;
    end if;
    if exists (
      select 1 from pg_proc p, aclexplode(coalesce(p.proacl, acldefault('f', p.proowner))) a
      where p.oid = fn.oid and a.grantee = 0 and a.privilege_type = 'EXECUTE'
    ) then
      raise exception '% still grants execute to PUBLIC', fn.sig;
    end if;
    if not has_function_privilege('authenticated', fn.oid, 'execute') then
      raise exception '% cannot be executed by a signed-in account', fn.sig;
    end if;
  end loop;
  if seen < 5 then
    raise exception 'expected the trade functions, found %', seen;
  end if;
end $$;
