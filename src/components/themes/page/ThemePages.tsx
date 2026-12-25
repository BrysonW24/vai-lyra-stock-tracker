/**
 * The theme page in ten parts (cybersecurity-third-2026-12-25.html): the ten tiles, one part opened, and a
 * part's longer list. One page for every theme: the words and figures come from the theme's facts file, and
 * the company count from the app's own list. What is live (prices, the month's line, dearer or cheaper, your
 * share) is not here yet, so nothing stands in its place.
 */
import type { ReactNode } from 'react';
import Link from 'next/link';
import { ArrowUpRight, ChevronDown, ChevronRight } from 'lucide-react';
import { ICON, IconTile } from '@/components/ScreenKit';
import { LogoTile } from '@/components/LogoTile';
import { PageHeader } from '@/components/ScreenKitForms';
import { writtenDay } from '@/lib/local-day';
import { fundCount, linesOf, PARTS, sourcesOf, tileBlock, type PartId, type Source, type ThemeFacts } from '@/lib/theme-facts';
import { FACT_ICONS } from './fact-icons';
import { Face, FactBlocks, Lines, type FactContext } from './FactBlocks';
import { FactChart, FundsSmall, Shield, SpreadSmall } from './FactCharts';
import { Bits } from './pictures';

export interface ThemePageProps {
  facts: ThemeFacts;
  /** The theme's name. */
  name: string;
  companies: FactContext['companies'];
  opens: FactContext['opens'];
}

const counted = (count: number, one: string, many: string) => `${count} ${count === 1 ? one : many}`;

function TilePicture({ facts, part, companies, narrow = false }: { facts: ThemeFacts; part: PartId; companies: FactContext['companies']; narrow?: boolean }) {
  const block = tileBlock(facts.parts[part]);
  if (part === 'companies') return <span aria-hidden className="flex gap-[4px] max-[359px]:[&>*:nth-child(4)]:hidden">{companies.slice(0, narrow ? 2 : 4).map(({ symbol }) => <LogoTile key={symbol} symbol={symbol} size="tile" />)}</span>;
  switch (block?.kind) {
    case 'picture': return block.picture === 'bits' ? <Bits small /> : <Shield small />;
    case 'card': return block.chart ? <FactChart chart={block.chart} small /> : null;
    case 'spread': return <SpreadSmall rows={block.rows} reach={block.reach} />;
    case 'people': return <span aria-hidden className="flex max-[359px]:[&>*:nth-child(4)]:hidden [&>*+*]:-ml-[6px]">{block.people.slice(0, narrow ? 2 : 4).map(({ name }, at) => <Face key={name} name={name} at={at} small />)}</span>;
    case 'funds': return <FundsSmall funds={block.funds} />;
    default: return null;
  }
}

/** Where the facts on this screen came from: who, the day they were read, and one tap to every page. */
function CameFrom({ credit, checked, sources }: { credit: string; checked: string; sources: readonly Source[] }) {
  return (
    <details className="group text-small text-ink-3">
      <summary className="flex min-h-11 cursor-pointer list-none items-center gap-[4px] [&::-webkit-details-marker]:hidden">
        <span>{credit} · checked {writtenDay(checked)}</span>
        <ChevronDown aria-hidden size={ICON.small} strokeWidth={ICON.stroke} className="shrink-0 transition group-open:rotate-180" />
      </summary>
      <ul>
        {sources.map(({ name, url, dated, how }) => (
          <li key={url}>
            {url.startsWith('/') ? (
              <Link href={url} className="flex min-h-11 flex-wrap items-center gap-x-[6px] hover:text-ink"><span className="text-blue-info underline underline-offset-2">{name}</span><span>{dated}</span></Link>
            ) : (
              <a href={url} target="_blank" rel="noopener noreferrer" className="flex min-h-11 flex-wrap items-center gap-x-[6px] hover:text-ink">
                <span className="text-blue-info underline underline-offset-2">{name}<ArrowUpRight aria-hidden size={12} strokeWidth={ICON.stroke} className="ml-[2px] inline align-[-1px]" /></span>
                <span>{how ? `${how}, ${dated}` : dated}</span>
              </a>
            )}
          </li>
        ))}
      </ul>
    </details>
  );
}

export function ThemeOverview({ facts, name, companies }: ThemePageProps) {
  return (
    <div className="min-w-0 space-y-[12px]">
      <PageHeader title={name} backHref="/themes" mark={<IconTile icon={FACT_ICONS[facts.icon]} group="research" row />} sub={`${counted(companies.length, 'company', 'companies')} · ${counted(fundCount(facts), 'fund', 'funds')}`} />
      <ul className="grid grid-cols-2 gap-[8px] lg:grid-cols-5">
        {PARTS.map((part) => (
          <li key={part.id} className="min-w-0">
            <Link href={`/themes/${facts.slug}/${part.id}`} className="terminal-panel flex h-full min-w-0 flex-col gap-[6px] rounded-card p-[12px] transition hover:bg-well lg:p-[16px]">
              <span className="text-small text-ink-3">{part.name}</span>
              <span className="grid h-[52px] content-center overflow-hidden lg:h-[118px]"><TilePicture facts={facts} part={part.id} companies={companies} /></span>
              <span className="text-sub font-semibold leading-[1.3] text-ink">{facts.parts[part.id].tile ?? `${companies.length} on Lyra's list`}</span>
              {/* Who gave this line, which can be fewer than its page credits. A tile with no words of its own counts Lyra's list, and says so. */}
              {facts.parts[part.id].tile ? <span className="text-small leading-[1.3] text-ink-3">{facts.parts[part.id].tileCredit ?? facts.parts[part.id].credit}</span> : null}
            </Link>
          </li>
        ))}
      </ul>
      <p className="text-small text-ink-3">Sources checked {writtenDay(facts.checked)}</p>
    </div>
  );
}

/** On a laptop the ten parts stay beside the open one, each a press away. */
function PartList({ facts, companies, open }: { facts: ThemeFacts; companies: FactContext['companies']; open: PartId }) {
  return (
    <nav aria-label="The ten parts" className="terminal-panel hidden self-start overflow-hidden rounded-panel lg:block">
      <ul>
        {PARTS.map((part) => (
          <li key={part.id} className="border-b border-line last:border-b-0">
            <Link href={`/themes/${facts.slug}/${part.id}`} aria-current={part.id === open ? 'page' : undefined} className={`flex min-h-[58px] items-center gap-[12px] px-[16px] text-sub ${part.id === open ? 'bg-blue-tint font-semibold text-blue-info' : 'font-medium text-ink hover:bg-well'}`}>
              <span className="grid h-[34px] w-[64px] shrink-0 content-center overflow-hidden [&_*]:max-h-[34px]"><TilePicture facts={facts} part={part.id} companies={companies} narrow /></span>
              {part.name}
            </Link>
          </li>
        ))}
      </ul>
    </nav>
  );
}

function Opened({ facts, companies, open, children }: { facts: ThemeFacts; companies: FactContext['companies']; open: PartId; children: ReactNode }) {
  return (
    <div className="min-w-0 lg:grid lg:grid-cols-[280px_minmax(0,1fr)] lg:gap-[16px]">
      <PartList facts={facts} companies={companies} open={open} />
      <div className="min-w-0 space-y-[12px]">{children}</div>
    </div>
  );
}

const Notes = ({ notes }: { notes?: readonly string[] }) => (notes ? <p className="text-small leading-relaxed text-ink-3"><Lines said={notes} /></p> : null);

export function allLabel(label: string, companies: number): string {
  return label.replace('{n}', String(companies));
}

export function ThemePart({ facts, name, companies, opens, part: id }: ThemePageProps & { part: PartId }) {
  const at = PARTS.findIndex((part) => part.id === id);
  const part = facts.parts[id];
  const next = PARTS[at + 1];
  const all = part.all ? { href: `/themes/${facts.slug}/${id}/all`, label: allLabel(part.all.label, companies.length) } : undefined;
  return (
    <Opened facts={facts} companies={companies} open={id}>
      <div className="flex items-center justify-between gap-[12px]">
        <PageHeader title={PARTS[at]!.name} sub={name} backHref={`/themes/${facts.slug}`} />
        <span className="shrink-0 text-sub font-semibold tabular-nums text-ink-3 lg:hidden">{at + 1} of {PARTS.length}</span>
      </div>
      <div aria-hidden className="flex gap-[4px] lg:hidden">{PARTS.map((step, index) => <span key={step.id} className={`h-[4px] flex-1 rounded-full ${index === at ? 'bg-blue' : 'bg-line-strong'}`} />)}</div>
      <FactBlocks blocks={part.blocks} context={{ slug: facts.slug, all, companies, opens }} />
      <Notes notes={part.notes} />
      <CameFrom credit={part.credit} checked={facts.checked} sources={sourcesOf(facts, part.blocks)} />
      {next ? (
        <Link href={`/themes/${facts.slug}/${next.id}`} className="flex min-h-[48px] items-center justify-between gap-[12px] rounded-control border border-line-strong bg-panel px-[16px] text-body font-medium text-ink hover:bg-well lg:hidden">
          {`Next: ${next.name}`}
          <ChevronRight aria-hidden size={ICON.small} strokeWidth={ICON.stroke} className="shrink-0" />
        </Link>
      ) : null}
    </Opened>
  );
}

/** A part's longer list, one tap further in: all the funds, all the deals, every company. */
export function ThemePartAll({ facts, name, companies, opens, part: id }: ThemePageProps & { part: PartId }) {
  const part = facts.parts[id];
  if (!part.all) return null;
  const { blocks } = part.all;
  const sources = sourcesOf(facts, blocks);
  return (
    <Opened facts={facts} companies={companies} open={id}>
      <PageHeader title={allLabel(part.all.label, companies.length)} sub={name} backHref={`/themes/${facts.slug}/${id}`} />
      <FactBlocks blocks={blocks} context={{ slug: facts.slug, companies, opens }} />
      <Notes notes={part.all.note ? linesOf(part.all.note) : undefined} />
      {sources.length > 0 ? <CameFrom credit={part.all.credit ?? part.credit} checked={facts.checked} sources={sources} /> : null}
    </Opened>
  );
}
