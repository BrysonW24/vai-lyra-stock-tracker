/**
 * What Lyra's AI is, in one list: every part it is made of and every thing it can do, each with its true
 * state. /transparency draws its map and its counts from here, so a count is never typed.
 *
 * The words are public. No file names, addresses, table names, limits or how a guard could be got round:
 * say what a guard protects. Which file proves each entry is in scripts/check-ai-map.mjs, which fails
 * when an entry and the code disagree. Change the entry here when you build, switch or remove a part.
 */
export type State = 'working' | 'partly' | 'off' | 'planned';

export const STATE_WORDS: Record<State, string> = {
  working: 'Working',
  planned: 'Not built yet',
  partly: 'Partly there',
  off: 'Built, switched off',
};
/** The key's order, as the drawing has it. */
export const STATES: State[] = ['working', 'planned', 'partly', 'off'];

/** A switch the app can read as the page opens, so a state follows it (now.ts). */
export type SwitchId = 'accountReads' | 'cues' | 'interests' | 'traces';
/** A stored time the page reads as it opens, or says it couldn't (now.ts). */
export type LiveId = 'scan' | 'marketRead' | 'eveningNews';

export type FirstId = 'idea-record' | 'figure-source' | 'notes' | 'stories' | 'alike' | 'what-if' | 'pages-tell' | 'queue' | 'nothing';

export interface Item {
  id: string;
  name: string;
  /** With a `switch`, this is the state when it is on. */
  state: State;
  /** What it does today, one sentence each. For a part not built, what is missing today. */
  today: string[];
  /** What it would do, on a part that is not built or only partly there. */
  later?: string;
  /** What has to be built before `later`. */
  first?: FirstId;
  switch?: SwitchId;
  live?: LiveId;
  /** For a part whose switch the app cannot read: the day someone last saw it run, or skip. */
  seen?: string;
  /** Other parts it uses, by id. */
  uses?: string[];
  /** The company that runs it, on a free model. */
  by?: string;
}

export interface Group {
  id: string;
  name: string;
  items: Item[];
}

/** What has to be built first, in the drawing's order. */
export const FIRST: Record<FirstId, { name: string; line: string }> = {
  'idea-record': { name: 'An idea record', line: 'Each idea, with its date, price and reason' },
  'figure-source': { name: 'A source for each figure', line: 'Where it came from, and when' },
  notes: { name: 'Notes Ask can use', line: 'What you told it, and where it was used' },
  stories: { name: 'Stories matched to names', line: 'A new story, tied to what you own' },
  alike: { name: 'Which companies are alike', line: 'And why, kept as a list' },
  'what-if': { name: 'A what-if sum', line: 'What a buy or a sale does to your money and goal' },
  'pages-tell': { name: 'Pages that tell Ask', line: 'What is on the screen you are looking at' },
  queue: { name: 'A queue for later', line: 'Finishes a question when a model is free' },
  nothing: { name: 'Nothing first', line: 'The results are already kept' },
};

/** The free models by the name the app asks for. Their order and which are in use come from the app's own list. */
export const MODEL_NAMES: Record<string, { id: string; name: string; line: string }> = {
  '@cf/google/gemma-4-26b-a4b-it': { id: 'gemma-4', name: 'Gemma 4', line: 'The 26B size, free and open, run by Cloudflare.' },
  'qwen/qwen3.8-27b': { id: 'qwen-3-8', name: 'Qwen 3.8', line: 'The 27B size, free and open, run by Groq.' },
  'openai/gpt-oss-120b': { id: 'gpt-oss-120b', name: 'gpt-oss 120B', line: 'Free and open, run by Groq.' },
  'openai/gpt-oss-20b': { id: 'gpt-oss-20b', name: 'gpt-oss 20B', line: 'Free and open, run by Groq.' },
};

/** The parts, without the free models, which now.ts puts at the head of "The models". */
export const PARTS: Group[] = [
  {
    id: 'reads',
    name: 'It reads',
    items: [
      { id: 'prices-scores', name: 'Prices, scores', state: 'working', live: 'scan', today: ['The hourly scan gives a price, a move and a score for each US name Lyra covers.'] },
      { id: 'your-names', name: 'Your names', state: 'working', today: ['What you own, what you watch and the goal you set, when you are signed in.'] },
      { id: 'filings', name: 'Filings', state: 'working', today: ['What a company filed with the US regulator.'] },
      { id: 'fund-moves', name: 'Fund moves', state: 'working', today: ['What large funds reported buying and selling.'] },
      { id: 'news', name: 'News', state: 'working', today: ['Free news feeds, quoted as reported and never as fact.'] },
      { id: 'calendar', name: 'Calendar', state: 'working', today: ['Company reports and economic dates.'] },
      { id: 'economy', name: 'Economy', state: 'working', today: ['Official Australian figures.'] },
      { id: 'past-chats', name: 'Past chats', state: 'working', today: ['Your last few turns, unless you switched that off.'] },
      { id: 'your-press', name: 'Your press', state: 'partly', first: 'stories', today: ['Ask about a name and it may be given one recent headline on it.', 'It does not read the news on everything you own.'], later: 'Reads the stories about your names' },
      { id: 'past-ideas', name: 'Past ideas', state: 'planned', first: 'idea-record', today: ['It cannot read back an idea it gave you.'], later: 'Reads how its earlier ideas went' },
    ],
  },
  {
    id: 'first',
    name: 'Code goes first',
    items: [
      { id: 'limits', name: 'Limits', state: 'working', today: ['Shares the free answers fairly, so one person cannot use them all.'] },
      { id: 'hidden-orders', name: 'Planted orders', state: 'working', today: ['Looks for instructions hidden in a question or a page.'] },
      { id: 'code-only', name: 'Code-only jobs', state: 'working', today: ['Code handles a price alert, a buy, a sale, a name to watch and "should I buy?", with no model asked.'] },
      { id: 'one-pick', name: 'One pick', state: 'partly', first: 'idea-record', today: ['On Test an idea, code picks one company with a reason and a risk, or none.', 'No model explains the pick.'], later: 'The model explains the pick' },
      { id: 'what-if-sums', name: 'What-if sums', state: 'planned', first: 'what-if', today: ['Ask does not work out what a buy or a sale would do to your goal.'], later: 'Code works out each choice in money' },
      { id: 'draws-charts', name: 'Draws charts', state: 'partly', first: 'figure-source', today: ["Code draws one line under an answer: a name's score over 30 days."], later: 'Other charts, drawn from stored figures' },
    ],
  },
  {
    id: 'models',
    name: 'The models',
    items: [
      { id: 'small-gemma', name: 'Small Gemma', state: 'working', today: ['A smaller Gemma 4 that Lyra runs itself.', 'It writes at night when the others are busy.'] },
      { id: 'your-key', name: 'Your key', state: 'working', today: ['If you add one, your own model answers you in place of the free ones.'] },
    ],
  },
  {
    id: 'after',
    name: 'Checked after',
    items: [
      { id: 'six-guards', name: 'Six guards', state: 'working', today: ['Every answer is checked for figures, advice, planted orders, safety, secrets and private details.'] },
      { id: 'source-check', name: 'Source check', state: 'planned', first: 'figure-source', today: ['Figures are checked against the facts given, but a figure does not carry its own source.'], later: 'A figure with no source is cut' },
      { id: 'second-try', name: 'Second try', state: 'partly', today: ['For a company read or an idea brief, a failed answer goes to the next model.'], later: 'The same for a question in Ask' },
    ],
  },
  {
    id: 'speaks',
    name: 'Where it speaks',
    items: [
      { id: 'ask', name: 'Ask', state: 'working', today: ['Answers a typed question, in the app.'], uses: ['prices-scores', 'your-names', 'filings', 'fund-moves', 'calendar', 'economy', 'past-chats', 'six-guards', 'chats', 'usage-record'] },
      { id: 'home', name: 'Home', state: 'working', today: ['Your day and the market, in words.'] },
      { id: 'stock-page', name: 'Stock page', state: 'working', today: ['Why a name scored what it did, and one company in depth.'] },
      { id: 'findings', name: 'Findings', state: 'working', today: ['Chooses how a finding is laid out.'] },
      { id: 'smart-money', name: 'Smart Money', state: 'working', today: ['A read of the headlines on large investors.'] },
      { id: 'ideas', name: 'Ideas', state: 'working', today: ["A short brief on an idea Lyra's scout found."] },
      { id: 'updates', name: 'Updates', state: 'working', today: ["The last US session, and the evening's news."] },
      { id: 'filing-page', name: 'Filing page', state: 'working', today: ['A checked summary, shown when you open a filing.'] },
      { id: 'telegram', name: 'Telegram', state: 'partly', today: ['Answers questions only for invited people, in their own chat.', 'Any other connected chat gets commands, not answers.'] },
      { id: 'page-help', name: 'Page help', state: 'partly', first: 'pages-tell', today: ['Ask can explain some pages, not all of them.'], later: 'Knows what is on the page you are looking at' },
      { id: 'speaks-first', name: 'Speaks first', state: 'planned', today: ['Lyra sends reads and alerts, but never starts a conversation.'], later: 'Opens with one thing worth your time' },
    ],
  },
  {
    id: 'night',
    name: 'While you sleep',
    items: [
      { id: 'market-read', name: 'Market read', state: 'working', live: 'marketRead', today: ['Writes up the last US session after each close.'] },
      { id: 'evening-news', name: 'Evening news', state: 'working', live: 'eveningNews', today: ['Opens fresh news pages and writes one short item from each.'] },
      { id: 'filing-summaries', name: 'Filing summaries', state: 'working', today: ['Reads new company filings each night.'] },
      { id: 'what-it-does', name: 'What a company does', state: 'partly', today: ['Each day it reads a few yearly reports, and writes one sentence on each company.', "A stock's page shows the sentence once there is one."], later: 'One for every US company Lyra scans' },
      { id: 'second-look', name: 'Second look', state: 'working', seen: '2026-12-24', today: ['A model marks the market read after it is published.'] },
      { id: 'chart-read', name: '100-chart read', state: 'off', seen: '2026-12-25', today: ['Would write a few lines on 100 market charts.'] },
      { id: 'telegram-reads', name: 'Telegram reads', state: 'working', switch: 'accountReads', today: ['A morning and evening read to every connected chat.'] },
      { id: 'press-watch', name: 'Press watch', state: 'partly', first: 'stories', today: ['The evening briefing puts items on your names first.', 'Nothing searches the wider news for them.'], later: 'Searches the news for your names' },
      { id: 'looks-into-it', name: 'Looks into it', state: 'planned', first: 'notes', today: ['Nothing reads up on a worry you told it about.'], later: 'Reads up on what worries you' },
      { id: 'idea-results', name: 'Idea results', state: 'partly', first: 'idea-record', today: ['An idea you try with pretend money is checked after 5, 20 and 60 trading days.', 'Nothing looks back at one you did not try.'], later: 'Checks every idea it gave you' },
    ],
  },
  {
    id: 'keeps',
    name: 'What it keeps',
    items: [
      { id: 'chats', name: 'Chats', state: 'working', today: ['The question and the answer when you are signed in, unless you switched that off.'] },
      { id: 'telegram-chats', name: 'Telegram chats', state: 'working', today: ["An invited person's last few messages, for up to 7 days."] },
      { id: 'your-trades', name: 'Your trades', state: 'working', today: ['Kept only after you press Confirm.'] },
      { id: 'your-alerts', name: 'Your alerts', state: 'working', today: ['The price you set for a name you watch.'] },
      { id: 'your-facts', name: 'Your facts', state: 'partly', first: 'notes', today: ['Short facts you type in Account are saved.', 'They can shape a suggested question, but never the words of an answer.'], later: 'Ask uses them, and says when it did' },
      { id: 'its-ideas', name: 'Its ideas', state: 'partly', first: 'idea-record', today: ['An idea you try with pretend money is kept, with how it went.', 'It does not keep the ones you did not try.'], later: 'Keeps every idea with its price and reason' },
      { id: 'how-sure', name: 'How sure', state: 'planned', first: 'notes', today: ['It never asks how sure you feel.'], later: 'Keeps how sure you felt about a name' },
    ],
  },
  {
    id: 'watches',
    name: 'What watches it',
    items: [
      { id: 'tests', name: 'Tests', state: 'working', today: ['Run on every change to the app.', 'Saved good answers must pass, and known bad ones must fail.'] },
      { id: 'weekly-test', name: 'Weekly test', state: 'working', today: ['Scores the free models on made-up questions.'] },
      { id: 'usage-record', name: 'Usage record', state: 'working', today: ['Counts each call by job, model and result, never the words.'] },
      { id: 'traces', name: 'Traces', state: 'working', switch: 'traces', today: ['The same kind of facts go to a tracing service, with no words in them.'] },
      { id: 'owner-page', name: 'AI Ops page', state: 'working', today: ['The owner sees 30 days of runs.'] },
      { id: 'own-record', name: 'Own record', state: 'partly', first: 'idea-record', today: ['Your Track Record shows how the ones you tried with pretend money went.', 'It cannot show how the others went.'], later: 'Shows how all its ideas went, good and bad' },
      { id: 'your-thumbs', name: 'Your thumbs', state: 'partly', today: ['You can rate a message on Telegram.'], later: 'Thumbs under an answer in Ask' },
    ],
  },
];

/** What it can do, in the drawing's eight groups. */
export const CAN_DO: Group[] = [
  {
    id: 'answer',
    name: 'Answer',
    items: [
      { id: 'in-ask', name: 'In Ask', state: 'working', today: ['Answers a typed question in the app.'] },
      { id: 'many-sources', name: 'Many sources', state: 'working', today: ['Reads the scan, your names, filings, fund moves, the calendar and the economy for one answer.'] },
      { id: 'on-telegram', name: 'On Telegram', state: 'partly', today: ['Answers questions only for invited people, in their own chat.'] },
      { id: 'its-sources', name: 'Its sources', state: 'partly', first: 'figure-source', today: ['A question about a company lists the records behind the answer.', 'Under an answer, you can open what was read and what was not checked.', 'A figure in the text does not carry its own source and date.'], later: 'Each figure says where it came from, and when' },
      { id: 'one-picture', name: 'One picture', state: 'partly', first: 'figure-source', today: ["Draws one line: the first name's score over 30 days."], later: 'The picture that suits the question' },
      { id: 'live-charts', name: 'Live charts', state: 'planned', first: 'figure-source', today: ['No chart in an answer can be touched or changed.'], later: 'Charts you can touch, inside an answer' },
    ],
  },
  {
    id: 'explain',
    name: 'Explain',
    items: [
      { id: 'a-score', name: 'A score', state: 'working', today: ['Says why a name scored what it did.'] },
      { id: 'one-company', name: 'One company', state: 'working', today: ['A longer read of one name, with its evidence.'] },
      { id: 'the-market', name: 'The market', state: 'working', today: ['The story of the day.'] },
      { id: 'your-day', name: 'Your day', state: 'working', today: ['A short brief on Home.'] },
      { id: 'last-session', name: 'Last session', state: 'working', live: 'marketRead', today: ['What the last US session did.'] },
      { id: 'tonights-news', name: "Tonight's news", state: 'working', live: 'eveningNews', today: ['A short item from each news page it opened.'] },
      { id: 'a-filing', name: 'A filing', state: 'working', today: ['A few lines, each tied to a passage in the filing.', 'A filing it cannot prove a line from gets no summary.'] },
      { id: 'large-investors', name: 'Smart money', state: 'working', today: ['What the headlines say about large investors.'] },
      { id: 'this-page', name: 'This page', state: 'partly', first: 'pages-tell', today: ['Explains some of the pages you can be on.'], later: 'Explains what is on the page in front of you' },
      { id: 'charts-100', name: '100 charts', state: 'off', seen: '2026-12-25', today: ['A few lines on 100 market charts.'] },
    ],
  },
  {
    id: 'compare',
    name: 'Compare',
    items: [
      { id: 'two-names', name: 'Two names', state: 'partly', first: 'figure-source', today: ['Compares names in words, with a few rows under them.'], later: 'The two side by side, in one picture' },
      { id: 'past-flags', name: 'Past flags', state: 'partly', first: 'nothing', today: ['How each flag went is kept and shown on Track Record.', 'Ask cannot use it.'], later: 'Ask can say how flags like this one went' },
      { id: 'peers', name: 'Peers', state: 'partly', first: 'alike', today: ['Lists a few others in the same group, and how many rose or fell.', 'It cannot say why two companies are alike.'], later: 'Says which are most alike, and why' },
      { id: 'sell-or-keep', name: 'Sell or keep', state: 'planned', first: 'what-if', today: ['It does not work out what each choice does to your money.'], later: 'Shows both choices in money, and you decide' },
    ],
  },
  {
    id: 'find',
    name: 'Find',
    items: [
      { id: 'by-theme', name: 'By theme', state: 'working', today: ['Names in a theme you ask about.'] },
      { id: 'community-ideas', name: 'Community ideas', state: 'working', today: ["A brief on an idea Lyra's scout found."] },
      { id: 'take-a-look', name: 'Take a look', state: 'working', switch: 'cues', today: ['A nudge to look at a name you follow.'] },
      { id: 'todays-idea', name: "Today's idea", state: 'working', today: ['On weekdays, Test an idea shows one company with a reason and a risk, or says there is nothing new.', 'You need to be signed in.'] },
      { id: 'near-yours', name: 'Near yours', state: 'planned', first: 'alike', today: ['Nothing suggests a company like one you follow.'], later: 'A company like one you own, and how it differs' },
    ],
  },
  {
    id: 'warn',
    name: 'Warn',
    items: [
      { id: 'your-price', name: 'Your price', state: 'working', today: ['Tells you when an hourly close crosses the price you set.'] },
      { id: 'big-moves', name: 'Big moves', state: 'working', today: ['Tells you when something you own passes a set gain or loss.'] },
      { id: 'daily-reads', name: 'Daily reads', state: 'working', switch: 'accountReads', today: ['A morning and evening read to every connected chat.'] },
      { id: 'bad-press', name: 'Bad press', state: 'planned', first: 'stories', today: ['Stock news is marked good, bad or neutral.', 'Nothing warns you when a bad one is about a name you own.'], later: 'Tells you, because you own it' },
      { id: 'the-reason', name: 'The reason', state: 'planned', first: 'stories', today: ['An alert says what happened, not why.'], later: 'Says what was reported that day' },
    ],
  },
  {
    id: 'log',
    name: 'Log',
    items: [
      { id: 'a-buy', name: 'A buy', state: 'working', today: ['Reads what you bought and fills in a card for you to confirm.'] },
      { id: 'watched-names', name: 'Watched names', state: 'working', today: ['Adds a name you ask for.'] },
      { id: 'undo', name: 'Undo', state: 'working', today: ['Takes back a change you confirmed.'] },
      { id: 'a-sale', name: 'A sale', state: 'working', today: ['Reads a sale you already made and fills in a card for you to confirm.', 'It needs the number of shares and the price of each.'] },
    ],
  },
  {
    id: 'remember',
    name: 'Remember',
    items: [
      { id: 'earlier-chats', name: 'Past chats', state: 'working', today: ['Picks up from your last few turns on a new visit.'] },
      { id: 'told-facts', name: 'Your facts', state: 'partly', first: 'notes', today: ['Keeps short facts you type in Account.', 'The words never reach an answer.'], later: 'Ask uses them, and says when it did' },
      { id: 'your-interests', name: 'Your interests', state: 'working', switch: 'interests', today: ['Notices the names you keep asking about.'] },
      { id: 'kept-ideas', name: 'Its ideas', state: 'partly', first: 'idea-record', today: ['An idea you try with pretend money is kept, with how it went.', 'It never looks back at the ones you did not try.'], later: 'Shows every idea it gave you, and how it went' },
      { id: 'your-confidence', name: 'Your confidence', state: 'planned', first: 'notes', today: ['It never asks how sure you feel.'], later: 'Asks once, and remembers your answer' },
    ],
  },
  {
    id: 'act',
    name: 'Act, with your yes',
    items: [
      { id: 'price-alert', name: 'Price alert', state: 'working', today: ['Set only after you press Confirm.'] },
      { id: 'pretend-trade', name: 'Pretend trade', state: 'partly', first: 'idea-record', today: ["You can try one on Test an idea, on a stock's page or under a plan.", 'The Paper Bot reads one you type in.', 'Ask never leads you there.'], later: 'Ask offers it, and you press to try it' },
    ],
  },
];

export const countOf = (items: Item[]): Record<State, number> => {
  const count: Record<State, number> = { working: 0, planned: 0, partly: 0, off: 0 };
  for (const item of items) count[item.state] += 1;
  return count;
};

export const allItems = (groups: Group[]): Item[] => groups.flatMap((group) => group.items);

export function findItem(groups: Group[], id: string): { group: Group; item: Item } | null {
  for (const group of groups) {
    const item = group.items.find((one) => one.id === id);
    if (item) return { group, item };
  }
  return null;
}
