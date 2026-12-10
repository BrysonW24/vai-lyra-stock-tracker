-- trade-function-grants.sql - run by migrate-from-zero.sh after the migrations (092, board row 495).
-- The trade functions can be called by a signed-in account and by nobody else: not anon, not PUBLIC.

do $$
declare
  fn text;
begin
  foreach fn in array array[
    'public.log_buy_trade(text, numeric, numeric, numeric, text, text, text)',
    'public.undo_trade_log(uuid)'
  ] loop
    if has_function_privilege('anon', fn, 'execute') then
      raise exception '% can be executed by anon', fn;
    end if;
    if exists (
      select 1 from pg_proc p, aclexplode(coalesce(p.proacl, acldefault('f', p.proowner))) a
      where p.oid = fn::regprocedure and a.grantee = 0 and a.privilege_type = 'EXECUTE'
    ) then
      raise exception '% still grants execute to PUBLIC', fn;
    end if;
    if not has_function_privilege('authenticated', fn, 'execute') then
      raise exception '% cannot be executed by a signed-in account', fn;
    end if;
  end loop;
end $$;
