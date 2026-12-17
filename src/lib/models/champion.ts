import artifact from '@/lib/generated/emerging-winner-model.json';

/**
 * What the classifier (Model 2) has actually shown, read from the frozen artifact the worker loads
 * (workers/emerging_winner/classifier.py, src/lib/generated/emerging-winner-model.json), so the words
 * change when the model does. Nothing here is typed in: the verdict, the numbers, the dataset and the
 * date all come from the file.
 */
export interface ChampionRead {
  /** It cleared its own bar when it was promoted. */
  passed: boolean;
  lift: number;
  minLift: number;
  auc: number;
  minAuc: number;
  rows: number;
  dataset: string;
  trainedAt: string;
}

interface Artifact {
  trainedAt?: string;
  metrics?: { oos_auc?: number; lift_at_k?: number };
  floor?: { passed?: boolean; min_auc?: number; min_lift?: number };
  dataset?: { source?: string; n?: number };
}

export function championRead(raw: Artifact = artifact as Artifact): ChampionRead {
  return {
    passed: raw.floor?.passed === true,
    lift: raw.metrics?.lift_at_k ?? 0,
    minLift: raw.floor?.min_lift ?? 0,
    auc: raw.metrics?.oos_auc ?? 0,
    minAuc: raw.floor?.min_auc ?? 0,
    rows: raw.dataset?.n ?? 0,
    dataset: raw.dataset?.source ?? '',
    trainedAt: raw.trainedAt ?? '',
  };
}

const day = (iso: string) => {
  const d = new Date(`${iso}T00:00:00Z`);
  return Number.isNaN(d.getTime()) ? iso : d.toLocaleDateString('en-AU', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' });
};

export interface ChampionWords {
  /** The chip, once the engine has a stored run. */
  label: string;
  /** What it means, in plain words. */
  blurb: string;
  /** The test figures and what it learned from, as one line. */
  detail: string;
  /** One line to sit above the ranking. */
  line: string;
}

export function championWords(read: ChampionRead = championRead()): ChampionWords {
  const detail = `Tested lift ${read.lift.toFixed(2)} against ${read.minLift.toFixed(1)} required, AUC ${read.auc.toFixed(2)} (0.5 is chance), trained on ${read.rows.toLocaleString('en-AU')} rows of ${read.dataset} data on ${day(read.trainedAt)}.`;
  if (read.passed) {
    return {
      label: 'Switched on, trained',
      blurb: "Trained on past winners, and in testing it cleared Lyra's own bar.",
      detail,
      line: 'Its ranking comes from a model trained on past winners; it is research, not advice.',
    };
  }
  const chance = read.auc <= 0.5 ? 'no better than chance' : read.auc < 0.6 ? 'only slightly better than chance' : 'better than chance';
  return {
    label: 'Switched on, weak results',
    blurb: `Trained on past winners, but in testing it did ${chance} and missed Lyra's own bar, so treat its ranking as a starting point for research.`,
    detail,
    line: `Treat this ranking as a starting point for research: in testing the model did ${chance} and missed Lyra's own bar.`,
  };
}

/** For the Emerging Winners page: the one line of caution to sit above its ranking. */
export function championCautionLine(): string {
  return championWords().line;
}
