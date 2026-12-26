/**
 * The route each AI job takes, a step at a time. Same rules as parts.ts: public words, one true state each,
 * and scripts/check-ai-map.mjs fails when a step and the code disagree. A step marked `coming` is not
 * built: when it ships, take the mark off here and give it its proof there.
 */
import type { FirstId, State } from '@/lib/ai/system-map/parts';

export type StepKind = 'you' | 'clock' | 'code' | 'read' | 'model' | 'check' | 'out';
export const KIND_WORDS: Record<StepKind, string> = { you: 'You', clock: 'A clock', code: 'Plain code', read: 'Reads', model: 'A model', check: 'A check', out: 'The end' };

export interface Step {
  kind: StepKind;
  title: string;
  /** What happens there, in one short line. */
  line: string;
  /** Where the route stops, or what happens instead. */
  stop?: string;
  coming?: boolean;
  /** The company that runs the model asked there. */
  by?: string;
}

export interface Route {
  id: string;
  name: string;
  state: State;
  /** Said once on the route's own page, where the state needs a reason. */
  why?: string;
  /** The same in a few words, beside the half dot on its row: what is partial about it. */
  partial?: string;
  steps: Step[];
  /** What has to be built before the steps still to come. */
  first?: FirstId;
}

/** Steps that run today, out of all the steps drawn. A route that is not built has none. */
export function stepsToday(route: Route): number {
  return route.state === 'planned' ? 0 : route.steps.filter((step) => !step.coming).length;
}

export const ROUTES: Route[] = [
  {
    id: 'ask', name: 'A question in Ask', state: 'working', first: 'figure-source',
    steps: [
      { kind: 'you', title: 'You ask', line: 'In your own words' },
      { kind: 'code', title: 'A fair share for everyone', line: 'So one person cannot use it all up', stop: 'Too many at once: it asks you to wait' },
      { kind: 'code', title: 'Looks for planted orders', line: 'Words meant to trick the AI', stop: 'Found one: it refuses' },
      { kind: 'code', title: 'Can code do this alone?', line: 'Alerts, trades and "should I buy?"', stop: 'Yes: answered with no model' },
      { kind: 'read', title: 'Gathers the figures', line: 'The scan, your names, filings, funds and dates' },
      { kind: 'read', title: 'Your facts and its past ideas', line: 'What you told it, and what it told you', coming: true },
      { kind: 'model', title: 'Chooses a picture', line: 'From a short list', coming: true },
      { kind: 'model', title: 'Writes the answer', line: 'The first free model that is not busy', stop: 'No model free: figures only' },
      { kind: 'check', title: 'Six guards', line: 'Figures, advice, orders, safety, secrets and private details', stop: 'A stray figure or forecast is cut, and a broken rule stops the answer' },
      { kind: 'model', title: 'The next model tries', line: 'When a draft breaks a rule', coming: true },
      { kind: 'check', title: 'A source on every figure', line: 'So you can check it yourself', stop: 'No source: the figure is cut', coming: true },
      { kind: 'code', title: 'Adds rows and one line chart', line: 'For a question about a name' },
      { kind: 'out', title: 'Your answer', line: 'Kept if you are signed in, unless you said no' },
    ],
  },
  {
    id: 'morning', name: 'The morning read', state: 'partly', why: 'It is not on for everyone yet.', partial: 'Not for everyone yet', first: 'idea-record',
    steps: [
      { kind: 'clock', title: 'Mornings, Sydney', line: 'After a US session, and again in the evening' },
      { kind: 'code', title: 'Sent already?', line: 'Checked for each person', stop: 'Yes: nobody gets it twice' },
      { kind: 'read', title: 'Reads the markets and headlines', line: 'World markets, and the last US session', stop: 'Markets unreadable: it is not sent' },
      { kind: 'code', title: 'Your money and one idea, first', line: 'The market read follows', coming: true },
      { kind: 'model', title: 'Writes one short note', line: 'Code writes every figure around it', stop: 'No model free: it goes without the note' },
      { kind: 'code', title: 'Adds one picture', line: 'Drawn by code from stored figures', coming: true },
      { kind: 'out', title: 'A Telegram message', line: 'With your own names in it' },
    ],
  },
  {
    id: 'trade', name: 'Logging a trade', state: 'working', first: 'what-if',
    steps: [
      { kind: 'you', title: 'You say what you bought or sold', line: 'The name, how many and the price' },
      { kind: 'code', title: 'Reads the name, amount and price', line: 'From your own words', stop: 'A sale with no count or price: it asks for both' },
      { kind: 'code', title: 'Checks currency and cash', line: 'Against what you told Lyra you have', stop: 'Currency not known: it is not logged' },
      { kind: 'code', title: 'Works out before and after', line: 'Your money, and your goal', coming: true },
      { kind: 'you', title: 'You press Confirm', line: 'It shows you the trade first', stop: 'Not pressed: nothing is saved' },
      { kind: 'code', title: 'Saves it', line: 'To your own portfolio' },
      { kind: 'out', title: 'In your portfolio, with Undo', line: 'Undo takes it out again' },
    ],
  },
  {
    id: 'alert', name: 'A price alert', state: 'working', first: 'stories',
    steps: [
      { kind: 'you', title: 'You name a stock and a price', line: 'Above it, or below it' },
      { kind: 'code', title: 'Reads one name and one price', line: 'From your own words', stop: 'A percent, a date or news: not an alert' },
      { kind: 'code', title: 'Reads a percent, a date or news', line: 'Not only a price', coming: true },
      { kind: 'you', title: 'You press Confirm', line: 'It shows you the alert first', stop: 'Not pressed: nothing is saved' },
      { kind: 'clock', title: 'After each hourly scan', line: 'With the newest hourly close' },
      { kind: 'code', title: 'Did the close cross your price?', line: 'Above or below, as you asked', stop: 'No: it waits' },
      { kind: 'code', title: 'Told you already?', line: 'So it does not repeat itself', stop: 'Yes: it stays quiet' },
      { kind: 'read', title: 'Looks for what was reported', line: 'That name, that day', stop: 'Nothing found: it says so', coming: true },
      { kind: 'out', title: 'A message', line: 'What crossed, not why' },
    ],
  },
  {
    // The models in use, in their live order, are put at the head of this one in now.ts.
    id: 'model-fails', name: 'When a model fails', state: 'working', first: 'queue',
    steps: [
      { kind: 'code', title: 'Code writes the figures', line: 'Marked as figures only' },
      { kind: 'code', title: 'Offers to finish it later', line: 'Only if you want it to', stop: 'You say no: it stops', coming: true },
      { kind: 'clock', title: 'When a model is free', line: 'The answer, a little late', coming: true },
      { kind: 'out', title: 'Never a made-up number', line: 'Every figure comes from the facts' },
    ],
  },
  {
    id: 'telegram', name: 'A question on Telegram', state: 'partly', why: 'Only invited people get answers, in their own chat.', partial: 'Invited people only',
    steps: [
      { kind: 'you', title: 'You send a message', line: 'In your own chat with Lyra' },
      { kind: 'code', title: 'Are you invited?', line: 'Only invited people get answers', stop: 'No: you get commands, not answers' },
      { kind: 'code', title: 'Looks for planted orders', line: 'A past message with one is left out', stop: 'One in your question: it refuses' },
      { kind: 'read', title: 'Gathers the figures', line: 'World markets, your names and headlines' },
      { kind: 'code', title: 'A fair share for everyone', line: 'So one person cannot use it all up', stop: 'Used up: it says when it comes back' },
      { kind: 'model', title: 'Writes the answer', line: 'The same models as Ask', stop: 'All busy: figures only' },
      { kind: 'check', title: 'Is every figure in the facts?', line: 'A sentence with a stray one is cut', stop: 'Advice: the draft is dropped' },
      { kind: 'out', title: 'A short text reply', line: 'With no picture' },
    ],
  },
  {
    id: 'filing', name: 'A filing summary', state: 'working',
    steps: [
      { kind: 'clock', title: 'Late each evening, Sydney', line: 'Every night' },
      { kind: 'code', title: 'Finds new filings', line: 'A few each night' },
      { kind: 'read', title: 'Opens the filing itself', line: 'Not a story about it' },
      { kind: 'code', title: 'Takes out planted orders', line: 'Words meant to trick the AI' },
      { kind: 'model', title: 'Writes a few lines', line: 'Each with the passage it came from', stop: 'No model free: nothing is kept' },
      { kind: 'check', title: 'Does a line repeat an order?', line: 'Looked for again after writing', stop: 'Yes: it is not used' },
      { kind: 'check', title: 'Is the passage really there?', line: 'The numbers and the wording too', stop: 'No: the line is cut' },
      { kind: 'model', title: 'A model reads each line again', line: 'A different one whenever there are two', stop: 'Too few left: nothing is kept' },
      { kind: 'out', title: 'On the filing', line: 'There when you open it' },
    ],
  },
  {
    id: 'news', name: 'The evening news', state: 'working',
    steps: [
      { kind: 'clock', title: 'Evenings, Tuesday to Saturday', line: 'Sydney time' },
      { kind: 'code', title: 'Picks fresh pages', line: 'From free news feeds' },
      { kind: 'read', title: 'Opens each page', line: 'The story, not only its headline', stop: 'Will not open: dropped' },
      { kind: 'code', title: 'Takes out planted orders', line: 'Words meant to trick the AI' },
      { kind: 'model', title: 'Writes one item from one page', line: 'So two stories are never mixed', stop: 'Not a story: skipped' },
      { kind: 'check', title: 'Does it repeat an order?', line: 'Looked for again after writing', stop: 'Yes: it is not used' },
      { kind: 'check', title: 'Is every figure on the page?', line: 'No advice, and no price calls', stop: 'No: the item is cut' },
      { kind: 'check', title: 'The app checks it again', line: 'Before anyone can read it' },
      { kind: 'out', title: 'On Updates', line: 'A few items a night' },
    ],
  },
  {
    id: 'pretend', name: 'Trying it with pretend money', state: 'working',
    steps: [
      { kind: 'you', title: 'You press Try it', line: "On Test an idea, a stock's page or a plan" },
      { kind: 'code', title: 'Works out the cost', line: 'And the practice cash you would have left', stop: 'Not enough practice cash: nothing to buy' },
      { kind: 'you', title: 'You press Buy', line: 'The second of two taps', stop: 'Not pressed: nothing is bought' },
      { kind: 'code', title: 'Checks it again, then buys', line: 'Pretend money, never a real order', stop: 'A check fails: nothing is bought' },
      { kind: 'clock', title: 'After 5, 20 and 60 trading days', line: 'Three results, not one' },
      { kind: 'code', title: 'Compares it with an index fund', line: 'Over the same days' },
      { kind: 'out', title: 'On your Track Record', line: 'Good or bad, it is kept' },
    ],
  },
  {
    id: 'speaks-first', name: 'It speaks first', state: 'planned', first: 'idea-record',
    steps: [
      { kind: 'clock', title: 'Each morning', line: 'Before you ask anything' },
      { kind: 'code', title: 'Takes the names that changed', line: 'Since the day before' },
      { kind: 'code', title: 'Drops what you muted', line: 'And what it showed you lately' },
      { kind: 'code', title: 'Picks one, by past results', line: 'How that kind of idea has gone', stop: 'None stands out: it says so' },
      { kind: 'read', title: 'Reads the case each way', line: 'For it, and against it' },
      { kind: 'model', title: 'Writes why, for and against', line: 'In a few lines', stop: 'No model free: figures only' },
      { kind: 'check', title: 'The fall is drawn as big as the rise', line: 'Both, side by side', stop: 'Missing: not sent' },
      { kind: 'out', title: 'One idea', line: 'Say "not for me" and it learns' },
    ],
  },
  {
    id: 'own-ideas', name: 'Checking its own ideas', state: 'planned', first: 'idea-record',
    steps: [
      { kind: 'clock', title: '20 trading days after an idea', line: 'About a month' },
      { kind: 'code', title: 'Reads the price then and now', line: 'From stored prices', stop: 'No price: left out, and it says so' },
      { kind: 'code', title: 'Did it beat the average name?', line: 'After costs' },
      { kind: 'code', title: 'Counts each kind of idea', line: 'Good ones and bad ones' },
      { kind: 'code', title: 'Enough to lean on?', line: 'A few lucky ones are not enough', stop: 'Too few: it can only show less' },
      { kind: 'you', title: 'The owner agrees to the change', line: 'It cannot change itself', stop: 'No yes: nothing changes' },
      { kind: 'code', title: 'Shows that kind more, or less', line: 'By how it has gone' },
      { kind: 'out', title: 'Its own record', line: 'With what it changed, and why' },
    ],
  },
  {
    id: 'press', name: 'Bad press on what you own', state: 'planned', first: 'stories',
    steps: [
      { kind: 'clock', title: 'Three times a day', line: 'With the news' },
      { kind: 'code', title: 'Is it about a name you own?', line: 'Matched to your portfolio', stop: 'No: nothing is sent' },
      { kind: 'read', title: 'Opens the page and a second one', line: 'To see if both say it', stop: 'Only one source: it says so' },
      { kind: 'model', title: 'Splits confirmed from reported', line: 'What is known, and what is only said', stop: 'No model free: links only' },
      { kind: 'check', title: 'Every claim has its link', line: 'So you can read it yourself', stop: 'No link: the claim is cut' },
      { kind: 'code', title: 'Counts past days like this', line: 'What the price did next', stop: 'Too few: it says how few' },
      { kind: 'out', title: 'What it could mean, in dollars', line: 'For what you own' },
    ],
  },
  {
    id: 'how-sure', name: 'How sure do you feel?', state: 'planned', first: 'notes',
    steps: [
      { kind: 'clock', title: 'After a big fall, or when you ask', line: 'Not every day' },
      { kind: 'you', title: 'You say how sure, 1 to 5', line: 'About one name', stop: 'Skip it: it does not ask again' },
      { kind: 'code', title: 'Keeps it where you can see it', line: 'Delete it any time' },
      { kind: 'read', title: 'Looks into what worries you', line: 'Filings, news and past days' },
      { kind: 'model', title: 'Writes both sides', line: 'What backs your worry, and what does not', stop: 'No model free: the evidence only' },
      { kind: 'check', title: 'No push to trade', line: 'It never says buy or sell', stop: 'Found one: the draft is dropped' },
      { kind: 'out', title: 'Comes back with what it found', line: 'With no trade button' },
    ],
  },
];

/** The route a part is on, or would change. Part id to route id. */
export const ROUTE_OF: Record<string, string> = {
  ask: 'ask', telegram: 'telegram', 'filing-summaries': 'filing', 'evening-news': 'news', 'your-alerts': 'alert', 'your-trades': 'trade',
  'your-press': 'press', 'past-ideas': 'own-ideas', 'one-pick': 'speaks-first', 'what-if-sums': 'trade', 'draws-charts': 'ask',
  'source-check': 'ask', 'second-try': 'ask', 'speaks-first': 'speaks-first', 'page-help': 'ask', 'press-watch': 'press',
  'looks-into-it': 'how-sure', 'idea-results': 'own-ideas', 'its-ideas': 'own-ideas', 'your-facts': 'how-sure', 'how-sure': 'how-sure',
  'own-record': 'own-ideas',
};
