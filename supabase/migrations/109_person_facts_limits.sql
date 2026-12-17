-- 109: the reader-memory limits held by the database as well as the API (row 335).
--
-- A reader writes person_facts with their own token, so the API's 40-fact cap and one-year life could be
-- stepped around by writing to the table directly. This holds both on every insert. It changes no
-- existing row: a reader already over the cap keeps what they have and can add no more until under it.
-- Expired rows stay readable by their owner, so "forget everything" and the account export still reach them.

create or replace function public.person_facts_limits() returns trigger
language plpgsql set search_path = public as $$
begin
  -- A fact may be dated in the past, never the future, and lives one year at most from then.
  new.created_at := least(coalesce(new.created_at, now()), now());
  new.expires_at := least(coalesce(new.expires_at, new.created_at + interval '365 days'), new.created_at + interval '365 days');
  if new.expires_at <= now() then
    raise exception 'person_facts_expired' using errcode = 'check_violation';
  end if;
  -- One writer per reader at a time, or two inserts at once could each see 39.
  perform pg_advisory_xact_lock(hashtextextended('person_facts:' || new.user_id::text, 0));
  if (select count(*) from public.person_facts where user_id = new.user_id and expires_at > now()) >= 40 then
    raise exception 'person_facts_full' using errcode = 'check_violation';
  end if;
  return new;
end;
$$;

drop trigger if exists person_facts_limits on public.person_facts;
create trigger person_facts_limits before insert on public.person_facts
  for each row execute function public.person_facts_limits();
