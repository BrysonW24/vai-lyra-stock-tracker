import { notFound } from 'next/navigation';
import { getThemeFacts, themesWithFacts } from '@/lib/theme-facts';
import { getTheme } from '@/lib/world-radar';
import { DossierPage } from '../dossier';

export const generateStaticParams = () => themesWithFacts().map((slug) => ({ slug }));

export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }) {
  const theme = getTheme((await params).slug);
  return { title: theme ? `The longer idea: ${theme.name}` : 'Theme' };
}

/** The longer idea: Lyra's own research, for a theme whose own page is its ten parts. */
export default async function ThemeIdeaPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const theme = getTheme(slug);
  if (!theme || !getThemeFacts(slug)) {
    notFound();
  }
  return DossierPage({ theme, backHref: `/themes/${slug}` });
}
