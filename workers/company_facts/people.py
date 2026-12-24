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
QUERY = """SELECT ?ticker ?co ?ceo ?ceoLabel ?since ?precision ?img ?li ?article WHERE {
  VALUES ?ticker { %s }
  VALUES ?exch { wd:Q82059 wd:Q13677 }
  ?co p:P414 ?l . ?l ps:P414 ?exch ; pq:P249 ?ticker .
  FILTER NOT EXISTS { ?l pq:P582 ?ended }
  ?co p:P169 ?c . ?c ps:P169 ?ceo . FILTER NOT EXISTS { ?c pq:P582 ?left }
  OPTIONAL { ?c pqv:P580 ?start . ?start wikibase:timeValue ?since ; wikibase:timePrecision ?precision }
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
        row = {key: (binding.get(key) or {}).get("value") for key in ("ticker", "co", "ceo", "ceoLabel", "since", "precision", "img", "li", "article")}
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
        starts = {start_date(row["since"], row["precision"]) for row in found}
        people[ticker] = {
            "name": name,
            "wikidata": (first["ceo"] or "").rsplit("/", 1)[-1],
            "since": starts.pop() if len(starts) == 1 else None,
            "photo": photo_file(first["img"]),
            "linkedin": first["li"] if first["li"] and _LINKEDIN.fullmatch(first["li"]) else None,
            "wikipedia": first["article"].removeprefix(ARTICLE) if (first["article"] or "").startswith(ARTICLE) else None,
        }
    return people


def start_date(value: str | None, precision: str | None) -> str | None:
    """"2014", "2017-07" or "2014-10-08": only as much of the date as Wikidata says it knows. It writes a year alone as
    1 January and a month alone as the 1st, so without its precision (9 a year, 10 a month, 11 a day) there is no date."""
    length = {"9": 4, "10": 7, "11": 10}.get(precision or "")
    return value[:length] if length and re.match(r"\d{4}-\d{2}-\d{2}T", value or "") else None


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


def photo_licences(payload: dict[str, Any] | None) -> dict[str, dict[str, str]] | None:
    """{file: its licence and credit}, only for files whose licence is free and whose required credit is known. The
    file's page and the licence's page follow from the two names, so they are not stored. None when Commons did not answer."""
    if not isinstance((payload or {}).get("query"), dict):
        return None
    out = {}
    for page in payload["query"].get("pages") or []:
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


def chief_card(
    filed: dict[str, Any] | None, known: dict[str, Any] | None, photos: dict[str, dict[str, str]] | None, before: dict[str, Any] | None = None,
) -> dict[str, Any] | None:
    """The card's facts when the filing and Wikidata name the same person, else None. `filed` is the newest filing that
    gives someone the title: {name, filed, url, first, co}, `co` when it says co-chief executive, `first` the oldest one seen that gives it to the same person. A
    start date later than that is wrong and is left out. `photos` is None when Commons did not answer: the photo stored
    `before` then stays, while it is still the same person and file."""
    if not filed or not known or not names_agree(filed["name"], known["name"]):
        return None
    if photos is None:
        old = (before or {}).get("photo") or {}
        photo = old if (before or {}).get("wikidata") == known["wikidata"] and old.get("file") == known["photo"] else None
    else:
        photo = photos.get(known["photo"] or "")
    since = known["since"]
    if since and since > filed["first"][:len(since)]:
        since = None
    return {
        "name": known["name"], "as_filed": filed["name"], "first": filed["first"], "wikidata": known["wikidata"],
        **({"co": True} if filed["co"] else {}), **({"since": since} if since else {}), **{key: known[key] for key in ("wikipedia", "linkedin") if known[key]},
        **({"photo": photo} if photo else {}),
    }
