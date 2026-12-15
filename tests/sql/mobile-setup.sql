begin;
insert into auth.users(id,email) values ('98765432-7512-4222-8999-876543211111','w2-test@example.test');
insert into public.profiles(id,email,display_name) values ('98765432-7512-4222-8999-876543211111','w2-test@example.test','Phone test') on conflict(id) do nothing;
insert into public.stock_tickers(symbol,company_name) values ('NVDA','Test company') on conflict(symbol) do nothing;
-- The disposable Postgres cluster does not inherit the grants available to
-- Supabase sessions. Match the app's three operations, then exercise the RLS
-- policies as the non-owner role. The grants and rows roll back together.
grant select, insert, update on public.preference_profiles, public.user_alert_preferences, public.operator_profiles, public.watchlist_items to authenticated;
set local role authenticated;
select set_config('request.jwt.claim.sub','98765432-7512-4222-8999-876543211111',true);
insert into public.operator_profiles(user_id,experience_level,risk_comfort,primary_goal,preferred_timeframe,investing_style,traded_before)
values (auth.uid(),'intermediate','balanced','grow_portfolio','weekly','long_term','yes')
on conflict(user_id) do update set risk_comfort='balanced',experience_level='intermediate';
insert into public.preference_profiles (user_id,profile) values (auth.uid(),'{"capTiers":["small","mega"]}'::jsonb)
on conflict(user_id) do update set profile=excluded.profile;
insert into public.watchlist_items(user_id,symbol,is_active) values(auth.uid(),'NVDA',true);
insert into public.user_alert_preferences(user_id,alert_mode,mute_all,push_enabled,strong_setup_enabled,digest_time)
values(auth.uid(),'muted',true,true,false,'07:30') on conflict(user_id) do update set push_enabled=true,digest_time='07:30';
insert into public.user_alert_preferences(user_id,alert_mode,mute_all,strong_setup_enabled,portfolio_risk_enabled,watchlist_trigger_enabled)
values(auth.uid(),'live',false,false,true,true) on conflict(user_id) do update set alert_mode=excluded.alert_mode,mute_all=excluded.mute_all,strong_setup_enabled=excluded.strong_setup_enabled,portfolio_risk_enabled=excluded.portfolio_risk_enabled,watchlist_trigger_enabled=excluded.watchlist_trigger_enabled;
do $$
begin
 if not exists(select 1 from public.operator_profiles where user_id=auth.uid() and risk_comfort='balanced') then raise exception 'profile'; end if;
 if not exists(select 1 from public.user_alert_preferences where user_id=auth.uid() and alert_mode='live' and not mute_all and not strong_setup_enabled and portfolio_risk_enabled and watchlist_trigger_enabled and push_enabled and digest_time::time='07:30'::time) then raise exception 'alert merge'; end if;
 if not exists(select 1 from public.preference_profiles where user_id=auth.uid() and profile->'capTiers' ? 'small') then raise exception 'company sizes'; end if;
 if not exists(select 1 from public.watchlist_items where user_id=auth.uid() and symbol='NVDA') then raise exception 'watchlist'; end if;
end $$;
select set_config('request.jwt.claim.sub','98765432-7512-4222-8999-876543212222',true);
do $$
begin
 if exists(select 1 from public.operator_profiles where user_id='98765432-7512-4222-8999-876543211111') or exists(select 1 from public.user_alert_preferences where user_id='98765432-7512-4222-8999-876543211111') or exists(select 1 from public.watchlist_items where user_id='98765432-7512-4222-8999-876543211111') or exists(select 1 from public.preference_profiles where user_id='98765432-7512-4222-8999-876543211111') then raise exception 'cross-account read'; end if;
end $$;
rollback;
select 'PASS mobile setup, company sizes, notifications, watchlist and isolation';
