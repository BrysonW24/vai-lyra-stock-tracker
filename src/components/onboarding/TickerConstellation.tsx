'use client';

import { TickerLogo } from '@/components/TickerLogo';

const SECTORS = [
  { name: 'Semiconductors', tickers: ['NVDA', 'AMD', 'AVGO'] },
  { name: 'Mega-cap', tickers: ['AAPL', 'MSFT', 'GOOGL'] },
  { name: 'Cloud', tickers: ['SNOW', 'CRM', 'NET'] },
  { name: 'Cybersecurity', tickers: ['CRWD', 'PANW', 'S'] },
  { name: 'AI infra', tickers: ['SMCI', 'ANET', 'TSM'] },
] as const;

/** Example names grouped in normal document flow so every label stays readable at every width. */
export function TickerConstellation() {
  return (
    <div className="grid w-full grid-cols-2 gap-2 sm:grid-cols-3" aria-label="Example market names by sector">
      {SECTORS.map((sector) => (
        <div key={sector.name} className="terminal-panel min-w-0 rounded-panel p-2.5">
          <p className="mb-2 text-xs font-semibold text-ink-title">{sector.name}</p>
          <div className="flex flex-wrap gap-1.5">
            {sector.tickers.map((ticker) => (
              <span key={ticker} className="inline-flex items-center gap-1 rounded-full border border-line bg-well px-2 py-1 font-mono text-xs text-ink-title">
                <TickerLogo symbol={ticker} size={14} />
                {ticker}
              </span>
            ))}
          </div>
        </div>
      ))}
    </div>
  );
}
