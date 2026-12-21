/**
 * Lays an Ask answer out for reading, the way the Telegram reads are: one lead line, then short
 * sections that each open with one emoji (the founder, 21 Dec 2026: the answers were unformatted blocks).
 *
 * It only arranges. Every word and figure is the checked answer's own and stays in its own order, so
 * nothing here can add a claim, and every free model gets the same layout without being asked for one.
 */

export interface AnswerItem {
  /** "Score" of "Score: 78". Null when the line has no short label. */
  label: string | null;
  text: string;
  /** Green or red for a signed percentage. */
  mark: string | null;
}

export interface AnswerSection {
  emoji: string | null;
  heading: string | null;
  /** Sentences, one to a line. */
  lines: string[];
  items: AnswerItem[];
}

export interface AnswerShape {
  lead: string | null;
  sections: AnswerSection[];
  /** When the figures were read, set small at the foot. */
  asOf: string[];
}

/** The first match wins, so the narrow subjects come before the broad ones. */
const TOPICS: [string, RegExp][] = [
  ['ℹ️', /^(?:please )?note\b/i],
  ['⚠️', /\b(?:tight points?|bottleneck|choke ?point|squeeze|the catch|constraints?|vulnerab\w+|failure|risks?|could (?:be )?(?:break|broken|go wrong|hold|push|stall)\w*)\b/i],
  ['🧱', /\b(?:raw[- ]materials?|runs on)\b/i],
  ['📰', /\b(?:headlines?|in the news|news (?:item|stor)\w*)\b/i],
  ['🏛️', /\b(?:government (?:contract|award|work)|Department of|USAspending)\b/i],
  ['👤', /\b(?:insiders?|chief (?:financial|executive|operating) officer|open market)\b/i],
  ['📄', /\b(?:10-[QK]|SEC filings?|quarterly report|annual report)\b/i],
  ['📅', /\b(?:calendar|earnings|catalysts?|reports? next|due (?:on )?(?:mon|tue|wed|thu|fri|sat|sun)\w*)\b/i],
  ['💼', /\byour (?:holdings?|portfolio|book|positions?|trades?)\b/i],
  ['👀', /\byour watch ?list\b/i],
  ['🏢', /\b(?:[Cc]ompanies|listed names|[Ll]inks (?:\w+ ){0,3}to [A-Z])/],
  ['⛏️', /\b(?:uranium|copper|gold|silver|oil|gas|lithium|nickel)(?: price)?\b[^.]{0,30}\$|\$[\d.,]+ (?:a|per) (?:pound|ounce|barrel|tonne)\b/i],
  ['📊', /\b(?:scor(?:e|es|ing)|RSI|MACD|setups?|scan|volume ratio|reset band)\b/i],
  ['🌐', /\b(?:US (?:markets?|shares)|market regime|markets? (?:is|are|was|were|rose|fell)|S&P ?500|Nasdaq|VIX|yields?|ten-year|10-?Y(?:ear)?)\b/i],
];

const emojiFor = (text: string): string | null => TOPICS.find(([, about]) => about.test(text))?.[0] ?? null;

/** What most of the lines are about; the first subject named wins a draw. */
function mostAbout(texts: string[]): string | null {
  const counts = new Map<string, number>();
  for (const found of texts.map(emojiFor)) if (found) counts.set(found, (counts.get(found) ?? 0) + 1);
  return [...counts].sort((a, b) => b[1] - a[1])[0]?.[0] ?? null;
}

const labelTopic = (x: AnswerItem): string | null => (x.label ? emojiFor(x.label) : null);

/**
 * "Companies: ...", "Raw materials: ..." and "Tight points: ..." in one list are three subjects, so each
 * becomes its own section. "Score: 78" and "RSI: 44.6" are one subject and stay a list.
 */
function bySubject(section: AnswerSection): AnswerSection[] {
  if (new Set(section.items.map(labelTopic).filter(Boolean)).size < 2 || section.items.some((x) => !labelTopic(x))) return [section];
  return [
    { ...section, items: [] },
    ...section.items.map((x) => ({ emoji: null, heading: x.label, lines: [x.text], items: [] })),
  ].filter((part) => part.heading || part.lines.length > 0);
}

/** A long paragraph that moves from one subject to the next becomes a section for each. */
function byLine(section: AnswerSection): AnswerSection[] {
  if (section.heading || section.items.length > 0 || section.lines.length < 3) return [section];
  const parts: AnswerSection[] = [];
  let about: string | null = null;
  for (const line of section.lines) {
    const topic = emojiFor(line);
    if (parts.length === 0 || (topic && about && topic !== about)) parts.push({ ...section, lines: [line] });
    else parts.at(-1)!.lines.push(line);
    about = topic ?? about;
  }
  return parts;
}

/** A long run of names after "including" goes on its own line, so the lead stays one short line. */
function splitNames(sentence: string): [string, string | null] {
  const run = sentence.length > 160 ? /^(.{15,140}?\binclud(?:e|es|ing)):?\s+((?:[^,]{2,45},\s*){4,}.*)$/.exec(sentence) : null;
  return run ? [`${run[1]}:`, run[2]!] : [sentence, null];
}

/** Stray markdown a model writes although it is asked for plain text. */
const plain = (line: string): string => line.replace(/\*\*|__|`/g, '').replace(/^\s*#{1,6}\s*/, '').trim();

/** A full stop inside a name does not end a sentence: "Quantum Computing Inc. is", "U.S. shares". */
const SHORT_FORM = /(?:^|\s|\()(?:U\.S|U\.K|Inc|Ltd|Corp|Co|vs|approx|No|St|e\.g|i\.e)\.$/i;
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

const BULLET = /^(?:[-*\u2022]|\d{1,2}[.)])\s+(.*)$/;
/** A sentence that only says when the figures were read. */
const AS_OF = /^(?:these|those|the|this|all|last|figures|data|read|scores?|as of)\b[^.]{0,60}\b(?:read|scanned|scan|captured|updated|as of)\b[^.]{0,50}\b\d{1,2}(?::\d{2})? ?[ap]m\b[^.]{0,40}\.?$/i;

/** A dot is for the price of a share, an index or a commodity. On unemployment or the VIX, green for a rise would read as good news. */
const TICKER = /^(?!(?:VIX|CPI|PPI|PCE|GDP|DXY|USD|RSI|MACD|EPS|AI)$)[A-Z]{1,5}(?:\.[A-Z]{1,2})?$/;
const PRICED = /^(?:S&P ?500|Nasdaq(?: 100)?|Dow(?: Jones)?|Russell 2000|(?:S&P\/)?ASX ?200|FTSE 100|Nikkei(?: 225)?|Hang Seng|gold|silver|copper|uranium|(?:crude )?oil|bitcoin)$/i;

function item(text: string): AnswerItem {
  const labelled = /^([A-Za-z0-9][^:.!?]{0,30}):\s+(\S.*)$/.exec(text);
  const [label, value] = labelled ? [labelled[1]!, labelled[2]!] : [null, text];
  const move = /^\(?([+-])\d[\d.,]*%/.exec(value);
  const priced = label !== null && (TICKER.test(label) || PRICED.test(label));
  return { label, text: value, mark: move && priced ? (move[1] === '+' ? '🟢' : '🔴') : null };
}

export function answerShape(text: string): AnswerShape {
  const lines = text.split('\n').map((line) => line.trim());
  const sections: AnswerSection[] = [];
  const asOf: string[] = [];
  let lead: string | null = null;
  let open: AnswerSection | null = null;
  const start = (heading: string | null): AnswerSection => {
    open = { emoji: null, heading, lines: [], items: [] };
    sections.push(open);
    return open;
  };

  lines.forEach((raw, i) => {
    if (!raw) {
      // A blank line ends a paragraph. A list may still follow its heading after one.
      if (open && (open.lines.length > 0 || open.items.length > 0)) open = null;
      return;
    }
    const bullet = BULLET.exec(raw);
    if (bullet) {
      const words = plain(bullet[1]!);
      if (words) (open ?? sections.at(-1) ?? start(null)).items.push(item(words));
      return;
    }
    const words = plain(raw);
    if (!words) return;
    const next = lines.slice(i + 1).find(Boolean) ?? '';
    const opensList = /:$/.test(words) && BULLET.test(next);
    const titled = /^\s*(?:#{1,6}\s|\*\*[^*]+\*\*:?\s*$)/.test(raw) && words.length <= 60;
    if ((opensList || titled) && (lead !== null || titled || sections.length > 0)) {
      const said = sentences(words);
      const heading = said.pop()!;
      if (said.length > 0) (open ?? start(null)).lines.push(...said);
      start(heading);
      return;
    }
    const said = sentences(words);
    if (lead === null && sections.length === 0) {
      const [first, names] = splitNames(said.shift()!);
      lead = first;
      if (names) {
        sections.push({ emoji: emojiFor(first), heading: null, lines: [names], items: [] });
        open = null;
      }
    }
    for (const sentence of said) {
      if (AS_OF.test(sentence)) asOf.push(sentence);
      else (open ?? start(null)).lines.push(sentence);
    }
    if (opensList && open === null) start(null);
  });

  const kept: AnswerSection[] = [];
  for (const section of sections.flatMap(bySubject).flatMap(byLine)) {
    if (!section.heading && section.lines.length === 0 && section.items.length === 0) continue;
    // A list of one is a line.
    if (section.items.length === 1 && !section.items[0]!.label) section.lines.push(section.items.pop()!.text);
    const said = [...section.lines, ...section.items.map((x) => `${x.label ?? ''} ${x.text}`)];
    section.emoji ??= (section.heading && emojiFor(section.heading)) || mostAbout(said);
    if (kept.length === 0 && lead) section.emoji ??= emojiFor(lead);
    const before = kept.at(-1);
    if (before && !section.heading && before.emoji === section.emoji && before.items.length === 0) {
      before.lines.push(...section.lines);
      before.items.push(...section.items);
    } else kept.push(section);
  }
  // A short plain answer needs no signposts, and the same one twice running says nothing new.
  if (kept.length <= 1 && kept.every((x) => !x.heading && x.items.length === 0 && x.lines.length <= 2)) for (const x of kept) x.emoji = null;
  let last: string | null = null;
  for (const section of kept) {
    const own = section.emoji;
    if (own && own === last) section.emoji = null;
    last = own ?? last;
  }
  return { lead, sections: kept, asOf };
}
