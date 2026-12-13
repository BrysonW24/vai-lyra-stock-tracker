-- Move alerts gain a 20% step (founder, 13 Dec 2026). A watched name added from now on gets the same
-- eight steps as a holding. A row still holding exactly the six-value default of migration 024 is
-- widened to match; a list anybody chose is left alone.

alter table public.watchlist_items
  alter column movement_alert_pcts set default array[-20,-15,-10,-5,5,10,15,20];

update public.watchlist_items
   set movement_alert_pcts = array[-20,-15,-10,-5,5,10,15,20]
 where movement_alert_pcts = array[-15,-10,-5,5,10,15];
