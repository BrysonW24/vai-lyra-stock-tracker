/**
 * Lays an Ask answer out for reading, the way the Telegram reads are: the answer in a line, then up to three
 * short parts, each under a label with one emoji (the founder, 21 Dec 2026: the answers were unformatted blocks).
 *
 * It only arranges. Every word and figure is the checked answer's own and stays in its own order; the one thing
 * added is a part's label, from the list below. So nothing here can add a claim, and every free model gets the
 * same layout without being asked for one.
 */

export interface AnswerItem {
  /** "Score" of "Score: 78". Null when the line has no short label. */
  label: string | null;
  text: string;
}

export interface AnswerPart {
  emoji: string | null;
  label: string | null;
  /** The label came from the list below, not from the answer. */
  added: boolean;
  /** Sentences, one to a line. */
  lines: string[];
  items: AnswerItem[];
}

export interface AnswerShape {
  lead: string | null;
  parts: AnswerPart[];
  /** When the figures were read, set small at the foot. */
  asOf: string[];
}

/**
 * What a part can be about. The emoji are the ones Lyra's Telegram messages already use for the same thing
 * (daily_read.py, briefing_text.py, telegram-templates.ts), so one emoji means one thing everywhere.
 * The first match wins, so the narrow subjects come before the broad ones.
 */
const TOPICS: { emoji: string; label: string; about: RegExp }[] = [
  { emoji: '⚠️', label: 'Tight points', about: /\b(?:tight points?|bottleneck|choke ?point|squeeze|supply constraints?|points? of failure)\b/i },
  { emoji: '⚠️', label: 'Risks', about: /\b(?:the catch|vulnerab\w+|risks?|could (?:break|go wrong|stall))\b/i },
  { emoji: '⛏️', label: 'Raw materials', about: /\b(?:raw[- ]materials?|runs on)\b/i },
  { emoji: '📰', label: 'News', about: /\b(?:headlines?|in the news|news (?:item|stor)\w*)\b/i },
  { emoji: '🏛️', label: 'Government money', about: /\b(?:government (?:contract|award|work)|Department of|USAspending)\b/i },
  { emoji: '🐋', label: 'Insider trades', about: /\b(?:insiders?|C[EFO]O|chief (?:financial|executive|operating) officer)\b/i },
  { emoji: '📜', label: 'Filings', about: /\b(?:10-[QK]|SEC filings?|quarterly report|annual report)\b/i },
  { emoji: '📅', label: 'Dates', about: /\b(?:calendar|earnings (?:on|date)|quarterly earnings|catalysts?|reports? next)\b/i },
  { emoji: '💼', label: 'Your book', about: /\byour (?:holdings?|portfolio|book|positions?|trades?)\b/i },
  { emoji: '👀', label: 'Your watchlist', about: /\byour watch ?list\b/i },
  { emoji: '🧩', label: 'Companies', about: /\b(?:[Cc]ompanies|listed names|[Ll]inks (?:\w+ ){0,3}to [A-Z])/ },
  { emoji: '🎯', label: 'Setup', about: /\b(?:scor(?:e|es|ing)|RSI|MACD|setups?|volume ratio|reset band)\b/i },
  { emoji: '🌐', label: 'Market', about: /\b(?:US (?:markets?|shares)|market regime|markets? (?:is|are|was|were|rose|fell)|S&P ?500|Nasdaq|VIX|yields?|ten-year|10-?Y(?:ear)?)\b/i },
];
type Topic = (typeof TOPICS)[number];

/** More parts than this is a page, not an answer: what is left over follows without a label. */
const MOST_PARTS = 3;
/** Longer than this is a sentence that opens a list, not a label. */
const LABEL_LENGTH = 32;

/** Every subject a line names. "Note that none of the companies are on the scan" is an aside, not a part about companies. */
function topicsIn(line: string): Topic[] {
  // Models write "10-Q" with a hyphen that does not break.
  const text = line.replace(/[\u2010\u2011]/g, '-');
  return /^(?:please )?note\b/i.test(text) ? [] : TOPICS.filter(({ about }) => about.test(text));
}
const topicOf = (line: string): Topic | null => topicsIn(line)[0] ?? null;

const said = (part: AnswerPart): string[] => [...part.lines, ...part.items.map((x) => `${x.label ?? ''} ${x.text}`)];

/** "It has no list of insider trades" is not a part about insider trades. "RSI is not in the band" is still about the setup. */
const DENIES = /\b(?:no|not|none|nothing|cannot|without)\b|n['\u2019]t\b/i;
/** Named in passing beside almost any other subject, so it does not make a part one of two. */
const BROAD = 'Companies';

/** The same said of the data: "There are no insider trades", "the cash rate is not included". */
const HAS_NONE = /^(?:no,? I\b|no\b|there (?:is|are) (?:no|not)\b|that is not\b)|\b(?:has no|(?:is|are) not (?:included|available|listed|covered)|(?:does not|doesn['\u2019]t) (?:contain|include|cover|hold))\b/i;

/** The one subject a part is about. A part on two subjects has none: a label true of half of it would mislead. */
function onlyTopic(part: AnswerPart): Topic | null {
  const found = new Set<Topic>();
  for (const line of said(part)) {
    const named = topicsIn(line);
    if (HAS_NONE.test(line) || (named.length > 0 && named[0]!.label !== 'Setup' && DENIES.test(line))) return null;
    for (const topic of named) if (named.length === 1 || topic.label !== BROAD) found.add(topic);
  }
  const [first, ...rest] = found;
  return first && rest.every((topic) => topic.emoji === first.emoji) ? first : null;
}

/**
 * "Companies: ...", "Raw materials: ..." and "Tight points: ..." in one list are three subjects, so each
 * becomes its own part. "Score: 78" and "RSI: 44.6" are one subject and stay a list.
 */
function bySubject(part: AnswerPart): AnswerPart[] {
  const topics = part.items.map((x) => (x.label ? topicOf(x.label) : null));
  if (topics.some((x) => !x) || new Set(topics).size < 2) return [part];
  return [{ ...part, items: [] }, ...part.items.map((x) => ({ ...blank(), label: x.label, lines: [x.text] }))];
}

/** A paragraph that moves from one subject to the next becomes a part for each. */
function byLine(part: AnswerPart): AnswerPart[] {
  if (part.label || part.items.length > 0) return [part];
  const parts: AnswerPart[] = [];
  let about: Topic | null = null;
  for (const line of part.lines) {
    const topic = topicOf(line);
    if (parts.length === 0 || (topic && about && topic !== about)) parts.push({ ...blank(), lines: [line] });
    else parts.at(-1)!.lines.push(line);
    about = topic ?? about;
  }
  return parts;
}

const blank = (): AnswerPart => ({ emoji: null, label: null, added: false, lines: [], items: [] });

/** Lyra saying what it cannot do or does not have. Decoration on that reads as if it had answered. */
const REFUSES = /^(?:(?:sorry|unfortunately),? )?(?:but )?(?:I|Lyra)(?:['\u2019]m| am)? ?(?:cannot|can['\u2019]t|can not|do not|don['\u2019]t|does not|doesn['\u2019]t|not able|unable|will not|won['\u2019]t)\b/i;
const ADVICE = /\bI (?:do not|don['\u2019]t|cannot|can['\u2019]t) (?:give|provide|offer) (?:financial|investment|personal)\b/i;

/** A long run of names after "including" goes on its own line, so the lead stays one short line. */
function splitNames(sentence: string): [string, string | null] {
  const run = sentence.length > 160 ? /^(.{15,140}?\binclud(?:e|es|ing)):?\s+((?:[^,]{2,45},\s*){4,}.*)$/.exec(sentence) : null;
  return run ? [`${run[1]}:`, run[2]!] : [sentence, null];
}

/** Stray markdown a model writes although it is asked for plain text. */
const plain = (line: string): string => line.replace(/\*\*|__|`/g, '').replace(/^\s*#{1,6}\s*/, '').trim();

/** A full stop inside a name does not end a sentence: "Quantum Computing Inc. is", "Colette M. Kress", "6:00 a.m. Sydney". */
const SHORT_FORM = /(?:^|\s|\()(?:U\.S|U\.K|Inc|Ltd|Corp|Co|vs|approx|No|St|e\.g|i\.e|[ap]\.m|Mr|Mrs|Ms|Dr|Prof|Jr|Sr|[A-Z])\.$|^\d{1,2}[.)]$/i;
function sentences(paragraph: string): string[] {
  const out: string[] = [];
  // No lookbehind: a phone browser without it would fail to load the page, not only this line.
  for (const piece of paragraph.split(/([.!?]["'\u2019\u201d)]?\s+)(?=["'(\u2018\u201c]?[A-Z0-9])/).reduce<string[]>((parts, part, i) => {
    if (i % 2 === 1) parts[parts.length - 1] += part;
    else parts.push(part);
    return parts;
  }, [])) {
    const before = out.at(-1);
    if (before !== undefined && SHORT_FORM.test(before.trimEnd())) out[out.length - 1] = before + piece;
    else out.push(piece);
  }
  return out.map((s) => s.trim()).filter(Boolean);
}

/** A numbered line keeps its number, so it stays a line. "78. That is strong" is not a list either. */
const BULLET = /^[-*\u2022]\s+(.*)$/;
/** A sentence that only says when the figures were read. */
const AS_OF = /^(?:these|those|the|this|all|last|figures|data|read|scores?|as of)\b[^.]{0,60}\b(?:read|scanned|scan|captured|updated|as of)\b[^.]{0,50}\b\d{1,2}(?::\d{2})? ?[ap]m\b[^.]{0,40}\.?$/i;

const WHEN = /\b\d{1,2}(?::\d{2})? ?[ap]m\b|\b\d{1,2} [A-Z][a-z]{2,8}\.?(?:,? \d{4})?\b/g;
/** One that also gives a figure, or what follows from the time, is part of the answer and stays where it is. */
const onlyWhen = (sentence: string): boolean => AS_OF.test(sentence) && !/\d|\b(?:so|but|and|not|which|scor\w*)\b/i.test(sentence.replace(WHEN, ''));

function item(text: string): AnswerItem {
  const labelled = /^([A-Za-z0-9][^:.!?]{0,30}):\s+(\S.*)$/.exec(text);
  return labelled ? { label: labelled[1]!, text: labelled[2]! } : { label: null, text };
}

/** Up to three sentences and no list: a simple question got a simple answer, and it stays as it was written. */
function shortAnswer(lines: string[]): AnswerShape | null {
  const paragraphs = lines.filter(Boolean);
  if (paragraphs.some((line) => BULLET.test(line) || /^#{1,6}\s|^\*\*[^*]+\*\*:?$/.test(line))) return null;
  const words = paragraphs.map(plain).filter(Boolean);
  if (words.flatMap(sentences).length > 3 || words.join(' ').length > 320 || words.some((line) => splitNames(line)[1])) return null;
  return { lead: null, parts: words.map((line) => ({ ...blank(), lines: [line] })), asOf: [] };
}

export function answerShape(text: string): AnswerShape {
  const lines = text.split('\n').map((line) => line.trim());
  const short = shortAnswer(lines);
  if (short) return short;

  const parts: AnswerPart[] = [];
  const asOf: string[] = [];
  let lead: string | null = null;
  let open: AnswerPart | null = null;
  const start = (label: string | null): AnswerPart => {
    open = { ...blank(), label };
    parts.push(open);
    return open;
  };
  /** Words written after a list stay after it. */
  const openForWords = (): AnswerPart => (open && open.items.length === 0 ? open : start(null));

  lines.forEach((raw, i) => {
    if (!raw) {
      // A blank line ends a paragraph. A list may still follow its heading after one.
      if (open && (open.lines.length > 0 || open.items.length > 0) && !BULLET.test(lines.slice(i + 1).find(Boolean) ?? '')) open = null;
      return;
    }
    const bullet = BULLET.exec(raw);
    if (bullet) {
      const words = plain(bullet[1]!);
      if (words) (open ?? start(null)).items.push(item(words));
      return;
    }
    const words = plain(raw);
    if (!words) return;
    const opensList = /:$/.test(words) && BULLET.test(lines.slice(i + 1).find(Boolean) ?? '');
    const titled = /^\s*(?:#{1,6}\s|\*\*[^*]+\*\*:?\s*$)/.test(raw) && words.length <= 60;
    const sentencesIn = sentences(words);
    if (lead === null && !titled && parts.length === 0) {
      const [first, names] = splitNames(sentencesIn.shift()!);
      lead = first;
      if (names) {
        parts.push({ ...blank(), label: topicOf(first)?.label ?? null, added: true, lines: [names] });
        open = null;
      }
    } else if (titled || (opensList && words.length <= LABEL_LENGTH)) {
      start(words.replace(/:$/, ''));
      return;
    }
    for (const sentence of sentencesIn) {
      if (onlyWhen(sentence)) asOf.push(sentence);
      else if (opensList && sentence === sentencesIn.at(-1)) start(null).lines.push(sentence);
      else openForWords().lines.push(sentence);
    }
    // The list after the lead is its own part.
    if (opensList && open === null) start(null);
  });

  const refuses = REFUSES.test(lead ?? '') || HAS_NONE.test(lead ?? '') || ADVICE.test(text);
  const kept: AnswerPart[] = [];
  const used = new Set<Topic>();
  for (const part of parts.flatMap(bySubject).flatMap(byLine)) {
    if (said(part).length === 0) continue;
    // A list of one is a line.
    if (part.items.length === 1 && !part.items[0]!.label) part.lines.push(part.items.pop()!.text);
    const topic = refuses ? null : part.label ? topicOf(part.label) : onlyTopic(part);
    if (topic && !used.has(topic) && used.size < MOST_PARTS) {
      used.add(topic);
      part.emoji = topic.emoji;
      part.added ||= !part.label;
      part.label ??= topic.label;
    } else if (part.added) {
      part.label = null;
      part.added = false;
    }
    kept.push(part);
  }
  return { lead, parts: kept, asOf };
}
