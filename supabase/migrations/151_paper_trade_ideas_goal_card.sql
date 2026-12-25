-- 151_paper_trade_ideas_goal_card.sql
-- One more place a pretend trade can start from: the goal card on Home.
--
-- A pretend trade keeps where the reader started it (paper_trade_ideas.came_from, migration 134), and the table
-- allows only the places it lists. The goal card on Home now ends on one idea with a pretend-money button, and
-- none of the listed places is true for it. This adds the one value 'goal_card' to the list.
--
-- Additive + idempotent: no row is altered, dropped or rewritten, no column, policy or function is touched. The
-- rule is taken off and put back with one more value inside one statement (the block below), which Postgres runs
-- as a whole or not at all under any runner, so there is no moment without a rule.
-- Every value allowed before is still allowed, so every existing row passes the new rule. Run twice, it leaves
-- the same one rule. It needs migration 134 (the table); without it this stops with an error and changes nothing.
-- Safe to leave unapplied: until it is applied the app does not send 'goal_card' (GOAL_CARD_TRADES_KEPT in
-- src/lib/goal-next-idea.ts is false, and the goal card opens the stock page in place of the trade).

do $$
declare
  rule record;
begin
  -- The rule was written inline in 134, so Postgres named it. Found by what it checks, not by a guessed name.
  for rule in
    select conname
    from pg_constraint
    where conrelid = 'public.paper_trade_ideas'::regclass
      and contype = 'c'
      and pg_get_constraintdef(oid) like '%came_from%'
  loop
    execute format('alter table public.paper_trade_ideas drop constraint %I', rule.conname);
  end loop;

  alter table public.paper_trade_ideas
    add constraint paper_trade_ideas_came_from_check
    check (came_from in ('stock_page', 'radar', 'small_caps', 'ask', 'message', 'plan', 'own_idea', 'goal_card'));
end $$;
