"""Who runs the company: a chief executive named in the company's own SEC insider filings AND by Wikidata, or nobody.

Neither is enough alone. Wikidata was wrong for at least 8 of 67 scanned names when it was measured on 24 December 2026
(mostly people who had left), and a filing says only that someone held the title that day. LinkedIn is never read: Wikidata
holds the id, which the page may link to. A photo is used only from Wikimedia Commons, under a free licence, with its credit.
"""
from __future__ import annotations

import html
import json
import re
import urllib.parse
from typing import Any

from workers.company_measure.main import names_agree

WIKIDATA_URL = "https://query.wikidata.org/sparql"
COMMONS_URL = "https://commons.wikimedia.org/w/api.php"
ARTICLE = "https://en.wikipedia.org/wiki/"
QUERY = """SELECT ?ticker ?co ?ceo ?ceoLabel ?since ?img ?li ?article WHERE {
  VALUES ?ticker { %s }
  VALUES ?exch { wd:Q82059 wd:Q13677 }
  ?co p:P414 ?l . ?l ps:P414 ?exch ; pq:P249 ?ticker .
  FILTER NOT EXISTS { ?l pq:P582 ?ended }
  ?co p:P169 ?c . ?c ps:P169 ?ceo . FILTER NOT EXISTS { ?c pq:P582 ?left }
  OPTIONAL { ?c pq:P580 ?since }
  ?ceo wdt:P31 wd:Q5 .
  OPTIONAL { ?ceo wdt:P18 ?img } OPTIONAL { ?ceo wdt:P6634 ?li }
  OPTIONAL { ?article schema:about ?ceo ; schema:isPartOf <https://en.wikipedia.org/> }
  SERVICE wikibase:label { bd:serviceParam wikibase:language "en" }
}"""
_FREE = re.compile(r"^(cc0\b|public domain|pdm\b|cc by(-sa)? \d)", re.IGNORECASE)
_NEEDS_CREDIT = re.compile(r"^cc by", re.IGNORECASE)
_CC_LINK = re.compile(r"^https?://(www\.)?creativecommons\.org/licenses/by(-sa)?/")
_LINKEDIN = re.compile(r"[\w%-]{3,100}")


def wikidata_query(symbols: list[str]) -> str:
    return urllib.parse.urlencode({"query": QUERY % " ".join(json.dumps(symbol) for symbol in symbols)})


def wikidata_people(bindings: list[dict[str, Any]]) -> dict[str, dict[str, Any]]:
    """{ticker: the one current chief executive of the one company listed under it}. Two companies on a ticker, or two
    current chief executives, is no answer."""
    rows: dict[str, list[dict[str, Any]]] = {}
    for binding in bindings:
        row = {key: (binding.get(key) or {}).get("value") for key in ("ticker", "co", "ceo", "ceoLabel", "since", "img", "li", "article")}
        if row["ticker"]:
            rows.setdefault(row["ticker"], []).append(row)
    people = {}
    for ticker, found in rows.items():
        if len({row["co"] for row in found}) != 1 or len({row["ceo"] for row in found}) != 1:
            continue
        first = found[0]
        name = (first["ceoLabel"] or "").strip()
        if not name or re.fullmatch(r"Q\d+", name):  # no English name: Wikidata answers with its own number
            continue
        starts = {(row["since"] or "")[:10] for row in found}
        since = starts.pop() if len(starts) == 1 else ""
        people[ticker] = {
            "name": name,
            "wikidata": (first["ceo"] or "").rsplit("/", 1)[-1],
            # Wikidata writes a year alone as 1 January: only a full date elsewhere in the year is a day.
            "since": since[:4] if re.fullmatch(r"\d{4}-01-01", since) else since if re.fullmatch(r"\d{4}-\d{2}-\d{2}", since) else None,
            "photo": photo_file(first["img"]),
            "linkedin": first["li"] if first["li"] and _LINKEDIN.fullmatch(first["li"]) else None,
            "wikipedia": first["article"].removeprefix(ARTICLE) if (first["article"] or "").startswith(ARTICLE) else None,
        }
    return people


def photo_file(url: str | None) -> str | None:
    """"Lisa Su.jpg" from Wikidata's link to the file."""
    name = urllib.parse.unquote((url or "").rsplit("/Special:FilePath/", 1)[-1]) if "/Special:FilePath/" in (url or "") else ""
    return name.replace("_", " ").strip() or None


def commons_query(files: list[str]) -> str:
    return urllib.parse.urlencode({
        "action": "query", "titles": "|".join(f"File:{name}" for name in files), "prop": "imageinfo", "iiprop": "extmetadata|url",
        "iiextmetadatafilter": "LicenseShortName|LicenseUrl|Artist", "format": "json", "formatversion": 2,
    })


def _plain(value: str | None) -> str:
    return re.sub(r"\s+", " ", html.unescape(re.sub(r"<[^>]+>", " ", value or ""))).strip()


def photo_licences(payload: dict[str, Any]) -> dict[str, dict[str, str]]:
    """{file: its licence and credit}, only for files whose licence is free and whose required credit is known. The
    file's page and the licence's page follow from the two names, so they are not stored."""
    out = {}
    for page in (payload.get("query") or {}).get("pages") or []:
        info = (page.get("imageinfo") or [{}])[0]
        meta = {key: _plain((info.get("extmetadata") or {}).get(key, {}).get("value")) for key in ("LicenseShortName", "LicenseUrl", "Artist")}
        licence, link, credit = meta["LicenseShortName"][:40], meta["LicenseUrl"], meta["Artist"][:80]
        if not _FREE.match(licence) or not str(info.get("descriptionurl") or "").startswith("https://commons.wikimedia.org/"):
            continue
        if _NEEDS_CREDIT.match(licence) and not (credit and _CC_LINK.match(link)):
            continue
        name = str(page.get("title") or "").removeprefix("File:")
        out[name] = {"file": name, "licence": licence, **({"credit": credit} if credit else {})}
    return out


def chief_card(filed: dict[str, str] | None, known: dict[str, Any] | None, photos: dict[str, dict[str, str]]) -> dict[str, Any] | None:
    """The card's facts when the filing and Wikidata name the same person, else None. `filed` is the newest filing that
    gives someone the title: {name, filed, url}."""
    if not filed or not known or not names_agree(filed["name"], known["name"]):
        return None
    photo = photos.get(known["photo"] or "")
    return {
        "name": known["name"], "as_filed": filed["name"], "wikidata": known["wikidata"],
        **{key: known[key] for key in ("since", "wikipedia", "linkedin") if known[key]},
        **({"photo": photo} if photo else {}),
    }
