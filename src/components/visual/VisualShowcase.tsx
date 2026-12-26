'use client';

import { ChannelLogo } from '@/components/notifications/ChannelLogo';
import { Suspense, useEffect, useState } from 'react';
import { BookOpen, Briefcase, Compass, Eye, GraduationCap, Link2, PenLine, Smartphone, Sparkles, Star, TrendingUp } from 'lucide-react';
import { openLauncher } from '@/lib/launcher-events';
import { Action, AlertBell, AlertsLine, AppHeader, AskRow, CompareTable, EmptyState, EndsLine, GroupLabel, HeadlineFigure, HeadlineRow, IconTile, KeyValueLine, KeyValueRow, ListCard, NewsTag, Notice, PlainRow, ReasonTags, RowActions, ScoreChip, ScoreMeter, SourceLine, Tag, TextAction, TickerRow, BrandBar } from '@/components/ScreenKit';
import { BackRow, ChipLinks, Chips, ChoiceList, ConfirmSheet, DoneLine, FileDrop, LessonAnswers, LinkChips, OpeningRow, PageHeader, Segmented, SelectField, Sheet, SheetHead, SpanSwitch, StaticChips, StepHeader, StepStrip, SwitchRow, TextArea, TextField, TickRow, Trail } from '@/components/ScreenKitForms';
import { BrandLogo } from '@/components/BrandLogo';
import { SimpleBiggestMoves } from '@/components/simple/SimpleBiggestMoves';
import { demoDashboardData } from '@/lib/demo-data';
import { AskAboutAtFoot } from '@/components/chat/AskAbout';
import { StepsCard } from '@/components/charts/StepBars';
import { ActionCard, AnswerCard, AnswerSources, FactorCard, FlowSteps, IssueCard, KeptRoom, LessonCard, LessonDots, LessonJourney, LineChart, WeekDots, MessagePreview, MoverPair, NextStepRow, NextSteps, OfferCard, RiskCard, StatTiles, StatusCard, TickerHead, WhoCard, WinCard } from '@/components/ScreenKitCards';
import { AgainstIndexChart, ChartKeys, ChartOutline, CheckDots, DatesLine, HoldingTiles, LinesChart, MarketTiles, MoveBars, NumberDot, PinKeys, Spark, SplitBar, ThemeMap, TilesOutline, seriesSlots } from '@/components/ScreenKitCharts';
import { HeatKeys, HeatTiles, type HeatTile } from '@/components/HeatMap';
import { MarketMapFailed, MarketMapPending } from '@/components/market/MarketMapCard';
import { ScanCard, ScanCardPending, type ScanGroup, type ScanView } from '@/components/radar/ScanDots';
import { UpTheListBody } from '@/components/radar/UpTheList';
import { EXAMPLE_CLOSES } from '@/components/radar/up-the-list-example';
import type { StockDots } from '@/lib/market/dot-plot';
import { upTheList } from '@/lib/market/up-the-list';
import { shadeOf } from '@/lib/market/heat-words';
import { treeMap } from '@/lib/tree-map';
import { formatMove } from '@/lib/updates/flat-band';
import { ColumnKeys, ColumnsChart } from '@/components/ScreenKitColumns';
import { StepBars } from '@/components/charts/StepBars';
import { PlanLine, RangeBar, RangeKey, SpanDashes } from '@/components/ScreenKitPlan';
import { ProgressTrack, TrackKey, TradeBar } from '@/components/ScreenKitTracks';
import { PixelChart } from '@/components/ScreenKitPixels';
import { MarkedChart } from '@/components/ScreenKitMarked';
import { PriceChart } from '@/components/ScreenKitPrice';
import { RsiReading } from '@/components/ScreenKitLevel';
import { GitHubMark } from '@/components/GitHubMark';
import { LogoTile } from '@/components/LogoTile';
import { TelegramLogo } from '@/components/TelegramLogo';
import { MoneyPairChart, PairBars, PairFigures, PairKeys, PairRows } from '@/components/ScreenKitPair';
import { BandChart, PayoffChart } from '@/components/ScreenKitShaded';
import { DataMark } from '@/components/phone/DataLabel';
import { HomeTape } from '@/components/HomeTape';
import { IntelligenceTicker } from '@/components/IntelligenceTicker';
import { demoIntelligenceFeed } from '@/lib/intelligence';
import {
  ChangeList, DateRow, EvidenceDrawer, FigureTile, LevelBar, PartOfWholeBar,
  PriceLine, ScoreBar, StateFrame, StatusLine, type VisualState,
} from './SharedVisuals';

const now = '11 Dec 2026, 4:00 pm Sydney';
const parts = [
  { label: 'RSI', value: 67 }, { label: 'MACD histogram', value: 74 },
  { label: 'Trend', value: 72 }, { label: 'Volume confirmation', value: 60 },
  { label: 'Position vs 60-day low', value: 76 },
];
const states = ['ready', 'example', 'sample', 'stale', 'loading', 'empty', 'unavailable'] as const;

const LONG_WORDS = Array.from({ length: 24 }, (_, i) => `Example line ${i + 1} of a long post.`).join('\n');

/** A fixture gallery, not a market page. Every value below is visibly marked as an example. */
const exampleHeat = treeMap(
  [['EXA', 40, 1.8], ['EXB', 24, -0.4], ['EXC', 16, 0.3], ['EXD', 12, -2.1], ['EXE', 8, null]].map(([name, weight, move]) => ({ key: String(name), name: String(name), weight: Number(weight), move: move as number | null })),
  { width: 254, height: 220 },
).map(({ items, name, place, tooSmall }): HeatTile => {
  const move = items[0]!.move;
  return { key: name, name, text: move === null ? 'No price' : formatMove(move), shade: shadeOf(move), place, tooSmall, picked: name === 'EXA' ? true : undefined };
});

/** The sample chart sheet's line of names, whole. Pressing one goes back to it; Close goes to the first, and again brings them all back. */
const EXAMPLE_TRAIL = ['Example list', 'EXA', 'EXB'];
const NO_NAMES: ReadonlySet<string> = new Set();
const fewDots = Promise.resolve<StockDots>({
  total: 7, middle: null, corner: [], above: 0, off: [], loss: [],
  missing: ['EXD', 'EXE', 'EXF', 'EXG'].map((symbol) => ({ symbol, move: null, cost: null, why: 'Example: not read yet' })),
  cost: { start: 5, end: 70, ticks: [10, 20, 30, 40, 50, 60] },
  move: { start: -30, end: 50, ticks: [-20, 0, 20, 40] },
  dots: [
    { symbol: 'EXA', move: 26, cost: 13, left: 12.3, top: 30 },
    { symbol: 'EXB', move: 7, cost: 16, left: 16.9, top: 53.8 },
    // In the middle of the chart, so a press there has a name to choose.
    { symbol: 'EXC', move: 10, cost: 37, left: 49.2, top: 50 },
  ],
});
const noDots = Promise.resolve(null);

/** One scan card that works as Radar's does: its switch, its dots and its counts. */
function ExampleScan({ scan }: { scan: Promise<StockDots | null> }) {
  const [view, setView] = useState<ScanView>('dots');
  const [group, setGroup] = useState<ScanGroup | null>(null);
  const [picked, setPicked] = useState<string | null>(null);
  const show = (next: ScanView, at: ScanGroup | null) => { setGroup(at); setView(next); };
  return (
    <Suspense fallback={null}>
      <ScanCard scan={scan} view={view} onView={(next) => show(next, null)} group={group} onGroup={(next) => show('list', next)} picked={picked} onPick={setPicked} held={NO_NAMES} short={false} source="Example prices" signals={[]} mode="demo" />
    </Suspense>
  );
}

/** The fullest answer of the waiting card: three rows. */
const EXAMPLE_ROWS = (
  <ul>
    {['EXA', 'EXB', 'EXC'].map((symbol) => <TickerRow key={symbol} symbol={symbol} company="Example Software" value="$84.10" sub="+3.2% today" subTone="up" />)}
  </ul>
);
/** A list with two links and two lines under it, as a card's body has them. */
const EXAMPLE_LIST = (
  <>
    {EXAMPLE_ROWS}
    <TextAction label="Example: open the list" href="/visual-library" /> <TextAction label="Example: add" href="/visual-library" />
    <p className="my-[8px] text-small text-ink-2">Example: read on Wed 23 Dec.</p>
    <p className="my-[8px] text-small text-ink-2">Example: one name had no price.</p>
  </>
);
const EXAMPLE_MOVES = ([['KSL', 6.2], ['NWR', 3.1], ['HGD', -4.8]] as const).map(([symbol, priceChange1d]) => ({
  ...demoDashboardData.signals[0]!, symbol, priceChange1d, sample: false, priceFinal: true, priceDay: '2026-12-09', scoredDay: '2026-12-09',
}));

export function VisualShowcase() {
  const [theme, setTheme] = useState<'light' | 'dark'>('dark');
  const [kind, setKind] = useState<typeof states[number]>('ready');
  const [on, setOn] = useState(true);
  const [size, setSize] = useState('medium');
  const [aim, setAim] = useState('amount');
  const [side, setSide] = useState('sector');
  const [tickerTyped, setTickerTyped] = useState('');
  const [cash, setCash] = useState('10000');
  const [idea, setIdea] = useState('Example: show the price before the market opens.');
  const [wideOpen, setWideOpen] = useState(false);
  const [asking, setAsking] = useState(false);
  const [voice, setVoice] = useState('analyst');
  const [sortBy, setSortBy] = useState('score');
  const [openPin, setOpenPin] = useState<number | null>(0);
  const [level, setLevel] = useState('new');
  const [answer, setAnswer] = useState<string | null>(null);
  const [kept, setKept] = useState(false);
  const [discoverTheme, setDiscoverTheme] = useState('all');
  const [opens, setOpens] = useState(0);
  const [exampleHeld, setExampleHeld] = useState(20);
  const [exampleBell, setExampleBell] = useState(true);
  const [exampleRow, setExampleRow] = useState<string | null>('EXA');
  const [trailLength, setTrailLength] = useState(EXAMPLE_TRAIL.length);
  const [themeOpens, setThemeOpens] = useState(0);
  const pressRow = (symbol: string) => setExampleRow((now) => (now === symbol ? null : symbol));
  const aims = [{ value: 'amount', label: 'A dollar amount' }, { value: 'rate', label: 'A growth rate' }];
  const sides = [{ value: 'sector', label: 'Communication services' }, { value: 'index', label: 'Nasdaq-100' }];
  const sizes = [{ value: 'small', label: 'Small' }, { value: 'medium', label: 'Medium' }, { value: 'large', label: 'Large' }];
  useEffect(() => {
    const root = document.documentElement;
    const previous = root.getAttribute('data-theme');
    return () => { if (previous == null) root.removeAttribute('data-theme'); else root.setAttribute('data-theme', previous); };
  }, []);
  useEffect(() => {
    if (theme === 'light') document.documentElement.setAttribute('data-theme', 'light');
    else document.documentElement.removeAttribute('data-theme');
  }, [theme]);
  const state: VisualState = kind === 'empty'
    ? { kind, message: 'No example data in this state. Open the example source to begin.', action: { label: 'See the setup', href: '/welcome' } }
    : kind === 'unavailable' ? { kind, message: 'This example read failed. What can still be shown stays below.' }
    : kind === 'stale' ? { kind, updatedAt: '2026-12-04T00:00:00Z' } : { kind };
  const frame = (title: string, body: React.ReactNode) => <StateFrame title={title} state={state}>{body}</StateFrame>;
  return <main className="mx-auto max-w-4xl space-y-5 px-3 py-6 text-ink">
    <header className="space-y-2"><h1 className="text-2xl font-semibold">Visual library</h1><div className="flex items-center gap-2"><DataMark kind="example" /><p className="text-sm text-ink-2">All numbers and names on this page are fabricated component examples.</p></div></header>
    <div className="flex flex-wrap gap-3"><fieldset className="flex flex-wrap gap-1"><legend className="text-xs text-ink-2">Theme</legend>{(['dark', 'light'] as const).map((value) => <button key={value} type="button" aria-pressed={theme === value} onClick={() => setTheme(value)} className="min-h-11 rounded border border-line px-3 text-sm aria-pressed:bg-blue-tint">{value}</button>)}</fieldset><fieldset className="flex flex-wrap gap-1"><legend className="text-xs text-ink-2">State on every component</legend>{states.map((value) => <button key={value} type="button" aria-pressed={kind === value} onClick={() => setKind(value)} className="min-h-11 rounded border border-line px-3 text-sm aria-pressed:bg-blue-tint">{value}</button>)}</fieldset></div>
    <div className="grid gap-3 md:grid-cols-2">
      {frame('Status line', <StatusLine name="NVDA" status="Worth watching" fact="score 68/100" asOf="11 Dec, 4 pm Sydney" />)}
      {frame('Figure tile', <FigureTile label="Book value" figure={{ kind: 'currency', value: 1234567.89, currency: 'USD' }} missing="Not priced" asOf={now} source="Example prices" />)}
      {frame('Level bar', <LevelBar current={104} level={100} currency="USD" asOf={now} />)}
      {frame('Price line', <PriceLine currency="USD" level={100} points={[{ date: '1 Nov', value: 94 }, { date: '11 Nov', value: 98 }, { date: '21 Nov', value: 102 }, { date: '11 Dec', value: 104 }]} />)}
      {frame('Score bar', <ScoreBar score={70} parts={parts} />)}
      {frame('Part-of-whole bar', <PartOfWholeBar currency="USD" parts={[{ label: 'NVDA', value: 7000 }, { label: 'AMD', value: 3500 }, { label: 'Cash', value: 1500 }]} />)}
      {frame('Change list', <ChangeList items={[{ name: 'NVDA', changePct: 2.3, asOf: now }, { name: 'AMD', changePct: -1.1, asOf: now }]} />)}
      {frame('Date row', <DateRow date="12 Dec" event="Example earnings date" names={['NVDA']} source="Example source" sourceHref="/welcome" />)}
      {frame('Evidence drawer', <EvidenceDrawer source="Example source" sourceHref="/welcome" readAt={now} computation="Illustrative score from five fabricated parts." />)}
      {frame('Headline figure', <HeadlineFigure label="Price" value="$1,234,567.89" change="+2.3% today" tone="up" note="Example close, 11 Dec" />)}
      {frame('Headline figure with what it means', <HeadlineFigure label="Example label" value="Off" sub="Example: 0 of 7 gates met" />)}
      {frame('Plain rows', <ul><PlainRow name="NVDA" value="+2.3%" tone="up" second="Example: score rose 6 to 70" href="/welcome" /><PlainRow name="Advanced Micro Devices" value="Unchanged" /></ul>)}
      {frame('Actions', <div className="flex flex-wrap gap-2"><Action>Add a name</Action><Action quiet>Not now</Action></div>)}
      {frame('App header', <AppHeader onSearch={() => undefined} />)}
      {frame('Ticker rows', <ul><TickerRow symbol="NVDA" company="NVIDIA Corporation" value="$182.40" sub="+1.2%" tone="up" href="/welcome" /><TickerRow symbol="ADBE" company="Adobe Inc." score={78} /></ul>)}
      {frame('Notices', <div className="grid gap-2"><Notice headline="Example: you are looking around." lines={['A free account keeps your setup.']} /><Notice kind="trouble" headline="Example: live data is unavailable right now." facts={['Last good read 9:41pm, 13 Dec']} /><Notice headline="Example: add your cash to size against it." lines={['Lyra is using an example $10,000.']} link={{ label: 'Your money, in setup', href: '/visual-library' }} /><Notice headline="Example: removed from this list." lines={['Example #12 is still on GitHub.']} link={{ label: 'Example: open #12', href: 'https://github.com', external: true }} /></div>)}
      {frame('Score chips and tags', <div className="flex flex-wrap items-center gap-2"><ScoreChip score={78} /><ScoreChip score={61} /><ScoreChip score={34} /><Tag>AI chips</Tag><Tag kind="good">Held</Tag><Tag kind="caution">Example</Tag><Tag kind="muted">Example: not met</Tag><Tag kind="plain">Example: a reason</Tag></div>)}
      {frame('Reasons, alone and under a row', <div className="grid gap-3"><ReasonTags label="Example reasons" reasons={['Example: volume 2x usual', 'Example: above its 50-day average']} /><ul><TickerRow symbol="EXA" company="Example Robotics" value="US$48.10" sub="+4.1% today" subTone="up" href="/radar" prefetch={false} reasons={['Example: volume 2x usual', 'Example: near its 60-day low']} /></ul></div>)}
      {frame('Icon tiles, by Explore group', <div className="flex gap-2"><IconTile icon={TrendingUp} /><IconTile icon={Briefcase} group="discover" /><IconTile icon={Compass} group="research" /><IconTile icon={TrendingUp} group="practice" /><IconTile icon={BookOpen} group="learn" /></div>)}
      {frame('Logo box: a company or a broker, four sizes, the letters where Lyra holds no mark', <div className="grid gap-2">{(['small', 'tile', 'row', 'head'] as const).map((size) => <div key={size} className="flex items-center gap-2"><LogoTile symbol="NVDA" size={size} /><LogoTile symbol="MSFT" size={size} /><LogoTile symbol="NWR" size={size} /><LogoTile symbol="CBA.AX" size={size} /><LogoTile broker="commsec" size={size} /></div>)}</div>)}
      {frame('Rows with more at the end: a note under a value, a picture before it, a figure on a headline, a score on an opening row', <div className="grid gap-3"><ListCard label="Example rows"><PlainRow name="Example rate decision" second="United States" value="12:30am" valueNote="Sydney" /><PlainRow name="Example health checks" value="4 of 5" mark={<CheckDots passed={4} total={5} />} /><HeadlineRow title="Example: an officer bought" meta="10 Dec" value="US$1.0m" valueNote="5,400 shares" href="/visual-library" /><TickerRow symbol="EXA" company="Example Software" score={73} strongAt={72} watchAt={58} /></ListCard><ul><OpeningRow name="Momentum" second="Example: turning up" secondStays score={78}>Example detail line</OpeningRow></ul></div>)}
      {frame('A settings card of labels and values, a card with its own buttons, the larger small line', <div className="grid gap-3"><ListCard title="Example score levels"><KeyValueRow label="Strong setup" value="75" /><KeyValueRow label="Worth watching" value="60" /><KeyValueRow label="Example setting" second="Example: fast, slow, signal" value="12 / 26 / 9" /></ListCard><ListCard title="Example: still to ask" actions={<><Action wide>Example: answer 2 questions</Action><Action wide quiet>Skip for now</Action></>}><PlainRow number={1} name="About you" /><PlainRow number={2} name="Your strategy" /></ListCard><div className="flex items-center justify-between gap-3"><HeadlineFigure label="Price" value="$84.10" change="+3.2% today" tone="up" note="Example close, 11 Dec" /><Spark card values={[0, 1, 0.5, 2, 3, 2.6, 3.4]} /></div><Spark card values={[5, 3, 1, 2]} start={0} /><ListCard title="Example: needs a look"><NextStepRow kind="down" fact="Example: EXA is down 8% this month" second="Example: the index rose 1%" action={{ label: 'Open', href: '/visual-library' }} /><NextStepRow fact="Example: EXB is 38% of the portfolio" second="Example: the largest holding" action={{ label: 'Open the trade check', href: '/visual-library' }} /></ListCard></div>)}
      {frame('What moved: up beside down', <div className="terminal-panel rounded-panel"><MoverPair up={[{ symbol: 'AVGO', move: '+8.7%', tone: 'up', company: 'Example Inc.', group: 'Chips', href: '/tickers/AVGO' }, { symbol: 'AFRM', move: '+7.3%', tone: 'up', company: 'Example Holdings', group: 'Payments', href: '/tickers/AFRM' }]} down={[{ symbol: 'DELL', move: '-8.8%', tone: 'down', company: 'Example Technologies', group: 'Hardware', href: '/tickers/DELL' }]} /></div>)}
      {frame('Status card: Telegram, connected on Home', <StatusCard icon={<TelegramLogo size={36} />} title="Example: Telegram is on" line="Example: next summary at 8:30am" rows={[{ name: 'Example alerts', second: 'Example second line', value: 'On' }, { name: 'Example summary', second: 'Example second line', value: 'On' }]} link={{ label: 'Manage', href: '/settings' }} />)}
      {frame('Telegram connect: larger head with a sample, no button, what is on', <div className="grid gap-3"><OfferCard large icon={<TelegramLogo size={36} />} title="Get Lyra on Telegram" line="Example: alerts on your names" preview={<MessagePreview><b>Example: fell below your level</b>{'\nExample company · chips\n'}<b>Example figure</b> at the last close</MessagePreview>} action={{ label: 'Connect Telegram', href: '/settings' }} under="Example: free, two taps in Telegram" onDismiss={() => undefined} /><OfferCard large icon={<TelegramLogo size={36} />} title="Example: unavailable here" line="Example: nothing to do on your side" /><StatusCard large icon={<TelegramLogo size={36} />} title="Example: Telegram is on" line="Example: this is what reaches you." rows={[{ name: 'Example alerts', second: 'Example second line', value: 'On' }, { name: 'Example summary', value: 'On' }]} link={{ label: 'Manage', href: '/settings' }} /><StatusCard large icon={<IconTile icon={Smartphone} row />} title="Example: this phone is on" line="Example line." link={{ label: 'Manage', href: '/settings' }} /></div>)}
      {frame('Offer card with no icon, and a wide sheet', <div className="grid gap-3"><OfferCard quiet title="Example: tell us what to change" line="Example: a feature, a change or a bug" action={{ label: 'Open the wide sheet', onClick: () => setWideOpen(true) }} />
        <Sheet open={wideOpen} title="Example: a wide sheet" onClose={() => setWideOpen(false)} wide="columns"><div className="grid gap-4 md:grid-cols-2"><TextArea label="Example: the form" value={idea} onChange={setIdea} hint="Example: this column is the taller one, so the card beside it has room to spare." /><IssueCard label="Example: what it will look like" title="Example: show the price" words="Example words" labels={['beta']} /></div></Sheet></div>)}
      {frame('Offer card', <OfferCard icon={<TelegramLogo size={36} />} title="Get Lyra on Telegram" line="Example: alerts on your names, and a summary each morning" action={{ label: 'Connect Telegram', href: '/settings' }} under="Free, two taps in Telegram" onDismiss={() => undefined} />)}
      {frame('Empty state and score words', <div><EmptyState icon={Briefcase} line="Example: nothing on your watchlist yet" second="Example: the link may be old." action={<Action>Add a name</Action>} link={{ label: 'Example link', href: '/visual-library' }} /><div className="flex gap-3"><ScoreChip score={78} word /><ScoreChip score={64} word /><ScoreChip score={55} word /></div></div>)}
      {frame('Page header', <PageHeader title="Small caps" sub="Example: 42 names in the scan" backHref="/welcome" />)}
      {frame('Head of an opened item', <SheetHead title="Example earnings" sub="EXMP · Example company · Software" onBack={() => undefined} />)}
      {frame('Switch and opening rows', <ul><SwitchRow name="Evening briefing" second="Example setting" checked={on} onChange={setOn} /><OpeningRow name="Why the score fell">Example: RSI rose out of the reset band.</OpeningRow><OpeningRow name="Example: is Lyra free?" openGroup="gallery-one-open">Example: opening this closes the row below.</OpeningRow><OpeningRow name="Example: where do prices come from?" openGroup="gallery-one-open">Example: opening this closes the row above.</OpeningRow></ul>)}
      {frame('Fields', <div className="grid gap-3"><TextField label="Starting cash" value={cash} onChange={setCash} inputMode="decimal" hint="Example field" /><SelectField label="Text size" value={size} onChange={setSize} options={sizes} /></div>)}
      {frame('Back with its word, and rows that open a view', <div className="grid gap-3"><BackRow label="Portfolio" href="/visual-library" /><ListCard label="Example holdings"><TickerRow symbol="NVDA" company="Example: tap to open" onOpen={() => undefined} /><TickerRow symbol="AMD" company="Example: tap to open" onOpen={() => undefined} /><TickerRow symbol="MSFT" company="Example: tap to open" value="$2,551" bell={<AlertBell on label="Alerts on for MSFT" onClick={() => undefined} />} onOpen={() => undefined} /></ListCard></div>)}
      {frame('Sign in pieces', <div className="grid gap-3"><PageHeader large title="Sign in" backHref="/visual-library" mark={<BrandLogo size={32} />} /><TextField label="Email" value="sam@example.com" onChange={() => undefined} /><TextField label="PIN" value="" onChange={() => undefined} error="Example: that email and PIN do not match." /><Notice kind="good" headline="Example: check your email." lines={['We sent a link to sam@example.com.']} /><Action block>Sign in</Action><Action block quiet>Create an account</Action></div>)}
      {frame('Segmented, the time a chart covers, and chips', <div className="grid gap-3"><Segmented label="Text size" value={size} onChange={setSize} options={sizes} /><Segmented label="Example: long names" value={aim} onChange={setAim} options={aims} /><Segmented label="Example: a long word" value={side} onChange={setSide} options={sides} /><SpanSwitch label="Example: time shown" value={size} onChange={setSize} options={sizes} /><Chips label="Show" value={size} onChange={setSize} options={sizes} /></div>)}
      {frame('Removing something', <div className="space-y-3"><Action quiet onClick={() => setAsking(true)}>Remove NVDA</Action><ConfirmSheet open={asking} title="Remove NVDA?" loss="Example: its watch level is removed for good." confirmLabel="Remove NVDA" onConfirm={() => setAsking(false)} onClose={() => setAsking(false)} /></div>)}
      {frame('A card that asks about itself, and next steps', <div className="grid gap-3"><ListCard title="Example card"><TickerRow symbol="NVDA" company="Example Semiconductors" value="$182.40" sub="+1.2% today" subTone="up" /></ListCard><section className="overflow-hidden rounded-panel border border-line bg-panel px-[16px] [&>ul]:-mx-[16px] [&>ul>li]:px-[16px]"><AskRow question="Example: why did NVDA move today?" onAsk={(question) => openLauncher('chat', { question, card: 'Example card' })} /></section><StepsCard label="Example day" figure="+$410" tone="up"><AskAboutAtFoot padded ask={{ question: 'Example: why did KSL move on Friday?', card: 'Example day', about: 'KSL' }} /></StepsCard><ul className="rounded-panel border border-line bg-panel [&>li]:px-[16px]"><NextStepRow kind="setup" fact="Example: Telegram is not connected" second="Your evening read has nowhere to go" action={{ label: 'Connect Telegram', href: '/visual-library' }} onNotNow={() => undefined} /><NextStepRow fact="Example: KSL reports in 6 days" second="Results on Wed 30 Dec · on your watchlist" action={{ label: 'Open KSL', href: '/visual-library' }} onNotNow={() => undefined} /><NextStepRow kind="failed" fact="Example: a message to you failed" second="Telegram, 8:01pm Wed 23 Dec" action={{ label: 'Open messages', href: '/visual-library' }} onNotNow={() => undefined} /></ul></div>)}
      {frame('Biggest moves, ending with its question', <SimpleBiggestMoves moves={EXAMPLE_MOVES} ask={{ question: 'What moved the market today?', card: 'Biggest moves', about: 'the market' }} />)}
      {frame('A sample page, an answer with its sources, an action card', <div className="grid gap-3"><PageHeader title="Example page" sub="Thursday 24 Dec" sample /><AnswerSources sources={[{ of: 'Contract', from: 'an award record, 15 Dec' }, { of: 'Insider', from: 'a filing, 14 Oct', href: 'https://www.sec.gov' }, { of: 'Price', from: 'Wed 23 Dec close' }]} /><ActionCard title="Example: set a price alert on NWR" line="Lyra tells you if it closes below US$78" action={{ label: 'Set alert', onClick: () => undefined }} onNotNow={() => undefined} quiet /></div>)}
      {frame('Headline rows', <div className="grid gap-2"><GroupLabel>Today</GroupLabel><ul><HeadlineRow title="Example: supplier lifts its outlook for next year after a quarter of record orders" meta="Example source · 2 hours ago" href="/welcome" /><HeadlineRow title="Example: earnings date set" meta="Example source · yesterday" /></ul></div>)}
      {frame('Headline row with a second action', <ul>{['Example: show the price before the market opens', 'Example: a dark mode'].map((title) => <HeadlineRow key={title} icon={PenLine} group="practice" title={title} meta="Example #12" href="https://github.com" external under={{ label: 'Remove from this list', ariaLabel: `Remove from this list: ${title}`, onClick: () => undefined }} />)}</ul>)}
      {frame('Figures side by side', <div className="grid gap-3"><StatTiles tiles={[{ label: 'Example free', figure: '$88,400' }, { label: 'Example held', figure: '$12,840' }, { label: 'Example open', figure: '2' }]} /><StatTiles tiles={[{ label: 'Example: at the target', figure: '+$400', second: '4.0% of cash', tone: 'up' }, { label: 'Example: at the stop', figure: '-$160', second: '1.6% of cash', tone: 'down' }]} /><StatTiles tiles={[{ label: 'Example long free', figure: '$1,288,400' }, { label: 'Example long held', figure: '$1,012,840' }, { label: 'Example long open', figure: '12' }]} /></div>)}
      <div className="md:col-span-2">{frame('How something works', <div className="grid gap-5">
        <FlowSteps label="Example: how feedback works" steps={[
          { icon: PenLine, title: 'Write it', says: 'Example: show the price before the market opens' },
          { icon: Eye, group: 'practice', title: 'See what will be public', picture: <IssueCard compact label="Example of what will be public" title="Example: show the price before the market opens" /> },
          { icon: GitHubMark, title: 'Post it, and get its number', picture: <span className="flex gap-2"><Tag>Example #12</Tag><Tag kind="good">Open</Tag></span> },
        ]} />
        <FlowSteps short label="Example: four short steps" steps={[{ icon: PenLine, title: 'Write it' }, { icon: Eye, group: 'practice', title: 'See it first' }, { icon: GitHubMark, title: 'Post it' }, { icon: Link2, title: 'Follow it' }]} />
      </div>)}</div>
      {frame('What will be posted', <div className="grid gap-3"><IssueCard label="Example post" title="Example: show the price before the market opens" words={LONG_WORDS} footer="Example: sent from the feedback box." labels={['enhancement', 'beta']} /><IssueCard label="Example with nothing written" /></div>)}
      {frame('Several lines of text', <TextArea label="Example: what should change?" value={idea} onChange={setIdea} hint="Example hint: up to 4,000 characters." input={{ maxLength: 4000 }} />)}
      {frame('Comparison', <CompareTable caption="Example comparison of three names" names={['NVDA', 'AMD', 'ADBE']} rows={[{ measure: 'Score', values: [{ text: '78' }, { text: '61' }, { text: '34' }] }, { measure: 'Today', values: [{ text: '+2.3%', tone: 'up' }, { text: '-1.1%', tone: 'down' }, { text: '0.0%' }] }]} />)}
      {frame('Source line', <div className="grid gap-2"><SourceLine source="Example prices, read 4:00pm" /><SourceLine source="Example model, read 4:00pm" linkLabel="Example: AI system card" href="/visual-library" /><SourceLine source="Example prices, 11 Dec close" linkLabel="Example: how it is counted" onOpen={() => undefined} /></div>)}
      {frame('Headline count, figure lines', <div className="grid gap-4"><HeadlineFigure value="4" unit="watching" tags={<><Tag kind="caution">Example: 1 near your level</Tag><Tag kind="good">1 strong</Tag></>} /><HeadlineFigure label="Total value" value="$10,078" lines={[{ figure: '+$58 (+0.6%)', tone: 'up', words: 'today' }, { figure: '+$892 (+9.7%)', tone: 'up', words: 'since you bought' }]} /></div>)}
      {frame('Holding row, watch row', <ul><TickerRow symbol="MSFT" company="Example Software" value="$4,399" sub="+0.6% today" subTone="up" /><TickerRow symbol="NVDA" company="Example Semiconductors" score={68} word facts={[{ text: '$439.91', strong: true }, { text: '+0.6% today', tone: 'up' }]} factsJoin="space" factsTag={<Tag kind="caution">Near your level</Tag>} /></ul>)}
      {frame('Yours against an index, market tiles, a row with its small line, a theme map', (
        <div className="grid gap-3">
          <AgainstIndexChart label="Example: yours up 4.2% over 30 days against an index up 2.1%" days={['24 Nov', '8 Dec', '23 Dec']} own={[0, 0.6, -0.4, 0.2, 1.4, 2.6, 2.2, 3.4, 4.2]} index={[0, 0.3, 0.5, 0.4, 0.9, 1.2, 1.6, 1.8, 2.1]} />
          <ChartKeys label="Example lines" keys={[{ name: 'Example index', value: '+2.1%', slot: 'index' }]} />
          <MarketTiles label="Example markets" tiles={[{ name: 'Example north', sub: 'Example index', move: '+0.4%', tone: 'up', values: [0, 0.2, -0.1, 0.3, 0.4] }, { name: 'Example south', sub: 'Example index', move: '-0.1%', tone: 'down' }]} />
          <ul><TickerRow symbol="EXA" company="Example Software" value="$84.10" sub="+3.2% today" subTone="up" spark={<Spark values={[0, 1, 0.5, 2, 3, 2.6, 4]} />} /></ul>
          <ThemeMap label="Example themes" blocks={[{ name: 'Example one', weight: 8, move: 3.1, text: '+3.1%' }, { name: 'Example two', weight: 5, move: 0.6, text: '+0.6%' }, { name: 'Example three', weight: 3, move: 1.2, text: '+1.2%' }, { name: 'Example four', weight: 4, move: -0.3, text: '-0.3%' }, { name: 'Example five', weight: 4, move: -2.4, text: '-2.4%' }]} />
          <ChartOutline />
          <TilesOutline count={2} />
        </div>
      ))}
      {frame('A card that waits on a read, at one height', (
        <div className="grid gap-3">
          {[
            { reading: 'Example: reading the prices' },
            { answer: EXAMPLE_ROWS },
            { answer: <p className="text-small text-ink-2">Example: nothing needs a look today.</p> },
            { answer: <Notice kind="trouble" headline="Example: prices did not load." lines={['Nothing is shown in their place.']} /> },
          ].map(({ reading, answer }, order) => (
            <KeptRoom key={order} shape={EXAMPLE_ROWS} reading={reading}>{answer}</KeptRoom>
          ))}
          {/* The answer is the shape itself, with links and margins, which a different layout would draw at another height. */}
          {['Example: reading the list', null].map((reading) => (
            <KeptRoom key={reading ?? 'read'} shape={EXAMPLE_LIST} reading={reading}>{EXAMPLE_LIST}</KeptRoom>
          ))}
        </div>
      ))}
      {frame('Theme maps on a phone, with uneven counts', (
        <div className="grid gap-3">
          {[[61, 45, 40, 35, 11], [77, 9, 7, 5, 3], [72, 55, 52, 45, 39, 16]].map((counts, order) => (
            <ThemeMap key={order} tall label={`Example map ${order + 1}`} blocks={counts.map((weight, place) => ({ name: ['One', 'Two', 'Three', 'Four', 'Five', 'Quantum'][place]!, weight, move: 1.2 - place, text: `${place > 1 ? '' : '+'}${(1.2 - place).toFixed(1)}%`, href: '/visual-library' }))} />
          ))}
        </div>
      ))}
      {frame('Heat map, being read, and not read', (
        <div data-heat-states className="grid gap-3">
          <div className="h-[220px]"><HeatTiles label="Example heat map" tiles={exampleHeat} /></div>
          <HeatKeys />
          <MarketMapPending />
          <MarketMapFailed lastScan="at 9:41 pm (example)" />
        </div>
      ))}
      {frame('Every stock as a dot: too few names, being read, and not read', (
        <div data-dots-states className="grid gap-3">
          {[fewDots, noDots].map((scan, index) => <ExampleScan key={index} scan={scan} />)}
          <ScanCardPending view="dots" />
        </div>
      ))}
      {frame('The top eight over five closes, and not read', (
        <div data-up-the-list-states className="grid gap-3">
          <UpTheListBody list={upTheList(EXAMPLE_CLOSES)} sample />
          <UpTheListBody list={null} />
        </div>
      ))}
      {frame('Marks on your line, a tile a holding, dates along a line, a dot a check', (
        <div className="grid gap-3">
          <AgainstIndexChart
            label="Example: yours up 18% since bought against an index up 16%, with a buy, a dividend and a sale marked"
            days={['Nov 2024', 'Jul 2025', 'Mar 2026']}
            own={[0, 3, 2, 6, 9, 8, 13, 15, 18]}
            index={[0, 2, 4, 5, 7, 9, 12, 14, 16]}
            pins={[{ at: 0, kind: 'buy', title: 'Example: bought', detail: '20 EXA at $141.20' }, { at: 3, kind: 'dividend', title: 'Example: dividend', detail: '$38.00' }, { at: 5, kind: 'results', title: 'Example: results day' }, { at: 7, kind: 'sell', title: 'Example: sold', detail: '10 EXB at $262.40' }]}
            openPin={openPin}
            onPin={setOpenPin}
          />
          <PinKeys label="Example marks" kinds={['buy', 'sell', 'dividend', 'results', 'insider']} />
          <HoldingTiles label="Example holdings" tiles={[{ symbol: 'EXA', company: 'Example Software', since: '+22.0%', sinceTone: 'up', price: '$158.20', day: '+0.8% today', dayTone: 'up', values: [0, 2, 1, 5, 9, 14, 22], days: { from: '2025-08-14', to: '2026-12-23' }, slot: 0 }, { symbol: 'EXB', company: 'Example Mining', since: '-4.1%', sinceTone: 'down', price: '$41.10', day: '-0.9% today', dayTone: 'down', values: [0, -1, 1, -2, -3, -2, -4], days: { from: '2026-12-16', to: '2026-12-23' }, slot: 1 }, { symbol: 'EXC', company: 'Example Shipping', since: '+3.2%', sinceTone: 'up', price: '$12.60', day: '+0.1% today', dayTone: 'up', values: [0, 1, 0, 2, 1, 3], days: { from: '2025-11-10', to: '2026-05-20' }, slot: 2 }]} />
          <DatesLine label="Example: three dividends between January and April" dots={[{ name: 'EXA', at: 0.27, slot: 0 }, { name: 'EXB', at: 0.46, slot: 1 }, { name: 'EXC', at: 0.71, slot: 2 }]} ticks={[{ text: 'Jan', at: 0 }, { text: 'Feb', at: 1 / 3 }, { text: 'Mar', at: 2 / 3 }, { text: 'Apr', at: 1 }]} />
          <ChartKeys label="Example dividends" keys={[{ name: 'EXA', value: '19 Feb', slot: 0 }, { name: 'EXB', value: '12 Mar', slot: 1 }, { name: 'EXC', value: '3 Apr', slot: 2 }]} />
          <p className="flex items-center gap-2 text-small text-ink-2"><CheckDots passed={5} total={6} quiet />Example: 5 of 6 checks pass</p>
          <p className="flex items-center gap-2 text-small text-ink-2"><NumberDot number={2} />Example: a numbered mark, as it leads its row</p>
        </div>
      ))}
      {frame('Plan a trade: the price line and the range bar', (
        <div className="grid gap-3">
          <PlanLine label="Example: stop US$170.00, buy US$182.40, target US$198.00, a loss of US$62.00 at the stop and a gain of US$78.00 at the target" stop={{ price: 170, text: 'US$170.00' }} buy={{ price: 182.4, text: 'US$182.40' }} target={{ price: 198, text: 'US$198.00' }} costs={{ price: 182.72, text: 'Costs covered: US$182.72' }} loss="-US$62.00" gain="+US$78.00" />
          <PlanLine label="Example: a buy at US$100.00 with no stop and no target" buy={{ price: 100, text: 'US$100.00' }} costs={{ price: 100.4, text: 'Costs covered: US$100.40' }} />
          <PlanLine label="Example: stop US$80.00, buy US$100.00, target US$101.00, with costs covered past the target, so a loss at both" stop={{ price: 80, text: 'US$80.00' }} buy={{ price: 100, text: 'US$100.00' }} target={{ price: 101, text: 'US$101.00' }} costs={{ price: 104, text: 'Costs covered: US$104.00' }} loss="-US$14,400.00" gain="-US$1,800.00" gainIsLoss />
          <RangeBar label="Example: EXA would go from 7.3% to 16.4% of the account, past a limit of 10%" fills={[{ name: 'Held', share: 0.365, tone: 'quiet' }, { name: 'This trade', share: 0.455, tone: 'accent' }]} mark={{ at: 0.5, name: 'Limit 10%' }} />
          <SpanDashes from="Today" to="24 Dec 2027" label="Example: a date 12 months ahead, 24 Dec 2027" />
        </div>
      ))}
      {frame('A range bar with a name over it, and one key for several bars', (
        <div className="grid gap-3">
          <RangeBar label="Example: 40 done, where the plan has 60" head={{ name: 'Example: since 1 Jan', figure: '40 of 60' }} fills={[{ name: 'What happened', share: 0.4, tone: 'own' }]} mark={{ at: 0.6 }} />
          <RangeKey fill={{ name: 'Example: what happened', tone: 'own' }} mark="Example: what was expected" />
        </div>
      ))}
      {frame('A trade between its stop and its target, and a day count', (
        <div className="grid gap-4">
          <TradeBar label="Example: bought at US$190.00, stop US$175.00, target US$205.00, and US$208.25 on 22 Dec, past the target" paid={190} stop={{ price: 175, text: 'US$175.00' }} target={{ price: 205, text: 'US$205.00' }} mark={{ price: 208.25, name: 'Price on 22 Dec' }} notes={['Target reached 8 Dec']} />
          <TradeBar label="Example: bought at US$500.00 with a stop at US$470.00, no target and no price now" paid={500} stop={{ price: 470, text: 'US$470.00' }} notes={['Not reached by 23 Dec']} />
          <ProgressTrack label="Example: day 2 of 60, with results at day 5 and day 20" share={2 / 60} ticks={[5 / 60, 20 / 60]} />
          <ProgressTrack label="Example: day 36 of 60 in a Practice card" share={36 / 60} ticks={[5 / 60, 20 / 60]} tone="accent" />
          <TrackKey>Days 5, 20</TrackKey>
        </div>
      ))}
      {frame('Opening row with a tile, add-row box', <div className="grid gap-3"><ul><OpeningRow name="Dividends" icon={Briefcase} group="discover" chevron="right">Example dividends line</OpeningRow><OpeningRow name="Example: a value" icon={Briefcase} group="discover" value="$0.80 a year">Example dividends line</OpeningRow></ul><TextField label="Ticker" hideLabel compact placeholder="Ticker" value={tickerTyped} onChange={setTickerTyped} /></div>)}
      {frame('The two ends of a scale', <EndsLine left="Below 30 oversold" right="Above 70 overbought" />)}
      {frame('One amount of money put two ways', <div className="grid gap-3">
        <PairFigures own={{ name: 'Example companies', value: '+20.2%', money: '+A$1,092' }} other={{ name: 'Example fund', value: '+23.9%', money: '+A$1,290' }} drawn="line" />
        <MoneyPairChart own={[0, 300, -200, 700, 1092]} other={[0, 250, 100, 800, 1290]} days={['10 Feb 2025', '22 Dec 2026']} currency="AUD" marks={[{ at: 0, kind: 'buy' }, { at: 3, kind: 'sell' }]} label="Example: made-up companies up A$1,092 and a made-up fund up A$1,290" />
        <PairBars own={1092} other={1290} label="Example: A$1,092 beside A$1,290" />
        <ul><PairRows own="Example company" other="Example fund" rows={[{ symbol: 'EXA', own: 975, other: 416, ownText: '+A$975', otherText: '+A$416' }, { symbol: 'EXB', note: 'Sold', own: -230, other: 310, ownText: '-A$230', otherText: '+A$310' }]} /></ul>
        <PairKeys label="Example bars" own="Example company" other="Example fund" />
      </div>)}
      {frame('Upright columns, standing, hanging and in two parts', <div className="grid gap-4">
        <ColumnsChart label="Example: what a yearly fee takes by year, from 800 in year 1 to 15,400 in year 8" foot="ends" format={(value) => (value === 0 ? '0' : `${value / 1000}k`)} columns={[800, 1900, 3200, 4900, 6800, 9200, 12000, 15400].map((value, at) => ({ name: `Year ${at + 1}`, value, tone: 'negative' as const }))} />
        <ColumnsChart label="Example: what is left when one share halves" marks={[100, 50, 0]} format={(value) => (value === 100 ? 'All' : value === 50 ? 'Half' : 'None')} columns={([['In 1', 50], ['Yours', 81], ['In 10', 95], ['In 25', 98]] as const).map(([name, left]) => ({ name, value: left, over: { value: 100 - left, tone: 'negative' as const }, text: `-${100 - left}%` }))} />
        <ColumnKeys label="Example colours, what is left" keys={[{ tone: 'plain', says: 'Still there' }, { tone: 'negative', says: 'Gone when one halves' }]} />
        <ColumnsChart label="Example: twenty made-up years, three of them down, the worst by 37%" foot="ends" format={(value) => `${value}%`} columns={[16, 5, -37, 26, 15, 2, 16, 32, 14, 1, 12, 22, -4, 31, 18, 28, -18, 26, 25, 18].map((value, at) => ({ name: `Year ${at + 1}`, value, tone: value < 0 ? 'negative' as const : 'positive' as const, tip: value === -37 ? 'Year 3, -37%' : undefined }))} />
        <ColumnsChart label="Example: how made-up years were spread, most between 0% and 30%" unit="Example years" foot={[{ says: '-50%', edge: 0 }, { says: '0%', edge: 5 }, { says: '+60%', edge: 11 }]} columns={[1, 2, 3, 6, 14, 15, 21, 18, 13, 4, 1].map((value, at) => ({ name: `Band ${at + 1}`, value, tone: at < 5 ? 'negative' as const : 'positive' as const, tip: at === 6 ? 'Average 10.0%' : undefined }))} />
        <ColumnKeys label="Example colours, years" keys={[{ tone: 'negative', figure: '26', says: 'years fell' }, { tone: 'positive', figure: '72', says: 'years rose' }]} />
        <ColumnsChart label="Example: four names against a limit of 20%, two past it" level={{ value: 20, name: 'Your limit' }} format={(value) => `${value}%`} columns={[{ name: 'EXA', value: 38, text: '38%' }, { name: 'EXB', value: 27, text: '27%' }, { name: 'EXC', value: 20 }, { name: 'EXD', value: 15 }]} />
        <ColumnKeys label="Example colours, limit" keys={[{ tone: 'past', says: 'Past your limit' }, { tone: 'plain', says: 'Inside it' }]} />
      </div>)}
      {frame('Lines against an index, their legend, a split bar and up and down bars', (() => {
        const slot = seriesSlots(['EXA', 'EXB', 'EXC']);
        return (
          <div className="grid gap-3">
            <LinesChart
              label="Example: three names over six months against an index, with EXA up 38%, EXB up 3%, EXC down 9% since it was bought in September, and the index up 11%"
              days={['Jul', 'Sep', 'Nov', 'Dec']}
              index={[0, 2, 3, 5, 6, 8, 9, 11]}
              lines={[
                { name: 'EXA', slot: slot.get('EXA')!, points: [0, 6, 4, 14, 22, 30, 34, 38] },
                { name: 'EXB', slot: slot.get('EXB')!, points: [0, -2, 1, -1, 2, 1, 4, 3] },
                { name: 'EXC', slot: slot.get('EXC')!, points: [null, null, 0, -4, -7, -5, -10, -9] },
              ]}
              pins={[{ name: 'EXC', at: 2, kind: 'buy' }]}
            />
            <ChartKeys label="Example names in the chart" keys={[{ name: 'EXA', value: '+38%', slot: slot.get('EXA')! }, { name: 'EXB', value: '+3%', slot: slot.get('EXB')! }, { name: 'EXC', value: '-9%', slot: slot.get('EXC')! }, { name: 'Example index', value: '+11%', slot: 'index' }, { name: 'Your line', value: '+18%', slot: 'own' }]} />
            <PinKeys label="Example marks on the lines" kinds={['buy']} />
            <SplitBar label="Example: EXA 50%, EXB 30%, EXC 20%" parts={[{ name: 'EXA', share: 50, tone: slot.get('EXA')! }, { name: 'EXB', share: 30, tone: slot.get('EXB')! }, { name: 'EXC', share: 20, tone: slot.get('EXC')! }]} />
            <SplitBar label="Example: passes 4 of 5 checks" parts={[...[1, 2, 3, 4].map((check) => ({ name: `Check ${check}`, share: 1, tone: 'positive' as const })), { name: 'Check 5', share: 1, tone: 'off' as const }]} />
            <SplitBar size="tall" label="Example, tall: EXA 70%, EXB 30%" parts={[{ name: 'EXA', share: 70, tone: slot.get('EXA')! }, { name: 'EXB', share: 30, tone: slot.get('EXB')! }]} />
            <div className="h-[160px]"><SplitBar size="upright" label="Example, upright: EXA 70%, EXB 30%" parts={[{ name: 'EXA', share: 70, tone: slot.get('EXA')! }, { name: 'EXB', share: 30, tone: slot.get('EXB')! }]} /></div>
            <MoveBars label="Example: what moved today" rows={[{ name: 'EXA', value: 1410.5, text: '+US$1,410.50', slot: slot.get('EXA')! }, { name: 'EXB', value: 705.25, text: '+US$705', slot: slot.get('EXB')! }, { name: 'EXC', value: -115, text: '-US$115', slot: slot.get('EXC')! }]} />
            <StepBars label="Example: what moved your day" rows={[{ name: 'EXA', value: 410, text: '+$410' }, { name: 'EXB', value: 265, text: '+$265' }, { name: 'EXC', value: -915, text: '-$915' }, { name: 'Your day', value: -240, text: '-$240', total: true }]} />
          </div>
        );
      })())}
      {frame('Rows that open, alert bells, short level bar', <div className="grid gap-3"><AlertsLine line="Example: alerts on for 1 of 2" action={{ label: 'Alert me on all', onClick: () => undefined }} /><ul><TickerRow symbol="MSFT" company="Example Software" href="/visual-library" score={68} word="inside" facts={[{ text: '$439.91', strong: true }, { text: '+0.6% today', tone: 'up' }]} factsJoin="space" below={<LevelBar short current={439.91} level={430} currency="USD" asOf={now} />} bell={<AlertBell on label="Alerts on for MSFT" onClick={() => undefined} />} opened={<><KeyValueLine label="RSI" value="48" /><p>Example reason line.</p><RowActions><TextAction label="Edit level" onClick={() => undefined} /><TextAction label="Remove" danger onClick={() => undefined} /></RowActions></>} /><TickerRow symbol="NVDA" company="Example Semiconductors" href="/visual-library" value="$2,551" sub="+1.6% today" subTone="up" below={<p className="mt-[8px] text-sub text-ink-3">Example: 25% of book</p>} bell={<AlertBell on={false} label="Alerts off for NVDA" onClick={() => undefined} />} opened={<><KeyValueLine label="You hold" value={`${exampleHeld} at $120.20`} /><RowActions><TextAction label="Edit" onClick={() => setExampleHeld((held) => (held === 20 ? 21 : 20))} /></RowActions></>} /><TickerRow symbol="CBA.AX" company="Example Commonwealth Corporation" value="A$4,833" sub="+0.4% on Thursday" subTone="up" facts={[{ text: '43% of AUD', tone: 'muted' }, { text: '+7.3% since bought', tone: 'muted' }]} bell={<AlertBell on={exampleBell} label={`Alerts ${exampleBell ? 'on' : 'off'} for CBA.AX`} onClick={() => setExampleBell((ringing) => !ringing)} />} onOpen={() => pressRow('CBA.AX')} picked={exampleRow === 'CBA.AX'} /></ul><AlertsLine line="Example: alerts need an account." /></div>)}
      {frame('Send to rows', <ul><SwitchRow name="This phone" icon={Smartphone} checked={on} onChange={setOn} /><SwitchRow name="Telegram" mark={<ChannelLogo channel="telegram" />} action={{ label: 'Connect', onClick: () => undefined }} /></ul>)}
      {frame('A file to hand over, names to tick, and what was done', <div className="grid gap-3"><FileDrop title="Choose a file or drop it here" hint="Example: CSV, one or several" accept=".csv" multiple onFiles={() => undefined} /><ul><TickRow name="Example name" second="Example: 20 shares at $120.20" checked={on} onChange={setOn} /><TickRow name="Example: not ticked" checked={false} onChange={() => undefined} /></ul><DoneLine undo={{ onClick: () => undefined }}>Example: alert set</DoneLine><DoneLine quiet>Example: removed</DoneLine></div>)}
      {frame('Who card', <div className="grid gap-3"><WhoCard avatar="🦎" name="Example name" status="Signed in" /><WhoCard avatar="🦎" action={{ label: 'Change icon', onClick: () => undefined }} /></div>)}
      {frame('Ask answer, next steps, card head, price line', <div className="grid gap-3"><AnswerCard sample rows={<><TickerRow symbol="NVDA" company="Example Semiconductors" score={88} /><TickerRow symbol="CRWD" company="Example Cyber security" score={81} /></>} chart={<><GroupLabel>Example score, 30 days</GroupLabel><LineChart values={[62, 64, 63, 70, 68, 75, 74, 80, 79, 85, 88]} label="Example score over 30 days, from 62 to 88" /></>}><p>Example: two names score highest in this scan.</p></AnswerCard><NextSteps steps={[{ kind: 'ask', label: 'Example question', onClick: () => undefined }, { kind: 'do', label: 'Example: add to watchlist', icon: Star, onClick: () => undefined }, { kind: 'go', label: 'Open Portfolio', icon: Briefcase, href: '/visual-library' }]} /><div className="terminal-panel rounded-card p-[14px]"><TickerHead symbol="ADBE" company="Example Software" score={78} /></div><LineChart height={120} tone="range" values={[110, 104, 101, 108, 115, 121]} level={106} label="Example price, up over the period, with a dashed line at the level" /></div>)}
      {frame('Choice lists: tag, check, pick; static chips', <div className="grid gap-3"><ChoiceList label="Example voice" choices={[{ value: 'analyst', label: 'Analyst', second: 'Example: precise and neutral' }, { value: 'coach', label: 'Coach', second: 'Example: warm and direct' }]} value={voice} onChange={setVoice} /><ChoiceList mark="check" label="Example sort" choices={[{ value: 'score', label: 'Score, highest first' }, { value: 'ticker', label: 'Ticker, A to Z' }]} value={sortBy} onChange={setSortBy} /><div className="terminal-panel overflow-hidden rounded-card"><ChoiceList mark="pick" label="Example question" choices={[{ value: 'new', label: 'New to this', second: 'Example second line', icon: GraduationCap }, { value: 'some', label: 'Beginner', icon: BookOpen }]} value={level} onChange={setLevel} /></div><StaticChips label="Example move sizes" items={['5%', '10%', '20%']} /></div>)}
      {frame('Lesson cards, answers, win; setup step header', <div className="grid gap-3"><StepHeader step={1} of={8} onBack={() => undefined} onSkip={() => undefined} /><LessonDots count={4} current={3} /><LessonCard label="Example label" line="Example big line." lines={['Example first line.', 'Example second line.']} /><LessonCard label="Example track · 2 of 5 done" line="Example track line." progress={0.4} /><LessonAnswers label="Example question?" answers={[{ value: 'a', label: 'Example right answer', why: 'Example why it helps.' }, { value: 'b', label: 'Example wrong answer', why: 'Example why it does not.' }]} right="a" picked={answer} onPick={setAnswer} /><WinCard line="Example line." track={{ label: 'Example track', done: 3, of: 5 }} /></div>)}
      {frame('A chart that names its own parts', <MarkedChart lines={[{ look: 'own', end: true, points: [60, 55, 46, 38, 33, 32, 35, 41] }]} top={66} bottom={26} grid={[60, 45, 30]} shade={{ from: 5, to: 7, tone: 'positive' }} marks={[{ at: 5, kind: 'buy' }]} labels={[{ says: 'Example mark', look: 'tip', side: 'over', at: 5, value: 32 }, { says: 'Example end', look: 'plain', at: 7, value: 41 }]} days={['Week 1', 'Week 8']} label="Example: a made-up price falls, then turns" />)}
      {frame('Learn home: the journey, tracks and a track\'s lessons', <div className="grid gap-3">
        <LessonJourney track="Example track" lessons={[
          { name: 'Example lesson', done: true }, { name: 'Example lesson', done: true }, { name: 'Example lesson', done: false },
          { name: 'Example lesson', done: false }, { name: 'Example lesson', done: false },
        ]} />
        <LessonJourney track="Example six-lesson track" lessons={[
          { name: 'Example lesson', done: true }, { name: 'Example lesson', done: true }, { name: 'Example longer lesson', done: false },
          { name: 'Example lesson', done: false }, { name: 'Example lesson', done: false }, { name: 'Example lesson', done: false },
        ]} />
        <ListCard title="Tracks"><ul>
          <PlainRow name="Example track" second="2 of 5 lessons" icon={GraduationCap} group="learn" progress={0.4} chevron />
          <PlainRow name="Example track" second="6 of 6 lessons" icon={Compass} group="learn" progress={1} tag={{ label: 'Done', kind: 'good' }} />
        </ul></ListCard>
        <ListCard><ul>
          <PlainRow name="Example: ask Lyra about this" icon={Sparkles} chevron onClick={() => openLauncher('chat')} />
        </ul></ListCard>
        <ListCard><ul>
          <PlainRow name="Example lesson" second="Example line" number={2} tag={{ label: 'Done', kind: 'good' }} />
          <PlainRow name="Example lesson" second="Example line" number={3} tag={{ label: 'Next' }} />
          <PlainRow name="Example lesson" second="Example line" number={4} chevron />
        </ul></ListCard>
      </div>)}
      {frame('Pages outside the app: the bar and Back', <div className="grid gap-3"><BrandBar /><PageHeader title="Example page" sub="Example line" backFallback="/welcome" /></div>)}
      {frame('A card of link chips', <ChipLinks title="Example topics" items={[{ label: 'Example topic', href: '/education?track=beginner' }, { label: 'Example longer topic', href: '/education' }, { label: 'Example third', href: '/welcome' }]} />)}
      {frame('A quiet toggle, link chips and the tall row', <div className="grid gap-3"><div className="flex flex-wrap gap-2"><Action quiet pressed={kept} onClick={() => setKept((k) => !k)}>Example: keep for research</Action><Action quiet>Example quiet</Action></div><LinkChips label="Example names" items={[{ label: 'AMD', href: '/tickers/AMD' }, { label: 'CRM', href: '/tickers/CRM' }, { label: 'ADBE', href: '/tickers/ADBE' }]} /><ListCard label="Example rows"><PlainRow tall name="Example row" second="Example second line" tag={{ label: 'Not met', kind: 'muted' }} /><PlainRow name="Example dense row" second="Example second line" /></ListCard></div>)}
      {frame('An opened name: rows that open, the score head, factor meters, one-row chips', <div className="grid gap-3"><Chips oneRow label="Example themes" value={discoverTheme} onChange={setDiscoverTheme} options={['All', 'Space', 'Power grid', 'Nuclear', 'Defence', 'Quantum', 'Fusion', 'Robotics'].map((t) => ({ value: t.toLowerCase(), label: t }))} /><ListCard label="Example names"><TickerRow symbol="NVDA" company={`Example · opened ${opens} times`} score={88} onOpen={() => setOpens((n) => n + 1)} /></ListCard><FactorCard label="Example: why it scored" head={{ value: 88, line: 'Example: strong · up 6 since yesterday' }} factors={[{ name: 'Example: selling has eased', reading: 'RSI 44', share: 0.78 }, { name: 'Example: crowding', reading: 'Low', share: 0.25 }, { name: 'Example: price momentum', reading: 'Not measured', share: null }, { name: 'Example: bottleneck', reading: 'Avionics and radiation-hardened electronics', share: 0.6 }]} /><FactorCard title="Example: how it scores" factors={[{ name: 'Example: capital going in', reading: '85', share: 0.85 }]} /></div>)}
      {frame('What a trade makes or loses at each end price, and a price inside a band', (() => {
        const dollars = (value: number) => `$${value}`;
        const signed = (value: number) => (value === 0 ? '$0' : `${value > 0 ? '+' : '-'}$${Math.abs(value)}`);
        const us = (text: string) => text.replace('$', 'US$');
        const usual = [50, 50, 50.1, 50.1, 50.2, 50.2, 50.2, 50.3, 50.3, 50.3, 50.6, 50.7, 50.8, 50.8, 50.9, 51.1, 51.1, 51, 51.1, 51.3, 51.2, 50.9, 50.4, 50.1];
        const spread = [0.8, 0.8, 0.7, 0.7, 0.6, 0.6, 0.6, 0.6, 0.6, 0.6, 1.1, 1.1, 1.1, 1.1, 1.1, 1.3, 1.4, 1.7, 1.7, 2, 2.1, 2.6, 3.5, 3.7];
        return (
          <div className="grid gap-4">
            <PayoffChart label="Example: a $50 call bought for $3 loses $3 up to $50, breaks even at $53 and gains above it" points={[{ price: 40, result: -3 }, { price: 50, result: -3 }, { price: 64, result: 11 }]} format={dollars} result={signed} marks={[8, 0, -3]} gain="Gain grows" lose="Most it can lose: $3" across="Share price on the end date" />
            <PayoffChart label="Example: a $50 put bought for $3 gains under $47 and loses $3 above $50" points={[{ price: 20, result: 27 }, { price: 50, result: -3, says: 'Strike US$50' }, { price: 80, result: -3 }]} format={(price) => us(dollars(price))} result={(value) => us(signed(value))} marks={[20, 10, 0]} gain="Gain grows as it falls" lose="Most you can lose: the US$3 paid" across="Share price on the end date" />
            <PayoffChart label="Example: a share sold short at $50 gains at most $50, and the loss keeps growing as the price rises" points={[{ price: 0, result: 50 }, { price: 140, result: -90 }]} format={dollars} result={signed} gain="Most it can gain: $50" lose="No limit to the loss" even={(price) => `Sold short at ${price}`} across="Share price later" />
            <PayoffChart label="Example: a $50 call sold for $3 on a share you own gains at most $3, and a fall is still yours" points={[{ price: 30, result: -17 }, { price: 50, result: 3, says: 'Strike US$50' }, { price: 60, result: 3 }]} format={(price) => us(dollars(price))} result={(value) => us(signed(value))} gain="Gain stops at US$3" lose="A fall is still yours" across="Share price on the end date" />
            <BandChart
              label="Example: a made-up price in a band that is narrow at first and wide at the end, with one day outside it"
              points={[50, 50.3, 49.9, 50.2, 50.4, 50.1, 50.5, 50.3, 50.6, 50.4, 52.1, 50.9, 51.2, 50.6, 51.5, 52.2, 51.1, 49.6, 51.8, 53.2, 50.4, 48.3, 47.2, 47.9]}
              band={usual.map((middle, at) => ({ low: middle - spread[at]!, high: middle + spread[at]! }))}
              middle={usual}
              format={dollars}
              days={['6 Oct', '23 Dec']}
              notes={[{ says: 'Narrow: quiet weeks', at: 4, side: 'under' }, { says: 'Outside the band', at: 10, side: 'over', dot: true }, { says: 'Wide: jumpy weeks', at: 22, side: 'over' }]}
            />
            <ChartKeys label="Example lines, a band" keys={[{ name: 'Price', slot: 'own' }, { name: '20-day average and band', slot: 0 }]} />
          </div>
        );
      })())}
      {frame('Learn progress: this week', <WeekDots days={[
        { day: 'Monday', learned: true }, { day: 'Tuesday', learned: false }, { day: 'Wednesday', learned: true },
        { day: 'Thursday', learned: true, today: true }, { day: 'Friday', learned: false }, { day: 'Saturday', learned: false }, { day: 'Sunday', learned: false },
      ]} />)}
      {frame('Card titles, news with chevrons, score meter', <div className="grid gap-3"><ListCard title="Example card title"><PlainRow name="Example row" value="41" /><PlainRow name="Example second row" value="+6.2%" /></ListCard><ListCard title="Example section" titleLook="label"><PlainRow name="Example setting" value="On" /></ListCard><ListCard title="Example news"><HeadlineRow title="Example: a headline long enough to run onto a second line in a phone frame" meta="Example source · 2 hours ago" href="/welcome" /><HeadlineRow title="Example: a short headline" meta="Example source · yesterday" href="/welcome" /></ListCard><div className="terminal-panel rounded-card p-[16px]"><ScoreMeter score={61} /><p className="text-xs text-ink-3">Example: strong setups start at 75</p></div></div>)}
      {frame('A chart sheet: the trail, a picked row, tight columns, a price with levels, a chart in true pixels', <div className="grid gap-3">
        <Trail steps={EXAMPLE_TRAIL.slice(0, trailLength).map((name, at) => ({ name, onOpen: () => setTrailLength(at + 1) }))} onClose={() => setTrailLength((length) => (length === 1 ? EXAMPLE_TRAIL.length : 1))} />
        <ListCard label="Example list with a picked row">
          <TickerRow symbol="EXA" company="Example Power" value="$24.10" sub="+1.8% today" subTone="up" onOpen={() => pressRow('EXA')} picked={exampleRow === 'EXA'} />
          <TickerRow symbol="EXB" company="Example Water" value="$31.40" sub="-0.4% today" subTone="down" onOpen={() => pressRow('EXB')} picked={exampleRow === 'EXB'} />
          <PlainRow name="Example theme" second={themeOpens ? `Example reason · opened ${themeOpens} times` : 'Example reason'} value="+3.0%" tone="up" onClick={() => setThemeOpens((n) => n + 1)} />
        </ListCard>
        <div className="terminal-panel rounded-panel p-4">
          <CompareTable tight tinted caption="Example: four spans side by side" names={['1D', '1W', '1M', '3M']} rows={[
            { measure: 'Example one', values: [{ text: '+3.0%', tone: 'up' }, { text: '+6.1%', tone: 'up' }, { text: '+24%', tone: 'up' }, { text: '+41%', tone: 'up' }] },
            { measure: 'Semiconductors', values: [{ text: '+12.4%', tone: 'up' }, { text: '-10.1%', tone: 'down' }, { text: '+24.0%', tone: 'up' }, { text: '+41.2%', tone: 'up' }] },
            { measure: 'Example two', values: [{ text: '-0.8%', tone: 'down' }, { text: '-2.1%', tone: 'down' }, { text: '-3.0%', tone: 'down' }, { text: '+19%', tone: 'up' }] },
          ]} />
        </div>
        <div className="terminal-panel rounded-panel p-4">
          <PriceChart points={[21, 22.4, 21.8, 23, 22.6, 24.1]} marks={[26, 24, 22, 20]} markWords={(mark) => `$${mark}`} levels={[25, 21]} days={['24 Nov', '23 Dec']} label="Example price from $21.00 to $24.10, with your levels at $25 and $21" />
        </div>
        <div className="terminal-panel rounded-panel p-4">
          <PixelChart height={64} label="Example: three names rose and two fell">
            {(width) => (
              <>
                <line x1={0} x2={width} y1={36} y2={36} className="stroke-line-strong" />
                {[-4, -2, 1, 2, 5].map((move) => <circle key={move} cx={((move + 6) / 12) * width} cy={30} r={3} className={move > 0 ? 'fill-positive' : 'fill-negative'} />)}
                <text x={0} y={54}>-6%</text>
                <text x={width / 2} y={54} textAnchor="middle">0</text>
                <text x={width} y={54} textAnchor="end">+6%</text>
              </>
            )}
          </PixelChart>
        </div>
      </div>)}
      {frame('What could go wrong, alerts shaded on a price, an RSI reading, a run that stopped, news against usual', <div className="grid gap-3">
        <RiskCard risks={[{ fact: 'Example: EXA reports in 5 days', from: 'You hold it · Results calendar', href: '/visual-library' }, { fact: 'Example: EXB is 26% of your money', from: 'Your own limit is 20%.' }]} />
        <div className="terminal-panel rounded-panel p-4">
          <PriceChart points={[172, 176, 174, 181, 186, 190, 189]} marks={[210, 200, 190, 180, 170, 160]} markWords={(mark) => `$${mark}`} levels={[{ price: 189, name: '+5%' }, { price: 180, name: 'Added' }, { price: 171, name: '-5%' }]} alerts={[{ side: 'above', price: 189 }, { side: 'below', price: 171 }]} days={['24 Nov', '23 Dec']} label="Example price from $172 to $189, with alerts from $189 up and from $171 down" />
        </div>
        <div className="terminal-panel rounded-panel p-4"><RsiReading reading={38} name="Example RSI reading" /></div>
        <div className="terminal-panel grid gap-3 rounded-panel p-4">
          <StepStrip done={2} of={6} label="Example run, going" />
          <StepStrip done={2} of={6} stopped label="Example run, stopped" />
          <NewsTag count={9} usual={3} from="Example, Thu 24 Dec" />
        </div>
      </div>)}
      {frame('Empty state as drawn, own source words', <div className="grid gap-3"><EmptyState line="Example: no holdings yet." second="Add one to see what it is worth." action={<Action wide>Add holding</Action>} link={{ label: 'Import from a broker', href: '/visual-library' }} /><SourceLine words="Example prices at the last close, Fri 11 Dec." /></div>)}
      <div className="md:col-span-2">{frame('Moving tapes: one speed, still when they fit', <div className="grid gap-3">
        <HomeTape name="Two" entries={[{ kind: 'figure', figure: { key: 'a', name: 'Example rate', value: '4.35%', href: '/visual-library' } }, { kind: 'figure', figure: { key: 'b', name: 'Example pair', value: '0.668', move: 0.2, href: '/visual-library' } }]} />
        <IntelligenceTicker feed={demoIntelligenceFeed} source="sample" pageMode="demo" />
      </div>)}</div>
      {frame('State mark', <p className="text-sm text-ink-2">The mark sits in the top right of every component and describes its current state.</p>)}
    </div>
  </main>;
}
