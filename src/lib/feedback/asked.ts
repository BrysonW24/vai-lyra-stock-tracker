/**
 * Whether what a reader just typed to Ask is a request to send feedback about Lyra, and the words to send.
 *
 * It is read by code from that one message, never by a model, and never from an answer, a page or a
 * headline: only the reader can start a public post. It is strict on purpose. A question about stocks that
 * mentions feedback ("give me feedback on my portfolio") must still be answered, so when in doubt it is null.
 */
import type { FeedbackType } from '@/lib/feedback/issue';

export interface AskedFeedback {
  type: FeedbackType;
  /** Empty when they asked to send feedback but have not said what. */
  message: string;
}

const THEM = String.raw`(?:them|(?:the|your|lyra'?s) (?:team|makers?|developers?|devs?)|the people (?:who (?:run|make|build|built)|behind) lyra|whoever (?:runs|makes|built) lyra)`;
const LEAD = /^(?:(?:hi|hey|hello|ok|okay|please|lyra|also|and)[,.!]? |(?:can|could|would|will) you (?:please )?|(?:i(?:'d| would) like|i want|i need|i wish) (?:you )?to |let me )+/i;
const KIND = '(?:feedback|(?:a )?bug(?: report)?|(?:a |an )?(?:github )?issue|(?:a )?problem|(?:a )?feature request|(?:a |an )?(?:idea|suggestion))';

/** "ask them to show...", "tell the team the chart is blank". */
const TO_THEM = new RegExp(`^(ask|tell) ${THEM}(?: (?:to|if they (?:can|could)|that|about))?[:,]? (.+)$`, 'is');
/** "report a bug: ...", "send feedback to the team that ...". `give` stays strict: "give feedback on NVDA" is a question. */
const SEND = new RegExp(String.raw`^(?:send|post|file|raise|submit|report|log|leave|open) (?:some |my |this )?(${KIND})\b(?: (?:to ${THEM}|on github|for lyra|about lyra))*(.*)$`, 'is');
const GIVE = new RegExp(String.raw`^give (?:${THEM} )?(?:some )?(feedback)(?: (?:to ${THEM}|on lyra|about lyra))*( ?(?:$|[:,-]| that ).*)$`, 'is');
/** "Feedback: ...". Not "Idea: ...", which is as likely to be about a trade. */
const LABELLED = /^(?:my )?(feedback|bug(?: report)?|feature request)(?: for lyra)?\s*[:–-]\s*(.*)$/is;
/** "Raise this for me", as Support suggests: the reader's own message before it. */
const THIS = new RegExp(String.raw`^(?:send|post|file|raise|submit|report) (?:this|that)(?: (?:for me|to ${THEM}|on github|as (?:${KIND})))*\s*(?:[:-]\s*(.+))?$`, 'is');

const BROKEN = /\b(?:bug|broken|blank|crash\w*|stuck|froze\w*|freez\w*|error|not (?:work|load|open|show)\w*|(?:doesn'?t|does not|won'?t|can'?t|cannot) (?:work|load|open|show|scroll|tap|see))\b/i;

function kindOf(name: string, words: string): FeedbackType {
  if (/bug|issue|problem/i.test(name)) return 'bug';
  if (/feature|idea|suggestion/i.test(name)) return 'idea';
  return BROKEN.test(words) ? 'bug' : 'other';
}

/** A capital first, but "iPhone" stays as it is. */
const capital = (text: string): string => (/^\p{Ll}\p{Lu}/u.test(text) ? text : text.charAt(0).toUpperCase() + text.slice(1));

/** The words alone: no joining word before them, no question mark from "can you ...?", a capital first. */
function tidy(words: string, asQuestion: boolean): string {
  let text = words.trim().replace(/^[:,–-]\s*/, '').replace(/^(?:that|saying|to say|to|about|for)\b[:,]?\s*/i, '');
  if (asQuestion) text = text.replace(/\?+$/, '');
  return capital(text.replace(/,? (?:please|for me)([.!]?)$/i, '$1').trim());
}

/** `before` is the reader's own message before this one, for "raise this for me". */
export function feedbackAsked(typed: string, before = ''): AskedFeedback | null {
  const text = typed.trim().replace(/[’‘]/g, "'").replace(/[^\S\n]+/g, ' ');
  const asQuestion = /^(?:\w+[,.!]? )*?(?:can|could|would|will) you\b/i.test(text);
  const ask = text.replace(LEAD, '');

  const that = THIS.exec(ask.replace(/[?.!]+$/, ''));
  if (that) {
    if (that[1]) return { type: kindOf(ask, that[1]), message: tidy(that[1], asQuestion) };
    const earlier = before.trim();
    const own = earlier ? feedbackAsked(earlier) : null;
    return own ?? { type: kindOf(ask, earlier), message: earlier };
  }
  const told = TO_THEM.exec(ask);
  if (told) {
    const type = BROKEN.test(told[2]) ? 'bug' : told[1].toLowerCase() === 'ask' ? 'idea' : 'other';
    return { type, message: tidy(told[2], asQuestion) };
  }
  const labelled = LABELLED.exec(ask);
  if (labelled) return { type: kindOf(labelled[1], ''), message: capital(labelled[2].trim()) };
  const sent = SEND.exec(ask) ?? GIVE.exec(ask);
  if (sent) {
    const message = tidy(sent[2].replace(/^[?.!]+$/, ''), asQuestion);
    return { type: kindOf(sent[1], message), message };
  }
  return null;
}

/** What to put back in the Ask box to change the words: read again the same way when it is sent. */
export function askAgain({ type, message }: AskedFeedback): string {
  return `${{ idea: 'Feature request', bug: 'Bug', other: 'Feedback' }[type]}: ${message}`;
}
