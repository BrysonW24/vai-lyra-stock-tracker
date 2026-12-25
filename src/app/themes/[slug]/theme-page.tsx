import { notFound } from 'next/navigation';
import { AppShell } from '@/components/AppShell';
import { ThemePart, ThemePartAll } from '@/components/themes/page/ThemePages';
import { getDashboardData } from '@/lib/data';
import { getThemeFacts, isPart, PARTS, symbolsIn, themesWithFacts } from '@/lib/theme-facts';
import { getNodesForTheme, getTheme, getThemeCompanies } from '@/lib/world-radar';
import { tickerPagesFor } from './ticker-pages';

export type PartParams = { params: Promise<{ slug: string; part: string }> };

/** The theme's companies as the app lists them: the one list every count and every row on the page comes from. */
export function appList(slug: string): { symbol: string; name: string; what?: string }[] {
  const nodes = getNodesForTheme(slug);
  return getThemeCompanies(slug).map(({ symbol, name, whatItDoes, nodes: on }) => ({ symbol, name, what: whatItDoes ?? nodes.find((node) => node.id === on[0])?.name }));
}

/** Only a theme listed in `theme-facts/index.ts` has parts, and only a part with a longer list has one. */
export function partParams({ all }: { all: boolean }): { slug: string; part: string }[] {
  return themesWithFacts().flatMap((slug) => PARTS.filter((part) => !all || getThemeFacts(slug)?.parts[part.id].all).map((part) => ({ slug, part: part.id })));
}

export async function partTitle({ params }: PartParams) {
  const { slug, part } = await params;
  const theme = getTheme(slug);
  const named = PARTS.find(({ id }) => id === part);
  return { title: theme && named ? `${named.name}: ${theme.name}` : 'Theme' };
}

/** One part opened, or its longer list. Any address that is not a theme with facts and one of its parts is not a page. */
export async function PartPage({ params, all }: PartParams & { all: boolean }) {
  const { slug, part } = await params;
  const theme = getTheme(slug);
  const facts = getThemeFacts(slug);
  if (!theme || !facts || !isPart(part) || (all && !facts.parts[part].all)) {
    notFound();
  }
  const data = await getDashboardData();
  const companies = appList(slug);
  const longer = facts.parts[part].all;
  const blocks = all && longer ? longer.blocks : facts.parts[part].blocks;
  const named = [...(blocks.some((block) => block.kind === 'app-list') ? companies.map(({ symbol }) => symbol) : []), ...symbolsIn(blocks)];
  const pages = await tickerPagesFor(named, data);
  const Page = all ? ThemePartAll : ThemePart;
  return (
    <AppShell data={data}>
      <div className="pb-28 xl:pb-6">
        <Page facts={facts} name={theme.name} companies={companies} opens={new Set(named.filter((symbol) => pages[symbol] === 'scanned'))} part={part} />
      </div>
    </AppShell>
  );
}
