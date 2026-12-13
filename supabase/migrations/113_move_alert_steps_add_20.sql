-- Move alerts gain a 20% step (founder, 13 Dec 2026). A watched name added from now on gets the same
-- eight steps as a holding, and rows still holding an old default are widened to match: the six values
-- of migration 024, and the four (-10,-5,5,10) the app saved until now. Any other list was chosen and
-- is left alone.
--
-- APPLY AFTER the worker that reads move_steps_already_past is on main: an older worker would send
-- every 15% and 20% step a four-value name is already past.

alter table public.watchlist_items
  alter column movement_alert_pcts set default array[-20,-15,-10,-5,5,10,15,20];

-- Steps a four-value name was already past when 15% and 20% were added to it. They are never told:
-- nothing was crossed. From the latest price scored for the name; a name never scored has none.
alter table public.watchlist_items add column if not exists move_steps_already_past integer[];

update public.watchlist_items w
   set move_steps_already_past = array(
         select step
           from unnest(array[-20,-15,15,20]) as step,
                (select (o.current_price - w.reference_price) / w.reference_price * 100 as move
                   from public.watchlist_signal_overlay o
                  where o.watchlist_item_id = w.id and o.current_price is not null
                  order by o.candle_time desc
                  limit 1) as latest
          where (step > 0 and latest.move >= step) or (step < 0 and latest.move <= step)
          order by step)
 where w.movement_alert_pcts = array[-10,-5,5,10]
   and w.reference_price > 0;

update public.watchlist_items
   set movement_alert_pcts = array[-20,-15,-10,-5,5,10,15,20]
 where movement_alert_pcts in (array[-15,-10,-5,5,10,15], array[-10,-5,5,10]);
