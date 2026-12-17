-- 110_people_is_test.sql - board row 316. Marks a person whose holdings and messages are test ones,
-- so the pilot gate numbers count real readers only. Needs 069. Safe to run twice.
-- people has a select policy only, so the flag is written by the server key or the operator, never by
-- the person. One boolean with a constant default: no table rewrite.

alter table public.people add column if not exists is_test boolean not null default false;
