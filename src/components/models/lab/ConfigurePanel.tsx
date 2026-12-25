'use client';

import { useMemo, useState, type ReactNode } from 'react';
import { ChevronDown, ChevronRight, Info, Play } from 'lucide-react';
import { Action, ICON, Tag, kitLabelClass, ListCard } from '@/components/ScreenKit';
import { CheckDots, SplitBar } from '@/components/ScreenKitCharts';
import { Sheet } from '@/components/ScreenKitForms';
import { LabSelect, LabOptionList, type LabOption } from '@/components/models/lab/LabSelect';
import { Funnel, funnelCounts } from '@/components/models/lab/RunTimeline';
import { LogoTile } from '@/components/LogoTile';
import type { AiCompany } from '@/lib/ai/companies';
import {
  buildRun,
  LAB_MODELS,
  UNIVERSES,
  MARKETS,
  marketFor,
  CAP_BANDS,
  capBandFor,
  domainOptions,
  DATA_SOURCES,
  availabilityOf,
  getModel,
  modelOn,
  verticalOptions,
  type LabConfig,
  type LabModel,
  type RunData,
  type Availability,
  type DataSource,
} from '@/lib/models/lab';

/**
 * The way into a Model Lab run: the funnel frame 3 of learn-model-lab-v3.html draws, for the question as it
 * stands, then the one Run button. The question's five rows (Model, Outcome, Theme, Universe, Data sources)
 * wait behind "Change the question", each opening a sheet that holds every control it had before, with the
 * data sources as one bar (on, limited, not connected). Every availability state shown here is read from lab.ts; nothing is invented in
 * this file.
 */

const AVAIL_TONE: Record<Availability, 'live' | 'not-on' | 'reference' | 'planned'> = {
  live: 'live',
  'not-on': 'not-on',
  reference: 'reference',
  planned: 'planned',
};

/** Display names, and a second line where the render draws one, for the shared source catalogue
 * (presentation only - the keys and connection states come straight from DATA_SOURCES in lab.ts). */
const SOURCE_DISPLAY: Record<string, { name: string; blurb?: string; /** Who the second line names. */ company?: AiCompany }> = {
  market: { name: 'Market data', blurb: 'Prices and volume' },
  signals: { name: 'Lyra signals', blurb: 'The fixed-rule scores' },
  themes: { name: 'Theme maps' },
  fundamentals: { name: 'Fundamentals', blurb: 'SEC filings', company: 'sec' },
  government: { name: 'Government contracts' },
  insider: { name: 'Insider activity' },
  hiring: { name: 'Hiring history' },
};

/** The plain names of the sources a model reads, for Why this model?. */
/**
 * The Reads row: the sources a model reads that are on, then the ones not fully in yet, marked from
 * DATA_SOURCES ("...; limited: Government contracts, Insider activity"), so the row never says a source
 * is read while How it works says it is not in yet.
 */
function readsLine(model: LabModel): string {
  const named = (k: string) => SOURCE_DISPLAY[k]?.name ?? DATA_SOURCES[k]?.label ?? k;
  const stateOf = (k: string) => DATA_SOURCES[k]?.state ?? 'connected';
  const on = model.sources.filter((k) => stateOf(k) === 'connected').map(named);
  const limited = model.sources.filter((k) => stateOf(k) === 'limited').map(named);
  const off = model.sources.filter((k) => stateOf(k) === 'not-connected').map(named);
  return [on.join(', '), limited.length ? `limited: ${limited.join(', ')}` : '', off.length ? `not connected: ${off.join(', ')}` : '']
    .filter(Boolean)
    .join('; ');
}

/** A dot for a source that is on, as drawn (the key under the list says so), and a word for one that is not. */
function SourceTag({ source }: { source: DataSource }) {
  if (source.state === 'connected') {
    return (
      <span className="shrink-0">
        <span className="sr-only">On</span>
        <CheckDots passed={1} total={1} quiet />
      </span>
    );
  }
  if (source.state === 'limited') return <Tag kind="caution">Limited</Tag>;
  return <Tag kind="plain">Not connected</Tag>;
}

type SheetKey = 'model' | 'outcome' | 'theme' | 'universe' | 'sources';

/** One row of the question: its name, what is chosen, and the arrow to its sheet. `children` sits under the row. */
function QuestionRow({
  name,
  value,
  second,
  onOpen,
  children,
}: {
  name: string;
  value: string;
  second?: string;
  onOpen: () => void;
  children?: ReactNode;
}) {
  return (
    <li className="border-b border-line last:border-b-0">
      <button
        type="button"
        aria-haspopup="dialog"
        aria-label={`${name}, ${value}`}
        onClick={onOpen}
        className="flex min-h-[52px] w-full items-center gap-3 py-1.5 text-left">
        <span className="flex min-w-0 flex-1 flex-col justify-center">
          <span className="text-[16px] font-semibold leading-6 text-ink">{name}</span>
          {second ? <span className="block text-xs text-ink-3">{second}</span> : null}
        </span>
        <span className="min-w-0 max-w-[45%] break-words text-right text-sub text-ink-2">{value}</span>
        <ChevronRight aria-hidden size={ICON.small} strokeWidth={ICON.stroke} className="shrink-0 text-ink-3" />
      </button>
      {children}
    </li>
  );
}

/** A chip that can be on or off, many at once: the kit's chip look. */
function ToggleChip({ on, onClick, children, title }: { on: boolean; onClick: () => void; children: ReactNode; title?: string }) {
  return (
    <button
      type="button"
      aria-pressed={on}
      onClick={onClick}
      title={title}
      className={`inline-flex min-h-11 items-center gap-1.5 rounded-full border px-4 text-sm ${
        on ? 'border-transparent bg-blue-tint font-semibold text-blue-info' : 'border-line-strong bg-panel text-ink-2'
      }`}
    >
      {children}
    </button>
  );
}

/** A small capitals heading inside a sheet, with an optional word that acts at its end. */
function SheetLabel({ children, clear }: { children: string; clear?: () => void }) {
  return (
    <div className="mb-1.5 flex min-h-11 items-center justify-between">
      <h3 className={kitLabelClass}>{children}</h3>
      {clear ? (
        <button type="button" onClick={clear} className="-mr-2 inline-flex min-h-11 min-w-11 items-center justify-center text-sub text-blue-info">
          Clear
        </button>
      ) : null}
    </div>
  );
}

/**
 * What is left at each point for this question, counted by the run itself over data already loaded, so it always
 * matches what Run then shows. A market no run covers yet, a question none of them fits, or one that cannot
 * be counted says which it is and draws no bars.
 */
function QuestionFunnel({ config, data, model }: { config: LabConfig; data: RunData; model: LabModel }) {
  const summary = useMemo(() => {
    try {
      return buildRun(config, data).summary;
    } catch {
      // Run says at which step it stops; here there is only nothing to draw.
      return null;
    }
  }, [config, data]);
  const title = `What this question leaves${summary?.illustrative ? ' · sample set' : ''}`;
  if (!summary || summary.reviewed === 0) {
    const market = marketFor(config.market);
    const none = market.live ? 'No company fits this question.' : `Model Lab does not cover this market yet: ${market.label}.`;
    return (
      <ListCard title={title} titleLook="label">
        <li className="pb-[12px] text-sub text-ink-2">{summary ? none : 'This could not be counted.'}</li>
      </ListCard>
    );
  }
  return <Funnel title={title} counts={funnelCounts(model.family, summary, () => true)} source={summary.source} />;
}

export function ConfigurePanel({
  config,
  data,
  onChange,
  onRun,
  changing,
  onChanging,
  engineRan = false,
}: {
  config: LabConfig;
  data: RunData;
  onChange: (patch: Partial<LabConfig>) => void;
  onRun: () => void;
  /** The question's rows are open. The page holds this, so they are as they were left after a run. */
  changing: boolean;
  onChanging: (open: boolean) => void;
  /** This site has a stored engine run, so the engine's models read as switched on. */
  engineRan?: boolean;
}) {
  const [sheet, setSheet] = useState<SheetKey | null>(null);
  const [tickerInfo, setTickerInfo] = useState(false);
  const close = () => setSheet(null);

  const model = modelOn(getModel(config.modelKey), data.ew);
  const outcome = model.outcomes.find((o) => o.key === config.outcomeKey) ?? model.outcomes[0];
  const verticals = verticalOptions(model, data);
  const canRun = outcome.runnable;
  const isEw = model.family === 'ew';
  const domains = domainOptions(data);
  const focus = config.domainFocus ?? [];
  const themeName = isEw ? 'Theme' : 'Sectors';

  const marketOptions: LabOption[] = MARKETS.map((m) => ({
    value: m.key,
    label: m.label,
    badge: m.live ? { text: 'Available', tone: 'live' } : { text: 'Soon', tone: 'planned' },
  }));

  const modelOptions: LabOption[] = LAB_MODELS.map((m) => ({
    value: m.key,
    label: m.name,
    badge: { text: availabilityOf(m, engineRan).label, tone: AVAIL_TONE[availabilityOf(m, engineRan).tone] },
  }));

  const outcomeOptions: LabOption[] = model.outcomes.map((o) => ({
    value: o.key,
    label: o.label,
    sub: o.sub,
    disabled: !o.runnable,
    badge: o.runnable ? undefined : { text: 'Planned', tone: 'planned' },
  }));

  const universeOptions: LabOption[] = UNIVERSES.map((u) => ({
    value: u.key,
    label: u.label,
    badge: u.real ? undefined : { text: 'target', tone: 'reference' },
  }));

  // The real filter behind small + micro (lab.ts caps it at $2B), said on the row as the mockup does.
  const universeLabel = UNIVERSES.find((u) => u.key === config.universeKey)?.label ?? config.universeKey;
  const universeValue = config.ticker.trim()
    ? config.ticker.trim().toUpperCase()
    : config.universeKey === 'small-micro'
      ? 'Under $2B'
      : universeLabel;
  const refine = refineParts(config);

  const themeValue =
    config.verticals.length === 0 ? 'Any' : config.verticals.length === 1 ? config.verticals[0] : `${config.verticals.length} chosen`;

  // What is asked for, in a line: only what narrows it, since the Run button names the model.
  const firstOutcome = model.outcomes.find((o) => o.runnable) ?? model.outcomes[0];
  const asked = [universeValue, ...(config.verticals.length ? [themeValue] : []), ...refine, ...(outcome.key === firstOutcome.key ? [] : [outcome.label])].join(' · ');

  // The shared availability catalogue, in a stable display order. States come from lab.ts.
  const allSources = Object.keys(SOURCE_DISPLAY)
    .map((k) => DATA_SOURCES[k])
    .filter(Boolean);
  const limited = allSources.filter((s) => s.state === 'limited').length;
  const missing = allSources.filter((s) => s.state !== 'connected' && s.state !== 'limited').length;
  const on = allSources.length - limited - missing;
  const sourcesSecond = [`${on} on`, limited ? `${limited} limited` : '', missing ? `${missing} not connected` : ''].filter(Boolean).join(', ');

  function toggleVertical(label: string) {
    const next = config.verticals.includes(label)
      ? config.verticals.filter((v) => v !== label)
      : [...config.verticals, label];
    onChange({ verticals: next });
  }

  function toggleFocus(key: string) {
    const next = focus.includes(key) ? focus.filter((k) => k !== key) : [...focus, key];
    onChange({ domainFocus: next });
  }

  return (
    <div className="space-y-3">
      <QuestionFunnel config={config} data={data} model={model} />

      <ListCard title="The question" titleLook="label">
        <li className="border-b border-line last:border-b-0">
          <button
            type="button"
            aria-expanded={changing}
            aria-label={`Change the question, ${asked}`}
            onClick={() => onChanging(!changing)}
            className="flex min-h-[52px] w-full items-center gap-3 py-1.5 text-left"
          >
            <span className="flex min-w-0 flex-1 flex-col justify-center">
              <span className="text-[16px] font-semibold leading-6 text-ink">Change the question</span>
              <span className="block break-words text-xs text-ink-3">{asked}</span>
            </span>
            <ChevronDown aria-hidden size={ICON.small} strokeWidth={ICON.stroke} className={`shrink-0 text-ink-3 transition-transform ${changing ? 'rotate-180' : ''}`} />
          </button>
        </li>
        {changing ? (
          <>
            <QuestionRow name="Model" value={model.name} onOpen={() => setSheet('model')} />
            <QuestionRow name="Outcome" value={outcome.label} onOpen={() => setSheet('outcome')} />
            <QuestionRow name={themeName} value={themeValue} onOpen={() => setSheet('theme')} />
            <QuestionRow
              name="Universe"
              value={universeValue}
              second={refine.length ? refine.join(' · ') : undefined}
              onOpen={() => setSheet('universe')}
            />
            <QuestionRow
              name="Data sources"
              value={String(allSources.length)}
              second={sourcesSecond}
              onOpen={() => setSheet('sources')}
            >
              <div className="pb-[12px]">
                <SplitBar
                  label={`Data sources: ${sourcesSecond}`}
                  parts={[
                    { name: 'On', share: on, tone: 'ink' },
                    { name: 'Limited', share: limited, tone: 'other' },
                    { name: 'Not connected', share: missing, tone: 'off' },
                  ]}
                />
              </div>
            </QuestionRow>
          </>
        ) : null}
      </ListCard>

      {/* The one primary action, 44px as the render's .btn. Sticky above the phone's tab bar so it never scrolls away. */}
      <div className="sticky bottom-[calc(env(safe-area-inset-bottom)+4.75rem)] z-10 lg:static">
        <Action wide onClick={onRun} disabled={!canRun} className={canRun ? '' : 'cursor-not-allowed opacity-60'}>
          {canRun ? <Play aria-hidden size={ICON.small} strokeWidth={ICON.stroke} className="shrink-0" /> : null}
          {outcome.runnable ? model.cta : 'Planned - not yet buildable'}
        </Action>
      </div>

      <Sheet open={sheet === 'model'} title="Model" onClose={close}>
        <LabOptionList
          value={config.modelKey}
          options={modelOptions}
          ariaLabel="Model"
          className="-mx-3"
          onChange={(v) => {
            onChange({ modelKey: v });
            close();
          }}
        />
        <p className="mt-3 text-xs text-ink-3">{availabilityOf(model, engineRan).blurb}</p>
      </Sheet>

      <Sheet open={sheet === 'outcome'} title="Outcome" onClose={close}>
        <p className="mb-2 text-sub text-ink-2">What {model.name} ranks by.</p>
        <LabOptionList
          value={config.outcomeKey}
          options={outcomeOptions}
          ariaLabel="Outcome"
          className="-mx-3"
          onChange={(v) => {
            onChange({ outcomeKey: v });
            close();
          }}
        />
      </Sheet>

      <Sheet open={sheet === 'theme'} title={themeName} onClose={close}>
        <SheetLabel clear={config.verticals.length ? () => onChange({ verticals: [] }) : undefined}>
          {isEw ? 'Archetype or vertical' : 'Sectors'}
        </SheetLabel>
        {verticals.length === 0 ? (
          <p className="text-sub text-ink-3">No segments in the current universe.</p>
        ) : (
          <div role="group" aria-label={themeName} className="flex flex-wrap gap-2">
            {verticals.map((v) => (
              <ToggleChip key={v.label} on={config.verticals.includes(v.label)} onClick={() => toggleVertical(v.label)}>
                {v.label}
                <span className="font-mono text-xs text-ink-3">{v.count}</span>
              </ToggleChip>
            ))}
          </div>
        )}
        <p className="mt-2 text-xs text-ink-3">None chosen searches them all.</p>
      </Sheet>

      <Sheet open={sheet === 'universe'} title="Universe" onClose={close}>
        <LabOptionList
          value={config.universeKey}
          options={universeOptions}
          ariaLabel="Universe"
          className="-mx-3"
          onChange={(v) => onChange({ universeKey: v })}
        />
        {config.universeKey === 'small-micro' ? <p className="mt-1 text-xs text-ink-3">Market cap under $2B.</p> : null}

        <div className="mt-4">
          <div className="mb-1.5 flex items-center justify-between">
            <label htmlFor="lab-ticker" className={kitLabelClass}>
              Ticker symbol (optional)
            </label>
            <button
              type="button"
              onClick={() => setTickerInfo((v) => !v)}
              aria-label="What does the ticker list do?"
              aria-expanded={tickerInfo}
              // A 44px box around the 13px icon (row 597); the negative margin gives the space back.
              className="-m-[15.5px] grid h-11 w-11 shrink-0 place-items-center text-ink-3 transition hover:text-blue-info"
            >
              <Info size={13} />
            </button>
          </div>
          <input
            id="lab-ticker"
            value={config.ticker}
            onChange={(e) => onChange({ ticker: e.target.value })}
            placeholder="e.g. BKSY, RKLB, ACHR"
            className="glass-well min-h-11 w-full rounded-xl px-3 py-2.5 text-sub text-ink-title placeholder:text-ink-dim focus-visible:outline focus-visible:outline-2 focus-visible:outline-sky-400"
          />
          <p className="mt-1.5 text-xs text-ink-3">Leave blank to search the full universe.</p>
          {tickerInfo ? (
            <p className="mt-1.5 rounded-lg bg-blue-tint px-2.5 py-2 text-xs leading-relaxed text-blue-info">
              Enter one name for a company-level read.
              <br />
              Or enter a list (e.g. BKSY, RKLB, ACHR) to compare exactly those names.
            </p>
          ) : null}
        </div>

        <div className="mt-4">
          <SheetLabel>Global market</SheetLabel>
          <LabSelect value={config.market ?? 'us'} options={marketOptions} onChange={(v) => onChange({ market: v })} ariaLabel="Market" />
          {!marketFor(config.market).live ? (
            <p className="mt-1.5 text-xs text-accent">
              {marketFor(config.market).label} arrives with the international dataset.
              <br />
              Lyra scans US (SEC) names today, so this market returns nothing yet.
            </p>
          ) : config.market === 'global' ? (
            <p className="mt-1.5 text-xs text-ink-3">
              Same checks, larger source.
              <br />
              Today the universe is US-listed (SEC, ~10,400 names).
            </p>
          ) : null}
        </div>

        {isEw ? (
          <div className="mt-4">
            <SheetLabel>Market-cap band</SheetLabel>
            <div role="group" aria-label="Market-cap band" className="flex flex-wrap gap-2">
              {CAP_BANDS.map((c) => (
                <ToggleChip key={c.key} on={(config.capBand ?? 'all') === c.key} onClick={() => onChange({ capBand: c.key })} title={c.hint}>
                  {c.label}
                </ToggleChip>
              ))}
            </div>
            <p className="mt-1.5 text-xs text-ink-3">
              {capBandFor(config.capBand).hint}.
              <br />
              Names with no known market cap are left out of a band.
            </p>
          </div>
        ) : null}

        {isEw ? (
          <div className="mt-4">
            <SheetLabel clear={focus.length ? () => onChange({ domainFocus: [] }) : undefined}>Focus domains</SheetLabel>
            <div role="group" aria-label="Focus domains" className="flex flex-wrap gap-2">
              {domains.map((d) => (
                <ToggleChip key={d.key} on={focus.includes(d.key)} onClick={() => toggleFocus(d.key)}>
                  {d.label}
                </ToggleChip>
              ))}
            </div>
            <p className="mt-1.5 text-xs text-ink-3">
              {focus.length ? 'Results re-rank by strength in these domains.' : 'Results re-rank to lead with the ones you pick.'}
            </p>
          </div>
        ) : null}

        <div className="mt-4">
          <Action quiet wide onClick={close}>
            Done
          </Action>
        </div>
      </Sheet>

      <Sheet open={sheet === 'sources'} title="Data sources" onClose={close}>
        <ul>
          {allSources.map((s) => {
            const display: (typeof SOURCE_DISPLAY)[string] = SOURCE_DISPLAY[s.key] ?? { name: s.label };
            return (
              <li key={s.key} className="flex min-h-[52px] items-center justify-between gap-3 border-b border-line py-1.5 last:border-b-0">
                <span className="min-w-0">
                  <span className="block break-words text-body font-semibold text-ink">{display.name}</span>
                  {display.blurb ? (
                    <span className="flex items-center gap-[6px] text-xs text-ink-3">
                      {display.company ? <LogoTile company={display.company} size="small" /> : null}
                      <span className="min-w-0 break-words">{display.blurb}</span>
                    </span>
                  ) : null}
                </span>
                <SourceTag source={s} />
              </li>
            );
          })}
        </ul>
        <p aria-hidden className="mt-2 flex items-center gap-[6px] text-xs text-ink-2">
          <CheckDots passed={1} total={1} quiet />
          On
        </p>
      </Sheet>
    </div>
  );
}

function refineParts(config: LabConfig): string[] {
  const parts: string[] = [];
  const market = marketFor(config.market);
  if (market.key !== 'us') parts.push(market.label);
  if ((config.capBand ?? 'all') !== 'all') parts.push(`${capBandFor(config.capBand).label} cap`);
  if ((config.domainFocus?.length ?? 0) > 0) parts.push(`${config.domainFocus!.length} focus`);
  return parts;
}

export function AboutModel({ model, engineVersion, engineRan = false }: { model: LabModel; engineVersion: string; engineRan?: boolean }) {
  return (
    <div className="space-y-3">
      <p className="text-sub text-ink-2">{availabilityOf(model, engineRan).blurb}</p>
      <dl className="space-y-2 text-sub">
        <Row k="Predicts" v={model.predicts} />
        <Row k="Horizon" v={model.horizon} />
        <Row k="Universe" v={model.universeNote} />
        <Row k="Explainability" v={model.explainability} />
        {/* Which of the data sources it reads: the line under the Data sources sheet, one tap deeper. */}
        <Row k="Reads" v={readsLine(model)} />
        <Row k="Version" v={model.family === 'ew' ? engineVersion || model.version : model.version} />
      </dl>
      <div className="border-t border-line pt-3">
        <h3 className={kitLabelClass}>What it looks for</h3>
        <ul className="mt-2 flex flex-wrap gap-1.5">
          {model.looksFor.map((l) => (
            <li key={l} className="rounded-md bg-ink/[0.04] px-2 py-1 text-xs text-ink-2">
              {l}
            </li>
          ))}
        </ul>
      </div>
    </div>
  );
}

function Row({ k, v }: { k: string; v: string }) {
  return (
    <div className="flex items-baseline justify-between gap-3">
      <dt className="shrink-0 text-ink-3">{k}</dt>
      <dd className="text-right text-ink-2">{v}</dd>
    </div>
  );
}
