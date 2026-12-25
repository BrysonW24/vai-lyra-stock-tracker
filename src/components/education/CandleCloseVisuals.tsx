import { Sentences } from '@/components/Sentences';

/** The two candle pictures and the worked example on the "candle closes" topic. Every price in it is made up, and it says so. */
export function CandleCloseVisuals() {
  return (
      <div className="space-y-4 rounded-lg border border-line-strong bg-ground p-4">
        <div>
          <p className="text-xs font-semibold uppercase tracking-[0.14em] text-blue-info">
            Visual Concept 1: Timeframe Stitching (5m vs 1m)
          </p>
          <p className="mt-1 text-xs text-ink-2">
            One 5-minute candle represents five consecutive 1-minute candles stitched together.
          </p>
          <div className="mt-3 flex flex-col items-center rounded bg-panel p-3">
            <svg viewBox="0 0 400 145" className="w-full max-w-[360px] overflow-visible">
              <line x1="10" y1="110" x2="390" y2="110" stroke="#1b2530" strokeDasharray="3" />
              <g transform="translate(10, 0)">
                <line x1="30" y1="40" x2="30" y2="120" stroke="#43d18b" strokeWidth="1.5" />
                <rect x="23" y="50" width="14" height="50" fill="#43d18b" rx="2" />
                <text x="30" y="130" textAnchor="middle" className="font-mono text-xs fill-ink-3">00:20</text>
                <line x1="80" y1="60" x2="80" y2="110" stroke="#ff6b6b" strokeWidth="1.5" />
                <rect x="73" y="70" width="14" height="30" fill="#ff6b6b" rx="2" />
                <text x="80" y="130" textAnchor="middle" className="font-mono text-xs fill-ink-3">00:21</text>
                <line x1="130" y1="30" x2="130" y2="90" stroke="#43d18b" strokeWidth="1.5" />
                <rect x="123" y="40" width="14" height="40" fill="#43d18b" rx="2" />
                <text x="130" y="130" textAnchor="middle" className="font-mono text-xs fill-ink-3">00:22</text>
                <line x1="180" y1="20" x2="180" y2="70" stroke="#43d18b" strokeWidth="1.5" />
                <rect x="173" y="25" width="14" height="35" fill="#43d18b" rx="2" />
                <text x="180" y="130" textAnchor="middle" className="font-mono text-xs fill-ink-3">00:23</text>
                <line x1="230" y1="10" x2="230" y2="50" stroke="#ff6b6b" strokeWidth="1.5" />
                <rect x="223" y="15" width="14" height="25" fill="#ff6b6b" rx="2" />
                <text x="230" y="130" textAnchor="middle" className="font-mono text-xs fill-ink-3">00:24</text>
              </g>
              <path d="M 35 15 L 10 15 L 10 5 L 260 5 L 260 15 L 235 15" fill="none" stroke="#263241" strokeWidth="1.5" transform="translate(10, 0)" />
              <line x1="145" y1="5" x2="145" y2="0" stroke="#263241" strokeWidth="1.5" />
              <path d="M 285 60 L 305 60" stroke="#f3a33a" strokeWidth="2" markerEnd="url(#arrow)" />
              <defs>
                <marker id="arrow" viewBox="0 0 10 10" refX="5" refY="5" markerWidth="6" markerHeight="6" orient="auto-start-reverse">
                  <path d="M 0 0 L 10 5 L 0 10 z" fill="#f3a33a" />
                </marker>
              </defs>
              <g transform="translate(320, 0)">
                <line x1="30" y1="10" x2="30" y2="120" stroke="#43d18b" strokeWidth="2.5" />
                <rect x="20" y="30" width="20" height="70" fill="#43d18b" rx="2" />
                <text x="30" y="130" textAnchor="middle" className="font-mono text-xs font-bold fill-blue-info">5m Close</text>
              </g>
            </svg>
          </div>
        </div>
        <div className="border-t border-line pt-3">
          <p className="text-xs font-semibold uppercase tracking-[0.14em] text-blue-info">
            Visual Concept 2: Bullish Reclaim vs. Fakeout Wick
          </p>
          <p className="mt-1 text-xs text-ink-2">
            <Sentences plain headline="A candle tells the truth only when it closes." lines={['Compare these two scenarios:']} />
          </p>
          <div className="mt-3 grid grid-cols-2 gap-2">
            <div className="flex flex-col items-center rounded bg-panel p-2 text-center">
              <p className="font-mono text-xs font-bold text-positive">Scenario A: Bullish Close</p>
              <p className="text-xs text-ink-3 mt-0.5">Buyers sustain control</p>
              <svg viewBox="0 0 140 140" className="w-full max-w-[100px] mt-2 overflow-visible">
                <line x1="10" y1="50" x2="130" y2="50" stroke="#f3a33a" strokeDasharray="2" />
                <text x="135" y="53" className="font-mono text-xs fill-blue-info">Reclaim ($204)</text>
                <line x1="70" y1="15" x2="70" y2="120" stroke="#43d18b" strokeWidth="2" />
                <rect x="55" y="30" width="30" height="70" fill="#43d18b" rx="2" />
                <circle cx="70" cy="30" r="3" fill="#43d18b" />
                <text x="92" y="33" className="font-mono text-xs fill-ink-title">Close</text>
                <text x="92" y="103" className="font-mono text-xs fill-ink-2">Open</text>
              </svg>
              <p className="text-xs text-ink-2 mt-1.5 leading-tight">
                Price closes near the high and holds above the reclaim zone.
              </p>
            </div>
            <div className="flex flex-col items-center rounded bg-panel p-2 text-center">
              <p className="font-mono text-xs font-bold text-negative">Scenario B: Fakeout Wick</p>
              <p className="text-xs text-ink-3 mt-0.5">Sellers reject the spike</p>
              <svg viewBox="0 0 140 140" className="w-full max-w-[100px] mt-2 overflow-visible">
                <line x1="10" y1="50" x2="130" y2="50" stroke="#f3a33a" strokeDasharray="2" />
                <text x="135" y="53" className="font-mono text-xs fill-blue-info">Reclaim ($204)</text>
                <line x1="70" y1="15" x2="70" y2="120" stroke="#ff6b6b" strokeWidth="2" />
                <rect x="55" y="70" width="30" height="30" fill="#ff6b6b" rx="2" />
                <circle cx="70" cy="70" r="3" fill="#ff6b6b" />
                <path d="M 70 15 L 85 15" stroke="#8190a0" strokeWidth="0.8" />
                <text x="90" y="18" className="font-mono text-xs fill-ink-3">Spike (High)</text>
                <text x="92" y="73" className="font-mono text-xs fill-ink-title">Close</text>
                <text x="92" y="103" className="font-mono text-xs fill-ink-2">Open</text>
              </svg>
              <p className="text-xs text-ink-2 mt-1.5 leading-tight">
                Price wicks up to test reclaim but closes back down near the lows.
              </p>
            </div>
          </div>
          <p className="mt-2 text-xs text-ink-3">The $204 level is made up, to show the two shapes.</p>
        </div>
        <div className="border-t border-line pt-3">
          <p className="text-sub font-semibold text-ink">
            A made-up example
          </p>
          <p className="mt-1 text-xs text-ink-3">No real share, day or price: the figures are invented to show the idea.</p>
          <div className="mt-2 space-y-1.5 font-mono text-xs text-ink-2 leading-normal">
            <p>
              <Sentences
                plain
                headline={<>• <span className="text-ink-title font-bold">The reversal:</span> A share falls to $195, then holds $200 on the next dip, which makes a higher low.</>}
                lines={['It bounces to $205, testing a level it had lost.']}
              />
            </p>
            <p>
              <Sentences
                plain
                headline={<>• <span className="text-ink-title font-bold">The confirmation:</span> Chasing the first 1m candle, seconds after it starts, is a guess.</>}
                lines={['Waiting for the 5m candle to close above $205 shows whether the higher low held.']}
              />
            </p>
          </div>
        </div>
      </div>
  );
}
