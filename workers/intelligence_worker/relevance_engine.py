"""
Deterministic relevance scoring and ticker mapping.

Maps a news item to one or more tickers + relevance level ('high'|'medium'|'low').
Scores based on symbol/company-name match, category weight, and recency.
"""

from __future__ import annotations

import re
from collections.abc import Mapping
from datetime import datetime, timezone

from workers.intelligence_worker.company_names import MESSAGE_NAMES, SAME_COMPANY, Names, how_named, prepared


def map_news_to_tickers(
    headline: str,
    summary: str,
    source_domain: str,
    published_at: datetime,
    universe: dict[str, dict] | None = None,
    companies: Mapping[str, Names] | None = None,
) -> list[tuple[str, str, int]]:
    """
    Map a news item to relevant ticker symbols.

    Returns: list of (ticker, relevance_level, relevance_score)
    where relevance_level is 'high' | 'medium' | 'low'
    and relevance_score is 0-100.

    `companies` are the other scanned companies (company_names.companies_from), looked for by the stricter rule
    there. `universe` keeps its own rule, so what the Telegram reads take their stories from does not move.
    """
    if universe is None:
        universe = _default_universe()

    original = headline + " " + summary
    text = original.upper()
    matched = []

    # Try to match each ticker in universe
    for symbol, info in universe.items():
        # Row 630: only a story that names the company is about it. The category and recency weights
        # used to give every name a score above zero, so every story was filed under all 15 names
        # (a Johnson Outdoors story showed as NVDA news).
        if not mentions_company(original, symbol, info.get("company_name", "")):
            continue
        score = _compute_relevance_score(
            text=text,
            symbol=symbol,
            company_name=info.get("company_name", ""),
            category=_infer_category(headline),
            published_at=published_at,
        )

        if score > 0:
            matched.append((symbol, _level(score), score))

    if companies:
        strict = prepared(headline, summary)
        matched += [(share, *found) for share, main in SAME_COMPANY.items() if share in companies for symbol, *found in matched if symbol == main]
        for symbol, company in companies.items():
            if symbol in SAME_COMPANY:
                continue
            by_ticker, by_name = how_named(strict, company)
            if by_ticker or by_name:
                score = _score(by_ticker, by_name, _infer_category(headline), published_at)
                matched.append((symbol, _level(score), score))

    # Sort by score descending
    matched.sort(key=lambda x: x[2], reverse=True)

    return matched


def _level(score: int) -> str:
    return "high" if score >= 75 else ("medium" if score >= 50 else "low")


# Everyday phrases that use a company name as a word. Capitalised at the start of a sentence they
# would otherwise read as the company.
_ORDINARY_PHRASES = {
    "APPLE": r"\bbig apple\b|\bapple (?:juice|pie|cider|sauce|orchard|tree|crop|harvest|grower)s?\b",
    "AMAZON": r"\bamazon (?:rainforest|rain forest|river|basin|jungle)\b",
    "META": r"\bmeta[- ](?:analys[ie]s|description|tag|trend)s?\b",
}


def mentions_company(text: str, symbol: str, company_name: str) -> bool:
    """True when the text names this company: its ticker as a whole word in capitals (NOW, SNOW and
    META are also ordinary words, so "now" or "snow" never count), or its company name as a whole word
    written as a name, starting with a capital ("Snowflake", "SNOWFLAKE", "Meta"). Several company
    names are ordinary words too (meta, apple, amazon, snowflake), so "the meta trend" or "apple
    prices" in lower case never count."""
    ordinary = _ORDINARY_PHRASES.get(company_name.upper())
    if ordinary:
        # "Apple juice..." opens with a capital too, so take the everyday phrase out first.
        text = re.sub(ordinary, " ", text, flags=re.IGNORECASE)
    if symbol and re.search(rf"(?<![A-Za-z0-9]){re.escape(symbol)}(?![A-Za-z0-9])", text):
        return True
    if company_name:
        name = re.compile(rf"(?<![A-Za-z0-9]){re.escape(company_name)}(?![A-Za-z0-9])", re.IGNORECASE)
        if any(found.group(0)[0].isupper() for found in name.finditer(text)):
            return True
    return False


def _compute_relevance_score(
    text: str,
    symbol: str,
    company_name: str,
    category: str,
    published_at: datetime,
) -> int:
    """
    Compute relevance score 0-100.

    Based on:
    - Symbol match (exact): +50
    - Company name match: +30
    - Category weight: +15-25
    - Recency: +0-5 (more recent = higher)
    """
    return _score(symbol in text, bool(company_name) and company_name.upper() in text, category, published_at)


def _score(by_ticker: bool, by_name: bool, category: str, published_at: datetime) -> int:
    # A ticker is the surest sign.
    score = (50 if by_ticker else 0) + (30 if by_name else 0)

    # Category weight
    category_weights = {
        "Earnings": 25,
        "Product launch": 20,
        "AI announcement": 20,
        "Analyst upgrade": 15,
        "Analyst downgrade": 15,
        "Partnership": 15,
        "Regulatory": 10,
        "Litigation": 10,
        "M&A": 15,
        "Guidance": 20,
        "Macro": 5,
    }
    score += category_weights.get(category, 5)

    # Recency boost (last 24 hours = +5, last 7 days = +3, older = +0)
    now = datetime.now(timezone.utc)
    days_old = (now - published_at).days
    if days_old == 0:
        score += 5
    elif days_old <= 7:
        score += 3

    return min(score, 100)


def _infer_category(headline: str) -> str:
    """Infer news category from headline keywords."""
    headline_lower = headline.lower()

    if any(word in headline_lower for word in ["earnings", "q1", "q2", "q3", "q4", "revenue", "guidance", "eps"]):
        return "Earnings"
    elif any(word in headline_lower for word in ["upgrade", "outperform", "conviction buy"]):
        return "Analyst upgrade"
    elif any(word in headline_lower for word in ["downgrade", "underperform", "equal weight", "sell"]):
        return "Analyst downgrade"
    elif any(word in headline_lower for word in ["partnership", "collaboration", "integr"]):
        return "Partnership"
    elif any(word in headline_lower for word in ["launch", "announce", "release", "unveil"]):
        return "Product launch"
    elif any(word in headline_lower for word in ["ai", "artificial", "machine learning", "llm", "copilot"]):
        return "AI announcement"
    elif any(word in headline_lower for word in ["regulate", "compliance", "fda", "doe", "ftc", "antitrust"]):
        return "Regulatory"
    elif any(word in headline_lower for word in ["lawsuit", "settlement", "litigation", "probe"]):
        return "Litigation"
    elif any(word in headline_lower for word in ["merger", "acquisition", "acquire", "m&a"]):
        return "M&A"
    elif any(word in headline_lower for word in ["guidance"]):
        return "Guidance"
    elif any(word in headline_lower for word in ["macro", "fed", "interest rate", "inflation"]):
        return "Macro"
    else:
        return "News"


def _default_universe() -> dict[str, dict]:
    """The companies the Telegram reads take stored news about, by the word each is looked for by."""
    return {symbol: {"company_name": name} for symbol, name in MESSAGE_NAMES.items()}
