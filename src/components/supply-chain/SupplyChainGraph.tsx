'use client';

import { useState } from 'react';
import { GroupLabel, HeadlineFigure, ListCard, Notice, PlainRow, SourceLine, TickerRow } from '@/components/ScreenKit';
import { Chips, PageHeader } from '@/components/ScreenKitForms';
import { Sentences } from '@/components/Sentences';
import { RESEARCH_AS_OF } from '@/lib/research-as-of';
import { plainThemeName, themeChipLabel } from '@/lib/small-caps-view';
import { getTheme, getThemes, type ExposureType, type ThemeCompany } from '@/lib/world-radar';
import { asSentence, chainHref, chainOf, linkHref, linkPage, readingHref, type ChainLink } from './chain';

const EXPOSURE_WORD: Record<ExposureType, string> = { direct: 'Direct', supplier: 'Supplier', 'second-order': 'Second-order' };

/** How a company at a link is exposed. One filed under another theme is marked for that theme, which is named. */
function exposureLine(company: ThemeCompany, themeSlug: string): string {
  const word = EXPOSURE_WORD[company.exposure];
  const other = company.theme === themeSlug ? undefined : getTheme(company.theme);
  return other ? `${company.name} · ${word} in ${plainThemeName(other.name)}` : `${company.name} · ${word}`;
}
const CARD = 'terminal-panel rounded-panel p-[16px]';
const SOURCE = 'Written research, not a live feed';

/** The card's line under the score: the tightest link's name; links tied at the top are each named, or counted past two. */
function tightestLine(links: ChainLink[]): string {
  if (links.length === 1) return `${links[0].node.name} · out of 100`;
  const tied = links.length === 2 ? links.map((link) => link.node.name).join(', ') : `${links.length} links`;
  return `Tied: ${tied} · out of 100`;
}

/** The notice under every head of the chain: the research is written, and when. */
function WrittenNotice() {
  return <Notice kind="caution" headline="Written research." lines={[`Written ${RESEARCH_AS_OF}.`]} />;
}

/**
 * A theme's supply chain, as explore-supply-chain.html's first frame, with the finding first: the tightest
 * link, the theme chips, and a bar per link from demand down to the bottleneck, the tightest in amber. Each link opens
 * as its own screen (SupplyChainLink). The thesis and what the words mean sit behind How it works.
 */
export function SupplyChainGraph({ initialSlug }: { initialSlug?: string } = {}) {
  const themes = getThemes();
  const [slug, setSlug] = useState(themes.find((t) => t.slug === initialSlug)?.slug ?? themes[0]?.slug ?? '');
  const theme = themes.find((t) => t.slug === slug) ?? themes[0];
  if (!theme) return null;

  const chain = chainOf(theme.slug);
  const tightest = chain.filter((link) => link.tightest);
  const pick = (next: string) => {
    setSlug(next);
    // The address follows the chip, so Back from an opened link returns to this theme.
    window.history.replaceState(null, '', chainHref(next));
  };

  return (
    <div className="space-y-[12px]">
      <PageHeader title="Who supplies whom" sub={plainThemeName(theme.name)} backFallback="/" />
      {/* The finding leads (v3 review, money screens, 5): the tightest link, then that it is written research, then the themes to pick from. */}
      {tightest.length > 0 ? (
        <div className={CARD}>
          <HeadlineFigure label={tightest.length > 1 ? 'Tightest links' : 'Tightest link'} value={String(tightest[0].node.bottleneck)} note={tightestLine(tightest)} />
        </div>
      ) : null}
      <WrittenNotice />
      {/* All eleven themes in one row that scrolls sideways, as /themes keeps its chips. */}
      <div className="no-scrollbar min-w-0 overflow-x-auto pb-1 [&>div]:flex-nowrap [&_button]:shrink-0 [&_button]:whitespace-nowrap">
        <Chips label="Choose a theme" options={themes.map((t) => ({ value: t.slug, label: themeChipLabel(t.slug, t.name) }))} value={theme.slug} onChange={pick} />
      </div>
      <GroupLabel>From demand down to the bottleneck</GroupLabel>
      <ListCard label="Links in this chain">
        {chain.map(({ node, tier, tightest: hot }) => (
          <PlainRow
            key={node.id}
            name={node.name}
            second={tier}
            value={String(node.bottleneck)}
            progress={node.bottleneck / 100}
            progressTone={hot ? 'accent' : 'blue'}
            href={linkHref(node.id)}
            chevron
          />
        ))}
      </ListCard>
      <SourceLine words={SOURCE} href={readingHref(theme.slug)} />
    </div>
  );
}

/**
 * One link opened as its own screen, as explore-supply-chain.html's second frame: how tight it is,
 * the companies at it, and what would break it - the chain's falsifier first, then the link's own risks.
 */
export function SupplyChainLink({ id }: { id: string }) {
  const page = linkPage(id);
  if (!page) return null;
  const { link, theme, companies } = page;

  return (
    <div className="space-y-[12px]">
      <PageHeader title={link.node.name} sub={`${plainThemeName(theme.name)} · ${link.tier}`} backFallback={chainHref(theme.slug)} />
      <WrittenNotice />
      <div className={CARD}>
        <HeadlineFigure label="Tightness" value={String(link.node.bottleneck)} note={link.tightest ? `Out of 100 · ${link.tied ? 'tied tightest in this chain' : 'the tightest link in this chain'}` : 'Out of 100'} />
      </div>
      {companies.length > 0 ? (
        <>
          <GroupLabel>Companies at this link</GroupLabel>
          <ListCard label="Companies at this link">
            {/* TickerRow draws its own <li>: a second one around it is invalid nesting and breaks hydration. */}
            {companies.map((c) => (
              <TickerRow key={c.symbol} symbol={c.symbol} company={exposureLine(c, theme.slug)} href={`/tickers/${c.symbol}`} prefetch={false} />
            ))}
          </ListCard>
        </>
      ) : null}
      <GroupLabel>What would break this</GroupLabel>
      <div className={`${CARD} text-sub text-ink-2`}>
        <p>
          <Sentences headline={theme.falsifier} lines={link.node.risks.map(asSentence)} headlineClassName="text-body text-ink" />
        </p>
      </div>
      <SourceLine words={SOURCE} href={readingHref(theme.slug)} />
    </div>
  );
}
