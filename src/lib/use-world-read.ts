'use client';

import { useEffect, useState } from 'react';
import type { RecordedWorldCard, WorldCard } from '@/lib/world/text';

/**
 * The states a world card tells apart: still asking, nothing stored or recorded, could not read, the board
 * as read, and (when no board is stored) each region's recorded close.
 */
export type WorldRead =
  | { status: 'loading' }
  | { status: 'empty' }
  | { status: 'failed' }
  | { status: 'stored'; card: WorldCard }
  | { status: 'recorded'; card: RecordedWorldCard };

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
 * The stored world board, asked for once by the Home card that shows it: a card that is off asks for
 * nothing. `retry` asks once more.
 */
export function useWorldRead(): { read: WorldRead; retry: () => void } {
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

  return {
    read,
    retry: () => {
      setRead({ status: 'loading' });
      setAttempt((n) => n + 1);
    },
  };
}
