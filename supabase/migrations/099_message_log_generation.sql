-- 099_message_log_generation.sql
-- A rating is given to a written message (an AI generation), not to a router alert, so it had no
-- message_log row to hang on (board row 334). A rated message now gets its own row, keyed by the
-- generation, and the 'rated' event is recorded against it. Needs 081 + 082. Idempotent + additive.

alter table public.message_log add column if not exists generation_id text;

-- One row per person, channel and generation: tapping the other thumb reuses the row.
create unique index if not exists uq_message_log_generation
  on public.message_log (user_id, channel, generation_id)
  where generation_id is not null;
