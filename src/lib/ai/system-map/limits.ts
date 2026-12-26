/**
 * Which model does which job, what nobody can say yet, and what Lyra's AI may never do.
 *
 * As with parts.ts, scripts/check-ai-map.mjs holds each entry to the code. Reader words only: no file name, no
 * setting, no number a caller could plan around, and nothing on how a guard could be got round.
 */
import type { Item, State } from '@/lib/ai/system-map/parts';

export interface Job {
  id: string;
  name: string;
  line: string;
  /** The models it asks, by part id, in order. Empty for a job not built. */
  order: string[];
  /** The one that checks what the first wrote, and is asked every time. The two swap when the first does not answer. */
  checks?: string;
  /** What a reader gets when none answers. */
  none: string;
  state: State;
}

/**
 * The app's jobs, by the name each has in the code. They all ask the app's own models in one order, so
 * now.ts adds the order. Ask and Telegram have a row each, and the rest share one.
 */
export const APP_JOBS: Array<Omit<Job, 'order' | 'state'>> = [
  { id: 'chat', name: 'Ask', line: 'Answers a typed question', none: 'Figures only' },
  { id: 'circle_chat', name: 'A question on Telegram', line: 'For invited people', none: 'Figures only' },
  { id: 'explain_signal', name: 'Why a score', line: 'When you open a score', none: "The app's own words stay" },
  { id: 'daily_brief', name: 'Your day', line: 'On Home', none: "The app's own words stay" },
  { id: 'findings_view', name: 'Findings', line: 'How a finding is laid out', none: 'The usual layout' },
  { id: 'research_analyst', name: 'One company', line: 'On a stock page', none: 'No read' },
  { id: 'trade_readiness', name: 'Pretend trade', line: 'On the Paper Bot page', none: 'No read' },
  { id: 'scout_brief', name: 'Community ideas', line: 'On an idea card', none: "The card's own words stay" },
  { id: 'market_story', name: 'The market', line: 'The story of the day', none: "The app's own story stays" },
  { id: 'smart_money', name: 'Smart money', line: 'What headlines say about large investors', none: 'The headlines, unread' },
  { id: 'circle_note', name: 'Note on a Telegram read', line: 'A line above the read', none: 'The read goes without it' },
];

/** The jobs that run on a schedule. Each state and each order is checked against the job's own schedule file. */
export const NIGHT_JOBS: Job[] = [
  { id: 'market-read', name: 'Market read', line: 'After each US close', order: ['gpt-oss-120b', 'small-gemma'], none: 'Figures only', state: 'working' },
  { id: 'evening-news', name: 'Evening news', line: 'One item from each page', order: ['gpt-oss-120b', 'small-gemma'], none: 'Page skipped', state: 'working' },
  { id: 'filing-summaries', name: 'Filing summaries', line: 'A second model checks each line', order: ['gpt-oss-120b', 'gemma-4'], checks: 'gemma-4', none: 'No summary', state: 'working' },
  { id: 'what-it-does', name: 'What a company does', line: 'One sentence, checked by a second model', order: ['gpt-oss-120b', 'gemma-4'], checks: 'gemma-4', none: 'No sentence', state: 'partly' },
  { id: 'second-look', name: 'Second look', line: 'Marks the market read', order: ['small-gemma'], none: 'No mark', state: 'working' },
  { id: 'chart-read', name: '100-chart read', line: 'A few lines on 100 market charts', order: ['gpt-oss-120b', 'gemma-4'], none: 'No read', state: 'off' },
];

/** Jobs no model does yet. now.ts calls every one "Not built yet", so none can be marked as working here. */
export const COMING_JOBS: Array<Omit<Job, 'order' | 'state'>> = [
  { id: 'own-order', name: 'Its own order for each job', line: 'Set by a test of that job', none: 'As today' },
  { id: 'chooses-picture', name: 'Chooses a picture', line: 'From a short list, drawn by code', none: 'Words only' },
  { id: 'why-this-idea', name: 'Why this idea', line: 'The case for it, and against', none: 'Figures only' },
  { id: 'confirmed-reported', name: 'Confirmed or reported', line: 'What is known, and what is only said', none: 'Links only' },
  { id: 'looks-into-worry', name: 'Looks into a worry', line: 'Reads up, and comes back', none: 'Evidence only' },
];

/** What nobody can say yet, and what would answer it. */
export const MEASURES: Item[] = [
  { id: 'answer-right', name: 'Is a real answer right?', state: 'partly', today: ['A model marks the market read after it is published.', 'Nobody marks the answers in Ask.'], later: '20 answers read by a person each week' },
  { id: 'useful', name: 'Do people find it useful?', state: 'partly', today: ['You can rate a message on Telegram.', 'Ask has no way to rate an answer.'], later: 'Thumbs under every answer' },
  { id: 'cost', name: 'What does it cost?', state: 'partly', today: ['Only the owner sees an estimate.'], later: 'Shown each day, beside the free limit' },
  { id: 'fails', name: 'How often does it fail?', state: 'partly', today: ['Each failure is counted, and only the owner sees the count.'], later: 'Shown each day, with the reason' },
  { id: 'ideas-pay', name: 'Did its ideas pay?', state: 'partly', first: 'idea-record', today: ['You can see how the ones you tried with pretend money went.', 'It does not keep the others, so nobody can say.'], later: 'Every idea checked after 20 trading days' },
];

export const LIMIT_WORDS: Record<State, string> = { working: 'In place', planned: 'Not built yet', partly: 'Partly in place', off: 'Switched off' };

/** What it may never do. "In place" means something in the code stops it today. */
export const LIMITS: Item[] = [
  { id: 'trade', name: 'Trade', state: 'working', today: ['Trading with real money is off, and every real order is refused.'] },
  { id: 'figure', name: 'Make up a figure', state: 'working', today: ['Every figure is checked against the facts.', 'One that was not there is cut, or stops the answer.'] },
  { id: 'promise', name: 'Promise a return', state: 'working', today: ['Every answer is checked for a promised gain, and stopped if one is found.'] },
  { id: 'advice', name: 'Tell you to buy or sell', state: 'working', today: ['In Ask, code answers "should I buy?", and no model is asked.', 'On Telegram, an answer that gives advice is stopped.'] },
  { id: 'consent', name: 'Act without your yes', state: 'working', today: ['It can only fill in a card.', 'Your trades, alerts and watchlist stay as they are until you press Confirm.'] },
  { id: 'orders', name: 'Follow hidden orders', state: 'working', today: ['Questions and pages are checked for planted orders before a model reads them.'] },
  { id: 'message', name: 'Send a message itself', state: 'working', today: ['No model is given a way to send one.'] },
  { id: 'settings', name: 'Change your settings', state: 'working', today: ['No model is given a way to change them.'] },
  { id: 'private', name: 'Repeat private details', state: 'working', today: ['Every answer is checked for secrets and private details, and stopped if one is found.'] },
  { id: 'sample', name: 'Show sample data as real', state: 'working', today: ['A sample score is never used in an answer as a live one.'] },
  { id: 'too-often', name: 'Speak too often', state: 'planned', today: ['It never starts a conversation, so nothing limits how often.'], later: 'One idea a day, quiet hours kept, and one tap to stop it' },
  { id: 'upside', name: 'Show only the upside', state: 'partly', first: 'idea-record', today: ['Test an idea shows the risk, and past results from worst to best.'], later: 'The likely fall drawn as big, and as early, as the rise' },
  { id: 'rumour', name: 'Pass on a rumour as fact', state: 'partly', first: 'stories', today: ['On Telegram, a headline is kept apart from the figures Lyra worked out.'], later: 'What is confirmed kept apart from what is only reported' },
  { id: 'push', name: 'Push you when unsure', state: 'planned', first: 'notes', today: ['It never asks how sure you feel.'], later: 'No trade button on a check-in' },
  { id: 'lucky-few', name: 'Learn from a lucky few', state: 'planned', first: 'idea-record', today: ['It does not learn from its own ideas.'], later: 'A few misses show a kind less, and only enough wins show it more' },
  { id: 'deleted', name: 'Keep what you deleted', state: 'partly', first: 'notes', today: ['You can delete a fact you saved, or all of them.'], later: 'Says what will change before you delete' },
];
