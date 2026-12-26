'use client';

import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { CircleAlert, Sprout } from 'lucide-react';
import { CorrectLots } from '@/components/portfolio/CorrectLots';
import { HoldingTilesCard } from '@/components/portfolio/HoldingTilesCard';
import { place, ReplaceChoice, troubleWords } from '@/components/portfolio/ImportHoldings';
import { MatchColumns } from '@/components/portfolio/MatchColumns';
import { useBrokerFile, type Trouble } from '@/components/portfolio/use-broker-file';
import { Action, ListCard, Notice, PlainRow, RowActions, TextAction, TickerRow } from '@/components/ScreenKit';
import { TilesOutline } from '@/components/ScreenKitCharts';
import { Chips, TextField } from '@/components/ScreenKitForms';
import { Sentences } from '@/components/Sentences';
import { formatShares } from '@/lib/format';
import { longDate } from '@/lib/holding-splits';
import { DAY_NOT_KNOWN, dayOfMove, moveWithDay } from '@/lib/home-words';
import { dayMove } from '@/lib/day-move';
import { loadLocalHoldings } from '@/lib/local-portfolio';
import type { OnboardingState } from '@/lib/onboarding';
import { moneyNamed } from '@/lib/money-named';
import { NO_SHARE_COUNT } from '@/lib/onboarding-save';
import type { Market } from '@/lib/portfolio-import/parse';
import { signedPct } from '@/lib/portfolio-first-card';
import { priceSources } from '@/lib/price-as-of';
import { tradeCurrency } from '@/lib/symbols';
import { HowItWorks, JoinLayout } from './JoinLayout';
import { pricedFrom, rowPriceDay } from './row-price';
import { TickerLookupInput, type TickerLookup } from './TickerLookupInput';
import { lotsOf, useHoldingRows, useMoves } from './use-holding-rows';
import { WhatYouGet } from './WhatYouGet';

type Portfolio = OnboardingState['portfolio'];
type View = 'start' | 'typed' | 'check';
type Amount = 'quantity' | 'averageBuyPrice';

const numeric = (raw: string) => (/^(?:\d+\.?\d*|\.\d+)$/.test(raw) && Number.isFinite(+raw) && +raw > 0 ? Number(raw) : undefined);
const small = 'grid gap-[4px] text-xs leading-relaxed text-ink-3 [overflow-wrap:anywhere]';
const FILES = '.csv,text/csv,.xlsx,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet,.pdf,application/pdf';
const found = (count: number) => (count === 1 ? '1 holding found' : `${count} holdings found`);

/** A file that gave no holdings, in the drawing's words. The reader's own reason goes small under them. */
function notRead(trouble: Trouble): { lines: string[]; facts?: string[] } {
  if (trouble.kind === 'large') return { lines: ['Nothing was saved.', 'It is over 1 MB, so export a shorter date range.'] };
  const lines = ['Nothing was saved.', 'It needs to be the transactions file from CommSec.'];
  return trouble.kind === 'unread' ? { lines, facts: [trouble.why] } : { lines };
}

/** "Are these right?": a small chart for each holding since it was bought, before anything is saved. */
function CheckCard({ holdings }: { holdings: Portfolio }) {
  const lots = useMemo(() => lotsOf(holdings), [holdings]);
  const read = useHoldingRows(lots);
  const moves = useMoves(read?.quotes);
  if (!read) {
    return (
      <section className="terminal-panel rounded-panel p-4" aria-label="Are these right?" aria-busy="true">
        <h2 className="text-body font-[650] text-ink">Are these right?</h2>
        <div className="mt-[12px]">
          <TilesOutline count={new Set(lots.map(({ symbol }) => symbol)).size} />
          <span className="sr-only">Reading the prices</span>
        </div>
      </section>
    );
  }
  return <HoldingTilesCard whole holdings={read.rows} span="Bought" title="Are these right?" says="Since you bought." companyOf={() => undefined} {...moves} />;
}

/**
 * "What do you own?" and what it opens (join-in-five-v3.html, frames 3 to 3e): a broker file, a holding typed in, or
 * none. Setup only adds to a book, unless Replace is ticked for a share a file and the book both have. Nothing from a file is saved before "These are mine", and one that cannot be read
 * leaves everything as it was.
 */
export function JoinOwn({ state, update, held, saved, account, step, of, notice, error, saveHoldings, fileSaved, settled }: {
  state: OnboardingState;
  update: (state: OnboardingState) => void;
  held: ReadonlySet<string> | null;
  saved: (symbol: string) => boolean;
  account: boolean;
  step: number;
  of: number;
  notice?: ReactNode;
  error?: ReactNode;
  saveHoldings: (portfolio: Portfolio) => Promise<boolean>;
  fileSaved: (symbols: string[]) => void;
  settled: (portfolio: Portfolio) => void;
}) {
  const { portfolio } = state;
  const typedHere = new Set(state.typedHere ?? Object.keys(state.firstAmounts ?? {}));
  const [view, setView] = useState<View>(() =>
    !portfolio.length ? 'start' : portfolio.some(({ symbol, quantity }) => !saved(symbol) && !(quantity && quantity > 0)) ? 'typed' : 'check');
  const [more, setMore] = useState(false);
  const [fixing, setFixing] = useState(false);
  const [problem, setProblem] = useState<{ symbol: string; box: Amount; says: string } | null>(null);
  const picker = useRef<HTMLInputElement>(null);
  // An account says only which shares it holds. This device knows how many.
  const heldLots = useMemo(() => (account ? [...(held ?? [])].map((symbol) => ({ symbol, quantity: 0 })) : held ? loadLocalHoldings() : []), [account, held]);
  const file = useBrokerFile({ held: heldLots });
  /** The file's shares as they were sent, since the hook lets go of them once they are answered. */
  const sent = useRef<Portfolio>([]);

  const typed = portfolio.filter(({ symbol }) => !saved(symbol) || typedHere.has(symbol));
  // One price read for the names on the typed screen, not one for each digit.
  const asked = useMemo(() => (view === 'typed' ? typed.map(({ symbol }) => ({ symbol, quantity: 1, averageBuyPrice: 0 })) : []), [view, typed]);
  const typedRead = useHoldingRows(asked);
  /** The price a typed row shows, with its own day and source: the one just read, else the one it was added with. */
  const shownPrice = (holding: Portfolio[number]) => {
    const quote = typedRead?.quotes[holding.symbol];
    return quote?.price ? { symbol: holding.symbol, lastPrice: quote.price, priceAsOf: quote.asOf ?? undefined, priceSessionDate: quote.sessionDate, priceSource: quote.source } : holding;
  };

  const outcome = file.outcome;
  const kept = useMemo(() => {
    const missed = new Set([...(outcome?.skipped ?? []), ...(outcome?.failed ?? []).map(({ symbol }) => symbol)]);
    return outcome ? sent.current.filter(({ symbol }) => !missed.has(symbol)) : [];
  }, [outcome]);
  // A share it already said was held is no news. Anything else that was not saved is said before going on.
  const toSay = Boolean(outcome && (outcome.failed.length || outcome.checkLevels.length || outcome.sales?.lost.length || outcome.skipped.some((symbol) => !file.heldNow.has(symbol))));
  const settledFor = useRef<typeof outcome>(null);
  const withFile = () => {
    const names = new Set(kept.map(({ symbol }) => symbol));
    // A device keeps one record a name, so what it kept is what setup goes on with.
    const lots: Portfolio = account ? kept : loadLocalHoldings().filter(({ symbol }) => names.has(symbol));
    return [...portfolio.filter(({ symbol }) => !names.has(symbol)), ...lots];
  };
  useEffect(() => {
    if (!outcome || settledFor.current === outcome) return;
    settledFor.current = outcome;
    if (kept.length) fileSaved([...new Set(kept.map(({ symbol }) => symbol))]);
    if (!toSay) settled(withFile());
  });

  /** On with nothing more: what was typed and not saved goes, what was here before setup stays. */
  const stays = portfolio.filter(({ symbol, quantity }) => saved(symbol) || (!typedHere.has(symbol) && Boolean(quantity && quantity > 0)));
  const skip = () => {
    if (file.saving) return;
    file.reset();
    settled(stays);
  };
  const show = (next: View) => {
    setProblem(null);
    setMore(false);
    setView(next);
  };
  const add = (ticker: TickerLookup) => {
    update({
      ...state,
      typedHere: [...typedHere, ticker.symbol],
      portfolio: [...portfolio, {
        symbol: ticker.symbol, name: ticker.name ?? undefined, ...pricedFrom(ticker),
      }],
    });
    setMore(false);
  };
  const edit = (symbol: string, key: Amount, raw: string) => {
    setProblem(null);
    update({
      ...state,
      typedHere: [...typedHere],
      firstAmounts: { ...state.firstAmounts, [symbol]: { ...state.firstAmounts?.[symbol], [key]: raw } },
      portfolio: portfolio.map((holding) => (holding.symbol === symbol ? { ...holding, [key]: numeric(raw) } : holding)),
    });
  };
  const remove = (symbol: string) => {
    const amounts = { ...state.firstAmounts };
    delete amounts[symbol];
    setProblem(null);
    update({ ...state, typedHere: [...typedHere].filter((name) => name !== symbol), firstAmounts: amounts, portfolio: portfolio.filter((holding) => holding.symbol !== symbol) });
  };
  const mine = async () => {
    for (const { symbol, quantity, averageBuyPrice } of portfolio) {
      if (saved(symbol)) continue;
      const wrong = !quantity || quantity <= 0 ? { symbol, box: 'quantity' as const, says: NO_SHARE_COUNT }
        : state.firstAmounts?.[symbol]?.averageBuyPrice && !averageBuyPrice ? { symbol, box: 'averageBuyPrice' as const, says: 'Enter a price above zero, or leave it blank.' }
        : null;
      if (wrong) {
        setProblem(wrong);
        setView('typed');
        return;
      }
    }
    if (await saveHoldings(portfolio)) settled(portfolio);
  };
  const fileIsMine = () => {
    sent.current = (file.parsed?.rows ?? []).filter(({ symbol }) => !file.unticked.includes(symbol))
      .map(({ symbol, quantity, averageBuyPrice, brokerageFee, purchaseDate }) => ({ symbol, quantity, averageBuyPrice, brokerageFee, purchaseDate }));
    void file.save();
  };
  const choose = () => picker.current?.click();
  const typeOne = () => {
    file.reset();
    show('typed');
  };

  const screen = { step, of, onSkip: skip, notice, error };
  const savedLine = <HowItWorks says={account ? 'Saved to your account' : 'Saved on this device'} />;
  const input = (
    <input
      ref={picker} type="file" multiple hidden tabIndex={-1} accept={FILES} aria-label="Your CommSec file"
      onChange={(event) => {
        void file.read(event.target.files);
        event.target.value = '';
      }}
    />
  );

  if (outcome) {
    // Drawn only while there is something to say: otherwise the next screen is already on its way.
    return (
      <JoinLayout {...screen} title="What do you own?" onSkip={() => settled(withFile())}>
        {toSay ? (
          <>
            {input}
            <Notice
              kind="caution" icon={CircleAlert} headline={outcome.saved > 0 ? `Saved ${outcome.saved} of ${outcome.holdings}` : 'Not saved'}
              lines={[
                ...outcome.failed.flatMap(({ symbol, reason }) => [`${symbol} was not saved.`, reason]),
                ...(outcome.skipped.length ? [`Left as they were, already held: ${outcome.skipped.join(', ')}.`] : []),
                ...(outcome.checkLevels.length ? [`Your lots of ${outcome.checkLevels.join(', ')} had different targets or stops, so set those again.`] : []),
                ...(outcome.sales?.lost.length ? [`Your sales of ${outcome.sales.lost.join(', ')} could not be saved.`] : []),
              ]}
            />
            <div className="grid gap-[8px]">
              {kept.length ? null : <Action wide onClick={choose}>Try another file</Action>}
              <Action wide quiet={!kept.length} onClick={() => settled(withFile())}>Next</Action>
            </div>
          </>
        ) : null}
      </JoinLayout>
    );
  }

  if (file.reading) {
    return (
      <JoinLayout {...screen} title="Reading your file" onBack={file.reset} picture={(
        <section aria-label="Your holdings" aria-busy="true" className="terminal-panel rounded-panel p-4">
          <TilesOutline count={4} lines={false} />
          <span role="status" className="sr-only">Reading your file</span>
        </section>
      )} />
    );
  }

  if (file.unmatched) {
    return (
      <JoinLayout {...screen} title="Reading your file" onBack={file.reset}>
        <MatchColumns
          key={file.unmatched.file} table={file.unmatched} onMatch={file.match} onCancel={file.reset}
          picks={file.choices.matches?.find((said) => said.file === file.unmatched?.file)?.picks}
        />
      </JoinLayout>
    );
  }

  if (file.parsed) {
    const { parsed, byName, unticked, soldOut, soldBare, heldNow } = file;
    const names = [...byName.keys()];
    const inFile = names.filter((symbol) => !unticked.includes(symbol));
    const trades = (parsed as { tradeCount?: number }).tradeCount;
    const from = trades ? `From your file, ${trades} ${trades === 1 ? 'trade' : 'trades'}` : 'From your file';
    const sold: [string, string][] = [...[...soldOut.keys()].map((symbol): [string, string] => [symbol, 'All sold']), ...soldBare.map(([symbol]): [string, string] => [symbol, 'Sold, purchase not in the file'])];
    const already = inFile.filter((symbol) => heldNow.has(symbol));
    const left = already.filter((symbol) => !file.replace.includes(symbol));
    const notes = [
      ...(left.length ? [`Already held, so left as they are: ${left.join(', ')}.`] : []),
      ...(unticked.length ? [`Not being saved: ${unticked.join(', ')}.`] : []),
      ...sold.filter(([symbol]) => !unticked.includes(symbol)).map(([symbol, says]) => `${symbol}: ${says}.`),
      ...(!file.savesSales && parsed.sales.length ? ['Sales are saved only in an account.'] : []),
      ...parsed.notes.filter((note) => !parsed.explains.includes(note)),
      ...parsed.issues.map((issue) => `Left out: ${place(issue)}${issue.reason}`),
    ];
    const saidBy = notes.length ? <div className={small}>{notes.map((note, position) => <p key={`${position}-${note}`}>{note}</p>)}</div> : null;

    if (fixing) {
      return (
        <JoinLayout {...screen} title="Fix one" sub="Nothing is saved yet" onBack={() => { file.setCorrecting(null); setFixing(false); }}>
          <ListCard label="From your file">
            {names.map((symbol) => {
              const lots = byName.get(symbol)!;
              const out = unticked.includes(symbol);
              return (
                <li key={symbol} className="border-b border-line py-[8px] last:border-b-0">
                  <p className="text-body font-semibold text-ink">{symbol}{out ? <span className="font-normal text-ink-3"> · Left out</span> : null}</p>
                  {lots.map((lot, position) => (
                    <p key={position} className="text-xs text-ink-3">
                      {formatShares(lot.quantity)} at {moneyNamed(lot.averageBuyPrice, tradeCurrency(symbol))} · {lot.purchaseDate ? longDate(lot.purchaseDate) : 'No purchase date'}
                    </p>
                  ))}
                  {file.correcting === symbol ? (
                    <CorrectLots symbol={symbol} lots={lots} onDone={(next) => file.correct(symbol, next)} onCancel={() => file.setCorrecting(null)} />
                  ) : (
                    <RowActions>
                      {file.askMarket || file.correcting ? null : <TextAction label="Correct" ariaLabel={`Correct ${symbol}`} onClick={() => file.setCorrecting(symbol)} />}
                      <TextAction label={out ? 'Put back' : 'Leave out'} ariaLabel={`${out ? 'Put back' : 'Leave out'} ${symbol}`} onClick={() => file.tick(symbol)} />
                    </RowActions>
                  )}
                </li>
              );
            })}
            {sold.map(([symbol, says]) => {
              const out = unticked.includes(symbol);
              return (
                <li key={symbol} className="border-b border-line py-[8px] last:border-b-0">
                  <p className="text-body font-semibold text-ink">{symbol}<span className="font-normal text-ink-3"> · {out ? 'Left out' : says}</span></p>
                  <RowActions><TextAction label={out ? 'Put back' : 'Leave out'} ariaLabel={`${out ? 'Put back' : 'Leave out'} ${symbol}`} onClick={() => file.tick(symbol)} /></RowActions>
                </li>
              );
            })}
          </ListCard>
          <Action wide disabled={Boolean(file.correcting)} onClick={() => setFixing(false)}>Done</Action>
        </JoinLayout>
      );
    }

    const nothing = file.offered.length === 0;
    return (
      <JoinLayout
        {...screen} title={found(names.length)} sub={from} onBack={file.saving ? undefined : file.reset}
        error={file.trouble ? <p role="alert" className="text-sub text-negative-soft">{troubleWords(file.trouble)}</p> : error}
        picture={inFile.length && !file.askMarket ? <CheckCard holdings={parsed.rows.filter(({ symbol }) => !unticked.includes(symbol))} /> : undefined}
      >
        {input}
        {(file.askMarket || (file.choices.market && parsed.unplaced)) && !file.corrected.length ? (
          <div className="grid gap-[8px]">
            <p className="text-sub text-ink">Which market are these codes on?</p>
            <Chips<Market> label="Market" value={file.choices.market ?? null} options={[{ value: 'ASX', label: 'ASX' }, { value: 'US', label: 'US' }]} onChange={file.sayMarket} />
            <p className="text-xs text-ink-3">If one is on the other market, use Fix one on it afterwards.</p>
          </div>
        ) : null}
        {nothing && !file.askMarket ? <p className="text-sub text-ink-2">Nothing in this file can be saved.</p> : null}
        {saidBy}
        {already.length ? (
          <div>
            {already.map((symbol) => (
              <ReplaceChoice
                key={symbol} symbol={symbol} now={account ? undefined : heldNow.get(symbol)} disabled={file.saving}
                file={byName.get(symbol)!.reduce((sum, lot) => sum + file.today(lot), 0)}
                checked={file.replace.includes(symbol)} onChange={(checked) => file.agreeToReplace(symbol, checked)}
              />
            ))}
          </div>
        ) : null}
        <div className="grid gap-[8px]">
          {nothing ? <Action wide onClick={choose}>Try another file</Action> : (
            <>
              <Action wide disabled={Boolean(file.wait) || file.saving} onClick={fileIsMine}>{names.length === 1 ? 'This is mine' : 'These are mine'}</Action>
              <Action wide quiet disabled={file.saving || file.askMarket} onClick={() => setFixing(true)}>Fix one</Action>
            </>
          )}
        </div>
      </JoinLayout>
    );
  }

  if (file.trouble) {
    return (
      <JoinLayout {...screen} title="What do you own?">
        {input}
        <Notice kind="trouble" icon={CircleAlert} headline="That file could not be read" {...notRead(file.trouble)} />
        <div className="grid gap-[8px]">
          <Action wide onClick={choose}>Try another file</Action>
          <Action wide quiet onClick={typeOne}>Type a holding</Action>
        </div>
        {savedLine}
      </JoinLayout>
    );
  }

  if (view === 'check' && portfolio.length) {
    const count = new Set(portfolio.map(({ symbol }) => symbol)).size;
    const canFix = portfolio.some(({ symbol }) => !saved(symbol));
    return (
      <JoinLayout {...screen} title={found(count)} sub={account && canFix && !typedHere.size ? 'From your look around' : undefined} onBack={() => show('start')} picture={<CheckCard holdings={portfolio} />}>
        <div className="grid gap-[8px]">
          <Action wide onClick={() => void mine()}>{count === 1 ? 'This is mine' : 'These are mine'}</Action>
          {canFix ? <Action wide quiet onClick={() => show('typed')}>Fix one</Action> : null}
        </div>
      </JoinLayout>
    );
  }

  if (view === 'typed') {
    const adding = !typed.length || more;
    const priced = typed.map(shownPrice).filter(({ lastPrice }) => lastPrice);
    return (
      <JoinLayout
        {...screen} title="Type a holding" sub={<Sentences plain headline="One now." lines={['The rest can wait.']} />} onBack={() => show('start')}
        picture={typed.length ? (
          <ListCard label="What you typed" foot={priced.length ? [`Prices: ${priceSources(priced)}`] : undefined} actions={more ? undefined : <Action wide quiet onClick={() => setMore(true)}>Add another</Action>}>
            {typed.map((holding) => {
              const { symbol, name } = holding;
              const quote = typedRead?.quotes[symbol];
              const from = shownPrice(holding);
              const price = from.lastPrice;
              const currency = tradeCurrency(symbol, quote?.currency ?? holding.currency);
              const move = dayMove(symbol, { quote });
              const said = move ? moveWithDay(signedPct(move.pct), dayOfMove(move.day)) : null;
              const wrong = (box: Amount) => (problem?.symbol === symbol && problem.box === box ? problem.says : undefined);
              const amount = (key: Amount) => state.firstAmounts?.[symbol]?.[key] ?? String(holding[key] || '');
              return (
                <TickerRow
                  key={symbol} symbol={symbol} company={name}
                  value={price ? moneyNamed(price, currency) : 'No price'} sub={said?.text ?? (price ? rowPriceDay(from) || DAY_NOT_KNOWN : undefined)}
                  subTone={said?.known ? (move!.pct > 0 ? 'up' : move!.pct < 0 ? 'down' : 'flat') : undefined}
                  below={(
                    <div className="grid gap-[8px] pb-[8px]">
                      {held?.has(symbol) ? (
                        <p className="text-sub text-ink-2"><Sentences plain headline="Already held." lines={['Your saved figures will stay as they are.']} /></p>
                      ) : (
                        <div className="grid grid-cols-2 items-start gap-[12px]">
                          <TextField label={<>Shares <span className="sr-only">of {symbol}</span></>} inputMode="decimal" value={amount('quantity')} onChange={(raw) => edit(symbol, 'quantity', raw)} error={wrong('quantity')} />
                          <TextField label={<>Average price paid <span className="sr-only">for {symbol}</span></>} inputMode="decimal" placeholder={currency} value={amount('averageBuyPrice')} onChange={(raw) => edit(symbol, 'averageBuyPrice', raw)} error={wrong('averageBuyPrice')} />
                        </div>
                      )}
                      <RowActions><TextAction label="Remove" ariaLabel={`Remove ${symbol}`} onClick={() => remove(symbol)} /></RowActions>
                    </div>
                  )}
                />
              );
            })}
          </ListCard>
        ) : undefined}
      >
        {adding ? <TickerLookupInput placeholder="Ticker" onAdd={add} existing={portfolio.map(({ symbol }) => symbol)} /> : null}
        {typed.length ? <Action wide onClick={() => void mine()}>{typed.length === 1 ? 'This is mine' : 'These are mine'}</Action> : null}
        {savedLine}
      </JoinLayout>
    );
  }

  return (
    <JoinLayout {...screen} title="What do you own?" sub="Your return against the index starts here" picture={<WhatYouGet />}>
      {input}
      <div className="grid gap-[8px]">
        <Action wide onClick={choose}>Load your CommSec file</Action>
        <Action wide quiet onClick={typeOne}>Type a holding</Action>
      </div>
      {/* Not beside holdings that going on would keep: it would say the opposite of what it does. */}
      {stays.length ? null : (
        <ListCard label="I own nothing yet">
          <PlainRow tall chevron icon={Sprout} group="discover" name="I own nothing yet" second="Go on without a holding" onClick={skip} />
        </ListCard>
      )}
      {savedLine}
    </JoinLayout>
  );
}
