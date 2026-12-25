'use client';

import { Chips } from '@/components/ScreenKitForms';
import { Notice, SourceLine } from '@/components/ScreenKit';
import { FlaskConical } from 'lucide-react';
import { useBookSymbols } from '@/components/briefing/useDeviceSymbols';
import type { BriefingBook } from '@/lib/updates/book';

import { useCallback, useMemo, useState } from 'react';
import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import { DEMO_FINDINGS } from '@/lib/findings/demo-findings';
import { FEED_SECTION_LABELS, type DrawerStackItem, type FeedSection, type Finding } from '@/lib/findings/types';
import { openInAddress, parseStack } from '@/lib/findings/stack';
import { FindingCard } from './FindingCard';
import { InvestigationDrawerStack } from './InvestigationDrawerStack';
import { NewestFinding } from './NewestFinding';

/**
 * The /findings feed - what Lyra found. Ranked findings in one list, in the order of their groups, each
 * a tappable row that opens the nested investigation drawer (finding -> evidence -> source record ->
 * entity -> connected pattern). The whole drawer stack is persisted in the URL (?inv=) so an
 * investigation is shareable and survives reload. Phase 1 runs on demo findings to prove the model.
 * Distinct from /intelligence (the market-news feed) - this is the causal-chain investigation surface.
 */

const SECTION_ORDER: FeedSection[] = [
  'paper_bot_queue',
  'government_backed',
  'theme_acceleration',
  'accumulation',
  'supply_chain_bottleneck',
  'portfolio_impact',
  'watchlist_movement',
  'top_signal',
];

function sectionFor(f: Finding): FeedSection {
  if (f.state === 'Paper-bot research queue') return 'paper_bot_queue';
  if (f.type === 'government_contract' || f.evidence.some((e) => e.sourceType === 'government_contract')) return 'government_backed';
  if (f.type === 'theme_breakout') return 'theme_acceleration';
  if (f.type === 'investor_move') return 'accumulation';
  if (f.type === 'portfolio_risk') return 'portfolio_impact';
  return 'top_signal';
}

function deriveTitle(finding: Finding | null, item: DrawerStackItem): string {
  if (!finding) return item.id;
  if (item.type === 'genui') return 'Generated view';
  if (item.type === 'finding') return finding.symbol || finding.title;
  if (item.type === 'evidence' || item.type === 'source_record') {
    return finding.evidence.find((e) => e.id === item.id)?.sourceName ?? item.id;
  }
  const ent = finding.entities.find((e) => e.id === item.id);
  if (ent) return ent.name;
  return finding.risks.find((r) => r.id === item.id)?.label ?? item.id;
}

export function FindingsFeed({ findings, book, statusesUnavailable = false }: { findings?: Finding[]; book?: BriefingBook; /** Saved statuses could not be read, so dismissed findings may be back. */ statusesUnavailable?: boolean }) {
  const router = useRouter();
  const pathname = usePathname();
  const params = useSearchParams();

  // Live findings projected from notification_events when present; demo fixtures otherwise.
  const isLive = Boolean(findings && findings.length);
  const all = useMemo(() => (isLive ? (findings as Finding[]) : DEMO_FINDINGS), [isLive, findings]);

  const stack = useMemo(() => parseStack(params.get('inv')), [params]);
  const activeFindingId = stack.find((s) => s.type === 'finding')?.id;
  const activeFinding = useMemo(
    () => (activeFindingId ? all.find((f) => f.id === activeFindingId) ?? null : null),
    [activeFindingId, all],
  );

  const setStack = useCallback((next: DrawerStackItem[]) => openInAddress(pathname, next), [pathname]);

  const openFinding = useCallback((id: string) => setStack([{ type: 'finding', id }]), [setStack]);
  const push = useCallback((item: DrawerStackItem) => setStack([...stack, item]), [setStack, stack]);
  const back = useCallback(() => setStack(stack.slice(0, -1)), [setStack, stack]);
  const close = useCallback(() => setStack([]), [setStack]);

  const symbols = useBookSymbols(book);
  const [selection, setSelection] = useState('all');
  const groups = useMemo(
    () =>
      SECTION_ORDER.map((sec) => ({ sec, findings: all.filter((f) => sectionFor(f) === sec) })).filter(
        (g) => g.findings.length > 0,
      ),
    [all],
  );

  const options = [
    {value:'all', label:'All'},
    ...(isLive && symbols.length ? [{value:'mine', label:'My names'}] : []),
    ...groups.map(({sec}) => ({value:sec, label:FEED_SECTION_LABELS[sec]})),
  ];
  const filter = options.some((option) => option.value === selection) ? selection : 'all';
  const visible = groups
    .filter(({sec}) => filter === 'all' || filter === 'mine' || sec === filter)
    .map(({sec, findings: rows}) => ({ sec, findings: filter === 'mine' ? rows.filter((f) => f.symbol && symbols.includes(f.symbol)) : rows }))
    .filter((section) => section.findings.length > 0);

  const titledStack = useMemo(() => stack.map((item) => ({ ...item, title: deriveTitle(activeFinding, item) })), [stack, activeFinding]);

  return (
    <div className="space-y-4 pb-28 xl:pb-6">
      {/* Examples come first on the screen, so nothing here reads as found for this person. */}
      {!isLive && (
        <Notice
          kind="caution"
          icon={FlaskConical}
          headline="Example findings"
          lines={['Lyra has not written real findings for you yet.', 'These show the shape.']}
        />
      )}
      {isLive && statusesUnavailable && (
        <Notice
          kind="caution"
          headline="Your saved statuses could not be loaded"
          lines={['Findings you dismissed or set a status on may show here as new.', 'Reload in a minute.']}
        />
      )}
      {/* The reader's own findings lead with their count; it does not follow the chips. */}
      {isLive ? <NewestFinding findings={all} symbols={symbols} /> : null}
      <Chips label="Findings" value={filter} options={options} onChange={setSelection} />
      {!visible.length && <p role="status" className="text-sub text-ink-2">No findings for your names in this read.</p>}
      {/* One list, as the render draws it, in the groups' order: a chip above picks one group. */}
      {visible.length ? (
        <ul className="terminal-panel rounded-panel px-4">
          {visible.flatMap(({ findings: rows }) => rows).map((f) => (
            <li key={f.id} className="border-b border-line last:border-b-0">
              <FindingCard finding={f} onOpen={openFinding} sample={!isLive} />
            </li>
          ))}
        </ul>
      ) : null}
      {/* The render's foot line. A reader's own findings come from their alerts, whose scores are the alert's own, not today's scan; the examples come from nowhere real. */}
      <SourceLine words={isLive ? 'Built from your alerts' : 'Examples written by hand'} />

      <InvestigationDrawerStack
        finding={activeFinding}
        stack={titledStack}
        onPush={push}
        onBack={back}
        onClose={close}
        enableLifecycle={isLive}
        example={!isLive}
        onLifecycleChange={() => {
          close();
          router.refresh();
        }}
      />
    </div>
  );
}
