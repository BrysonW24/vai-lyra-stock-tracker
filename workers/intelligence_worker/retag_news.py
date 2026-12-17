"""
One-off (row 630): remove stored news tags whose article does not name the company.

Before 0.254.0 every story was filed under all 15 tracked names. The nightly writes with
"ignore duplicates", so those rows are never corrected on their own.

    python -m workers.intelligence_worker.retag_news            # count only, writes nothing
    python -m workers.intelligence_worker.retag_news --apply    # delete the wrong tags

Uses the same matcher as the nightly. Articles are not touched; only their tags.
"""

from __future__ import annotations

import sys

from workers.intelligence_worker.relevance_engine import _default_universe, mentions_company

PAGE = 1000
DELETE_CHUNK = 100


def _every(client, table: str, columns: str) -> list[dict]:
    """Every row, in id order. Stops on an empty page: the server may return fewer than asked."""
    rows: list[dict] = []
    while True:
        page = client.table(table).select(columns).order("id").range(len(rows), len(rows) + PAGE - 1).execute().data
        if not page:
            return rows
        rows.extend(page)


def retag(client, apply: bool = False) -> dict:
    universe = _default_universe()
    summaries = {
        (row["headline"], row["source"]): row.get("summary") or ""
        for row in _every(client, "news_items", "id, headline, source, summary")
    }

    def names(ticker: str, headline: str, source: str) -> bool:
        if ticker not in universe:
            return True  # not one the matcher knows, so not one it can judge
        text = f"{headline} {summaries.get((headline, source), '')}"
        return mentions_company(text, ticker, universe[ticker]["company_name"])

    mappings = _every(client, "ticker_news_map", "id, ticker, headline, source")
    wrong = [row["id"] for row in mappings if not names(row["ticker"], row["headline"], row["source"])]
    result = {"mappings": len(mappings), "wrong": len(wrong), "snapshot_wrong": 0, "applied": apply}

    # The published snapshot keeps its own copy of the tags and carries them forward.
    try:
        snapshot = client.table("news_tag_snapshot").select("articles").execute().data
    except Exception as error:  # the table is optional (migration 105)
        result["snapshot"] = f"not read: {error}"
        snapshot = []
    articles = snapshot[0]["articles"] if snapshot else []
    cleaned = []
    for article in articles:
        kept = [t for t in article.get("tickers", []) if names(t, article["headline"], article["source"])]
        result["snapshot_wrong"] += len(article.get("tickers", [])) - len(kept)
        cleaned.append({**article, "tickers": kept})

    if apply:
        for start in range(0, len(wrong), DELETE_CHUNK):
            client.table("ticker_news_map").delete().in_("id", wrong[start : start + DELETE_CHUNK]).execute()
        if result["snapshot_wrong"]:
            client.table("news_tag_snapshot").update({"articles": cleaned}).eq("singleton", True).execute()
    return result


def main() -> None:
    from workers.stock_scanner.config import load_settings
    from workers.stock_scanner.supabase_repo import SupabaseRepository

    repo = SupabaseRepository(load_settings())
    if not repo.client:
        raise SystemExit("Supabase is not configured: nothing to do.")
    print(retag(repo.client, apply="--apply" in sys.argv[1:]))


if __name__ == "__main__":
    main()
