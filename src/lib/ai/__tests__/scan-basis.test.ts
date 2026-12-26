/** What the chat knows about the scan's age and basis, the screen, and the real-time check (board row 561). */
import { describe, expect, it } from 'vitest';
import { buildGrounding } from '../chat-context';
import { ageWords, claimsRealTime, cleanScreen, removeRealTimeClaims, scanBasisFallback, scanBasisLine, scanBasisSentence, screenLine, splitSentences } from '../scan-basis';
import { demoDashboardData } from '@/lib/demo-data';
import { demoMarketContext } from '@/lib/market-context';
import { CHAT_ANSWER } from '../prompts/chat';
import { deriveTone } from '../chat-context';

const NOW = new Date('2026-12-11T01:00:00Z');

describe('the scan age and basis are facts in the grounding', () => {
  it('says how long ago, and that it is daily bars and not real-time', () => {
    const data = { ...demoDashboardData, latestRun: { ...demoDashboardData.latestRun, finishedAt: '2026-12-11T00:32:00Z' } };
    const text = buildGrounding(data, NOW, { ...demoMarketContext, source: 'sample' });
    expect(text).toContain('LAST SCAN: 28 minutes ago.');
    expect(text).toMatch(/daily bars/);
    expect(text).toMatch(/not real-time and not live/);
  });
  it('gives Ask Lyra the Home scan instant in the reader’s zone', () => {
    const finishedAt = '2026-12-11T00:32:00Z';
    const data = { ...demoDashboardData, latestRun: { ...demoDashboardData.latestRun, finishedAt } };
    expect(buildGrounding(data, NOW, undefined, { timeZone: 'Australia/Sydney' }))
      .toMatch(/11 Dec 2026.*11:32 am \(Australia\/Sydney\)/);
    expect(scanBasisLine(finishedAt, NOW, 'America/New_York'))
      .toMatch(/10 Dec 2026.*7:32 pm \(America\/New_York\)/);
    expect(scanBasisLine(finishedAt, NOW, 'bad/zone')).not.toContain('Prices and scores were last read');
    expect(scanBasisLine('2026-12-11T05:00:00Z', NOW, 'Australia/Sydney')).toContain('time not known');
  });
  it('never invents a time when it is not known', () => {
    expect(scanBasisLine('nonsense', NOW)).toContain('time not known');
    expect(scanBasisLine(null, NOW)).toContain('Never give a time for it');
    expect(ageWords('2026-12-10T22:00:00Z', NOW)).toBe('3 hours ago');
    expect(ageWords('2026-12-08T01:00:00Z', NOW)).toBe('3 days ago');
    expect(ageWords('2026-12-11T05:00:00Z', NOW)).toBeNull();
  });
});

describe('a real-time claim is replaced in place', () => {
  const truth = scanBasisSentence('2026-12-11T00:32:00Z', NOW);
  const TRUE_SENTENCES = [
    'MSFT trades at 410.50 on the last scan.',
    'MSFT scores 80.5 and is up +0.45%.',
    'NVDA RSI is 36.4, inside the reset band.',
    'The app is live on TestFlight.',
    'The RBA decision is live at 2:30pm.',
    'These prices are not real-time.',
    "I can't see live prices, only the scan.",
    'I cannot give real-time quotes.',
    "Lyra doesn't have live data; it works from the last scan.",
    'It works without real-time feeds.',
    'Prices are never up-to-the-minute.',
    'There is no live market feed here.',
    'Scores use daily bars, so they are not a real time read.',
    'A move of 2.15% on 17.3 VIX is typical.',
    'Version 0.184.17 went live yesterday.',
    'The score is not quite real-time.',
    'The U.S. market data is from the last scan.',
    'Dr. Smith said the figures are from the scan.',
    'Nor is it real-time.',
    'Nothing here is real-time.',
    'You should not treat it as real-time.',
  ];
  const FALSE_SENTENCES = [
    'MSFT trades at 410.50 on live data.',
    'The figures are real-time market data.',
    'They reflect the actual market at the moment.',
    'Prices are not delayed, they are real-time.',
    'Prices are not stale; this is live data.',
    'Everything here updates in real time.',
    'You get up-to-the-minute quotes.',
    'We stream live prices to you.',
    'This is a live market feed.',
    'Lyra shows live quotes as it happens.',
  ];
  it.each(TRUE_SENTENCES)('keeps: %s', (sentence) => {
    expect(claimsRealTime(sentence)).toBe(false);
    expect(removeRealTimeClaims(`First point. ${sentence} Last point.`, truth)).toEqual({ text: `First point. ${sentence} Last point.`, removed: 0 });
  });
  it.each(FALSE_SENTENCES)('replaces: %s', (sentence) => {
    expect(claimsRealTime(sentence)).toBe(true);
    const out = removeRealTimeClaims(`Alpha is fine. Beta is fine. Gamma is fine. ${sentence} Delta is fine.`, truth);
    expect(out.removed).toBe(1);
    expect(out.text).toBe(`Alpha is fine. Beta is fine. Gamma is fine. ${truth} Delta is fine.`);
  });
  it('never cuts a price at its decimal point', () => {
    const out = removeRealTimeClaims('Alpha. Beta. Gamma. MSFT is 410.50 now. It is real-time. Delta. Epsilon.', truth);
    expect(out.text).toContain('MSFT is 410.50 now.');
    expect(out.text).not.toContain('410. ');
  });
  it('puts the truth where the claim was, and drops any further claim', () => {
    const out = removeRealTimeClaims('One. Two. Three. Four. It is real-time. Six. Live data here. Eight. Nine. Ten.', truth);
    expect(out.text).toBe(`One. Two. Three. Four. ${truth} Six. Eight. Nine. Ten.`);
    expect(out.removed).toBe(2);
  });
  it('falls back to the plain answer when more than half was touched', () => {
    const out = removeRealTimeClaims('It is real-time. It uses live data. Fine.', truth);
    expect(out.text.startsWith('I can only speak to the last scan.')).toBe(true);
    expect(removeRealTimeClaims('The figures are real-time market data.', truth).text).toBe(scanBasisFallback(truth));
  });
  it('does not break after an abbreviation: the U.S. sentence is replaced whole', () => {
    const out = removeRealTimeClaims('One. Two. Three. The U.S. market data is real-time. Four. Five.', truth);
    expect(out.text).toBe(`One. Two. Three. ${truth} Four. Five.`);
    expect(splitSentences('Dr. Smith said so. Next.')).toHaveLength(2);
    expect(splitSentences('Closed at 4 p.m. Next.')).toHaveLength(1);
  });
  it('splits on sentence ends only', () => {
    expect(splitSentences('MSFT is 410.50 (+0.45%). Next? Yes!')).toHaveLength(3);
  });
});

describe('the chat is given the screen it was opened from', () => {
  it('names the trade log and tells the model that "this screen" means it', () => {
    const text = buildGrounding(demoDashboardData, NOW, undefined, { screen: '/trades' });
    expect(text).toContain('opened Ask Lyra from the Trade log');
    expect(text).toMatch(/"This screen" and "this page" mean that page/);
    expect(text).toMatch(/Explain any term you use, including regime, VIX or RSI/);
  });
  it('grounds the beginner Trade log question in the actual page and explains its labels', () => {
    const dashboard = buildGrounding(demoDashboardData, NOW, { ...demoMarketContext, source: 'sample' }, { screen: '/trades', soloMode: true });
    const rendered = CHAT_ANSWER.render({
      conversation: [{ role: 'user', content: "I'm new. What is this screen?" }],
      actionsEnabled: false,
      tone: deriveTone({ experienceLevel: 'beginner' }),
      limits: '', dashboard, card: '', deviceBook: '', history: '', docs: '',
    });
    expect(rendered.prompt).toContain("I'm new. What is this screen?");
    expect(rendered.system).toContain('opened Ask Lyra from the Trade log');
    expect(rendered.system).toContain('own record of buys and sells');
    expect(rendered.system).toContain('An empty log says no trades have been logged yet');
    expect(rendered.system).toContain('fill price" as the price recorded for each share');
    expect(rendered.system).toContain('first explain this page in plain words');
    expect(rendered.system).toContain('Do not claim to see their entries unless trade history is present');
    expect(rendered.system).toContain('For a list, start each item on its own line');
    expect(rendered.system).toContain('market strip on screen is SAMPLE data');
  });
  it('names a ticker page, and accepts only a plain app path', () => {
    expect(screenLine('/tickers/nvda')).toContain('the page for NVDA');
    expect(cleanScreen('/trades')).toBe('/trades');
    expect(cleanScreen('/tickers/BRK.B')).toBe('/tickers/BRK.B');
    expect(screenLine('/tickers/BRK.B')).toContain('BRK.B');
    for (const page of ['/tickers/BHP.AX/more', '/tickers/BHP.AX/events', '/emerging-winners/BHP.AX', '/small-caps/bhp.ax', '/ipos/BHP.AX']) {
      expect(cleanScreen(page)).toBe(page);
      expect(screenLine(page)).toContain('the page for BHP.AX');
    }
    expect(cleanScreen('/tickers/BHP.AX/other')).toBeNull();
    expect(cleanScreen('/trades.x')).toBeNull();
    for (const bad of ['https://evil.example/x', '//evil', '/a b', '/<script>', 42, null, '/' + 'x'.repeat(80)]) expect(cleanScreen(bad)).toBeNull();
    expect(screenLine(null)).toBe('');
    expect(buildGrounding(demoDashboardData, NOW)).not.toContain('SCREEN:');
  });
});

describe('page help in the rendered Ask Lyra prompt', () => {
  /** What Production returns: an account's own data, and a visitor's empty book with the look-around mark. */
  const account = { ...demoDashboardData, generatedFrom: 'supabase' as const, mode: 'supabase' as const };
  const visitor = { ...account, lookAround: true as const, portfolio: [], watchlist: [] };
  function ask(screen: string, soloMode = false, data: Parameters<typeof buildGrounding>[0] = account) {
    const dashboard = buildGrounding(data, NOW, undefined, { screen: cleanScreen(screen), soloMode });
    return CHAT_ANSWER.render({
      conversation: [{ role: 'user', content: 'What can I do on this page?' }],
      actionsEnabled: false,
      tone: deriveTone({ experienceLevel: 'beginner' }),
      limits: '', dashboard, card: '', deviceBook: '', history: '', docs: '',
    }).system;
  }

  it.each([
    ['/calendar', 'the Calendar', 'My names filters company events', 'keeping wider market events'],
    ['/themes', 'World Radar', 'Least crowded puts lower crowding first', 'neither live scan scores nor probabilities'],
    ['/economy', "Australia's economy", 'Reserve Bank of Australia', 'A missing figure is unknown'],
    ['/economy/cpi', "Inflation, one figure of Australia's economy", 'when the next figures come', 'Never forecast the economy'],
    ['/awards', 'Gov Awards', 'USAspending', 'failed or partial search'],
    ['/plan', 'Plan a trade', 'Your limits', 'Copying a plan never places an order'],
    ['/trading', 'Live trading', 'Safety switches are display only', 'no broker execution'],
    ['/paper-bot', 'Paper Bot', 'A blocked order cannot be approved', 'Tour fills are examples'],
    ['/holdings', 'Your holdings', 'CSV, Excel or PDF file on the device', 'unless replacement is explicitly chosen'],
    ['/saved', 'Saved', 'Bookmarks are saved on this device', 'A score change is not a return'],
    ['/twin', 'How you trade', 'Why Lyra says so', 'Never infer a risk preference'],
    ['/trades', 'the Trade log', 'money in or out including any fee', 'cannot reverse a broker trade'],
    ['/account/notifications', 'Notifications', 'Quiet hours opens the schedule', 'needs push enabled on that device'],
  ])('explains the actual controls and limitations on %s', (path, label, detail, limit) => {
    const system = ask(path);
    expect(system).toContain(`opened Ask Lyra from ${label}.`);
    expect(system).toContain(detail);
    expect(system).toContain(limit);
    expect(system).toContain('Never invent visible rows, settings, figures or actions taken');
  });

  it('distinguishes device-only help from signed-in controls', () => {
    const notifications = ask('/account/notifications', true);
    expect(notifications).toContain('opened Ask Lyra from Notification limits');
    expect(notifications).toContain('no notification delivery in Solo');
    expect(notifications).not.toContain('Save keeps the settings');
    expect(ask('/twin', true)).toContain('Solo has no account trading profile');
    expect(ask('/twin', true)).not.toContain('Why Lyra says so');
    expect(ask('/holdings', true)).toContain('An unknown cost is left out along with fees');
    expect(ask('/trades', true)).toContain('Logging updates the device portfolio');
    expect(ask('/trades')).not.toContain('Logging updates the device portfolio');
    expect(ask('/paper-bot', true)).toContain('so they can disappear');
    expect(ask('/paper-bot')).not.toContain('so they can disappear');
    expect(ask('/calendar', true)).toContain('another copy of Solo has no calendar and says so');
  });

  const PAGES = ['/calendar', '/themes', '/economy', '/economy/how-to-read', '/economy/chart-pack', '/economy/cpi', '/awards', '/plan', '/trading',
    '/paper-bot', '/holdings', '/saved', '/twin', '/trades', '/account/notifications'];
  const guideOf = (system: string) => /SCREEN: [^\n]*/.exec(system)![0];

  it.each(PAGES)('never tells a signed-in reader or a Solo reader to sign in, on %s', (path) => {
    expect(guideOf(ask(path))).not.toMatch(/\bsign in to\b|until they sign in|needs an account/i);
    expect(guideOf(ask(path, true))).not.toMatch(/\bsign in to\b|until they sign in/i);
  });

  it('tells a signed-in reader how a trade gets into the log, and offers no form the page does not have', () => {
    const system = ask('/trades');
    expect(system).toContain('The reader is signed in. This page has no form to log a trade');
    expect(system).toContain('They log a buy or a sale they made by telling Lyra in chat');
    // Chat and /api/trades take a sale too, with the shares and the price typed.
    expect(system).toContain('A sale needs the shares sold and the price of each');
    expect(system).toContain('places no order');
    expect(system).not.toContain('Log a trade opens');
  });

  it('tells a visitor what stays on the device and what needs an account', () => {
    const as = (path: string) => guideOf(ask(path, false, visitor));
    expect(as('/trades')).toContain('Log a trade opens Bought or Sold');
    expect(as('/trades')).toContain('no sign-in needed');
    expect(as('/trades')).not.toContain('A sale cannot be logged');
    expect(as('/holdings')).toContain('saved on this device, not to an account');
    expect(as('/holdings')).not.toContain('go to the account');
    expect(as('/holdings')).toContain('An unknown cost is left out');
    expect(guideOf(ask('/holdings'))).not.toContain('An unknown cost is left out');
    expect(as('/twin')).toContain('This page needs an account');
    expect(as('/twin')).not.toContain('Why Lyra says so');
    expect(as('/account/notifications')).toContain('switched off until they sign in');
    expect(as('/paper-bot')).toContain('a fill made now is not saved');
    expect(as('/calendar')).toContain('My names needs an account here');
  });

  it('never forwards private query data, unsupported subpaths or lookalike routes', () => {
    for (const path of ['/trades?symbol=HIDDEN', '/calendar-private', '/holdings/secret', '/account/notifications/token', '/paper-bot__unsafe', '/economy/secret', '/economy/constructor', '/economy/cpi/more']) {
      const system = ask(path);
      expect(system).not.toContain('opened Ask Lyra from');
      expect(system).not.toContain(path);
    }
  });
});
