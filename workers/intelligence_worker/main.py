"""
Horizon-2 NEWS INTELLIGENCE orchestrator.

Coordinates fetching, scoring, and persistence of company news.
Entry point: run_intelligence_worker(settings, repo).
"""

from __future__ import annotations

import logging
import os
from datetime import datetime, timezone
from typing import Any

from workers.finnhub_http import skip_without_key
from workers.intelligence_worker.company_names import MESSAGE_NAMES, SAME_COMPANY, Names, companies_from
from workers.intelligence_worker.hype_engine import build_hype_map, compute_hype_per_ticker
from workers.intelligence_worker.news_provider import create_news_provider
from workers.intelligence_worker.relevance_engine import map_news_to_tickers
from workers.intelligence_worker.sentiment_engine import score_sentiment
from workers.stock_scanner.config import Settings
from workers.stock_scanner.supabase_repo import SupabaseRepository

logger = logging.getLogger(__name__)


def run_intelligence_worker(settings: Settings, repo: SupabaseRepository) -> dict[str, Any]:
    """
    Run the intelligence worker: fetch news, score, and persist.

    Returns a summary dict with counts.
    """
    try:
        summary = {
            "status": "running",
            "news_items_fetched": 0,
            "news_items_persisted": 0,
            "hype_scores_computed": 0,
            "tickers_processed": 0,
            "error": None,
        }

        # Load active tickers
        tickers = repo.load_active_tickers()
        if not tickers:
            logger.warning("No active tickers to process")
            summary["status"] = "no_tickers"
            return summary

        summary["tickers_processed"] = len(tickers)
        logger.info(f"Processing {len(tickers)} active tickers")

        # Create news provider (Finnhub or Demo)
        provider = create_news_provider()

        # Fetch news for each ticker
        all_news = []
        answered: list[str] = []
        fetch_errors = 0
        for ticker in tickers:
            try:
                news_items = provider.fetch_company_news(ticker.symbol, days=7)
                all_news.extend(news_items)
                answered.append(ticker.symbol)
                logger.info(f"Fetched {len(news_items)} news items for {ticker.symbol}")
            except Exception as e:
                logger.error(f"Failed to fetch news for {ticker.symbol}: {e}")
                fetch_errors += 1
                continue

        summary["news_items_fetched"] = len(all_news)
        if not all_news:
            # A live provider that returns nothing for the whole universe over a week has not
            # found a quiet news week - its calls are failing (bad key, rate limit, outage). The
            # per-ticker errors are already logged above; make the run say so instead of
            # reporting a harmless-looking "no_news".
            if getattr(provider, "is_live", False):
                summary["status"] = "failed"
                summary["error"] = (
                    f"the live news provider returned 0 items for all {len(tickers)} tickers - "
                    "every call failed or came back empty (see the warnings above)"
                )
                logger.error(summary["error"])
                return summary
            logger.warning("No news items fetched")
            summary["status"] = "no_news"
            return summary

        # Score sentiment and relevance
        companies = companies_from(tickers)
        scored_items = _score_news_items(all_news, companies)

        # Persist to Supabase ONLY when the source is live (mirror events_worker). The demo
        # provider (used when FINNHUB_API_KEY is unset) returns FABRICATED items; persisting
        # those to the live news_items / hype_scores tables would surface invented analyst
        # calls and price targets on /intelligence as if real. The demo run still fetches +
        # scores for shape, but writes nothing.
        persisted_count = 0
        hype_count = 0
        save_failures: list[str] = []
        # Keep this off for now: with it on, ticker_news_map gets no new tags, so stock pages get no new stories of their own.
        snapshot_enabled = os.getenv("ENABLE_NEWS_TAG_SNAPSHOT") == "true"
        if provider.is_live:
            if snapshot_enabled and fetch_errors:
                save_failures.append("news tag snapshot kept: provider fetch incomplete")
            else:
                # The messages read the snapshot whole, so it holds the names they may take news about and no others.
                to_save = [item for item in scored_items if item["ticker"] in MESSAGE_NAMES] if snapshot_enabled else scored_items
                persisted_count = _persist_news_to_supabase(repo, to_save, save_failures, snapshot=snapshot_enabled)
            hype_count = _compute_and_persist_hype(repo, all_news, companies, answered)
        elif repo.enabled:
            logger.info("demo news provider (no FINNHUB_API_KEY) - fetched for shape, NOT persisted to live tables")
        summary["news_items_persisted"] = persisted_count
        summary["hype_scores_computed"] = hype_count

        # Nothing added is a failure when the database refused a write, and a pass when it already has every story
        # (_check_already_stored): the 23:40 UTC read can come an hour after the nightly one, on a holiday with no news.
        # Only holds for a LIVE provider: a demo run deliberately persists nothing (see above).
        if repo.enabled and provider.is_live and len(scored_items) > 0 and persisted_count == 0 and not snapshot_enabled:
            if save_failures:
                summary["status"] = "failed"
                summary["error"] = (
                    f"fetched {len(all_news)} news items but persisted 0 - {len(save_failures)} save step(s) failed: {save_failures[0]}"
                )
                logger.error(summary["error"])
                return summary
            newest = max(item["published_at"] for item in scored_items)
            logger.info(f"Nothing new: the database already has every story in this read. The newest was published at {newest}")

        # Part of the night saved and part did not: stored either way, but not a success, and the count says how much.
        if save_failures:
            summary["status"] = "failed"
            summary["error"] = f"{len(save_failures)} save step(s) failed after {persisted_count} news items were stored: {save_failures[0]}"
            logger.error(summary["error"])
            return summary

        # What arrived is stored either way; a night where most calls were refused is not a success.
        if fetch_errors * 2 > len(tickers):
            summary["status"] = "failed"
            summary["error"] = f"news fetch failed for {fetch_errors} of {len(tickers)} tickers"
            logger.error(summary["error"])
            return summary

        summary["status"] = "success"
        logger.info(f"Intelligence worker completed: {summary}")
        return summary

    except Exception as e:
        logger.error(f"Intelligence worker failed: {e}", exc_info=True)
        return {
            "status": "failed",
            "error": str(e),
            "news_items_fetched": 0,
            "news_items_persisted": 0,
            "hype_scores_computed": 0,
            "tickers_processed": 0,
        }


def _score_news_items(
    news_items: list,
    companies: dict[str, Names] | None = None,
) -> list[dict[str, Any]]:
    """
    Score each news item: sentiment, relevance, mapping to tickers.

    Returns list of dicts with all scoring attached.
    """
    scored = []

    for item in news_items:
        # Score sentiment
        sentiment, sentiment_score = score_sentiment(item.headline + " " + item.summary)

        # Map to tickers and compute relevance
        ticker_matches = map_news_to_tickers(
            headline=item.headline,
            summary=item.summary,
            source_domain=item.source_domain,
            published_at=item.published_at,
            companies=companies,
        )

        # Create a record for each ticker match
        for ticker, relevance_level, relevance_score in ticker_matches:
            record = {
                "headline": item.headline,
                "summary": item.summary,
                "source": item.source,
                "source_domain": item.source_domain,
                "category": item.category,
                "published_at": item.published_at.isoformat(),
                "ticker": ticker,
                "sentiment": sentiment,
                "sentiment_score": sentiment_score,
                "relevance": relevance_level,
                "relevance_score": relevance_score,
                "url": item.url,
            }
            scored.append(record)

    return scored


# One upsert of thousands of rows runs past the database's statement timeout (57014) and writes none of
# them (row 630: news_items had 5,583 rows a day, ticker_news_map had none, ever). A small chunk finishes
# well inside it. A chunk that fails is counted, the rest still go, and the run is then marked failed.
NEWS_UPSERT_CHUNK = 200


def _save_in_chunks(rows: list[dict[str, Any]], save: Any, label: str, failures: list[str], size: int = NEWS_UPSERT_CHUNK) -> int:
    """Calls `save(chunk)` for each chunk of `size` rows; returns rows saved. A failed chunk adds one line to `failures`."""
    saved = 0
    for start in range(0, len(rows), size):
        chunk = rows[start : start + size]
        try:
            result = save(chunk)
            saved += len(result.data) if getattr(result, "data", None) is not None else len(chunk)
        except Exception as error:  # noqa: BLE001 - one bad chunk must not lose the rest, and must not be hidden
            failures.append(f"{label}: {len(chunk)} rows from {start} not saved ({error})")
            logger.error(failures[-1])
    return saved


def _check_already_stored(client: Any, records: list[dict[str, Any]], failures: list[str]) -> None:
    """
    Every write was accepted and none added a story. That is what the database answers when it has them all, so the
    newest story of each write is looked up. One that is not there, or cannot be looked up, adds one line to `failures`.
    """
    for start in range(0, len(records), NEWS_UPSERT_CHUNK):
        newest = max(records[start : start + NEWS_UPSERT_CHUNK], key=lambda record: record["published_at"])
        try:
            found = client.table("news_items").select("id").eq("headline", newest["headline"]).eq("source", newest["source"]).limit(1).execute()
            problem = None if found.data else "the database accepted the stories but does not have them"
        except Exception as error:  # noqa: BLE001 - not known to be stored is never "nothing new"
            problem = f"could not check that the stories are already saved ({error})"
        if problem:
            failures.append(f"news_items: {problem}")
            logger.error(failures[-1])
            return


def _persist_news_to_supabase(
    repo: SupabaseRepository,
    scored_items: list[dict[str, Any]],
    failures: list[str] | None = None,
    *,
    snapshot: bool = False,
) -> int:
    """
    Persist scored news items to Supabase.

    Returns count of persisted items.
    """
    if not repo.enabled or not scored_items:
        return 0
    failures = failures if failures is not None else []

    try:
        client = repo.client
        if not client:
            failures.append("news_items: no database connection, so nothing was saved")
            return 0

        # Persist news_items table. scored_items has one entry per (article, matched ticker), and
        # one upsert batch may not name the same conflict key twice, so keep one per article.
        articles: dict[tuple, dict] = {}
        for item in scored_items:
            record = {
                # 014 created `title` NOT NULL and the app has since moved to `headline`.
                "title": item["headline"],
                "headline": item["headline"],
                "summary": item["summary"],
                "source": item["source"],
                "source_domain": item["source_domain"],
                "category": item["category"],
                "published_at": item["published_at"],
                "sentiment": item["sentiment"],
                "relevance": item["relevance"],
                "url": item["url"],
            }
            # A story tagged to a message name keeps the relevance that name gives it, whoever else it names.
            if (item["headline"], item["source"]) not in articles or item["ticker"] in MESSAGE_NAMES:
                articles[(item["headline"], item["source"])] = record
        records = list(articles.values())

        if snapshot:
            tickers_by_article: dict[tuple, set[str]] = {}
            for item in scored_items:
                key = (item["headline"], item["source"])
                tickers_by_article.setdefault(key, set()).add(item["ticker"])
            batch = [{**article, "tickers": sorted(tickers_by_article[key])} for key, article in articles.items()]
            result = client.rpc("publish_news_tag_snapshot", {"batch": batch}).execute()
            if type(result.data) is not int or result.data < 0:
                raise RuntimeError("invalid snapshot publish acknowledgement")
            logger.info("Published bounded news tag snapshot (%d new articles)", result.data)
            return result.data

        if records:
            saved = _save_in_chunks(
                records,
                lambda chunk: client.table("news_items").upsert(chunk, on_conflict="headline,source", ignore_duplicates=True).execute(),
                "news_items",
                failures,
            )
            logger.info(f"Persisted {saved} of {len(records)} news items to Supabase")

            # Build ticker_news_map
            ticker_news: dict[tuple, dict] = {}
            for item in scored_items:
                ticker_news[(item["ticker"], item["headline"], item["source"])] = {
                    "ticker": item["ticker"],
                    "headline": item["headline"],
                    "source": item["source"],
                    "relevance": item["relevance"],
                    "relevance_score": item["relevance_score"],
                    "sentiment": item["sentiment"],
                    "sentiment_score": item["sentiment_score"],
                    "published_at": item["published_at"],
                }

            if ticker_news:
                ticker_rows = list(ticker_news.values())
                # Each row has one (ticker, headline, source) - deduped above - and never a news_id or symbol,
                # so the other unique index, (news_id, symbol), sees only NULLs and cannot clash.
                tagged = _save_in_chunks(
                    ticker_rows,
                    lambda chunk: client.table("ticker_news_map").upsert(chunk, on_conflict="ticker,headline,source", ignore_duplicates=True).execute(),
                    "ticker_news_map",
                    failures,
                )
                logger.info(f"Persisted {tagged} of {len(ticker_rows)} ticker_news_map entries")

            if saved == 0 and not failures:
                _check_already_stored(client, records, failures)

            return saved
        return 0
    except Exception as e:
        failures.append(f"news_items: persistence stopped before all batches completed ({e})")
        logger.error(f"Failed to persist news to Supabase: {e}")
        return 0


def _compute_and_persist_hype(
    repo: SupabaseRepository,
    news_items: list,
    companies: dict[str, Names] | None = None,
    answered: list[str] | None = None,
) -> int:
    """
    Count each ticker's relevant stories from this read and persist to Supabase (no score, trend or sentiment).
    A company in `answered` with no story is written as nought, so an old count never stands for this read, and its
    page can say which days were read.

    Returns count of hype scores computed.
    """
    if not repo.enabled or not news_items:
        return 0

    try:
        # Group news by ticker
        ticker_to_items = {}
        # A story Finnhub gave for several companies is one story, so it is counted once for each it names.
        for item in {(item.headline, item.source): item for item in news_items}.values():
            # Map to all relevant tickers
            matches = map_news_to_tickers(
                headline=item.headline,
                summary=item.summary,
                source_domain=item.source_domain,
                published_at=item.published_at,
                companies=companies,
            )
            for ticker, relevance, score in matches:
                if ticker in SAME_COMPANY:
                    continue  # one company is counted once
                if ticker not in ticker_to_items:
                    ticker_to_items[ticker] = []
                ticker_to_items[ticker].append((ticker, relevance, score))

        for symbol in answered or []:
            if symbol not in SAME_COMPANY:
                ticker_to_items.setdefault(symbol, [])

        # Compute hype per ticker
        hype_map = build_hype_map(ticker_to_items)

        # Persist hype_scores table
        records = []
        for ticker, hype_score in hype_map.items():
            record = {
                "ticker": ticker,
                # Always null: written explicitly so an old invented score or trend is overwritten.
                "hype_score": hype_score.hype_score,
                "recent_count": hype_score.recent_count,
                "positive_pct": hype_score.positive_pct,
                "trend": hype_score.trend,
                "computed_at": datetime.now(timezone.utc).isoformat(),
            }
            records.append(record)

        if records:
            client = repo.client
            if client:
                client.table("hype_scores").upsert(records, on_conflict="ticker").execute()
                logger.info(f"Persisted {len(records)} hype_scores to Supabase")

            return len(records)
        return 0

    except Exception as e:
        logger.error(f"Failed to compute/persist hype scores: {e}")
        return 0


def main() -> None:
    """CLI entrypoint so the scheduler can actually run this worker.

    (The run_* orchestrator existed with no caller - `python -m
    workers.intelligence_worker.main`, scheduled by nightly-maintenance.yml, is the fix.)
    """
    from workers.stock_scanner.config import load_settings

    logging.basicConfig(level=logging.INFO, format="%(asctime)s %(name)s %(levelname)s %(message)s")
    settings = load_settings()
    repo = SupabaseRepository(settings)
    if skip_without_key("Intelligence", repo):
        return
    summary = run_intelligence_worker(settings, repo)
    # Fail on anything that is not an explicit good outcome - == "failed" left unknown
    # statuses (like a fatal handler returning "error") exiting 0 under a green step.
    if summary.get("status") not in ("success", "no_tickers", "no_news"):
        raise SystemExit("intelligence worker failed: " + str(summary.get("error") or summary.get("status")))


if __name__ == "__main__":
    main()
