-- 126_message_not_delivered.sql
-- One more kind of message event: 'not_delivered', for a message a worker tried to send and that the
-- channel's service did not accept. Its value is the kind of failure, never a reason in words:
--   refused_retry   the service said "not now", or was never reached
--   refused_final   the service said no and will again (blocked, chat gone, too long)
--   unknown         no clear answer came back, so the message may have arrived
-- (lyra-architecture/2026-12-24-delivery-recovery.md).
--
-- Why an event and not a column: a message_log row has always meant "sent". A failed send gets a row of
-- its own under the type <type>_not_delivered, so nothing that counts rows of a type counts it, and this
-- event says what kind of failure it was, so no reader has to find that in free text.
--
-- No new column and no new table. Until this is applied the worker's insert of the event is refused by
-- the old check and swallowed: the row's type still says it was not delivered, and its kind reads as unknown.
-- Idempotent + additive: it only widens what the check allows.
alter table if exists public.message_events drop constraint if exists message_events_kind_check;
alter table if exists public.message_events
  add constraint message_events_kind_check check (kind in ('delivered', 'rated', 'muted', 'stopped', 'not_delivered'));
