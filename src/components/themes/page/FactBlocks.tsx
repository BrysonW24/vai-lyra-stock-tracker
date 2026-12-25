/**
 * One theme part, block by block, from its facts file. Every theme uses these same blocks, so a new theme is a
 * new facts file and no new screen. A block draws only what the file holds: nothing here reads a price.
 */
import { Fragment, type ReactNode } from 'react';
import Link from 'next/link';
import { ArrowUpRight, Check, ChevronRight, FileText, Link2, TrendingDown, TrendingUp, X } from 'lucide-react';
import { loadsAhead } from '@/components/kitLink';
import { HeadlineFigure, ICON, IconTile, Notice, Tag, type TileGroup } from '@/components/ScreenKit';
import { LogoTile } from '@/components/LogoTile';
import { linesOf, type Block, type FactFund, type FactIcon, type FactPerson, type FactRow, type Said, type Slot } from '@/lib/theme-facts';
import { FACT_ICONS } from './fact-icons';
import { BG, perHundred } from './chart-look';
import { FactChart, KeyDot, SpreadLine, spreadMarks } from './FactCharts';
import { MiniSquares } from './MoneyCharts';
import { MeansDots, PICTURES } from './pictures';
import { PartTabs } from './PartTabs';

export interface FactContext {
  slug: string;
  /** Where the longer list of this part is, and what its row says. Left out on the longer list itself. */
  all?: { href: string; label: string };
  /** The theme's companies as the app lists them. */
  companies: readonly { symbol: string; name: string; what?: string }[];
  /** The share codes with a stock page to open. Any other name is not a link. */
  opens: ReadonlySet<string>;
}

const CARD = 'terminal-panel rounded-panel min-w-0';
const TITLE = 'px-[16px] pb-[4px] pt-[12px] text-body font-[650] text-ink';
const ROW = 'flex min-h-[52px] items-center gap-[12px] px-[16px] py-[8px]';

/** A row that opens when there is somewhere to go, and is plain words when there is not. */
function MaybeLink({ href, external = false, children }: { href?: string; external?: boolean; children: ReactNode }) {
  if (!href) return <div className={ROW}>{children}</div>;
  if (external) {
    return (
      <a href={href} target="_blank" rel="noopener noreferrer" className={`${ROW} transition hover:bg-well`}>
        {children}
        <ArrowUpRight aria-hidden size={ICON.small} strokeWidth={ICON.stroke} className="shrink-0 text-ink-3" />
      </a>
    );
  }
  return (
    <Link href={href} prefetch={loadsAhead(href)} className={`${ROW} transition hover:bg-well`}>
      {children}
      <ChevronRight aria-hidden size={ICON.small} strokeWidth={ICON.stroke} className="shrink-0 text-ink-3" />
    </Link>
  );
}

/** Each sentence on its own line, with a space between so copied and read-aloud words stay apart. */
export function Lines({ said }: { said: Said }) {
  return linesOf(said).map((line, at) => <Fragment key={line}>{at > 0 ? ' ' : ''}<span className="block text-pretty">{line}</span></Fragment>);
}

/** `whole`: never narrower than its longest word, so what stands beside it gives way before a word breaks in two. */
function Words({ title, second, children, whole = false }: { title: string; second?: Said; children?: ReactNode; whole?: boolean }) {
  return (
    <span className={`flex-1 ${whole ? 'min-w-min' : 'min-w-0'}`}>
      <span className="block break-words text-body font-semibold leading-[1.3] text-ink">{title}</span>
      {second ? <span className="block text-small text-ink-3"><Lines said={second} /></span> : null}
      {children}
    </span>
  );
}

function AllLink({ all }: { all: FactContext['all'] }) {
  if (!all) return null;
  return (
    <Link href={all.href} className="flex min-h-[48px] items-center justify-between gap-[12px] border-t border-line px-[16px] text-sub font-semibold text-blue-info hover:bg-well">
      {all.label}
      <ChevronRight aria-hidden size={ICON.small} strokeWidth={ICON.stroke} className="shrink-0" />
    </Link>
  );
}

/** "Arora, Nikesh" is never written: the two letters are the first of the first name and the first of the last. */
export function initials(name: string): string {
  const parts = name.trim().split(/\s+/);
  return `${parts[0]?.[0] ?? ''}${parts.length > 1 ? parts[parts.length - 1]![0] : ''}`.toUpperCase();
}

const FACES = ['bg-blue-tint', 'bg-teal-tint', 'bg-accent-tint', 'bg-pending-tint'] as const;
export function Face({ name, at, small = false }: { name: string; at: number; small?: boolean }) {
  return <span aria-hidden className={`grid shrink-0 place-items-center rounded-full font-semibold text-ink ${small ? 'h-[34px] w-[34px] text-small ring-2 ring-panel' : 'h-[48px] w-[48px] text-body'} ${FACES[at % FACES.length]}`}>{initials(name)}</span>;
}

/** The row's own colour, the same as its block in the picture above. */
function ColourTile({ icon, slot }: { icon: FactIcon; slot: Slot }) {
  const Icon = FACT_ICONS[icon];
  return <span aria-hidden className={`grid h-[36px] w-[36px] shrink-0 place-items-center rounded-cell text-panel ${BG[slot]}`}><Icon size={ICON.body} strokeWidth={ICON.stroke} /></span>;
}

/** The arrow is a different picture each way, so the colour is never the only sign, and it is read out. */
function WayTile({ way }: { way: 'up' | 'down' }) {
  const Icon = way === 'up' ? TrendingUp : TrendingDown;
  return (
    <span className={`grid h-[36px] w-[36px] shrink-0 place-items-center rounded-cell ${way === 'up' ? 'bg-positive-tint text-positive' : 'bg-negative-tint text-negative'}`}>
      <Icon aria-hidden size={ICON.body} strokeWidth={ICON.stroke} />
      <span className="sr-only">{way === 'up' ? 'Up:' : 'Down:'}</span>
    </span>
  );
}

function FactRowLine({ row, group }: { row: FactRow<string>; group: TileGroup }) {
  return (
    <li className="border-b border-line last:border-b-0">
      <MaybeLink href={row.url} external>
        {row.way ? <WayTile way={row.way} /> : row.icon ? row.slot ? <ColourTile icon={row.icon} slot={row.slot} /> : <IconTile icon={FACT_ICONS[row.icon]} group={group} row /> : null}
        {row.when ? (
          <span className={`grid h-[44px] w-[44px] shrink-0 content-center rounded-cell text-center text-small leading-[1.1] text-ink ${row.when.sure ? 'bg-blue-tint' : 'border-2 border-dashed border-line-strong'}`}>
            <b className="text-sub">{row.when.top}</b>
            <span>{row.when.bottom}</span>
          </span>
        ) : null}
        <Words title={row.title} second={row.second} whole />
        {row.value || row.valueNote || row.tag ? (
          <span className={row.squares ? 'flex flex-col items-end gap-[4px] text-right min-[375px]:flex-row min-[375px]:items-center min-[375px]:gap-[12px]' : 'text-right'}>
            {row.squares && row.slot ? <span className="order-last min-[375px]:order-first"><MiniSquares count={row.squares} slot={row.slot} /></span> : null}
            {row.value ? <b className="block text-body tabular-nums text-ink">{row.value}</b> : null}
            {row.valueNote ? <span className="block text-small text-ink-3">{row.valueNote}</span> : null}
            {row.tag ? <Tag kind={row.tag.kind}>{row.tag.label}</Tag> : null}
          </span>
        ) : null}
      </MaybeLink>
    </li>
  );
}

function PersonLine({ person, at, opens }: { person: FactPerson<string>; at: number; opens: FactContext['opens'] }) {
  return (
    <li className="border-b border-line last:border-b-0">
      <MaybeLink href={person.symbol && opens.has(person.symbol) ? `/tickers/${person.symbol}` : undefined}>
        <Face name={person.name} at={at} />
        <Words title={person.name} second={person.company}><span className="block text-small text-ink-2">{person.role}</span></Words>
      </MaybeLink>
    </li>
  );
}

/** A year's cost on each $1,000, in the fund's own currency: 0.67% is "A$6.70". */
export const costOnAThousand = (fund: Pick<FactFund<string>, 'costPct' | 'exchange'>) => `${fund.exchange === 'ASX' ? 'A$' : 'US$'}${(fund.costPct * 10).toFixed(2)}`;

/** `named`: a phone has no hover, so the fund's whole name is written on the longer list, and the first screen stays as drawn. */
function FundCard({ fund, named }: { fund: FactFund<string>; named: boolean }) {
  const { mainly, size, topFivePct } = fund;
  const measured = mainly ? { name: mainly.name, pct: mainly.pct } : topFivePct === undefined ? undefined : { name: `Top 5, ${fund.holdingsOn}`, pct: topFivePct };
  const lines = [['Cost', costOnAThousand(fund)], ...(size ? [['Size', size]] : []), [mainly ? 'Holds' : 'Companies', fund.companies === null ? 'Not stated' : String(fund.companies)], ...(measured ? [[measured.name, `${measured.pct}%`]] : [])];
  return (
    <li className={`${CARD} rounded-card p-[10px]`}>
      <p className="flex items-center justify-between gap-[8px]"><b className="text-body text-ink">{fund.code}</b><Tag kind="plain">{fund.exchange}</Tag></p>
      {named ? <p className="mt-[2px] text-small leading-[1.3] text-ink-3">{fund.name}</p> : null}
      <dl className="mt-[6px] grid gap-[6px]">
        {lines.map(([name, value]) => <div key={name} className="flex items-baseline justify-between gap-[8px]"><dt className="text-small text-ink-3">{name}</dt><dd className="text-sub font-semibold tabular-nums text-ink">{value}</dd></div>)}
      </dl>
      {measured ? <span aria-hidden className="mt-[6px] block h-[8px] overflow-hidden rounded-full bg-well"><span className="block h-full rounded-full bg-series-7" style={{ width: `${measured.pct}%` }} /></span> : null}
    </li>
  );
}

export function FactBlock({ block, context }: { block: Block; context: FactContext }) {
  switch (block.kind) {
    case 'picture': {
      const Picture = PICTURES[block.picture];
      return (
        <section className={`${CARD} p-[16px]`}>
          <ul className="mb-[4px] flex flex-wrap justify-around gap-[4px]">
            {block.keys.map(({ name, tone }) => <li key={name} className="inline-flex items-center gap-[6px] rounded-full border border-line-strong px-[8px] py-[2px] text-small font-semibold text-ink"><KeyDot slot={tone} />{name}</li>)}
          </ul>
          <Picture />
          <p className="mt-[12px] text-title font-semibold leading-[1.3] text-ink"><Lines said={block.sentence} /></p>
        </section>
      );
    }
    case 'ways':
      return (
        <section className={CARD}>
          <ul>
            <li className="border-b border-line"><MaybeLink href={`/supply-chain?theme=${context.slug}`}><IconTile icon={Link2} row /><Words title="See who supplies whom" /></MaybeLink></li>
            <li><MaybeLink href={`/themes/${context.slug}/idea`}><IconTile icon={FileText} group="learn" row /><Words title="The longer idea" /></MaybeLink></li>
          </ul>
        </section>
      );
    case 'means':
      return (
        <section className={CARD}>
          <h2 className={TITLE}>{block.title}</h2>
          <dl className="grid grid-cols-2 gap-[16px] p-[16px] pt-[8px]">
            {([['Means', block.means, true], ["Doesn't mean", block.not, false]] as const).map(([name, words, right]) => {
              const Icon = right ? Check : X;
              return (
                <div key={name} className="min-w-0">
                  <dt className={`mb-[8px] flex items-center gap-[6px] text-sub font-semibold ${right ? 'text-positive' : 'text-negative-soft'}`}><Icon aria-hidden size={ICON.small} strokeWidth={ICON.stroke} className="shrink-0" />{name}</dt>
                  <dd className="text-sub font-semibold leading-[1.3] text-ink"><MeansDots good={right} />{words}</dd>
                </div>
              );
            })}
          </dl>
          <p className="px-[16px] pb-[16px] text-small leading-relaxed text-ink-3"><Lines said={block.foot} /></p>
        </section>
      );
    case 'sentence':
      return <section className={`${CARD} p-[16px]`}><p className="text-title font-bold leading-tight text-ink"><Lines said={block.text} /></p></section>;
    case 'card': {
      const beside = block.chart?.kind === 'pair' || block.chart?.kind === 'swing';
      return (
        <section className={CARD}>
          {block.title ? <h2 className={TITLE}>{block.title}</h2> : null}
          <div className={`grid gap-[16px] p-[16px] ${beside ? 'grid-cols-[minmax(0,1.1fr)_minmax(0,1fr)] items-center' : block.figure && block.chart ? 'lg:grid-cols-[minmax(0,1fr)_minmax(0,2fr)] lg:items-center' : ''}`}>
            {block.figure ? <HeadlineFigure label={block.label} value={block.figure} note={block.note ? <Lines said={block.note} /> : undefined} /> : null}
            {block.chart ? <div className="min-w-0"><FactChart chart={block.chart} /></div> : null}
            {block.line ? <p className="text-body font-semibold leading-[1.3] text-ink"><Lines said={block.line} /></p> : null}
            {block.foot ? <p className={`text-small leading-relaxed text-ink-3 ${block.figure ? 'lg:col-span-full' : ''}`}><Lines said={block.foot} /></p> : null}
          </div>
          {block.more ? <AllLink all={context.all} /> : null}
        </section>
      );
    }
    case 'rows':
      return (
        <section className={CARD}>
          {block.title ? <h2 className={TITLE}>{block.title}</h2> : null}
          {block.figure ? <div className="px-[16px] pb-[4px] pt-[16px]"><HeadlineFigure label={block.label} value={block.figure} /></div> : null}
          <ul className={block.rows.length > 6 ? 'lg:grid lg:grid-cols-2' : ''}>
            {block.rows.map((row) => <FactRowLine key={row.title} row={row} group={block.group ?? 'desk'} />)}
          </ul>
          {block.foot ? <p className="px-[16px] pb-[12px] pt-[4px] text-small leading-relaxed text-ink-3"><Lines said={block.foot} /></p> : null}
          {block.more ? <AllLink all={context.all} /> : null}
        </section>
      );
    case 'spans':
      return (
        <dl className="grid grid-cols-3 gap-[8px]">
          {block.spans.map(({ label, value, note, found }) => (
            <div key={label} className={`min-w-0 rounded-card px-[8px] py-[12px] ${found ? 'terminal-panel' : 'border border-dashed border-line-strong'}`}>
              <dt className="text-small text-ink-3">{label}</dt>
              <dd className="mt-[2px] text-sub font-semibold tabular-nums text-ink">{value}</dd>
              <dd className="text-small text-ink-3">{note}</dd>
            </div>
          ))}
        </dl>
      );
    case 'spread':
      return (
        <section className={CARD}>
          <h2 className={TITLE}>{block.title}</h2>
          <ul className="grid gap-[8px] px-[16px] pb-[4px]">
            {block.rows.map(({ name, icon, slot, dots }) => {
              const best = dots.filter(({ was }) => !was).sort((a, b) => b.kept - a.kept)[0]!;
              const Icon = FACT_ICONS[icon];
              return (
                <li key={name} className="flex items-center gap-[12px]">
                  <span aria-hidden className={`grid h-[36px] w-[36px] shrink-0 place-items-center rounded-cell ${slot ? `${BG[slot]} text-panel` : 'bg-well text-ink-2'}`}><Icon size={ICON.body} strokeWidth={ICON.stroke} /></span>
                  <span className="min-w-0 flex-1">
                    <span className="flex flex-wrap items-baseline justify-between gap-x-[8px]">
                      <span className="text-sub font-semibold text-ink">{name}</span>
                      <span className="whitespace-nowrap text-small text-ink-3">{best.kept < 0 && block.losses ? <b className="text-sub text-negative-soft">Loses money</b> : <>{best.company} <b className={`text-body tabular-nums ${best.kept < 0 ? 'text-negative-soft' : 'text-ink-2'}`}>{perHundred(best.kept)}</b></>}</span>
                    </span>
                    <SpreadLine dots={dots} reach={block.reach} slot={slot} losses={block.losses} />
                    {dots.length > 1 ? <span className="sr-only">{dots.filter((dot) => dot !== best || (dot.kept < 0 && block.losses)).map((dot) => `${dot.company}${dot.was ? ` in ${dot.was}` : ''} ${dot.text ?? perHundred(dot.kept)}`).join(', ')}</span> : null}
                  </span>
                </li>
              );
            })}
          </ul>
          <p aria-hidden className="relative ml-[71px] mr-[23px] h-[30px] text-small tabular-nums text-ink-3">
            {spreadMarks(block.reach, block.losses).map(([at, words]) => <span key={words} className="absolute top-0 -translate-x-1/2 whitespace-nowrap" style={{ left: `${at}%` }}>{words}</span>)}
          </p>
        </section>
      );
    case 'companies':
      return (
        <section className={CARD}>
          <h2 className={TITLE}>{block.title}</h2>
          <ul>
            {block.companies.map(({ symbol, name, what, share, line }) => (
              <li key={name} className="border-b border-line last:border-b-0">
                <MaybeLink href={symbol && context.opens.has(symbol) ? `/tickers/${symbol}` : undefined}>
                  {symbol ? <LogoTile symbol={symbol} name={name} /> : <span aria-hidden className="grid h-[36px] w-[36px] shrink-0 place-items-center rounded-cell bg-well text-small font-semibold text-ink-2">{name.slice(0, 2).toUpperCase()}</span>}
                  <Words title={name} second={what}>
                    {line ? <span className={`block text-small font-semibold ${line.loss ? 'text-negative-soft' : 'text-ink-2'}`}>{line.text}</span> : null}
                    {share === undefined ? null : <span className="mt-[4px] flex items-center gap-[8px] text-small text-ink-2">
                      <span aria-hidden className={`block h-[8px] w-[76px] max-w-[30%] overflow-hidden rounded-full ${share === null ? 'border border-dashed border-line-strong' : 'bg-well'}`}>{share === null ? null : <span className="block h-full rounded-full bg-series-7" style={{ width: `${share}%` }} />}</span>
                      {share === null ? 'Not stated' : `${share} in 100`}
                    </span>}
                  </Words>
                </MaybeLink>
              </li>
            ))}
          </ul>
          {block.more ? <AllLink all={context.all} /> : null}
        </section>
      );
    case 'app-list':
      return (
        <section className={CARD}>
          {block.title ? <h2 className={TITLE}>{block.title}</h2> : null}
          <ul>
            {context.companies.map(({ symbol, name, what: listed }) => {
              const what = block.reasons?.[symbol]?.why ?? listed;
              return (
                <li key={symbol} className="border-b border-line last:border-b-0">
                  <MaybeLink href={context.opens.has(symbol) ? `/tickers/${symbol}` : undefined}><LogoTile symbol={symbol} name={name} /><Words title={name} second={what ? `${symbol} · ${what}` : symbol} /></MaybeLink>
                </li>
              );
            })}
          </ul>
        </section>
      );
    case 'people':
      return (
        <section className={CARD}>
          <ul className={block.people.length > 6 ? 'lg:grid lg:grid-cols-2' : ''}>{block.people.map((person, at) => <PersonLine key={person.name} person={person} at={at} opens={context.opens} />)}</ul>
          {block.more ? <AllLink all={context.all} /> : null}
        </section>
      );
    case 'funds':
      return <ul className="grid grid-cols-2 gap-[8px] lg:grid-cols-4">{block.funds.map((fund) => <FundCard key={`${fund.code}-${fund.exchange}`} fund={fund} named={!context.all} />)}</ul>;
    case 'notice':
      return <Notice kind={block.tone} headline={block.title} lines={block.second ? [...linesOf(block.second)] : undefined} />;
    case 'tabs':
      return <PartTabs label={block.label} tabs={block.tabs.map((tab) => ({ name: tab.name, panel: <FactBlocks blocks={tab.blocks} context={context} /> }))} />;
  }
}

export function FactBlocks({ blocks, context }: { blocks: readonly Block[]; context: FactContext }) {
  return <div className="grid gap-[12px]">{blocks.map((block, index) => <FactBlock key={index} block={block} context={context} />)}</div>;
}
