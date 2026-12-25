/** Lyra's own small drawings, one for what each theme is. Nothing here is a figure. */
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

/** Attacks stopped at a shield, with a computer and its cloud behind it. Lyra's own drawing. */
export function Shield({ small = false }: { small?: boolean }) {
  const hits = [[14, 40, 6, 52], [34, 70, 7, 71], [10, 100, 5, 91], [58, 46, 5, 55], [62, 98, 6, 89]] as const;
  return (
    <svg viewBox="0 0 300 142" aria-hidden className={`block w-full ${small ? TILE : 'h-[180px]'}`}>
      <g transform={small ? undefined : 'translate(0 10)'}>
        {hits.map(([cx, cy, r, end]) => (
          <g key={`${cx}-${cy}`}>
            <path d={`M${cx + 9} ${cy} L104 ${end}`} className="stroke-negative" strokeWidth={1.6} strokeDasharray="3 5" strokeLinecap="round" fill="none" opacity={0.7} />
            <circle cx={cx} cy={cy} r={r} className="fill-negative" />
            <path d={`M${cx - r * 0.4} ${cy - r * 0.4} L${cx + r * 0.4} ${cy + r * 0.4} M${cx + r * 0.4} ${cy - r * 0.4} L${cx - r * 0.4} ${cy + r * 0.4}`} className="stroke-panel" strokeWidth={1.6} strokeLinecap="round" />
          </g>
        ))}
        <path d="M142 16 L106 30 V72 C106 104 124 120 142 129 C160 120 178 104 178 72 V30 Z" className="fill-series-1" />
        <rect x={126} y={66} width={32} height={27} rx={5} className="fill-panel" />
        <path d="M132 66 V57 a10 10 0 0 1 20 0 V66" className="stroke-panel" strokeWidth={5} strokeLinecap="round" fill="none" />
        <circle cx={142} cy={78} r={3.5} className="fill-series-1" />
        <rect x={140.6} y={79} width={2.8} height={8} rx={1} className="fill-series-1" />
        <rect x={206} y={62} width={72} height={46} rx={5} className="fill-ink" />
        <rect x={210} y={66} width={64} height={38} rx={2} className="fill-series-3" />
        <rect x={198} y={110} width={88} height={6} rx={3} className="fill-line-strong" />
        {[[72, 34], [80, 48], [88, 26], [96, 42]].map(([top, width]) => <rect key={top} x={216} y={top} width={width} height={4} rx={2} className="fill-panel" opacity={0.85} />)}
        <path d="M222 48 a11 11 0 0 1 2 -21.5 a15 15 0 0 1 28.5 3 a9.5 9.5 0 0 1 1.5 18.5 Z" className="fill-series-7" />
      </g>
    </svg>
  );
}

/** A silicon disc, one chip cut from it, and one of that chip's switches: each a closer look at the one before. */
export function ChipDisc({ small = false }: { small?: boolean }) {
  const cells = [-4, -3, -2, -1, 0, 1, 2, 3, 4].flatMap((row) => [-4, -3, -2, -1, 0, 1, 2, 3, 4].map((column) => [column, row] as const)).filter(([column, row]) => Math.hypot(column, row) < 4.4);
  return (
    <svg viewBox="0 0 300 120" aria-hidden className={`block w-full ${small ? TILE : 'h-[140px] lg:h-[200px]'}`}>
      <circle cx={62} cy={60} r={56} className="fill-well stroke-line-strong" strokeWidth={2.5} />
      {cells.map(([column, row]) => <rect key={`${column} ${row}`} x={62 + column * 11 - 4.5} y={60 + row * 11 - 4.5} width={9} height={9} rx={1} className={column === 3 && row === 0 ? 'fill-series-2' : 'fill-series-1'} opacity={column === 3 && row === 0 ? 1 : 0.5} />)}
      <path d="M100 55 L138 24 M100 65 L138 96" className="stroke-series-2" strokeWidth={1.5} strokeDasharray="3 4" />
      {[30, 42, 54, 66, 78, 90].map((at) => <path key={at} d={`M130 ${at} H206 M${138 + ((at - 30) / 12) * 12} 18 V102`} className="stroke-line-strong" strokeWidth={4} />)}
      <rect x={136} y={24} width={64} height={72} rx={5} className="fill-ink" />
      <rect x={142} y={31} width={22} height={20} rx={2} className="fill-series-1" /><rect x={168} y={31} width={26} height={10} rx={2} className="fill-series-3" /><rect x={168} y={44} width={26} height={9} rx={2} className="fill-series-4" />
      <rect x={142} y={56} width={36} height={15} rx={2} className="fill-series-7" /><rect x={142} y={75} width={16} height={14} rx={2} className="fill-series-3" /><rect x={162} y={75} width={32} height={14} rx={2} className="fill-series-1" />
      <path d="M178 58 L226 34 M178 69 L226 86" className="stroke-series-7" strokeWidth={1.5} strokeDasharray="3 4" />
      <circle cx={254} cy={60} r={38} className="fill-panel stroke-series-7" strokeWidth={2.5} />
      <rect x={243} y={42} width={22} height={10} rx={2} className="fill-series-7" /><rect x={226} y={61} width={20} height={15} rx={2} className="fill-series-1" /><rect x={262} y={61} width={20} height={15} rx={2} className="fill-series-1" />
      <path d="M236 68.5 H270 M265 63.5 L271 68.5 L265 73.5" className="stroke-series-2" strokeWidth={2.5} strokeLinecap="round" strokeLinejoin="round" fill="none" />
    </svg>
  );
}

/** A robot arm picking boxes off a belt: its brain in the cabinet, muscles in the joints, eyes above the hand. */
export function RobotArm({ small = false }: { small?: boolean }) {
  return (
    <svg viewBox="0 0 310 160" aria-hidden className={`block w-full ${small ? TILE : 'h-[160px] lg:h-[210px]'}`}>
      <path d="M2 156 H308" className="stroke-line-strong" strokeWidth={3} strokeLinecap="round" />
      <rect x={8} y={100} width={42} height={55} rx={5} className="fill-series-7" />
      <path d="M16 112 H42 M16 121 H42 M16 130 H42" className="stroke-panel" strokeWidth={3} strokeLinecap="round" opacity={0.7} />
      <circle cx={20} cy={145} r={3} className="fill-panel" /><circle cx={30} cy={145} r={3} className="fill-panel" opacity={0.6} />
      <path d="M50 146 C62 146 62 150 74 150" className="stroke-series-7" strokeWidth={3} strokeLinecap="round" fill="none" />
      <path d="M178 80 L186 80 L230 138 L188 138 Z" className="fill-series-3" opacity={0.2} />
      <rect x={68} y={138} width={52} height={17} rx={5} className="fill-series-1" />
      <path d="M94 146 V112" className="stroke-series-1" strokeWidth={26} />
      <path d="M94 112 L140 44 L214 66" className="stroke-series-1" strokeWidth={17} strokeLinecap="round" strokeLinejoin="round" fill="none" />
      <path d="M94 112 L140 44 L214 66" className="stroke-panel" strokeWidth={3} strokeLinecap="round" strokeLinejoin="round" fill="none" opacity={0.35} />
      {([[94, 112, 16], [140, 44, 14], [214, 66, 10]] as const).map(([cx, cy, r]) => <g key={cx}><circle cx={cx} cy={cy} r={r} className="fill-series-2" /><circle cx={cx} cy={cy} r={r * 0.42} className="fill-panel" /></g>)}
      <rect x={170} y={68} width={20} height={15} rx={4} className="fill-ink" /><circle cx={180} cy={76} r={4.5} className="fill-series-3" />
      <path d="M214 72 V92" className="stroke-ink" strokeWidth={6} strokeLinecap="round" /><path d="M202 104 V94 H226 V104" className="stroke-ink" strokeWidth={5} strokeLinecap="round" strokeLinejoin="round" fill="none" />
      <rect x={204} y={100} width={20} height={20} rx={3} className="fill-series-4" /><rect x={254} y={118} width={22} height={20} rx={3} className="fill-series-4" opacity={0.6} />
      <rect x={168} y={139} width={134} height={8} rx={4} className="fill-line-strong" />
      {[180, 206, 232, 258, 284].map((cx) => <circle key={cx} cx={cx} cy={151} r={4.5} className="fill-line-strong" />)}
    </svg>
  );
}

/** The picture a facts file names for what its theme is. */
export const PICTURES = { shield: Shield, bits: Bits, chip: ChipDisc, arm: RobotArm };
