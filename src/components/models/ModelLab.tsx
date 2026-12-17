'use client';

import { useMemo, useState } from 'react';
import { ChevronRight } from 'lucide-react';
import { ICON, ListCard, Notice } from '@/components/ScreenKit';
import { PageHeader, Sheet } from '@/components/ScreenKitForms';
import { AboutModel, ConfigurePanel } from '@/components/models/lab/ConfigurePanel';
import { RunTimeline } from '@/components/models/lab/RunTimeline';
import { ResultsView } from '@/components/models/lab/ResultsView';
import { RunBoard } from '@/components/models/lab/RunBoard';
import { PreviousRuns } from '@/components/models/lab/PreviousRuns';
import { ModelsView } from '@/components/models/ModelsView';
import { ModelVerdict } from '@/components/models/ModelVerdict';
import {
  buildRun,
  getModel,
  RECOMMENDED_CONFIG,
  type LabConfig,
  type RunData,
  type RunResult,
} from '@/lib/models/lab';
import { saveRun, newRunId } from '@/lib/models/lab-history';
import type { DashboardData } from '@/types/scanner';
import type { EmergingWinnerQueue } from '@/lib/emerging-winner/types';

/**
 * Model Lab - the /models experience, as learn-model-lab.html draws it: the engine's state first,
 * then the question as five rows and one Run button, then rows for previous runs, the catalogue and
 * why this model. A run's frame appears under the question once Run is pressed (beside it on a wide
 * screen). All the honesty lives one layer down in lab.ts - every number rendered on this surface is
 * read from the run that lab.ts built over real loaded data; this component just orchestrates state.
 */

type View = 'lab' | 'previous' | 'methods';
type Phase = 'configure' | 'running' | 'results';

/** A row that opens a page or a sheet: its name and the arrow. 52px, as the kit's menu rows. */
function MenuRow({ name, onOpen, dialog = false }: { name: string; onOpen: () => void; dialog?: boolean }) {
  return (
    <li className="border-b border-line last:border-b-0">
      <button
        type="button"
        onClick={onOpen}
        aria-haspopup={dialog ? 'dialog' : undefined}
        className="flex min-h-[52px] w-full items-center justify-between gap-3 text-left text-[16px] font-semibold text-ink"
      >
        {name}
        <ChevronRight aria-hidden size={ICON.small} strokeWidth={ICON.stroke} className="shrink-0 text-ink-3" />
      </button>
    </li>
  );
}

export function ModelLab({ data, ew }: { data: DashboardData; ew: EmergingWinnerQueue }) {
  const [view, setViewState] = useState<View>('lab');
  // A change of view is a change of page: start it at the top, as a new page would.
  const setView = (next: View) => {
    setViewState(next);
    // The page's own scroller (the html element); a test DOM without scrolling skips it.
    if (typeof document !== 'undefined') document.documentElement.scrollTo?.({ top: 0, behavior: 'instant' });
  };
  const [whyOpen, setWhyOpen] = useState(false);
  const [howOpen, setHowOpen] = useState(false);
  const [phase, setPhase] = useState<Phase>('configure');
  const [config, setConfig] = useState<LabConfig>(RECOMMENDED_CONFIG);
  const [run, setRun] = useState<RunResult | null>(null);
  const [nonce, setNonce] = useState(0);
  const [runMeta, setRunMeta] = useState<{
    id: string;
    startedAt: string;
    modelKey: string;
    modelName: string;
    family: 'radar' | 'ew';
    caption: string;
    outcomeLabel: string;
    focus: string[];
  } | null>(null);
  const [selectedSymbol, setSelectedSymbol] = useState<string | null>(null);

  const runData: RunData = useMemo(
    () => ({
      signals: data.signals,
      tickers: data.tickers,
      ew,
      watchlist: data.watchlist,
      portfolio: data.portfolio,
      generatedFrom: data.generatedFrom,
    }),
    [data, ew],
  );

  const model = getModel(config.modelKey);
  const outcome = model.outcomes.find((o) => o.key === config.outcomeKey);

  function onChange(patch: Partial<LabConfig>) {
    setConfig((prev) => {
      const next = { ...prev, ...patch };
      if (patch.modelKey && patch.modelKey !== prev.modelKey) {
        const m = getModel(patch.modelKey);
        const firstRunnable = m.outcomes.find((o) => o.runnable) ?? m.outcomes[0];
        next.outcomeKey = firstRunnable.key;
        next.verticals = [];
      }
      return next;
    });
  }

  function onRun() {
    const result = buildRun(config, runData);
    setRun(result);
    setRunMeta({
      id: newRunId(),
      startedAt: new Date().toISOString(),
      modelKey: model.key,
      modelName: model.name,
      family: model.family,
      caption: model.runCaption,
      outcomeLabel: outcome?.label ?? config.outcomeKey,
      focus: [...(config.domainFocus ?? [])],
    });
    setSelectedSymbol(null);
    setNonce((n) => n + 1);
    setPhase('running');
  }

  function onRunComplete() {
    if (!run || !runMeta) return;
    saveRun({
      id: runMeta.id,
      at: runMeta.startedAt,
      modelKey: runMeta.modelKey,
      modelName: runMeta.modelName,
      outcomeLabel: runMeta.outcomeLabel,
      universeLabel: run.summary.universeLabel,
      reviewed: run.summary.reviewed,
      surfaced: run.summary.surfaced,
      version: run.summary.version,
      config,
    });
    setPhase('results');
  }

  function onReplay(cfg: LabConfig) {
    setConfig(cfg);
    setRun(null);
    setRunMeta(null);
    setSelectedSymbol(null);
    setPhase('configure');
    setView('lab');
  }

  const engineNote = ew.unavailable
    ? 'The latest run could not be loaded right now.'
    : ew.demo
      ? 'The names shown for it are an illustrative set.'
      : 'This page shows the latest logged run.';

  const bottom = 'pb-[calc(env(safe-area-inset-bottom)+6rem)] xl:pb-10';

  if (view !== 'lab') {
    return (
      <div className={`mx-auto w-full max-w-3xl pt-1 ${bottom}`}>
        <div className="mb-3">
          <PageHeader
            title={view === 'previous' ? 'Previous runs' : 'Models and methods'}
            sub={view === 'previous' ? 'Saved on this device.' : undefined}
            onBack={() => setView('lab')}
          />
        </div>
        {view === 'previous' ? <PreviousRuns onReplay={onReplay} /> : <ModelsView titled={false} />}
      </div>
    );
  }

  const question = (
    <div className="space-y-3">
      {/* What the engine is today. It is off (EMERGING_WINNER_HAS_RUN), so nothing here says it scans. */}
      <Notice
        kind="caution"
        headline="Built, not switched on"
        lines={['It has not scored a real company.', 'It is not scanning the market.', engineNote]}
      />

      <ConfigurePanel config={config} data={runData} onChange={onChange} onRun={onRun} running={phase === 'running'} />

      <ListCard label="More about the models">
        <MenuRow name="Previous runs" onOpen={() => setView('previous')} />
        <MenuRow name="Models and methods" onOpen={() => setView('methods')} />
        <MenuRow name="Why this model?" onOpen={() => setWhyOpen(true)} dialog />
      </ListCard>

      <p className="text-xs leading-relaxed text-ink-3">
        Research only. Models inform; the fixed rules decide.{' '}
        <button
          type="button"
          onClick={() => setHowOpen(true)}
          aria-haspopup="dialog"
          className="-my-[calc((44px-1lh)/2)] inline-block py-[calc((44px-1lh)/2)] text-blue-info underline underline-offset-2 hover:text-ink"
        >
          How it works
        </button>
      </p>
    </div>
  );

  return (
    <div className={`mx-auto w-full max-w-6xl pt-1 ${bottom}`}>
      <div className="mb-3">
        <PageHeader title="AI models" />
      </div>

      {run ? (
        <div className="grid grid-cols-1 gap-3 lg:grid-cols-[minmax(0,26rem)_minmax(0,1fr)] lg:items-start">
          {question}
          <div className="space-y-3">
            <RunTimeline
              key={`run-${nonce}`}
              run={run}
              mode={phase === 'results' ? 'completed' : 'live'}
              modelName={runMeta ? runMeta.modelName : model.name}
              family={runMeta ? runMeta.family : model.family}
              caption={runMeta ? runMeta.caption : model.runCaption}
              runId={runMeta?.id ?? null}
              startedAt={runMeta?.startedAt ?? null}
              onDone={onRunComplete}
            />
            <ResultsView
              run={phase === 'results' ? run : null}
              pending={phase === 'running'}
              focus={runMeta?.focus ?? []}
              rankLabel={runMeta?.outcomeLabel}
              selectedSymbol={selectedSymbol}
              onSelectSymbol={setSelectedSymbol}
            />
          </div>
        </div>
      ) : (
        <div className="max-w-xl">{question}</div>
      )}

      {phase === 'results' && run ? (
        <>
          <RunBoard run={run} focus={runMeta?.focus ?? []} selectedSymbol={selectedSymbol} onSelect={setSelectedSymbol} />
          {/* The reveal: does this engine actually predict success? Backtest evidence for the
              model just run - every number from model-evidence.json. */}
          <ModelVerdict />
        </>
      ) : null}

      <Sheet open={whyOpen} title={`Why ${model.name}?`} onClose={() => setWhyOpen(false)}>
        <AboutModel model={model} engineVersion={ew.engine_version} />
      </Sheet>

      <Sheet open={howOpen} title="How it works" onClose={() => setHowOpen(false)}>
        <div className="space-y-2 text-sub text-ink-2">
          <p>The winner classifier is trained on real historical outcomes.</p>
          <p>Its backtest set runs 2016 to 2025 and is survivor-biased: delisted companies are still missing.</p>
          <p>Government contracts, insider flow and sponsorship, and adoption data are not in yet.</p>
          <p>
            Those read <span className="font-mono text-xs">unavailable</span> rather than a guessed value.
          </p>
          <p>A run replays the pipeline over the loaded data, step by step, and every number comes from that run.</p>
        </div>
      </Sheet>
    </div>
  );
}
