/**
 * Nothing a reader sees may tell them to trim, exit, sell, bank, take profit or cut. The only direct
 * wording is behind `directCallsAllowed`; this reads every other string in the app and the workers.
 */
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { stateLabel } from '@/lib/portfolio-actions';
import type { ActionState } from '@/types/scanner';

const DIRECTIVE =
  /\b(?:consider (?:trimming|exiting|selling|cutting|reducing|taking|banking)|bank (?:it|them|some)\b|(?:trim|exit|sell|cut|reduce|tighten) (?:it|them|now|some|your|back|or|before|the (?:position|loss|risk))\b|trimming (?:back|locks)|bank some|take (?:some )?profits?\b|(?:trim|exit|sell) (?:· )?review|exit plan|or trim|(?:time to|you should) (?:sell|trim|exit|bank)|(?:bank|take|lock in) (?:(?:the|your|some) )?(?:gains?|profits?)\b)/i;
/** A string that opens on the order: 'Sell NVDA', `Trim ${symbol} now`, 'NVDA: sell'. */
const ORDER = /^[`'">]\s*(?:(?:Trim|Sell|Exit|Bank)\s+\S|(?:[A-Z.]{2,6}|\$\{[^}]+\}):\s*(?:trim|sell|exit)\b)/;
/** Lines judged to read as instructions. Checked everywhere, lessons included. */
const JUDGED = /\bdo not add\b|paper-test .{0,60}before risking|trimming into strength|review (?:exposure|position sizing) before adding|\bavoid adding\b|\bbetter to wait\b|\bdo not chase\b|\bwait for a (?:dip|pull-?back|retracement)\b/i;
/** 'Hold' as a label. Case matters: 'hold' is the engine's stored value. */
const HOLD = /^[`'">]\s*Hold\s*[`'"<]$/;
/** A bare label: 'Trim', 'SELL', >Exit review<. Lower-case enum values are not labels. */
const BARE = /^[`'">]\s*(?:Trim|Sell|Exit|TRIM|SELL|EXIT)(?: (?:·\s*)?[Rr]eview)?\s*[`'"<]$/;
const STRINGS = /'(?:[^'\\\n]|\\.)*'|"(?:[^"\\\n]|\\.)*"|`(?:[^`\\]|\\.)*`|>(?:[^<>{}=;()]|\{[^{}]*\})+</g;

/**
 * Not read here: the gated direct forms (tested by what they return, in facts-only-actions), general
 * lessons that name no holding, and the AI's own rules, which quote the words in order to ban them.
 */
const SKIP = /__tests__|\.test\.|version\.ts$|generated\/|portfolio-actions\.ts$|src\/lib\/ai\/|guard|content_judge/;
/** General lessons name no holding, so only the judged lines are read in them. */
const LESSONS = /education/;

/** Sentences that use the words without telling anyone to act on a holding. */
// /Australian Bank Profits/ is the RBA Chart Pack's own chart title (a bank-sector chart, not an instruction);
// allowed by the founder, 18 Dec 2026. Nothing wider.
const NOT_A_CALL = [/Buy Review \/ Watch \/ Do Not Add/, /We do not sell your data/, /never tell them to buy, sell, hold/, /Australian Bank Profits/];

const filesUnder = (dir: string): string[] =>
  readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const path = join(dir, entry.name);
    return entry.isDirectory() ? filesUnder(path) : [path];
  });

function directStrings(path: string, source: string): string[] {
  // The one other gated table: shown only when directCallsAllowed said yes.
  const text = path.endsWith('lib/data.ts') ? source.replace(/const ACTION_SUGGESTION[^}]*};/, '') : source;
  const code = text
    .split('\n')
    // `direct ? ... : ...` is the gate itself; what each side says is tested in facts-only-actions.
    .filter((line) => !/^\s*(?:\/\/|\*|\/\*|#|\{\/\*)|\bdirect (?:\?|&&) /.test(line))
    .join('\n');
  return (code.match(STRINGS) ?? []).filter((found) => (JUDGED.test(found) || HOLD.test(found) || (!LESSONS.test(path) && (DIRECTIVE.test(found) || BARE.test(found) || ORDER.test(found)))) && !NOT_A_CALL.some((fine) => fine.test(found)));
}

// A state read at run time carries no words for the patterns above to see, so printing one without
// its label (stateLabel on the web, measured_state in the worker) fails here.
const RAW_STATE = [
  /\b(?:actionState|action_state)\b[^\n;,]{0,12}\.(?:replace|replaceAll|toUpperCase|toLowerCase|split)\(/,
  /(?<!=)\$?\{\s*(?:[\w?]+\.)*(?:actionState|action_state|explanation\??\.action)\s*(?:(?:\?\?|\|\|)[^{}]*)?(?:![rs])?\}/,
];
// stateLabel is the one place that spells a state out.
const rawStates = (source: string): string[] =>
  source.split('\n').filter((line) => RAW_STATE.some((pattern) => pattern.test(line)));

// In a screen the rule is stricter, since `detail: signal.actionState` has nothing for a pattern to
// hold on to: the state may only be compared, looked up, handed on as that prop, or labelled.
const LABELLED = [
  /stateLabel\(\s*[\w.?]*actionState\b/g,
  /[\w.?]*\.actionState\s*[!=]==/g,
  /\[\s*[\w.?]*\.actionState(?:\s+as\s+'\w+')?\s*\]/g,
  /\bactionState=\{[\w.?]*actionState\}/g,
];
const unlabelled = (source: string): string[] =>
  source.split('\n').filter((line) => /\.actionState\b|\{\s*actionState\b/.test(LABELLED.reduce((left, form) => left.replace(form, ''), line)));

describe('no direct calls outside the gate', () => {
  it('lets no screen show a state except through stateLabel', () => {
    const found = filesUnder('src')
      .filter((path) => path.endsWith('.tsx') && !/__tests__|\.test\./.test(path))
      .flatMap((path) => unlabelled(readFileSync(path, 'utf8')).map((line) => `${path}: ${line.trim()}`));
    expect(found).toEqual([]);
  });

  it.each(['simple/SimpleBook', 'SignalTable', 'SignalDrawer'])('goes red on a raw state planted in %s', (screen) => {
    const source = readFileSync(`src/components/${screen}.tsx`, 'utf8');
    for (const plant of [
      'detail: bestSetup.actionState,',
      '<td className="text-accent">{signal.actionState}</td>',
      "<span>{signal.actionState.replaceAll('_', ' ')}</span>",
      '<Chip value={signal.actionState} />',
      '<p>State {String(signal.actionState)}</p>',
      '{actionState}',
    ]) {
      expect(unlabelled(`${source}\n${plant}`), plant).toEqual([plant]);
    }
  });


  it('never prints an engine state without its label', () => {
    const found = [...filesUnder('src'), ...filesUnder('workers/stock_scanner')]
      .filter((path) => /\.(tsx?|py)$/.test(path) && !/__tests__|\.test\./.test(path))
      .flatMap((path) => rawStates(readFileSync(path, 'utf8')).map((line) => `${path}: ${line.trim()}`));
    expect(found).toEqual([]);
  });

  it('would catch a raw render of a state', () => {
    for (const bad of [
      '<td>{holding.actionState}</td>',
      "<p>{holding.actionState.replaceAll('_', ' ')}</p>",
      '`${signal.actionState} today`',
      '<span>{signal.explanation.action}</span>',
      '{row?.actionState ?? "hold"}',
      'f"State: {signal.action_state}"',
      'action = (signal.action_state or "").replace("_", " ")',
    ]) {
      expect(rawStates(bad), bad).toHaveLength(1);
    }
    expect(rawStates('<Chip state={signal.actionState} />{stateLabel(signal.actionState, direct)}')).toEqual([]);
  });


  it('finds none in any page, message or worker string', () => {
    const found = [...filesUnder('src'), ...filesUnder('workers/stock_scanner'), ...filesUnder('contracts/notifications')]
      .filter((path) => /\.(tsx?|py|json)$/.test(path) && !SKIP.test(path))
      .flatMap((path) => directStrings(path, readFileSync(path, 'utf8')).map((text) => `${path}: ${text}`));
    expect(found).toEqual([]);
  });

  it('would catch the sentences this rule exists for', () => {
    for (const bad of ["'Consider trimming'", "'Risk rising - tighten or trim'", "'Trim · review'", "'TRIM'", "'bank some?'", '>Exit review<', "'Sell NVDA'", '`Trim ${symbol} now`', "'Time to sell'", "'Bank the gain'", "'Take the profit'", '"NVDA: sell"']) {
      expect(directStrings('x.ts', bad), bad).toHaveLength(1);
    }
  });

  it('sees an order split around a name in page markup', () => {
    for (const bad of ['<button>Sell {symbol} now</button>', '<p>Trim {holding.symbol}</p>', '<span>Exit {row.name} today</span>']) {
      expect(directStrings('x.tsx', bad), bad).toHaveLength(1);
    }
    expect(directStrings('x.tsx', '<span>{symbol} sells chips</span>')).toEqual([]);
  });

  it('catches each of the judged lines', () => {
    for (const bad of ["'Do not add'", "'Hold'", '`Paper-test ${s.symbol} before risking real money`', "'flagged - review exposure before adding.'"]) {
      expect(directStrings('x.ts', bad), bad).toHaveLength(1);
    }
    for (const bad of ["'Avoid adding until reset conditions return'", "'Watch, do not chase'", '`Cleared your ${zone} zone. Wait for a pullback.`']) {
      expect(directStrings('x.ts', bad), bad).toHaveLength(1);
    }
    expect(directStrings('src/lib/education.ts', "'Better to wait for a retracement.'")).toHaveLength(1);
    const lesson = "'Trimming into strength locks in real profit instead of hoping for more.'";
    expect(directStrings('src/components/education/Lesson.tsx', lesson)).toHaveLength(1);
  });

  it('labels every engine state without one of those words', () => {
    const states: ActionState[] = ['buy_review', 'watch', 'hold', 'do_not_add', 'trim_review', 'sell_review', 'invalidated'];
    for (const state of states) expect(stateLabel(state)).not.toMatch(/trim|sell|exit|bank|profit|cut/i);
    expect(stateLabel('do_not_add')).toBe('weakening');
    expect(stateLabel('hold')).toBe('no signal');
    expect(stateLabel('watch')).toBe('watch');
    expect(stateLabel('invalidated')).toBe('invalidated');
    expect(stateLabel('do_not_add', true)).toBe('do not add');
    expect(stateLabel('hold', true)).toBe('hold');
  });
});
