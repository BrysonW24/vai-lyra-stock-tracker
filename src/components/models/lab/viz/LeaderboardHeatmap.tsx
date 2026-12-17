'use client';

import type { LabResult } from '@/lib/models/lab';
import type { EWDomain } from '@/lib/emerging-winner/types';
import { shortDomain, scoreColor } from './scale';

/**
 * LeaderboardHeatmap - the whole run in one grid. Rows = ranked names, columns = the 10
 * domains, cell colour = that domain's real 0-100 score. `unavailable` cells are drawn as an explicit
 * hollow slash, never a colour, so a data gap is visible as a gap. Scan 20 names and the pattern of
 * strength/weakness across domains pops out. Click a row to inspect it; focus columns are tinted.
 */

const MAX_ROWS = 24;

function Cell({ domain, focus }: { domain: EWDomain | undefined; focus: boolean }) {
  const covered = domain && domain.coverage !== 'unavailable' && domain.score != null;
  if (!covered) {
    return (
      <div
        className="flex h-6 items-center justify-center rounded-[3px] border border-ink/5 bg-ink/[0.015]"
        title={domain ? `${domain.label}: unavailable` : 'unavailable'}
      >
        <span className="text-xs text-ink-dim">/</span>
      </div>
    );
  }
  const score = Math.round(domain!.score ?? 0);
  return (
    <div
      className={`flex h-6 items-center justify-center rounded-[3px] ${focus ? 'ring-1 ring-blue-info/60' : ''}`}
      style={{ backgroundColor: scoreColor(score) }}
      title={`${domain!.label}: ${score}`}
    >
      <span className={`text-xs font-semibold ${score < 15 ? 'text-white' : 'text-black'}`}>{score}</span>
    </div>
  );
}

export function LeaderboardHeatmap({
  results,
  focus = [],
  selectedSymbol,
  onSelect,
}: {
  results: LabResult[];
  focus?: string[];
  selectedSymbol?: string;
  onSelect?: (r: LabResult) => void;
}) {
  const rows = results.filter((r) => r.ew).slice(0, MAX_ROWS);
  if (!rows.length) return null;
  const domainOrder = rows[0].ew!.domains.map((d) => ({ key: d.key, label: d.label }));
  const gridCols = `5.5rem repeat(${domainOrder.length}, minmax(1.7rem, 1fr))`;

  return (
    <div className="overflow-x-auto">
      <div className="min-w-[36rem]">
        {/* Header */}
        <div className="grid items-end gap-1 pb-1" style={{ gridTemplateColumns: gridCols }}>
          <span className="text-xs font-semibold uppercase tracking-wide text-ink-3">Name</span>
          {domainOrder.map((d) => (
            <span
              key={d.key}
              className={`text-center text-xs leading-tight ${focus.includes(d.key) ? 'font-bold text-blue-info' : 'text-ink-3'}`}
              title={d.label}
            >
              {shortDomain(d.key, d.label)}
            </span>
          ))}
        </div>

        {/* Rows */}
        <div className="space-y-1">
          {rows.map((r) => {
            const byKey = new Map(r.ew!.domains.map((d) => [d.key, d]));
            const active = r.symbol === selectedSymbol;
            return (
              <button
                key={r.symbol}
                type="button"
                onClick={() => onSelect?.(r)}
                className={`grid min-h-11 w-full items-center gap-1 rounded-md px-1 py-0.5 text-left transition md:min-h-7 md:[@media(pointer:coarse)]:min-h-11 ${
                  active ? 'bg-blue-info/[0.12] ring-1 ring-blue-info/40' : 'hover:bg-ink/[0.04]'
                }`}
                style={{ gridTemplateColumns: gridCols }}
              >
                <span className="flex items-baseline gap-1 truncate">
                  <span className="text-xs font-semibold text-ink-title">{r.symbol}</span>
                  <span className="font-mono text-xs text-ink-3">{r.headlineValue}</span>
                </span>
                {domainOrder.map((d) => (
                  <Cell key={d.key} domain={byKey.get(d.key)} focus={focus.includes(d.key)} />
                ))}
              </button>
            );
          })}
        </div>
      </div>
      {results.filter((r) => r.ew).length > MAX_ROWS ? (
        <p className="mt-1.5 text-xs text-ink-dim">
          Showing the top {MAX_ROWS} of {results.filter((r) => r.ew).length} ranked names.
        </p>
      ) : null}
    </div>
  );
}
