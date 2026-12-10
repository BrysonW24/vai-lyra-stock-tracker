-- The "your level" alert (a level the reader set on a watched name was crossed) gets its own switch
-- in alert settings. On by default: a level is something the reader asked to be told about.
alter table public.user_alert_preferences add column if not exists level_alerts boolean not null default true;
