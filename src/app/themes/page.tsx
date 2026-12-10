import { SampleNote } from '@/components/SampleNote';
import { AppShell } from '@/components/AppShell';
import { ThemeRadar } from '@/components/themes/ThemeRadar';
import { getDashboardData } from '@/lib/data';
import { RESEARCH_AS_OF } from '@/lib/research-as-of';
import { getCapitalEvents, getThemes, scoreThemeCompanies } from '@/lib/world-radar';

export const metadata = { title: 'World Radar' };

export default async function ThemesPage() {
  const data = await getDashboardData();
  const momentumBySymbol: Record<string, number> = Object.fromEntries(
    data.signals.map((s): [string, number] => [s.symbol, s.score]),
  );

  const themes = getThemes();

  const topBySlug: Record<string, { symbol: string; total: number }[]> = {};
  const latestEventBySlug: Record<string, { summary: string; date: string } | null> = {};
  for (const theme of themes) {
    topBySlug[theme.slug] = scoreThemeCompanies(theme.slug, momentumBySymbol)
      .slice(0, 3)
      .map((c) => ({ symbol: c.symbol, total: c.score.total }));
    const latest = getCapitalEvents(theme.slug)[0];
    latestEventBySlug[theme.slug] = latest ? { summary: latest.summary, date: latest.date } : null;
  }

  const themeNameBySlug: Record<string, string> = Object.fromEntries(
    themes.map((t): [string, string] => [t.slug, t.name]),
  );
  const newestEvents = getCapitalEvents().slice(0, 8);

  return (
    <AppShell data={data}>
      <div className="space-y-3 pb-28 xl:pb-6">
        <SampleNote label="Written research, not a live feed">
          Theme scores, bottlenecks and capital news were written up to {RESEARCH_AS_OF}. Only the momentum part of a company
          score comes from the scanner.
        </SampleNote>
        <ThemeRadar themes={themes} topBySlug={topBySlug} latestEventBySlug={latestEventBySlug} />

        <section className="terminal-panel rounded-panel p-3">
          <div className="flex flex-wrap items-baseline gap-x-2 gap-y-0.5">
            <h2 className="text-[9px] max-md:text-xs font-semibold uppercase tracking-[0.12em] text-accent">
              Capital is moving here
            </h2>
            <p className="text-[10px] max-md:text-xs text-ink-dim">Newest disclosed commitments across tracked themes</p>
          </div>

          <div className="mt-1.5">
            {newestEvents.map((e) => (
              <div key={e.id} className="flex items-center gap-2 border-b border-line py-1.5 last:border-b-0 max-md:flex-wrap">
                <span className="shrink-0 font-mono text-[9px] max-md:text-xs text-ink-3">{e.date}</span>
                {/* On a phone who paid whom takes its own line, whole; beside the amount and the theme it was squeezed to a few pixels. */}
                <p className="min-w-0 flex-1 md:truncate text-[11px] max-md:text-xs text-ink-title max-md:order-last max-md:basis-full">
                  {e.actor}
                  {e.beneficiary ? ` -> ${e.beneficiary}` : ''}
                </p>
                {typeof e.amountUsdM === 'number' && (
                  <span className="shrink-0 font-mono text-[10px] max-md:text-xs font-semibold text-positive">
                    ${e.amountUsdM.toLocaleString('en-US', { maximumFractionDigits: 0 })}m
                  </span>
                )}
                <span className="shrink-0 md:max-w-[96px] md:truncate rounded border border-line-strong bg-panel px-1.5 py-0.5 font-mono text-[9px] max-md:text-xs text-ink-2">
                  {themeNameBySlug[e.theme] ?? e.theme}
                </span>
              </div>
            ))}
            {newestEvents.length === 0 && (
              <p className="py-1.5 text-[11px] max-md:text-xs text-ink-3">No capital events tracked yet.</p>
            )}
          </div>
        </section>

        <p className="text-[10px] max-md:text-xs text-ink-dim">
          Research only - not financial advice. Scores are deterministic research rankings, not recommendations.
        </p>
      </div>
    </AppShell>
  );
}
