-- Row 299: setup once arrived with all five answers pre-selected, so a saved set equal to those
-- defaults cannot be told from a real choice. Those accounts are asked once; this remembers it.
alter table public.operator_profiles add column if not exists defaults_asked_at timestamptz;
