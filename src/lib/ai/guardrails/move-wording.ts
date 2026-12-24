/**
 * Makes a move read properly in a sentence a model wrote: "led that group with up 6.6%" becomes
 * "led that group, up 6.6%". Only the joining words change, never the figure or its direction.
 *
 * The rules live in contracts/guardrails/move-wording.json, shared with workers/stock_scanner/move_wording.py.
 */
import contract from '../../../../contracts/guardrails/move-wording.json';

interface Rule {
  before: string;
  tail?: string;
  up?: string;
  down?: string;
  flat?: string;
}

/** "up 60% of names" is a share of something, not a move. */
const MOVE = String.raw`(up|down)\s+([0-9]+(?:\.[0-9]+)?%)(?!\s+of\b)`;
/** "flat" is a move only where the thought ends there: "flat volume" is about something else. */
const FLAT = String.raw`(flat|unchanged)(?=[.,;:!?)]|$|\s+on average)`;

const RULES = (contract.rules as Rule[]).map((rule) => {
  const before = `${rule.before.startsWith(',') ? '' : String.raw`\b`}(${rule.before})${String.raw`\s+`}`;
  const tail = rule.tail === 'average' ? String.raw`(?:\s+on average)?` : '';
  return { rule, move: new RegExp(before + MOVE + tail, 'g'), flat: new RegExp(before + FLAT + tail, 'g') };
});

function written(template: string, before: string, word: string, figure: string): string {
  const text = template.replace('{b}', before).replace('{w}', word).replace('{n}', figure);
  return /^[A-Z]/.test(before) ? text.charAt(0).toUpperCase() + text.slice(1) : text;
}

/** `text` with every move joined to its sentence properly. */
export function moveWording(text: string): string {
  return RULES.reduce((said, { rule, move, flat }) => {
    const moved = said.replace(move, (all: string, before: string, way: 'up' | 'down', figure: string) => {
      const template = rule[way];
      return template ? written(template, before, way, figure) : all;
    });
    return rule.flat ? moved.replace(flat, (_all: string, before: string, word: string) => written(rule.flat!, before, word, '')) : moved;
  }, text);
}
