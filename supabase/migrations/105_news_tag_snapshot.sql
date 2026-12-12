-- One published generation of the shared intelligence feed. The worker publishes
-- articles and their tags in the same transaction so readers never see a partial generation.
create table public.news_tag_snapshot (
  singleton boolean primary key default true check (singleton),
  articles jsonb not null check (jsonb_typeof(articles) = 'array' and jsonb_array_length(articles) <= 120)
);

alter table public.news_tag_snapshot enable row level security;
revoke all on public.news_tag_snapshot from public, anon, authenticated;
grant select on public.news_tag_snapshot to anon, authenticated;
grant select, insert, update on public.news_tag_snapshot to service_role;
create policy "Published news snapshot" on public.news_tag_snapshot for select to anon, authenticated using (true);

create function public.publish_news_tag_snapshot(batch jsonb)
returns integer
language plpgsql
security invoker
set search_path = ''
as $$
declare
  inserted integer;
begin
  if jsonb_array_length(batch) = 0 then
    return 0;
  end if;

  perform pg_catalog.pg_advisory_xact_lock(105, 1);

  insert into public.news_items
    (title, headline, summary, source, source_domain, category, published_at, sentiment, relevance, url)
  select b.headline, b.headline, b.summary, b.source, b.source_domain, b.category,
         b.published_at, b.sentiment, b.relevance, b.url
  from jsonb_to_recordset(batch) as b(
    headline text, summary text, source text, source_domain text, category text,
    published_at timestamptz, sentiment text, relevance text, url text
  )
  on conflict (headline, source) do nothing;
  get diagnostics inserted = row_count;

  with latest as materialized (
    select id, headline, summary, source, source_domain, url, category, published_at,
           sentiment, relevance, updated_at
    from public.news_items
    order by published_at desc, id
    limit 120
  ), tag_inputs as (
    select l.id, tag.value as ticker
    from jsonb_to_recordset(batch) as b(headline text, source text, tickers jsonb)
    join latest l using (headline, source)
    cross join lateral jsonb_array_elements_text(b.tickers) as tag(value)
    union
    select l.id, tag.value
    from public.news_tag_snapshot s
    cross join lateral jsonb_to_recordset(s.articles) as old(id uuid, tickers jsonb)
    join latest l on l.id = old.id
    cross join lateral jsonb_array_elements_text(old.tickers) as tag(value)
    union
    select l.id, m.ticker
    from public.ticker_news_map m
    join latest l using (headline, source)
    where m.ticker is not null
  ), tags as (
    select id, jsonb_agg(ticker order by ticker) as tickers from tag_inputs group by id
  )
  insert into public.news_tag_snapshot (singleton, articles)
  select true, jsonb_agg(to_jsonb(l) || jsonb_build_object('tickers', coalesce(t.tickers, '[]'::jsonb))
                        order by l.published_at desc, l.id)
  from latest l left join tags t using (id)
  having count(*) > 0
  on conflict (singleton) do update set articles = excluded.articles
    where news_tag_snapshot.articles is distinct from excluded.articles;

  return inserted;
end;
$$;

revoke execute on function public.publish_news_tag_snapshot(jsonb) from public, anon, authenticated;
grant execute on function public.publish_news_tag_snapshot(jsonb) to service_role;
