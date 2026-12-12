-- Run against the disposable migrations-from-zero database only.
begin;

insert into public.news_items (title, headline, source, published_at)
select 'snapshot fixture ' || i, 'snapshot fixture ' || i, 'Fixture', '2098-01-01'::timestamptz
from generate_series(1,125) as s(i);
insert into public.ticker_news_map (headline, source, ticker)
values ('shared headline', 'First', 'LEGACY'), ('shared headline', 'Second', 'OTHER');

do $$
declare
  prior jsonb;
  inserted integer;
begin
  select public.publish_news_tag_snapshot('[
    {"headline":"shared headline","source":"First","published_at":"2099-01-01","tickers":["NVDA","AMD","AMD"]},
    {"headline":"shared headline","source":"Second","published_at":"2099-01-01","tickers":["BHP.AX"]}
  ]') into inserted;
  select articles into prior from public.news_tag_snapshot;
  if inserted <> 2 or jsonb_array_length(prior) <> 120
    or not prior @> '[{"headline":"shared headline","source":"First","tickers":["AMD","LEGACY","NVDA"]}]'
    or not prior @> '[{"headline":"shared headline","source":"Second","tickers":["BHP.AX","OTHER"]}]'
    or (select count(*) from public.ticker_news_map where headline = 'shared headline') <> 2
  then
    raise exception 'incorrect news snapshot coverage or legacy writes';
  end if;
  perform public.publish_news_tag_snapshot('[]');
  perform public.publish_news_tag_snapshot('[{"headline":"shared headline","source":"Second","published_at":"2099-01-01","tickers":["BHP.AX"]}]');
  if prior is distinct from (select articles from public.news_tag_snapshot) then
    raise exception 'quiet or repeated publish changed the last good snapshot';
  end if;
end;
$$;

create function pg_temp.reject_news_snapshot() returns trigger language plpgsql as $$
begin
  raise exception 'fixture rejects snapshot write' using errcode = 'P9999';
end;
$$;
create trigger fail_news_snapshot before update on public.news_tag_snapshot
for each row execute function pg_temp.reject_news_snapshot();

do $$
declare prior jsonb;
begin
  select articles into prior from public.news_tag_snapshot;
  begin
    perform public.publish_news_tag_snapshot('[{"headline":"partial write fixture","source":"Test","published_at":"2100-01-01","tickers":["NVDA"]}]');
    raise exception 'expected snapshot write to fail';
  exception when sqlstate 'P9999' then
    null;
  end;
  if prior is distinct from (select articles from public.news_tag_snapshot)
     or exists (select from public.news_items where headline = 'partial write fixture') then
    raise exception 'failed publish leaked a partial write';
  end if;
end;
$$;

rollback;
