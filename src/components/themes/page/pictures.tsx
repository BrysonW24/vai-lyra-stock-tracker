/** Lyra's own small drawings for the quantum theme (quantum-second-2026-12-25.html). Nothing here is a figure. */
import { TILE } from './chart-look';

/** Two bits, each one thing or the other, beside two linked qubits that are a mix. */
export function Bits({ small = false }: { small?: boolean }) {
  return (
    <svg viewBox="0 0 300 100" aria-hidden className={`block w-full ${small ? TILE : 'h-[120px]'}`}>
      {([[20, 'fill-series-1', '0'], [80, 'fill-series-7', '1']] as const).map(([x, colour, digit]) => (
        <g key={digit}>
          <rect x={x} y={24} width={52} height={52} rx={8} className={colour} />
          <text x={x + 26} y={60} textAnchor="middle" className="fill-panel text-[28px] font-bold">{digit}</text>
        </g>
      ))}
      <path d="M206 50 H238" className="stroke-ink-3" strokeWidth={3} strokeDasharray="1 7" strokeLinecap="round" />
      {[178, 264].map((x) => (
        <g key={x}>
          <circle cx={x} cy={50} r={29} className="fill-series-1" />
          <path d={`M${x - 8} 22.1 A29 29 0 0 1 ${x + 8} 77.9 Q${x + 12} 58 ${x} 50 T${x - 8} 22.1`} className="fill-series-7" />
        </g>
      ))}
    </svg>
  );
}

/** A clock on a cloud, for time that is rented, beside the hanging gold plates of a real machine. */
export function RentedMachine({ small = false }: { small?: boolean }) {
  return (
    <svg viewBox="0 0 220 100" aria-hidden className={`block w-full ${small ? TILE : 'h-[110px]'}`}>
      <path d="M34 88 a24 24 0 0 1 -2 -47.9 a32 32 0 0 1 61 -8 a22 22 0 0 1 20 10 a23.5 23.5 0 0 1 -5 45.9 Z" className="fill-series-1" />
      <circle cx={70} cy={62} r={15} className="fill-panel" />
      <path d="M70 53 V62 L76 67" className="stroke-series-1" strokeWidth={3.5} strokeLinecap="round" strokeLinejoin="round" fill="none" />
      <rect x={138} y={8} width={66} height={82} rx={6} className="fill-ink" />
      <rect x={144} y={14} width={54} height={70} rx={2} className="fill-panel" />
      {[[22, 40], [36, 30], [50, 20], [62, 14]].map(([y, width]) => <rect key={y} x={171 - width / 2} y={y} width={width} height={4} rx={2} className="fill-series-4" />)}
      <path d="M156 26 V38 M186 26 V38 M161 40 V52 M181 40 V52 M165 54 V64 M177 54 V64" className="stroke-series-4" strokeWidth={2} />
      <rect x={165} y={68} width={12} height={10} rx={2} className="fill-series-7" />
    </svg>
  );
}

/** More of one kind: eighteen the same. Working well is another matter: eighteen, a few of them wrong. */
export function MeansDots({ good }: { good: boolean }) {
  const wrong = [3, 8, 16];
  return (
    <span aria-hidden className="mb-[8px] grid max-w-[116px] grid-cols-6 gap-[5px]">
      {Array.from({ length: 18 }, (_, at) => <span key={at} className={`aspect-square rounded-full ${good ? 'bg-series-1' : wrong.includes(at) ? 'bg-negative' : 'bg-line-strong'}`} />)}
    </span>
  );
}
