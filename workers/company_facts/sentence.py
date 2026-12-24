"""What a company does, in one plain sentence from its own annual report. The rules here decide; a model only drafts.

A sentence is kept only when every one of these holds (`why_refused`):
  * the passage it came from is really in the report's own description of the business;
  * the passage says what the company does now, not what it plans, stopped or may do;
  * every meaningful word of the sentence is in that passage, so a product or a customer cannot be made up;
  * its first word is what the passage says the company does ("Makes" needs "we make", "manufactures", "a producer of");
  * it has no figure, no praise, no advice, and does not speak as the company.
A second, different model must then agree (main.py). When any step fails there is no sentence.
"""
from __future__ import annotations

import html
import re

from workers.filing_summaries.guard import _ADVICE, fold

MIN_CHARS = 25
MAX_CHARS = 120
MIN_QUOTE = 30
MAX_QUOTE = 240
SECTION_CHARS = 7_000  # about 1,700 tokens: the free models' daily allowance is shared with Lyra's other jobs

_DROP_BLOCKS = re.compile(r"<(script|style|head|ix:header)\b.*?</\1>", re.IGNORECASE | re.DOTALL)
_TAGS = re.compile(r"<[^>]+>")
_SPACE = re.compile(r"\s+")
_START = {
    "10-K": re.compile(r"item\s*1\s*[.:\-]?\s*(?:description of\s+)?business\b", re.IGNORECASE),
    "20-F": re.compile(r"item\s*4\s*[.:\-]?\s*information on the company\b", re.IGNORECASE),
}
_END = {
    "10-K": re.compile(r"item\s*1a\s*[.:\-]?\s*risk factors", re.IGNORECASE),
    "20-F": re.compile(r"item\s*(?:4a|5)\s*[.:\-]?\s*(?:unresolved|operating and financial)", re.IGNORECASE),
}

_WORD = re.compile(r"[a-z]+(?:'[a-z]+)?")
_SMALL = frozenset(
    "a an and or the of for to in on by with from that which who whose its it their them they as at into is are be used use "
    "using such other including like also through across over between around both more than".split()
)
# What the first word claims -> the things any one of which the passage must say the company does.
_OPENERS = {
    "makes": "make manufacture produce build",
    "builds": "build construct manufacture make",
    "designs": "design",
    "develops": "develop",
    "sells": "sell",
    "provides": "provide offer deliver",
    "offers": "offer provide",
    "supplies": "supply provide",
    "runs": "run operate",
    "operates": "operate",
    "owns": "own",
    "rents": "rent lease",
    "helps": "help enable allow",
}
_DOER = r"(?:\b(?:we|company|and|or|also|in|currently|primarily|principally|mainly)\s+|,\s*)"
_PRAISE = re.compile(
    r"\b(leading|leader|best|largest|biggest|premier|innovat\w*|unique|trusted|world|global(?:ly)?|first|only|cutting|state-of-the-art|"
    r"revolution\w*|superior|advanced|pioneer\w*|fast(?:est)?|powerful|next-generation|mission)\b",
    re.IGNORECASE,
)
_AS_COMPANY = re.compile(r"\b(we|our|ours|us|you|your)\b", re.IGNORECASE)
_NOT_NOW = re.compile(
    r"\b(no longer|formerly|previously|used to|discontinu\w*|divest\w*|plans? to|intends? to|expects? to|seeks? to|aims? to|"
    r"may|might|could|would|will|if|competitors?|do(?:es)? not)\b",
    re.IGNORECASE,
)


def plain_text(raw: str) -> str:
    text = html.unescape(_TAGS.sub(" ", _DROP_BLOCKS.sub(" ", raw)))
    return _SPACE.sub(" ", text).strip()


def business_section(raw: str, form: str) -> str | None:
    """The report's own description of the business. A report names the section in its contents and in passing too, so
    the longest stretch between a start and the next section's heading is the section itself."""
    if form not in _START:
        return None
    text = plain_text(raw)
    ends = [match.start() for match in _END[form].finditer(text)]
    best = ""
    for match in _START[form].finditer(text):
        end = next((at for at in ends if at > match.end()), None)
        if end is not None and end - match.end() > len(best):
            best = text[match.end():end]
    return best[:SECTION_CHARS] if len(best) >= 1_000 else None


def stem(word: str) -> str:
    word = word.split("'")[0]
    if word.endswith("ies") and len(word) > 4:
        return word[:-3] + "y"
    for ending in ("ing", "ers", "er", "ed", "es", "s", "e"):
        if word.endswith(ending) and len(word) - len(ending) >= 3 and not (ending == "s" and word.endswith("ss")):
            return word[: -len(ending)]
    return word


def words_not_in(sentence: str, quote: str) -> list[str]:
    """The sentence's meaningful words, past its first, that the passage does not contain."""
    said = {stem(word) for word in _WORD.findall(fold(quote))}
    return [word for word in _WORD.findall(fold(sentence))[1:] if word not in _SMALL and stem(word) not in said]


def says_it_does(opener: str, quote: str) -> bool:
    """Whether the passage has the company doing what the first word claims: "we design", "designs", "a designer of". A
    word that only shares the root does not count: "design software", "for designers", "our own", "operating systems"."""
    for verb in _OPENERS[opener].split():
        root = verb[:-1] if verb[-1] in "ey" else verb
        does, doing, doer = (f"{root}ies", f"{verb}ing", f"{root}ier") if verb.endswith("y") else (f"{verb}s", f"{root}ing", f"{root}[eo]r")
        if re.search(rf"{_DOER}(?:{verb}|{doing})\b(?! (?:systems?|software|tools?|services?)\b)|\b{does}\b|\b{doer} of\b", fold(quote)):
            return True
    return opener == "sells" and "sale of" in fold(quote)


def why_refused(sentence: str, quote: str, section: str) -> str | None:
    """Why this sentence may not be shown, as a public-safe label, or None when it may."""
    sentence, quote = sentence.strip(), quote.strip()
    if not MIN_CHARS <= len(sentence) <= MAX_CHARS:
        return "sentence_length"
    if not sentence.endswith(".") or sentence.count(".") != 1 or not sentence[0].isupper():
        return "not_one_sentence"
    if not MIN_QUOTE <= len(quote) <= MAX_QUOTE:
        return "quote_length"
    if fold(quote) not in fold(section):
        return "quote_not_in_report"
    if _NOT_NOW.search(quote):
        return "quote_not_about_now"
    if re.search(r"\d", sentence):
        return "figure"
    if _PRAISE.search(sentence):
        return "praise"
    if _AS_COMPANY.search(sentence):
        return "speaks_as_company"
    if _ADVICE.search(sentence):
        return "advice"
    opener = _WORD.findall(fold(sentence))[0]
    if opener not in _OPENERS:
        return "first_word"
    if not says_it_does(opener, quote):
        return "first_word_not_in_quote"
    if words_not_in(sentence, quote):
        return "words_not_in_quote"
    return None
