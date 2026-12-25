/**
 * The short Telegram message for one event: a bold line saying what happened, the company by name
 * and what it does, the figure, and one button that opens the page behind it.
 *
 * The record of the event keeps its full title and body, which is what /account/messages shows, so
 * nothing is lost by the message being short. Every figure here is one the sender stored with the
 * event; this file formats and never works a number out. An event with no card below, or one whose
 * figures are not all there, returns null and keeps the longer look in telegram-templates.ts.
 */
import { exchangeOf } from '@/lib/market-calendar';
import { moneyNamed } from '@/lib/money-named';
import { SCORE_FROM_HOURLY, STRONG_LIST_UNTESTED } from '@/lib/score-words';
import { tradeCurrency } from '@/lib/symbols';
import { tickerWords } from '@/lib/ticker-words';
import { RESEARCH_SUFFIX } from './templates';
import type { NotificationEvent } from './types';

export interface TelegramCard {
  /** Every line above the closing one, as Telegram HTML. */
  body: string;
  /** The closing line, in italics. */
  footer: string;
  /** The one button: its words and the page inside Lyra it opens. */
  button: { label: string; path: string };
}

type Figures = Record<string, unknown>;

const escape = (text: string): string => text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

const number = (value: unknown): number | null => (typeof value === 'number' && Number.isFinite(value) ? value : null);
const words = (value: unknown): string | null => (typeof value === 'string' && value.trim() ? value.trim() : null);

const money = (value: number, symbol: string): string => moneyNamed(value, tradeCurrency(symbol));
/** A level in a headline drops empty cents: "US$170", and "US$170.50" stays. */
const roundMoney = (value: number, symbol: string): string => money(value, symbol).replace(/\.00(?= |$)/, '');
const signed = (pct: number): string => `${pct > 0 ? '+' : ''}${pct.toFixed(1)}%`;
const arrow = (up: boolean): string => (up ? '🔺' : '🔻');

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

const LONG_MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
const WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

function dayIn(ms: number, zone: string): { year: number; month: number; day: number } {
  const parts = new Intl.DateTimeFormat('en-US', { timeZone: zone, year: 'numeric', month: 'numeric', day: 'numeric' }).formatToParts(new Date(ms));
  const part = (type: string) => Number(parts.find((entry) => entry.type === type)?.value);
  return { year: part('year'), month: part('month'), day: part('day') };
}

/**
 * "2 Dec", with the year once it is not the year the message is sent in. Null when the stamp cannot
 * be read. A day the reader chose is said in Sydney; a market's day is said on its own exchange (`marketDay`).
 */
function shortDay(stamp: unknown, sentAt: string, zone = 'Australia/Sydney'): string | null {
  const at = typeof stamp === 'string' ? Date.parse(stamp) : NaN;
  if (!Number.isFinite(at)) return null;
  const day = dayIn(at, zone);
  const sent = Date.parse(sentAt);
  const year = Number.isFinite(sent) && dayIn(sent, zone).year !== day.year ? ` ${day.year}` : '';
  return `${day.day} ${MONTHS[day.month - 1]}${year}`;
}

/** "14 January 2027" from a plain calendar date, "2027-01-14". Null when it is not one. */
function longDate(value: unknown): string | null {
  const found = typeof value === 'string' ? /^(\d{4})-(\d{2})-(\d{2})$/.exec(value) : null;
  const month = found ? LONG_MONTHS[Number(found[2]) - 1] : undefined;
  return found && month ? `${Number(found[3])} ${month} ${found[1]}` : null;
}

const marketZone = (symbol: string): string => (exchangeOf(symbol) === 'ASX' ? 'Australia/Sydney' : 'America/New_York');

/**
 * "Tue 15 Dec": the day of a stored market reading on its own exchange. A US close is the next day
 * in Sydney, and quiet hours can hold an alert overnight, so the card names the day and never says "now".
 */
function marketDay(stamp: unknown, event: NotificationEvent, symbol: string): string | null {
  const zone = marketZone(symbol);
  const short = shortDay(stamp, event.createdAt, zone);
  if (!short) return null;
  const day = dayIn(Date.parse(stamp as string), zone);
  return `${WEEKDAYS[new Date(Date.UTC(day.year, day.month - 1, day.day)).getUTCDay()]} ${short}`;
}

/** "<b>Texas Instruments</b> (TXN) · chips". A name Lyra cannot put words to shows its ticker alone. */
function companyLine(symbol: string, figures: Figures): string {
  const shipped = tickerWords(symbol);
  const name = words(figures.ticker_name) ?? shipped.name;
  const what = words(figures.ticker_what) ?? shipped.what;
  const lead = name && name.toUpperCase() !== symbol ? `<b>${escape(name)}</b> (${escape(symbol)})` : `<b>${escape(symbol)}</b>`;
  return what ? `${lead} · ${escape(what)}` : lead;
}

const RESEARCH = `<i>${RESEARCH_SUFFIX}</i>`;
/** Said in every card that shows a score, a strong setup or how one went, as its last line before the closing one. */
const UNTESTED = escape(STRONG_LIST_UNTESTED);
/** A closing line that says where or when first: "Source: RBA · Research, not advice." */
const closing = (lead: string): string => `<i>${escape(lead)} · ${RESEARCH_SUFFIX}</i>`;

function card(head: string, company: string | null, lines: string[], footer: string, button: TelegramCard['button']): TelegramCard {
  const top = company ? `<b>${escape(head)}</b>\n${company}` : `<b>${escape(head)}</b>`;
  return { body: lines.length ? `${top}\n\n${lines.join('\n')}` : `${top}\n`, footer, button };
}

/*
 * Each of the three alerts below gives the day its figures were read, on the name's own exchange. One
 * stored with no time for its reading keeps the longer look, which says no day at all.
 */

/** A level the reader set on a watched name, crossed at an hourly close. */
function levelCard(event: NotificationEvent, symbol: string, figures: Figures): TelegramCard | null {
  const side = /^reader_level:[^:]+:(above|below):/.exec(event.dedupeKey)?.[1];
  const level = number(figures.target_price);
  const price = number(figures.current_price);
  const read = marketDay(figures.candle_time, event, symbol);
  if (!side || level === null || price === null || !read) return null;
  const up = side === 'above';
  const setOn = shortDay(figures.target_price_set_at, event.createdAt);
  const note = words(figures.level_note);
  return card(
    `${up ? 'Rose above' : 'Fell below'} your ${roundMoney(level, symbol)} level`,
    companyLine(symbol, figures),
    [
      `${arrow(up)} <b>${escape(money(price, symbol))}</b> at the hourly close, ${read}`,
      `You set ${escape(money(level, symbol))}${setOn ? ` on ${setOn}` : ''}.`,
      ...(note ? [escape(note)] : []),
    ],
    RESEARCH,
    { label: `Open ${symbol}`, path: `/tickers/${encodeURIComponent(symbol)}` },
  );
}

/** A holding that has moved a set distance from what was paid for it. */
function holdingCard(event: NotificationEvent, symbol: string, figures: Figures): TelegramCard | null {
  const move = number(figures.current_move_pct);
  const read = marketDay(figures.candle_time, event, symbol);
  if (move === null || Math.round(Math.abs(move)) === 0 || !read) return null;
  const up = move > 0;
  const price = number(figures.current_price);
  return card(
    `${Math.round(Math.abs(move))}% ${up ? 'over' : 'under'} what you paid`,
    companyLine(symbol, figures),
    [
      `${arrow(up)} <b>${signed(move)}</b> since you bought`,
      price === null ? `At the hourly close, ${read}.` : `Price ${escape(money(price, symbol))} at the hourly close, ${read}.`,
      ...(figures.uncosted_lots === true ? ['Lots with no cost saved are not in this figure.'] : []),
    ],
    RESEARCH,
    { label: 'Open your holding', path: '/portfolio' },
  );
}

/** A watched name that has moved a set distance from its price on the day it was added. */
function watchedCard(event: NotificationEvent, symbol: string, figures: Figures): TelegramCard | null {
  const move = number(figures.current_move_pct);
  const read = marketDay(figures.candle_time, event, symbol);
  if (move === null || Math.round(Math.abs(move)) === 0 || !read) return null;
  const up = move > 0;
  return card(
    `${up ? 'Up' : 'Down'} ${Math.round(Math.abs(move))}% since you added it`,
    companyLine(symbol, figures),
    [`${arrow(up)} <b>${signed(move)}</b> since you started watching`, `At the hourly close, ${read}.`],
    RESEARCH,
    { label: `Open ${symbol}`, path: '/watchlist' },
  );
}

/** Under this many setups a percentage says more than the count can carry. */
const PERCENT_FROM = 20;

/**
 * How similar setups went, in the words of cohort_line (workers/stock_scanner/outcome_job.py): the real count at
 * any size, with the small bar a rise has to clear. An older event holds a rate with no count, so it says nothing.
 */
function similarSetups(figures: Figures): string[] {
  const [of, rose, bar] = [number(figures.cohort_setups), number(figures.cohort_rose), number(figures.cohort_win_threshold_pct)];
  if (of === null || rose === null || bar === null || of < 1 || rose < 0 || rose > of) return [];
  const cleared = `more than ${bar}% in 5 trading days.`;
  if (of === 1) return [`The one similar setup ${rose ? 'rose' : 'did not rise'} ${cleared}`];
  const count = `${rose.toLocaleString('en-AU')} of ${of.toLocaleString('en-AU')} similar setups`;
  if (of < PERCENT_FROM) return [`${count} rose ${cleared}`];
  const middle = number(figures.cohort_median_pct);
  return [`${count} (${Math.round((100 * rose) / of)}%) rose ${cleared}`, ...(middle === null ? [] : [`The middle one moved ${signed(Number(middle.toFixed(1)))}.`])];
}

/** How a setup went over the five trading days after it, beside how similar setups went. */
function followupCard(event: NotificationEvent, symbol: string, figures: Figures): TelegramCard | null {
  const move = number(figures.return_5d);
  if (move === null) return null;
  const shown = Number(move.toFixed(1));
  const setOn = shortDay(figures.signal_candle_time, event.createdAt, marketZone(symbol));
  return card(
    `${shown > 0 ? 'Rose' : shown < 0 ? 'Fell' : 'Flat'} in the 5 days after its setup`,
    companyLine(symbol, figures),
    [
      `${shown === 0 ? '' : `${arrow(shown > 0)} `}<b>${signed(shown)}</b> in 5 trading days`,
      ...similarSetups(figures),
      UNTESTED,
    ],
    setOn ? closing(`Setup of ${setOn}`) : RESEARCH,
    { label: 'See the record', path: '/track-record' },
  );
}

/**
 * A name the scan newly reads as a strong setup. It says what was read and the figures: the price at
 * that reading with its move on the day, and the score with its change. It never says what to do about
 * it. "On the day", with the day in the closing line: an alert held overnight must not read as today's.
 */
function setupCard(event: NotificationEvent, symbol: string, figures: Figures): TelegramCard | null {
  const score = number(figures.signal_score);
  if (score === null) return null;
  const price = number(figures.close);
  const change = number(figures.score_delta);
  const by = change === null ? 0 : Math.round(Math.abs(change));
  const read = marketDay(figures.candle_time, event, symbol);
  const pct = number(figures.day_change_pct);
  const move = pct === null ? null : Number(pct.toFixed(1));
  return card(
    'Turning up after a fall',
    // Lyra's own name for the company first; the name the alert carries only where Lyra has none.
    companyLine(symbol, { ...figures, ticker_name: figures.ticker_name ?? tickerWords(symbol).name ?? figures.company_name }),
    [
      ...(price === null || price <= 0 ? [] : [`${move === null || move === 0 ? '' : `${arrow(move > 0)} `}<b>${escape(money(price, symbol))}${move === null ? '' : `, ${signed(move)} on the day`}</b>`]),
      `Setup score ${Math.round(score)} out of 100${by === 0 ? '' : `, ${change! > 0 ? 'up' : 'down'} ${by}`}.`,
      escape(SCORE_FROM_HOURLY),
      UNTESTED,
    ],
    read ? closing(figures.session_closed === true ? `${read} close` : `Reading of ${read}`) : RESEARCH,
    { label: 'What Lyra read', path: `/tickers/${encodeURIComponent(symbol)}` },
  );
}

/**
 * A year of holding coming up, from the reader's own records. A sale on the anniversary itself is a day
 * early, so the date is followed by the day it counts from.
 */
function yearHeldCard(symbol: string, figures: Figures): TelegramCard | null {
  const left = number(figures.days_left);
  const date = longDate(figures.anniversary);
  if (left === null || left < 0 || !date) return null;
  return card(
    `One year of holding, ${left === 0 ? 'today' : `in ${left} day${left === 1 ? '' : 's'}`}`,
    companyLine(symbol, figures),
    [`<b>${date}</b>`, 'Counts as held over a year from the day after.', 'Gains on shares held over a year can be taxed at half.'],
    closing('Not tax advice; check with your accountant'),
    { label: 'Open your holding', path: '/portfolio' },
  );
}

const CALENDAR = { label: 'Open the calendar', path: '/calendar' };
const RBA = closing('Source: RBA');

/** A central-bank day. `kind` says which; a kind with no card here keeps the longer look. */
function rateCard(figures: Figures): TelegramCard | null {
  switch (figures.kind) {
    case 'rba_prebrief':
      return card('The Reserve Bank decides on rates today', null, ['<b>2:30pm Sydney</b>', 'It can move the value of US shares in Australian dollars.'], RBA, CALENDAR);
    case 'rba_minutes':
      return card('Reserve Bank meeting notes out today', null, ['<b>11:30am Sydney</b>'], RBA, CALENDAR);
    case 'rba_chart_pack':
      return card('Reserve Bank chart pack out today', null, ['<b>11:30am Sydney</b>'], RBA, CALENDAR);
    case 'fomc_after':
      return card('The US central bank decided overnight', null, ['It affects the price of growth shares.'], closing('Source: Federal Reserve'), CALENDAR);
    case 'rba_decision': {
      const rate = number(figures.rate_pct);
      const verb = figures.action === 'held' ? 'stay at' : figures.action === 'cut' ? 'cut to' : figures.action === 'raised' ? 'raised to' : null;
      if (rate === null || !verb) return null;
      const before = number(figures.aud_before);
      const after = number(figures.aud_after);
      const move = before !== null && after !== null && before > 0 ? Number((((after - before) / before) * 100).toFixed(1)) : null;
      const dollar =
        move === null
          ? []
          : move === 0
            ? ['The Australian dollar has not moved since the announcement.']
            : [`${arrow(move > 0)} <b>Australian dollar ${signed(move)}</b>`, `US shares are worth about ${Math.abs(move).toFixed(1)}% ${move > 0 ? 'less' : 'more'} in Australian dollars.`];
      return card(`Interest rates ${verb} ${rate.toFixed(2)}%`, null, dollar, RBA, CALENDAR);
    }
    default:
      return null;
  }
}

const record = (value: unknown): Figures | null => (value && typeof value === 'object' && !Array.isArray(value) ? (value as Figures) : null);
const shares = (count: number): string => `${count} share${count === 1 ? '' : 's'}`;
const PRACTICE = closing('Practice account');

/**
 * A practice order: waiting for the reader, filled, or stopped by a safety check. The order rides in
 * the stored figures (`intent`, `fill`), so the name comes from there and not from what the event links to.
 */
function practiceCard(event: NotificationEvent, figures: Figures): TelegramCard | null {
  const order = record(event.type === 'paper_fill' ? figures.fill : figures.intent);
  const symbol = words(order?.symbol)?.toUpperCase();
  const side = order?.side === 'buy' || order?.side === 'sell' ? order.side : null;
  const count = number(order?.quantity);
  if (!order || !symbol || !side || count === null || count <= 0) return null;
  const company = companyLine(symbol, figures);
  if (event.type === 'paper_approval_required') {
    return card(
      'A practice order is waiting for you',
      company,
      [`A ${side} order for ${shares(count)}, practice money only.`, 'Nothing happens until you approve it.'],
      PRACTICE,
      { label: 'Open practice account', path: '/paper-bot' },
    );
  }
  if (event.type === 'risk_blocked') {
    return card('A practice order was blocked', company, ['A safety check failed, so nothing happened.'], PRACTICE, { label: 'Open practice account', path: '/paper-bot' });
  }
  const price = number(order.fillPrice);
  if (price === null) return null;
  return card(
    'Your practice order filled',
    company,
    [`<b>${side === 'buy' ? 'Bought' : 'Sold'} ${shares(count)} at ${escape(money(price, symbol))}</b>`],
    closing('Practice money only'),
    { label: 'Open practice account', path: '/paper-bot' },
  );
}

/** "<b>Adobe</b> (ADBE, design software)", for a name inside a list. The words stored with the event answer first. */
function namedInList(symbol: string, figures: Figures): string {
  const stored = record(record(figures.ticker_words)?.[symbol]);
  const shipped = tickerWords(symbol);
  const name = words(stored?.name) ?? shipped.name;
  const what = words(stored?.what) ?? shipped.what;
  if (!name || name.toUpperCase() === symbol) return what ? `<b>${escape(symbol)}</b> (${escape(what)})` : `<b>${escape(symbol)}</b>`;
  return `<b>${escape(name)}</b> (${escape(symbol)}${what ? `, ${escape(what)}` : ''})`;
}

/** A month, a quarter or a year of the reader's own holdings: the return, then the best and the hardest name. */
function reviewCard(event: NotificationEvent, figures: Figures): TelegramCard | null {
  const move = number(figures.performance_pct);
  const measured = number(figures.positions_measured);
  const label = words(figures.period_label);
  if (move === null || measured === null || measured < 1 || !label) return null;
  const shown = Number(move.toFixed(1));
  const size = `${Math.abs(shown).toFixed(1)}%`;
  const went = shown > 0 ? `up ${size}` : shown < 0 ? `down ${size}` : 'flat';
  const head =
    event.type === 'monthly_review'
      ? `${label.split(' ')[0]}: your shares ${shown > 0 ? `rose ${size}` : shown < 0 ? `fell ${size}` : 'were flat'}`
      : event.type === 'quarterly_review'
        ? `Last 3 months: ${went}`
        : `Your ${label}: ${went}`;
  const mover = (entry: unknown, tag: string | null): string[] => {
    const found = record(entry);
    const symbol = words(found?.symbol)?.toUpperCase();
    const pct = number(found?.pct);
    if (!symbol || pct === null) return [];
    const figure = Number(pct.toFixed(1));
    return [`${figure === 0 ? '' : `${arrow(figure > 0)} `}${namedInList(symbol, figures)} ${signed(figure)}${tag ? ` · ${tag}` : ''}`];
  };
  const worst = mover(figures.worst, 'hardest');
  const skipped = number(figures.positions_skipped) ?? 0;
  const leftOut = words(figures.left_out);
  return card(
    head,
    null,
    [
      ...mover(figures.best, worst.length ? 'best' : null),
      ...worst,
      ...(skipped > 0 ? [`${skipped} left out with no stored prices.`] : []),
      ...(leftOut ? [`${escape(leftOut)}.`] : []),
    ],
    closing(`${measured} ${measured === 1 ? 'share' : 'shares'} measured`),
    { label: 'See your portfolio', path: '/portfolio' },
  );
}

/** "Fri 11 Dec" from a stored date. The sender stored the exchange's own day, so no time zone is applied. */
function weekDay(stored: string | null): string | null {
  const found = stored ? /^(\d{4})-(\d{2})-(\d{2})$/.exec(stored) : null;
  if (!found) return null;
  const stamp = new Date(Date.UTC(Number(found[1]), Number(found[2]) - 1, Number(found[3])));
  const month = MONTHS[stamp.getUTCMonth()];
  const weekday = WEEKDAYS[stamp.getUTCDay()];
  return month && weekday && stamp.getUTCDate() === Number(found[3]) ? `${weekday} ${stamp.getUTCDate()} ${month}` : null;
}

/** "3 names looked like they were turning up": the week's strong setups, in the reader's words. */
function lookedLikeTurningUp(count: number): string {
  if (count === 1) return '1 name looked like it was turning up';
  return `${count > 0 ? count : 'No'} names looked like they were turning up`;
}

/** The week: the reader's return when there is one, and how many names looked like they were turning up. */
function weeklyCard(figures: Figures): TelegramCard | null {
  const day = weekDay(words(figures.session_date));
  const strong = number(figures.strong_setups);
  if (!day || strong === null || strong < 0) return null;
  const footer = closing(`Week to ${day}`);
  const move = number(figures.performance_pct);
  const measured = number(figures.positions_measured) ?? 0;
  const leftOut = words(figures.left_out);
  if (move === null || measured < 1) {
    // No holding could be measured: the week is the setups alone, and the button goes to them.
    return card(
      strong > 0 ? `${lookedLikeTurningUp(strong)} this week` : 'A quiet week: no names were turning up',
      null,
      [...(leftOut ? [`No return to show, ${escape(leftOut)}.`] : []), ...(strong > 0 ? [UNTESTED] : [])],
      footer,
      { label: 'See all setups', path: '/radar' },
    );
  }
  const shown = Number(move.toFixed(1));
  const size = `${Math.abs(shown).toFixed(1)}%`;
  const skipped = number(figures.positions_skipped) ?? 0;
  return card(
    `Your week: ${shown > 0 ? `up ${size}` : shown < 0 ? `down ${size}` : 'flat'}`,
    null,
    [
      `${shown === 0 ? '' : `${arrow(shown > 0)} `}<b>${signed(shown)}</b> ${measured === 1 ? 'on your 1 share' : `across your ${measured} shares`}`,
      `${lookedLikeTurningUp(strong)}.`,
      ...(skipped > 0 ? [`${skipped} left out with no stored prices.`] : []),
      ...(leftOut ? [`${escape(leftOut)}.`] : []),
      ...(strong > 0 ? [UNTESTED] : []),
    ],
    footer,
    { label: 'See your portfolio', path: '/portfolio' },
  );
}

const counted = (count: number, one: string, many: string): string => (count === 1 ? `1 ${one}` : `${count} ${many}`);

/** The day's digest: the names that look like they are turning up, or a quiet day said plainly. */
function digestCard(figures: Figures): TelegramCard | null {
  const stored = words(figures.session_date);
  const day = weekDay(stored);
  const strong = number(figures.strong_setups);
  const forming = number(figures.watchlist_setups) ?? 0;
  if (!day || strong === null || strong < 0) return null;
  // "Close" is said only of a day that was read to its last hour.
  const footer = closing(figures.session_closed === true ? `${day} close` : `Readings of ${day}`);
  if (strong > 0) {
    const rows = (Array.isArray(figures.strong_names) ? figures.strong_names : []).flatMap((entry: unknown) => {
      const found = record(entry);
      const symbol = words(found?.symbol)?.toUpperCase();
      if (!symbol) return [];
      const pct = number(found?.day_change_pct);
      const move = pct === null ? null : Number(pct.toFixed(1));
      // A name that last closed on another day (an ASX name beside US ones) says its own day.
      const own = words(found?.day);
      const otherDay = own && own !== stored ? weekDay(own) : null;
      return [`${move === null || move === 0 ? '' : `${arrow(move > 0)} `}${namedInList(symbol, figures)}${move === null ? '' : ` ${signed(move)}`}${otherDay ? ` · ${otherDay}` : ''}`];
    });
    const more = Math.max(strong - rows.length, 0);
    const formingWords = forming === 1 ? '1 more is forming' : `${forming} more are forming`;
    const rest = more > 0 && forming > 0 ? `${more} more like these, and ${formingWords}.` : more > 0 ? `${more} more like these.` : forming > 0 ? `${formingWords}.` : null;
    return card(
      strong === 1 ? '1 name looks like it is turning up' : `${strong} names look like they are turning up`,
      null,
      [...rows, ...(rest ? [rest] : []), UNTESTED],
      footer,
      { label: 'See all setups', path: '/radar' },
    );
  }
  const alerts = number(figures.alerts_sent) ?? 0;
  const checked = number(figures.levels_checked) ?? 0;
  const unchecked = number(figures.levels_unchecked) ?? 0;
  return card(
    alerts > 0 ? 'A quiet day: no new setups' : 'A quiet day: nothing new for you',
    null,
    [
      ...(forming > 0 ? [`${counted(forming, 'name is', 'names are')} forming.`] : []),
      ...(checked > 0 && figures.level_crossed !== true ? ['None of your names crossed a level.'] : []),
      ...(unchecked > 0 ? [`${unchecked} of your levels could not be checked.`] : []),
      ...(alerts > 0 ? [`You had ${counted(alerts, 'alert', 'alerts')} in the last day.`] : []),
    ],
    footer,
    { label: 'Open Lyra', path: '/radar' },
  );
}

/** The short message for this event, or null when it keeps the longer look. */
export function telegramCard(event: NotificationEvent): TelegramCard | null {
  const figures = event.payload;
  if (!figures) return null;
  if (event.type === 'macro_event') return rateCard(figures);
  if (event.type === 'monthly_review' || event.type === 'quarterly_review' || event.type === 'yearly_review') return reviewCard(event, figures);
  if (event.type === 'weekly_report') return weeklyCard(figures);
  if (event.type === 'daily_digest') return digestCard(figures);
  if (event.type === 'paper_approval_required' || event.type === 'risk_blocked' || event.type === 'paper_fill') return practiceCard(event, figures);
  const symbol = event.relatedEntityType === 'symbol' ? event.relatedEntityId?.trim().toUpperCase() : undefined;
  if (!symbol) return null;
  if (event.dedupeKey.startsWith('reader_level:')) return levelCard(event, symbol, figures);
  if (event.type === 'portfolio_price_move') return holdingCard(event, symbol, figures);
  if (event.type === 'watchlist_price_move') return watchedCard(event, symbol, figures);
  if (event.type === 'signal_followup') return followupCard(event, symbol, figures);
  // Only a new strong setup: a score jump, a forming setup and a setup that ended keep the longer look.
  if (event.type === 'signal_alert' && event.dedupeKey.startsWith(`signal_alert:${symbol}:strong_setup:`)) return setupCard(event, symbol, figures);
  if (event.type === 'cgt_anniversary') return yearHeldCard(symbol, figures);
  return null;
}

/**
 * The card as one message. `link` is a line to open the page, for a chat that cannot be given a button.
 * `note` is said under the figures: that a retried alert is late, and the time it is from.
 */
export function cardHtml(shown: TelegramCard, link?: string | null, note?: string | null): string {
  return [shown.body, note ? escape(note) : null, link, shown.footer].filter(Boolean).join('\n');
}
