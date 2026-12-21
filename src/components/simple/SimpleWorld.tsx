'use client';

import { useEffect, useState } from 'react';
import { Globe } from 'lucide-react';
import { PlainRow, TextAction } from '@/components/ScreenKit';
import { SimpleEmpty, SimpleSection } from '@/components/simple/SimpleSection';
import { sydneyReadTime, worldRowLine, type RecordedWorldCard, type WorldCard, type WorldCardRow } from '@/lib/world/text';

/**
 * The states the card tells apart: still asking, nothing stored or recorded, could not read, the board
 * as read, and (when no board is stored) each region's recorded close.
 */
export type WorldRead =
  | { status: 'loading' }
  | { status: 'empty' }
  | { status: 'failed' }
  | { status: 'stored'; card: WorldCard }
  | { status: 'recorded'; card: RecordedWorldCard };

/** The regions a stored board has, so the loading card holds the same height. */
const PLACEHOLDER_ROWS = 4;
const READ_TIMEOUT_MS = 8_000;

function isCard(value: unknown): value is WorldCard {
  if (!value || typeof value !== 'object') return false;
  const card = value as Partial<WorldCard>;
  return typeof card.asOf === 'string' && typeof card.freshUntil === 'string' && Array.isArray(card.rows);
}

function isRecordedCard(value: unknown): value is RecordedWorldCard {
  return Boolean(value) && typeof value === 'object' && Array.isArray((value as Partial<RecordedWorldCard>).rows);
}

/**
 * Home's World markets card. It mounts only while the reader has the card on (Home draws only the
 * widgets that are on), and only then asks for the board the store already holds: a card that is
 * off costs nothing. Try again asks once more.
 */
export function HomeWorld() {
  const [read, setRead] = useState<WorldRead>({ status: 'loading' });
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    const controller = new AbortController();
    const timer = window.setTimeout(() => {
      controller.abort();
      setRead({ status: 'failed' });
    }, READ_TIMEOUT_MS);
    async function load() {
      try {
        const response = await fetch('/api/updates/world', { signal: controller.signal, cache: 'no-store' });
        if (!response.ok) throw new Error('World board unavailable');
        const result: unknown = await response.json();
        const body = (result ?? {}) as { ok?: unknown; status?: unknown; card?: unknown };
        if (controller.signal.aborted) return;
        if (body.ok === true && body.status === 'empty') setRead({ status: 'empty' });
        else if (body.ok === true && body.status === 'stored' && isCard(body.card)) setRead({ status: 'stored', card: body.card });
        else if (body.ok === true && body.status === 'recorded' && isRecordedCard(body.card)) setRead({ status: 'recorded', card: body.card });
        else throw new Error('Unexpected world board answer');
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
    <SimpleWorld
      read={read}
      onRetry={() => {
        setRead({ status: 'loading' });
        setAttempt((n) => n + 1);
      }}
    />
  );
}

const FOOT = '-mx-[16px] border-t border-line px-[16px] py-2 text-xs text-ink-3';

function Rows({ rows, line }: { rows: WorldCardRow[]; line: (row: WorldCardRow) => string }) {
  return rows.length === 0 ? (
    <SimpleEmpty>The stored board has no market regions.</SimpleEmpty>
  ) : (
    <ul>
      {rows.map((row) => (
        <PlainRow key={row.region} name={row.label} value={row.change ?? undefined} tone={row.tone} second={line(row)} />
      ))}
    </ul>
  );
}

export function SimpleWorld({ read, onRetry, nowMs }: { read: WorldRead; onRetry?: () => void; nowMs?: number }) {
  const stored = read.status === 'stored' ? read.card : null;
  const recorded = read.status === 'recorded' ? read.card : null;
  const loading = read.status === 'loading';
  const now = nowMs ?? Date.now();
  return (
    <SimpleSection
      title="World markets"
      icon={Globe}
      group="discover"
      sub="Daily closes from Yahoo"
      href="/updates"
      linkLabel="Open Updates"
      rows={stored !== null || recorded !== null || loading}
    >
      {loading ? (
        // The same rows and foot as the board, blank, so Home does not jump when it arrives.
        <>
          <span className="sr-only">Reading the stored world board.</span>
          <ul aria-hidden data-world-placeholder>
            {Array.from({ length: PLACEHOLDER_ROWS }, (_, i) => (
              <li key={i} className="border-b border-line last:border-b-0">
                <div className="flex min-h-11 flex-col justify-center py-1.5">
                  <span className="text-sm font-semibold">
                    <span className="inline-block w-28 rounded bg-line/60">{' '}</span>
                  </span>
                  <span className="mt-0.5 block text-xs">
                    <span className="inline-block w-40 rounded bg-line/40">{' '}</span>
                  </span>
                </div>
              </li>
            ))}
          </ul>
          <p aria-hidden className={FOOT}>{' '}</p>
        </>
      ) : read.status === 'empty' ? (
        <SimpleEmpty>No closes stored or recorded yet.</SimpleEmpty>
      ) : read.status === 'failed' ? (
        <div className="space-y-1">
          <SimpleEmpty>Could not read the stored world board.</SimpleEmpty>
          {onRetry ? <TextAction label="Try again" onClick={onRetry} /> : null}
        </div>
      ) : recorded ? (
        // Finished sessions only: each row says its own close day, and there is no read time to give.
        <>
          <Rows rows={recorded.rows} line={(row) => (row.index ? `${row.index} · ${row.day}` : row.day)} />
          <p className={FOOT}>Recorded closes, each on its own day.</p>
        </>
      ) : stored ? (
        <>
          <Rows rows={stored.rows} line={(row) => worldRowLine(row, stored.freshUntil, now)} />
          <p className={FOOT}>
            Board read <time dateTime={stored.asOf}>{sydneyReadTime(stored.asOf, now)}</time> Sydney time.
          </p>
        </>
      ) : null}
    </SimpleSection>
  );
}
