-- 146_account_deposits_added_amount.sql
-- What a person said they added in a month, when it was not the amount they had agreed with themselves
-- (account_deposits, 133). The goal card asks once, "Did you add it?"; after "I did add it" they can give
-- a different amount. Null means the agreed amount, or that the month's answer is not "added".
--
-- One nullable column, about 8 bytes on the months it is used. Nothing reads it but
-- /api/account/goal/deposits and the two goal screens. No job reads it and nothing is sent from it.
-- The table's owner-only row access already covers it: a person reads and writes their own rows only.
--
-- Idempotent + additive: no existing column or row is altered, dropped or rewritten. Every existing
-- row has null here, which reads exactly as it did before. A second run changes nothing.
--
-- Until this is applied the app reads the months without the column and does not offer a different
-- amount, so the order of applying this and deploying the code does not matter.

alter table public.account_deposits
  add column if not exists added_amount numeric
  check (added_amount is null or (added_amount > 0 and added_amount <= 2000000000000));

comment on column public.account_deposits.added_amount is
  'What they said they added that month, in `currency`, when it differs from agreed_amount. Null: the agreed amount, or the answer is not "added". Written by /api/account/goal/deposits.';
