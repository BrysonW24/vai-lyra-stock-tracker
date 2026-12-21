'use client';

import { useEffect, useState } from 'react';
import { Sunrise } from 'lucide-react';
import { HeadlineRow, TextAction } from '@/components/ScreenKit';
import { SimpleEmpty, SimpleSection } from '@/components/simple/SimpleSection';
import { briefingDayLabel, briefingHasStopped, type BriefingCard } from '@/lib/briefing';
import { sydneyDayTime } from '@/lib/models/lab-time';

/** The four states the card tells apart: still asking, nothing stored, could not read, and the briefing. */
export type BriefingRead = { status: 'loading' } | { status: 'empty' } | { status: 'failed' } | { status: 'stored'; briefing: BriefingCard };

/** Headlines a stored briefing shows here, so the loading card holds the same height. */
const PLACEHOLDER_ROWS = 3;
const READ_TIMEOUT_MS = 8_000;

function isCard(value: unknown): value is BriefingCard {
  if (!value || typeof value !== 'object') return false;
  const card = value as Partial<BriefingCard>;
  return typeof card.date === 'string' && typeof card.count === 'number' && Array.isArray(card.items);
}

/**
 * Home's Evening briefing card. It mounts only while the reader has the card on (Home draws only the
 * widgets that are on), and only then asks for the newest stored briefing: a card that is off costs
 * nothing. Try again asks once more.
 */
export function HomeEveningBriefing() {
  const [read, setRead] = useState<BriefingRead>({ status: 'loading' });
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    const controller = new AbortController();
    const timer = window.setTimeout(() => {
      controller.abort();
      setRead({ status: 'failed' });
    }, READ_TIMEOUT_MS);
    async function load() {
      try {
        const response = await fetch('/api/updates/briefing/latest', { signal: controller.signal, cache: 'no-store' });
        if (!response.ok) throw new Error('Briefing unavailable');
        const result: unknown = await response.json();
        const body = (result ?? {}) as { ok?: unknown; status?: unknown; briefing?: unknown };
        if (controller.signal.aborted) return;
        if (body.ok === true && body.status === 'empty') setRead({ status: 'empty' });
        else if (body.ok === true && body.status === 'stored' && isCard(body.briefing)) setRead({ status: 'stored', briefing: body.briefing });
        else throw new Error('Unexpected briefing answer');
      } catch {
        if (!controller.signal.aborted) setRead({ status: 'failed' });
      } finally {
        window.clearTimeout(timer);
      }
    }
    void load();
    return () => {
      window.clearTimeout(timer);
      controller.abort();
    };
  }, [attempt]);

  return (
    <SimpleEveningBriefing
      read={read}
      onRetry={() => {
        setRead({ status: 'loading' });
        setAttempt((n) => n + 1);
      }}
    />
  );
}

const FOOT = '-mx-[16px] border-t border-line px-[16px] py-2 text-xs text-ink-3';

export function SimpleEveningBriefing({ read, onRetry, nowMs }: { read: BriefingRead; onRetry?: () => void; nowMs?: number }) {
  const stored = read.status === 'stored' ? read.briefing : null;
  // As on Updates: a briefing more than four days old is not shown as the latest.
  const stopped = stored !== null && briefingHasStopped(stored.date, nowMs ?? Date.now());
  const loading = read.status === 'loading';
  return (
    <SimpleSection
      title="Evening briefing"
      icon={Sunrise}
      group="research"
      sub="Written by AI, checked against its sources"
      href="/briefing"
      linkLabel="Open the briefing"
      rows={loading || (stored !== null && !stopped)}
    >
      {loading ? (
        // The same rows and foot as the briefing, blank, so Home does not jump when it arrives.
        <>
          <span className="sr-only">Reading the latest stored briefing.</span>
          <ul aria-hidden data-briefing-placeholder>
            {Array.from({ length: PLACEHOLDER_ROWS }, (_, i) => (
              <li key={i} className="border-b border-line last:border-b-0">
                <div className="flex min-h-[52px] flex-col justify-center py-[8px]">
                  <span className="text-body font-semibold leading-[1.3]">
                    <span className="inline-block w-48 rounded bg-line/60">{' '}</span>
                  </span>
                  <span className="block text-xs">
                    <span className="inline-block w-32 rounded bg-line/40">{' '}</span>
                  </span>
                </div>
              </li>
            ))}
          </ul>
          <div aria-hidden data-briefing-placeholder-foot className={FOOT}>
            <p>{'\u00a0'}</p>
            <p>{'\u00a0'}</p>
          </div>
        </>
      ) : read.status === 'empty' ? (
        <SimpleEmpty>No briefing published yet.</SimpleEmpty>
      ) : read.status === 'failed' ? (
        <div className="space-y-1">
          <SimpleEmpty>Could not read the stored briefing.</SimpleEmpty>
          {onRetry ? <TextAction label="Try again" onClick={onRetry} /> : null}
        </div>
      ) : stored && stopped ? (
        <SimpleEmpty>None since {briefingDayLabel(stored.date)}.</SimpleEmpty>
      ) : stored ? (
        <>
          <ul>
            {stored.items.map((item) => (
              <HeadlineRow
                key={item.headline}
                title={item.headline}
                symbol={item.ticker || undefined}
                meta={[item.ticker, item.label, item.source].filter(Boolean).join(' · ')}
                href="/briefing"
              />
            ))}
          </ul>
          <div className={FOOT}>
            <p>
              {stored.generatedAt ? (
                <>
                  Published <time dateTime={stored.generatedAt}>{sydneyDayTime(stored.generatedAt)}</time> Sydney time.
                </>
              ) : (
                <>For {briefingDayLabel(stored.date)}.</>
              )}
            </p>
            <p>{stored.count === 1 ? '1 item, checked against its source.' : `${stored.count} items, each checked against its source.`}</p>
          </div>
        </>
      ) : null}
    </SimpleSection>
  );
}
