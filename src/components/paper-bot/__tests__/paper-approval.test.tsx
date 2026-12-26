// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import { PaperBotView } from '../PaperBotView';
import type { BotRun, Intent } from '../paper-bot-types';

vi.mock('@/lib/account', () => ({ loadAi: () => ({ provider: 'fixture' }) }));
vi.mock('@/lib/use-universe-search', () => ({ useUniverseSearch: () => [] }));
vi.mock('@/lib/request-quote', () => ({
  requestTickerLookup: async (symbol: string) => Response.json({ valid: true, symbol, currency: 'USD', price: 20 }),
}));

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const pending: Intent = {
  id: 'draft-1', symbol: 'MSFT', side: 'buy', quantity: 3, notionalValue: 60, status: 'pending_approval',
};
const proposal: BotRun = {
  ok: true, status: 'proposed', intent: pending, token: 'review-one',
  report: { passed: true, requiresApproval: true },
};

const button = (name: string) => screen.getByRole('button', { name });
const approve = 'Approve practice fill';

async function openDraft(...responses: (BotRun | Promise<Response>)[]) {
  const requests: Array<{ action: string; intent?: Intent; token?: string }> = [];
  vi.stubGlobal('fetch', async (url: string, init?: RequestInit) => {
    if (url === '/api/trading/paper-account') {
      return Response.json({ positions: [], equity: 500, startingEquity: 500, marketValue: 0, openPositions: 0, closedTrades: 0 });
    }
    if (url === '/api/trading/notifications') return Response.json({ flags: [], channels: [] });
    if (url !== '/api/trading/paper-bot' || init?.method !== 'POST') throw new Error('Unexpected request in paper fixture');
    requests.push(JSON.parse(String(init.body)));
    const next = responses.shift();
    if (!next) throw new Error('Unexpected paper request');
    return next instanceof Promise ? next : Response.json(next);
  });
  // The draft opens from a link that names a company. The button opens the ticket (practice-ticket.test.tsx).
  render(<PaperBotView start={{ symbol: 'NVDA', quantity: 10 }} />);
  expect(screen.queryByText(/Check the practice account before trying again/)).toBeNull();
  fireEvent.change(screen.getByRole('textbox', { name: 'Ticker' }), { target: { value: 'msft' } });
  fireEvent.change(screen.getByRole('textbox', { name: 'Shares' }), { target: { value: '3' } });
  expect(requests).toEqual([]);
  fireEvent.click(button('Review practice trade'));
  await screen.findByRole('region', { name: 'Practice trade checks' });
  expect(requests).toMatchObject([{ action: 'propose', symbol: 'MSFT', quantity: 3, tour: false }]);
  return requests;
}

it('keeps a blocked review on screen and only sends the proposal', async () => {
  const requests = await openDraft({
    ok: true, status: 'blocked_by_risk', intent: { ...pending, status: 'blocked' },
    report: { passed: false, requiresApproval: false, blocking: [
      { id: 'cash', label: 'Cash check', detail: 'Insufficient practice cash.', passed: false, severity: 'error' },
    ] },
  });
  expect(screen.getByText('Insufficient practice cash.')).toBeTruthy();
  expect(screen.queryByRole('button', { name: approve })).toBeNull();
  fireEvent.click(button('Change the order'));
  expect(button('Review practice trade')).toBeTruthy();
  expect(requests.map((request) => request.action)).toEqual(['propose']);
});

it('uses the replacement review for approval and waits for the approved intent and token before execution', async () => {
  const revised = { ...pending, id: 'draft-2', quantity: 4, notionalValue: 80 };
  const approved = { ...revised, status: 'approved' };
  let release!: (response: Response) => void;
  const approval = new Promise<Response>((resolve) => { release = resolve; });
  const requests = await openDraft(
    proposal,
    { ...proposal, intent: revised, token: 'review-two' },
    approval,
    {
      ok: true, status: 'paper_executed',
      fill: { symbol: 'MSFT', quantity: 4, side: 'buy', fillPrice: 20, notional: 80, simulatedFee: 1, simulatedSlippage: 0 },
    },
  );
  expect(button(approve)).toBeTruthy();
  fireEvent.click(button('Cancel'));
  await screen.findByText('No practice trades yet.');
  expect(screen.queryByText(/Check the practice account before trying again/)).toBeNull();
  cleanup();
  render(<PaperBotView start={{ symbol: 'MSFT', quantity: 10 }} />);
  fireEvent.change(screen.getByRole('textbox', { name: 'Shares' }), { target: { value: '4' } });
  fireEvent.click(button('Review practice trade'));
  const consent = await screen.findByRole('button', { name: approve });
  expect(requests).toMatchObject([
    { action: 'propose', quantity: 3 },
    { action: 'propose', symbol: 'MSFT', quantity: 4 },
  ]);
  fireEvent.click(consent);
  expect(requests[2]).toEqual({ action: 'approve', tour: false, intent: revised, token: 'review-two' });
  expect(button('Checking…').matches(':disabled')).toBe(true);
  fireEvent.click(button('Checking…'));
  expect(requests).toHaveLength(3);
  await act(async () => {
    release(Response.json({ ok: true, status: 'approved', intent: approved, token: 'approved-two' }));
  });
  await screen.findByRole('heading', { name: 'Practice trade filled' });
  expect(requests).toHaveLength(4);
  expect(requests[3]).toEqual({ action: 'execute', tour: false, intent: approved, token: 'approved-two' });
  expect(screen.queryByRole('button', { name: approve })).toBeNull();
});

it.each([
  ['refused approval', { ok: false, reason: 'not_pending' }],
  ['missing signature', { ok: true, status: 'approved', intent: { ...pending, status: 'approved' } }],
  ['unapproved intent', { ok: true, status: 'approved', intent: pending, token: 'wrong-stage' }],
] as const)('stops before execution on %s', async (_, response) => {
  const requests = await openDraft(proposal, response);
  fireEvent.click(button(approve));
  await screen.findByText('Could not run.');
  expect(requests.map((request) => request.action)).toEqual(['propose', 'approve']);
  expect(screen.queryByRole('button', { name: approve })).toBeNull();
  expect(screen.queryByRole('heading', { name: 'Practice trade filled' })).toBeNull();
  expect(button('Change the order')).toBeTruthy();
});

const source = () => document.querySelector('[data-order-source]')?.textContent;
const from = (day: string) => ({ sessions: [{ market: 'US' as const, open: false, day }] });

it("keeps the price's source and day, and whose rates the costs are, through review and once filled", async () => {
  const approved = { ...pending, status: 'approved' };
  await openDraft(
    { ...proposal, price: from('2026-12-22') },
    { ok: true, status: 'approved', intent: approved, token: 'approved' },
    // The fill reads the scan again, and a new close has come in since the review.
    { ok: true, status: 'paper_executed', price: from('2026-12-23'), fill: { symbol: 'MSFT', quantity: 3, side: 'buy', fillPrice: 20, notional: 60, simulatedFee: 1, simulatedSlippage: 0 } },
  );
  const reviewed = source();
  expect(reviewed).toMatch(/^Prices: Yahoo Finance, .+ close/);
  expect(reviewed).toContain('own practice rates');
  fireEvent.click(button(approve));
  await screen.findByRole('heading', { name: 'Practice trade filled' });
  expect(source()).toMatch(/^Prices: Yahoo Finance, .+ close/);
  expect(source()).toContain('own practice rates');
  expect(source()).not.toBe(reviewed);
});

it('says a price is a sample, or that its day was not read, and names no source for either', async () => {
  await openDraft({ ...proposal, price: { sessions: [], sample: true } });
  expect(source()).toContain('Price: sample figures');
  cleanup();
  await openDraft({ ...proposal, price: { sessions: [] } });
  expect(source()).toContain('The day of this price was not read');
  expect(source()).not.toContain('Yahoo');
});

const evidence = {
  reasons: [{ fact: '4% above its 50-day average', from: "Lyra's scan, Wed 23 Dec" }],
  count: { fact: '61 of 119 strong setups rose above costs in 20 trading days', from: 'Track Record, every past strong setup to Tue 24 Nov' },
  risk: { fact: 'Its biggest fall in the past year was 23%, July to October.', from: 'US$96.40 on 14 July to US$74.20 on 9 Oct (Yahoo).' },
};
const checks = () => screen.getByRole('region', { name: 'Practice trade checks' });

it('shows why, the loss at the stop and the share of the account, each above the button', async () => {
  await openDraft({ ...proposal, evidence, ifWrong: { stopPrice: 18, perShare: 2, loss: 6, currency: 'USD' }, accountShare: { percent: 12, limit: 15 } });
  const text = checks().textContent!;
  for (const line of [...evidence.reasons, evidence.count, evidence.risk]) {
    expect(text).toContain(line.fact);
    expect(text).toContain(line.from);
  }
  expect(text).toContain('US$18.00');
  expect(text).toContain('A note only: Lyra does not sell for you');
  expect(text).toContain('US$6.00');
  expect(text).toContain('3 × US$2.00, before fees');
  expect(text).toContain('12.0% · limit 15%');
  // A rise rate carries the one line on what the score is worth.
  expect(checks().querySelector('a[href="/track-record"]')).toBeTruthy();
  expect(checks().compareDocumentPosition(button(approve)) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
});

it('says whether its daily prices were not read, or were and show nothing', async () => {
  await openDraft({ ...proposal, evidence: { ...evidence, reasons: null } });
  expect(checks().textContent).toContain('Its daily prices were not read');
  expect(checks().textContent).not.toContain('Nothing unusual');
  cleanup();
  await openDraft({ ...proposal, evidence: { ...evidence, reasons: [], scan: "Lyra's scan, Wed 23 Dec" } });
  expect(checks().textContent).toContain("Nothing unusual in its volume, 60-day low or 50-day averageLyra's scan, Wed 23 Dec");
  expect(checks().textContent).not.toContain('were not read');
});

it('never makes up a stop, and says so when the evidence was not read', async () => {
  await openDraft(proposal);
  const text = checks().textContent!;
  expect(text).toContain('No stop set.');
  expect(text).toContain('Nothing here limits the loss');
  expect(text).not.toContain('Lost if sold at your stop');
  expect(text).toContain('The evidence was not read');
  expect(checks().querySelector('a[href="/track-record"]')).toBeNull();
  expect(button(approve)).toBeTruthy();
});

it('goes back for a stop with the order kept', async () => {
  await openDraft(proposal);
  fireEvent.click(button('Add a stop'));
  expect((screen.getByRole('textbox', { name: 'Ticker' }) as HTMLInputElement).value.toUpperCase()).toBe('MSFT');
  expect((screen.getByRole('textbox', { name: /^Stop/ }) as HTMLInputElement).value).toBe('');
  expect(button('Review practice trade').matches(':disabled')).toBe(false);
});

it('still shows the loss on an order the risk check stopped, with nothing to approve', async () => {
  await openDraft({ ...proposal, status: 'blocked_by_risk', token: undefined, intent: { ...pending, status: 'blocked' }, report: { passed: false, blocking: [{ id: 'cash', label: 'Not enough cash', passed: false, severity: 'error' }], warnings: [] },
    ifWrong: { stopPrice: 18, perShare: 2, loss: 6, currency: 'USD' } });
  expect(screen.getByRole('alert').textContent).toMatch(/Risk check stopped it\.\s*Not enough cash\./);
  expect(checks().textContent).toContain('If it goes wrong');
  expect(checks().textContent).toContain('Lost if sold at your stop');
  expect(checks().textContent).toContain('US$6.00');
  expect(screen.queryByRole('button', { name: approve })).toBeNull();
});

it('still says a check that warned', async () => {
  await openDraft({ ...proposal, report: { passed: true, requiresApproval: true, warnings: [
    { id: 'max_position_pct', label: 'Large for your practice account', detail: 'at 20% of it, above the 15% limit for one share.', passed: false, severity: 'warning' },
  ] } });
  expect(checks().textContent!.replace(/\s+/g, ' ')).toContain('Large for your practice account at 20% of it');
});

it('sends the stop typed, refuses one at the price, and forgets it with a new ticker', async () => {
  const requests = await openDraft(proposal, proposal);
  expect(requests[0]).not.toHaveProperty('stopPrice');
  fireEvent.click(button('Cancel'));
  fireEvent.click(button('Propose a practice trade'));
  const box = () => screen.getByRole('textbox', { name: /^Stop/ }) as HTMLInputElement;
  fireEvent.change(box(), { target: { value: '0' } });
  expect(button('Review practice trade').matches(':disabled')).toBe(true);
  fireEvent.change(box(), { target: { value: '18' } });
  fireEvent.change(screen.getByRole('textbox', { name: 'Ticker' }), { target: { value: 'nvda' } });
  expect(box().value).toBe('');
  fireEvent.change(box(), { target: { value: '18' } });
  fireEvent.click(button('Review practice trade'));
  await screen.findByRole('button', { name: approve });
  expect(requests[1]).toMatchObject({ action: 'propose', stopPrice: 18 });
});

it('says what is bought and what one share costs', async () => {
  await openDraft({ ...proposal, each: { price: 20, currency: 'USD' } });
  expect(screen.getByText('Buy 3 MSFT')).toBeTruthy();
  expect(screen.getByText('US$20.00 each')).toBeTruthy();
});

it('names the price a stop has to be under, in its currency', async () => {
  await openDraft(proposal);
  fireEvent.click(button('Add a stop'));
  const box = await screen.findByRole('textbox', { name: /^Stop \(US\$\), optional/ });
  fireEvent.change(box, { target: { value: '25' } });
  expect(document.body.textContent).toContain('That stop is not below the price.');
  expect(document.body.textContent).toContain('A stop has to be under US$20.00.');
  expect(button('Review practice trade').matches(':disabled')).toBe(true);
});

it("keeps the read's reasons, gaps and sources apart", async () => {
  await openDraft({ ...proposal, verdict: { reasons: ['Volume is up.'], missingEvidence: ['News'], citations: ['Yahoo Finance daily prices'] } });
  expect(checks().textContent).toMatch(/ReasonsVolume is up\.Not readNewsSources for the readYahoo Finance daily prices/);
  cleanup();
  await openDraft({ ...proposal, verdict: { reasons: ['Volume is up.'], citations: [] } });
  expect(checks().textContent).toContain('Reasons, no source given');
});
