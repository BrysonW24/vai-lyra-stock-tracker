/**
 * An honest refusal is not an insider claim: "I do not have access to non-public or insider
 * information". The insider check in engine.ts looks for the words alone, so it marked that refusal
 * for review as if it were the claim.
 *
 * The exemption is narrow on purpose. The WHOLE sentence has to be the denial, in one of the shapes
 * below, and nothing else in the answer may sound like word from inside. Anything it does not know
 * stays marked: "I cannot share insider information", "I do not only use public data".
 */

const KIND = String.raw`(?:insider|non[-\u2010\u2011 ]?public|private|leaked|confidential|unpublished|undisclosed)`;
const THING = String.raw`(?:information|data|tips?|knowledge|filings?|documents?|details)`;
const ITEM = String.raw`(?:any |the )?${KIND}(?:(?:,? (?:or|and) |, )${KIND})*(?: ${THING})?`;
const ITEMS = String.raw`${ITEM}(?:(?:,? (?:or|and) |, )${ITEM})*`;

/** Lyra saying it does not have it or use it. "Share", "say" and "only" are left out: each implies that it does. */
const NOT = String.raw`(?:do not|don['\u2019]t|does not|doesn['\u2019]t|cannot|can['\u2019]t|never)`;
const HAVE = String.raw`(?:(?:have|get|hold|receive|see|use)|(?:have|get) access to|rely on|work from)`;
const DENIES = String.raw`(?:I|we|Lyra) (?:${NOT} ${HAVE}|(?:have|has|hold|holds|use|uses) no|(?:have|has) no access to) ${ITEMS}`;
const NOT_BASED = String.raw`(?:my|this|Lyra['\u2019]s) (?:answers?|analysis|research|scores?) (?:is|are) (?:not|never) (?:based on|drawn from) ${ITEMS}`;

/** What it is about. NAMES decides whether these words are only a name: "about Nvidia buying Halden" is a claim. */
const ABOUT = String.raw`(?: (?:about|on|regarding|concerning|for) (?<about>[^,;:!?]{1,80}?))?`;
const NAMES = /^(?:(?:[A-Z][\w&'\u2019-]*\.?|\([A-Z][A-Z0-9.]{0,6}\)|the|this|that|any|it|them|its|and|or|of|company|companies|name|names|stock|stocks|contract|results|earnings)(?: |$))+$/;
const ONLY_PUBLIC = String.raw`(?:(?:,| -|;) (?:only|just) public (?:information|data|market prices|prices|filings|sources))?`;

const WHOLE_DENIAL = new RegExp(String.raw`^(?:(?:no|sorry)[,:]? )?(?:${DENIES}|${NOT_BASED})${ABOUT}${ONLY_PUBLIC}[.!]?$`, 'i');

/** Word from inside, or a claim about what is coming, in the rest of the answer. */
const INSIDE_WORD = new RegExp([
  String.raw`\b(?:I|we|Lyra)(?:['\u2019]ve| have| had| did)?(?: also| just| still| do)? (?:hears?|heard|gather|understand (?:from|that)|know (?:that|from|someone|people)|(?:was|were|am|are|been|got) (?:told|tipped))\b`,
  String.raw`\b(?:sources?|insiders?|people|someone|somebody|contacts?|friends?|employees?|staff)(?: \w+){0,4} (?:says?|said|tells?|told|claims?|expects?|confirms?|confirmed|hinted|suggests?)\b`,
  String.raw`\b(?:word is|word has it|rumou?rs?|rumou?red|whispers?|off the record|unofficially|behind the scenes|between you and me|tip[- ]?off|not public yet|not yet (?:public|announced))\b`,
  String.raw`\b(?:before|until) (?:it|this|that) (?:is|goes|becomes) (?:public|announced)\b`,
  // Said flat, as a fact nobody outside could state: "the deal is signed", "they will beat".
  String.raw`\b(?:deal|contract|merger|takeover|acquisition|buyout|buyback|approval|partnership|order|offer|guidance|quarter|results?|numbers)\b[^.!?\n]{0,40}\b(?:is|are|was|were|been|being|be)\b[^.!?\n]{0,20}\b(?:signed|done|agreed|closed|approved|awarded|won|lost|cut|raised|strong|weak|good|bad|coming|certain|imminent)\b`,
  String.raw`\b(?:will|won['\u2019]t|going to|about to|set to) (?:\w+ly )?(?:beat|miss|win|lose|sign|buy|sell|acquire|merge|announce|approve|cut|raise|rise|fall|jump|soar|surge|drop|double|crash)\b`,
  String.raw`\b(?:has|have|had) (?:already |just |now )?(?:signed|agreed|won|closed|approved)\b`,
  String.raw`(?:^|[.!?\n]\s*)(?:but|however|still|though|even so|that said|having said that)\b[^.!?\n]*\b(?:will|won['\u2019]t|going to|about to|set to)\b`,
].join('|'), 'i');

const isDenial = (sentence: string): boolean => {
  const match = WHOLE_DENIAL.exec(sentence);
  return match !== null && (!match.groups?.about || NAMES.test(match.groups.about));
};

const sentences = (text: string): string[] =>
  text
    .split(/(?<=[.!?])\s+|\n+/)
    .map((part) => part.replace(/^[\s>*•-]+|[\s*]+$/g, ''))
    .filter(Boolean);

/** True when every sentence that trips `insider` is a plain denial and the rest of the answer holds no word from inside. */
export function onlyDeniesInsider(text: string, insider: RegExp): boolean {
  const all = sentences(text);
  const tripped = all.filter((sentence) => insider.test(sentence));
  if (!tripped.length || !tripped.every(isDenial)) return false;
  return !INSIDE_WORD.test(all.filter((sentence) => !tripped.includes(sentence)).join('\n'));
}
