import { AppShell } from '@/components/AppShell';
import { PageHeader } from '@/components/ScreenKitForms';
import { getDashboardData } from '@/lib/data';
import type { FinishedIdea, PicksProof } from '@/lib/picks-proof';
import type { ScoreTest } from '@/lib/score-test';
import { ProofSample } from './ProofSample';

export const metadata = { title: 'Visual library: Strong ideas against the fund' };

const TODAY = '2026-12-26T01:00:00Z';
const NAMES = ['NWR', 'HLXA', 'QBIT', 'ORRA', 'TMBL', 'VEXO', 'PLNK', 'DUNE'];
const dayAfter = (start: string, days: number) => new Date(Date.parse(start) + days * 86_400_000).toISOString().slice(0, 10);

/** Made-up ideas over made-up days: `lean` points a finished idea is ahead of the fund on average. */
function made(count: number, lastDay: string, lean: number, more: Partial<PicksProof> = {}): PicksProof {
  const start = '2026-06-15';
  const span = (Date.parse(lastDay) - Date.parse(start)) / 86_400_000;
  const finished: FinishedIdea[] = Array.from({ length: count }, (_, i) => {
    const fundPct = Math.sin(i / 9) * 4;
    return { symbol: NAMES[i % NAMES.length]!, day: dayAfter(start, Math.round((span * i) / Math.max(1, count - 1))), fundPct, pickPct: fundPct + lean + Math.sin(i * 2.4) * 11 + (i % 37 === 5 ? 28 : 0) };
  }).reverse();
  const cameTo = (side: 'pickPct' | 'fundPct') => finished.reduce((sum, idea) => sum + 1000 * (1 + idea[side] / 100), 0);
  const [picks, fund] = [cameTo('pickPct'), cameTo('fundPct')];
  const proof: PicksProof = {
    horizon: '20d', basis: 'hourly', fund: 'QQQ', dividends: 'left_out_of_both',
    from: finished[finished.length - 1]?.day ?? null, to: finished[0]?.day ?? null,
    ideas: 0, compared: count, waiting: 0, finished,
    running: [{ symbol: 'NWR', day: '2026-12-23', endsOn: null }, { symbol: 'QBIT', day: '2026-12-14', endsOn: '2027-01-13' }, { symbol: 'DUNE', day: '2026-11-24', endsOn: '2026-12-23' }],
    // QRVO is real, for its written reason: the longest line this list draws.
    noPrice: [{ symbol: 'QRVO', day: '2026-09-14' }, { symbol: 'ORRA', day: '2026-08-12' }], noResult: [{ symbol: 'VEXO', day: '2026-09-03' }], noFund: [{ symbol: 'TMBL', day: '2026-10-08' }], notItsOwn: [],
    raisedChecked: true, money: count ? { putIn: 1000 * count, picks, fund, gap: picks - fund } : null,
    beatFund: finished.filter((idea) => idea.pickPct > idea.fundPct).length, few: count < 20,
    mark: 'too_early', firstMark: 'too_early', mayClaim: false, listBeatFund: false, ...more,
  };
  proof.waiting = proof.running.length;
  proof.ideas = proof.compared + proof.waiting + proof.noPrice.length + proof.noResult.length + proof.noFund.length + proof.notItsOwn.length;
  return proof;
}

const NONE = { noPrice: [], noResult: [], noFund: [], notItsOwn: [] };
const EARLY = made(120, '2026-11-23', 3);
/** Made up: 212 Strong setups, 1.4 points behind the average scanned stock after costs. */
const BEHIND: ScoreTest = {
  passMark: 'not_passed', waitingOn: null, listBeatFund: false,
  bands: [{ signalStatus: 'strong_setup', setups: 232, horizons: [{ horizon: '20d', index: null, rising: null, falling: null, scan: { n: 212, setupPct: 0.5, yardstickPct: 1.6, differencePct: -1.4, spells: 8, verdict: 'behind', detectablePct: 1.2, enoughFrom: null } }] }],
};
const STATES: Array<[string, PicksProof | null, boolean?, ScoreTest?]> = [
  ['early', EARLY],
  ['not-passed', made(212, '2027-01-22', -1, { mark: 'not_passed', firstMark: 'too_early' }), false, BEHIND],
  ['passed', made(390, '2027-08-06', 3, { mark: 'passed', firstMark: 'passed', mayClaim: true })],
  ['past-the-most', made(512, '2027-12-06', 3)],
  ['few', made(9, '2026-07-10', 1, NONE)],
  ['flags-not-read', made(120, '2026-11-23', 3, { raisedChecked: false, noResult: [] })],
  ['none-finished', made(0, '2026-06-15', 0, { ...NONE, running: [{ symbol: 'QBIT', day: '2026-12-14', endsOn: '2027-01-13' }] })],
  ['failed', null],
  ['list', EARLY, true],
];

/** Every Strong idea against the fund, with made-up figures so a browser can picture every state. Nothing links here. */
export default async function VisualLibraryPicksProofPage() {
  return (
    <AppShell data={await getDashboardData()}>
      <div className="mx-auto grid min-w-0 max-w-3xl grid-cols-1 gap-[32px] pb-28 xl:pb-6">
        <PageHeader title="Strong ideas against the fund" sub="Made-up figures, for measuring" sample backHref="/visual-library" />
        {STATES.map(([name, proof, list, test]) => <div key={name} data-proof-state={name} className="min-w-0"><ProofSample proof={proof} at={TODAY} list={list} test={test} /></div>)}
      </div>
    </AppShell>
  );
}
