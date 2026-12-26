/**
 * The buy this tab has sent for a company and not yet told the reader the end of. The sheet can be closed while one is
 * being saved, and an answer can be lost after the save. So when the sheet opens again it asks what became of that
 * order before it offers another. It lives in this tab only, and no name goes in an address.
 */
export interface SentBuy {
  id: string;
  symbol: string;
  quantity: number;
  token: string;
  /** When it can no longer be on its way: the reply came, or the time for one has passed. */
  settledAt: number;
}

const KEY = 'lyra.practice.unanswered';
/** The same list, for a browser that would not keep it. Null: the browser has it. */
let here: Record<string, SentBuy> | null = null;
/** Buys this page is still waiting on. */
const onTheirWay = new Map<string, Promise<unknown>>();

function read(): Record<string, SentBuy> {
  if (here) return here;
  try {
    const kept: unknown = JSON.parse(window.sessionStorage.getItem(KEY) ?? 'null');
    return kept && typeof kept === 'object' ? (kept as Record<string, SentBuy>) : {};
  } catch {
    return {};
  }
}

function write(next: Record<string, SentBuy>): void {
  try {
    window.sessionStorage.setItem(KEY, JSON.stringify(next));
    here = null;
  } catch {
    here = next;
  }
}

/** Kept from before the buy is sent, so a page that is loaded again still knows of it. */
export function keepBuy(buy: SentBuy, reply: Promise<unknown>): void {
  write({ ...read(), [buy.symbol]: buy });
  onTheirWay.set(buy.symbol, reply);
  void reply.then((answer) => {
    if (onTheirWay.get(buy.symbol) !== reply) return;
    onTheirWay.delete(buy.symbol);
    // Any reply ends it. With none the server may still be at work, so its time has to pass.
    const kept = unansweredBuy(buy.symbol);
    if (answer && kept?.id === buy.id) write({ ...read(), [buy.symbol]: { ...kept, settledAt: Date.now() } });
  });
}

/** The reader has been told how it ended, or it is known that nothing was bought. */
export function forgetBuy(symbol: string): void {
  const { [symbol]: _told, ...rest } = read();
  write(rest);
}

export const unansweredBuy = (symbol: string): SentBuy | null => read()[symbol] ?? null;

/** Waits until the buy can no longer be on its way. Asked before then, "not bought" could be true and then stop being so. */
export async function untilSettled(buy: SentBuy): Promise<void> {
  const flying = onTheirWay.get(buy.symbol);
  if (flying) await flying;
  const left = (unansweredBuy(buy.symbol)?.settledAt ?? 0) - Date.now();
  if (left > 0) await new Promise((done) => setTimeout(done, left));
}
