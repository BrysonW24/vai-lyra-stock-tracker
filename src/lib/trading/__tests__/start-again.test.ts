import { afterEach, describe, expect, it, vi } from 'vitest';
import { nextAccountId } from '../next-account-id';
import { afterShort, planStartAgain, standingOf, stoppedFor, type StartAgainInput, type StillOpen } from '../start-again';
import { belowPictureWords, belowWords, lastAccountWords, sheetStoppedWords, startAgainFailed, stillOpenWords, TRADE_STOPPED } from '../start-again-words';

/** Figures from practice-account-orders-v3-b.html. All made up. */
const jumped = { symbol: 'NFLX', closedAt: '2026-12-14T21:00:00Z', cashAfter: -111.4 };
const below = standingOf([jumped]);

describe('where the loss on a pretend short comes from', () => {
  it('uses the money set aside, then practice cash, then goes below nought', () => {
    // Started with US$1,100.00 and shorted 20 for US$1,998.00: US$999.00 set aside, US$101.00 free.
    expect(afterShort({ free: 101, waiting: 0, setAside: 999, lost: 1211.4, alreadyBelow: false })).toEqual({ cash: -111.4, pastSetAside: 212.4, cancelsWaiting: false, below: true });
    expect(afterShort({ free: 4500.5, waiting: 0, setAside: 499.5, lost: 608.6, alreadyBelow: false })).toEqual({ cash: 4391.4, pastSetAside: 109.1, cancelsWaiting: false, below: false });
  });

  it('never goes below nought when it closes at its own price or better', () => {
    for (const lost of [-993, 0, 250.25, 499.49, 499.5]) {
      const after = afterShort({ free: 0, waiting: 0, setAside: 499.5, lost, alreadyBelow: false });
      expect(after.below).toBe(false);
      expect(after.cash).toBeCloseTo(499.5 - lost, 2);
      expect(after.pastSetAside).toBe(0);
    }
  });

  it('cancels waiting buys before it goes below nought, and only when their money is needed', () => {
    expect(afterShort({ free: 101, waiting: 500, setAside: 999, lost: 1211.4, alreadyBelow: false })).toEqual({ cash: 388.6, pastSetAside: 212.4, cancelsWaiting: true, below: false });
    expect(afterShort({ free: 300, waiting: 500, setAside: 999, lost: 1211.4, alreadyBelow: false })).toMatchObject({ cash: 87.6, cancelsWaiting: false });
    expect(afterShort({ free: 101, waiting: 50, setAside: 999, lost: 1211.4, alreadyBelow: false })).toMatchObject({ cash: -61.4, cancelsWaiting: true, below: true });
  });

  it('does not count a move in an exchange rate as money lost on the short', () => {
    expect(afterShort({ free: -89.8, waiting: 0, setAside: 499.5, lost: 499.5, alreadyBelow: false })).toMatchObject({ cash: 0, below: false });
    expect(afterShort({ free: -89.8, waiting: 0, setAside: 499.5, lost: 510, alreadyBelow: false })).toMatchObject({ cash: -10.5, below: true });
  });

  it('keeps what an earlier short already owes when a second one closes', () => {
    const second = { free: -111.4, waiting: 0, setAside: 499.5, alreadyBelow: true };
    expect(afterShort({ ...second, lost: 519.5 })).toEqual({ cash: -131.4, pastSetAside: 20, cancelsWaiting: false, below: true });
    expect(afterShort({ ...second, lost: -50 })).toEqual({ cash: 438.1, pastSetAside: 0, cancelsWaiting: false, below: false });
  });
});

describe('whether new practice trades have stopped', () => {
  it('stays open with no short on record, whatever buys, fees and stops have done', () => {
    expect(standingOf([])).toEqual({ state: 'open' });
    expect(standingOf([{ ...jumped, cashAfter: 0 }])).toEqual({ state: 'open' });
  });

  it('stops at the first short that went below nought, and a later one does not lift it', () => {
    const later = { symbol: 'TSLA', closedAt: '2026-12-16T21:00:00Z', cashAfter: 300 };
    expect(standingOf([later, { ...jumped, symbol: 'AMD', closedAt: '2026-12-15T21:00:00Z', cashAfter: -20 }, jumped])).toEqual({ state: 'below', by: { symbol: 'NFLX', closedAt: jumped.closedAt, cash: -111.4 } });
  });

  it('is unread when a short could not be read, unless another already stopped it', () => {
    const unread = { ...jumped, symbol: 'AMD', cashAfter: null };
    expect(standingOf([unread])).toEqual({ state: 'unread' });
    expect(standingOf([unread, jumped]).state).toBe('below');
  });

  it('refuses a buy, an order and a short, and always lets a person out', () => {
    for (const action of ['buy', 'order', 'short'] as const) {
      expect(stoppedFor(action, below)).toBe('below_nought');
      expect(stoppedFor(action, { state: 'unread' })).toBe('standing_unread');
      expect(stoppedFor(action, { state: 'open' })).toBeNull();
    }
    for (const action of ['sell', 'buy_back'] as const) {
      expect(stoppedFor(action, below)).toBeNull();
      expect(stoppedFor(action, { state: 'unread' })).toBeNull();
    }
  });
});

describe('starting again', () => {
  const plan = (over: Partial<StartAgainInput> = {}) => planStartAgain({ standing: below, cash: -111.4, open: [], waitingOrders: 0, startsWith: 1100, accountCurrency: 'USD', ...over });
  const shares: StillOpen = { kind: 'shares', symbol: 'NVDA', shares: 6, price: 150, rate: 1, payCurrency: 6 };
  const short: StillOpen = { kind: 'short', symbol: 'AMD', shares: 10, price: 104, rate: 1, soldFor: 996, setAside: 499.5 };

  it('is offered only below nought', () => {
    expect(plan({ standing: { state: 'open' }, cash: 3 })).toEqual({ state: 'not_offered' });
    expect(plan({ standing: { state: 'unread' } })).toEqual({ state: 'unread', symbols: [] });
  });

  it('keeps the loss as the last figure when nothing is open', () => {
    expect(plan()).toEqual({ state: 'ready', closings: [], cancels: 0, lastFigure: -111.4, startsWith: 1100 });
  });

  it('sells the shares and buys back the shorts first, with their fees, and cancels what waits', () => {
    // 6 at US$149.85 less US$3.00 brings in US$896.10. Buying 10 back at US$104.10 costs US$1,044.00.
    expect(plan({ open: [shares, short], waitingOrders: 2 })).toEqual({
      state: 'ready', cancels: 2, startsWith: 1100, lastFigure: 1236.2,
      closings: [
        { symbol: 'NVDA', kind: 'shares', shares: 6, price: 149.85, fee: 3 },
        { symbol: 'AMD', kind: 'short', shares: 10, price: 104.1, fee: 3 },
      ],
    });
  });

  it('counts the currency cost and the rate for a share in another currency', () => {
    expect(plan({ cash: -100, accountCurrency: 'AUD', open: [{ ...shares, rate: 1.5 }] })).toMatchObject({ lastFigure: 1237.4 });
    // Bought before practice trades paid it, so it pays none on the way out.
    expect(plan({ cash: -100, accountCurrency: 'AUD', open: [{ ...shares, rate: 1.5, payCurrency: 0 }] })).toMatchObject({ lastFigure: 1244.15 });
  });

  it('does nothing at all when one price or rate could not be read', () => {
    expect(plan({ open: [shares, { ...short, price: null }] })).toEqual({ state: 'unread', symbols: ['AMD'] });
    expect(plan({ open: [{ ...shares, rate: null }, { ...short, price: 0 }] })).toEqual({ state: 'unread', symbols: ['AMD', 'NVDA'] });
  });
});

describe('the words', () => {
  it('says what was lost, and never "more than you had" while shares are still held', () => {
    expect(belowWords(false)).toEqual({ lost: ['You lost more than you had.', 'With real money you would owe this.'], stopped: { title: 'No new practice trades', lines: ['Start again first.', 'This loss stays on the page.'] } });
    expect(belowWords(true).lost[0]).toBe('You lost more than the cash you had.');
    expect(sheetStoppedWords(false)).toEqual({ title: 'No new practice trades', lines: ['You lost more than you had.', 'Start again first.'] });
    expect(sheetStoppedWords(true).lines[0]).toBe('You lost more than the cash you had.');
  });

  it('reads the picture aloud, also once a sale has put cash above nought', () => {
    expect(belowPictureWords(1100, -111.4, 'USD')).toBe('Started with US$1,100.00. Now US$111.40 below nought.');
    expect(belowPictureWords(1100, 784.7, 'USD')).toBe('Started with US$1,100.00. Now US$784.70.');
  });

  it('names what is still open, or says nothing is', () => {
    expect(stillOpenWords([], 0)).toBe('Nothing');
    expect(stillOpenWords([{ symbol: 'NVDA', kind: 'shares', shares: 6 }, { symbol: 'AMD', kind: 'short', shares: 10 }], 1)).toBe('6 NVDA · AMD short, 10 · 1 waiting order');
    expect(stillOpenWords([], 2)).toBe('2 waiting orders');
  });

  it('keeps the last account with its loss, and says nothing changed only when that is known', () => {
    expect(lastAccountWords('2026-12-14', -111.4, 'USD')).toEqual({ name: 'Last account', second: 'Ended Mon 14 Dec', value: '-US$111.40', under: 'Kept' });
    expect(startAgainFailed('nothing')).toEqual(['Lyra could not start again just now.', 'Nothing was changed.']);
    expect(startAgainFailed('unsure').join(' ')).not.toContain('Nothing was changed');
    expect(TRADE_STOPPED.below_nought).toContain('start again first');
    expect(TRADE_STOPPED.standing_unread).toContain('could not read');
  });
});

describe('the id of the next account', () => {
  const none = ['PAPER_BOT_INTENT_SECRET', 'SUPABASE_SERVICE_ROLE_KEY', 'NOTIFICATION_DISPATCH_SECRET', 'AUTH_SECRET', 'NEXTAUTH_SECRET'];
  afterEach(() => vi.unstubAllEnvs());

  it('is the same for two presses at once, and another for each person and each account', () => {
    vi.stubEnv('PAPER_BOT_INTENT_SECRET', 'made-up-for-this-test');
    const id = nextAccountId('person-a', 'account-1');
    expect(id).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-8[0-9a-f]{3}-8[0-9a-f]{3}-[0-9a-f]{12}$/);
    expect(nextAccountId('person-a', 'account-1')).toBe(id);
    expect(nextAccountId('person-a', id!)).not.toBe(id);
    expect(nextAccountId('person-b', 'account-1')).not.toBe(id);
  });

  it('is null with no secret set', () => {
    for (const name of none) vi.stubEnv(name, '');
    expect(nextAccountId('person-a', 'account-1')).toBeNull();
  });
});
