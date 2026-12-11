/** Mask likely payment-card numbers before model transfer or display. No values enter diagnostics. */
const RUN = /[0-9０-９]+(?:[ \t\u00a0\u2009\u202f\u2010\u2011\uff0d-]+[0-9０-９]+)*/gu;
const GROUP = /[0-9０-９]+/gu;
const PLACEHOLDER = '[payment card number removed]';

function passesLuhn(digits: string): boolean {
  let sum = 0;
  for (let i = digits.length - 1, position = 0; i >= 0; i--, position++) {
    const digit = digits.charCodeAt(i) - 48;
    const doubled = position % 2 ? digit * 2 : digit;
    sum += doubled > 9 ? doubled - 9 : doubled;
  }
  return sum % 10 === 0;
}

export function maskPaymentCards(text: string): { text: string; count: number } {
  const spans: Array<{ start: number; end: number }> = [];
  for (const run of text.matchAll(RUN)) {
    const groups = Array.from(run[0].matchAll(GROUP), (group) => ({
      digits: group[0].normalize('NFKC'),
      start: run.index + group.index,
      end: run.index + group.index + group[0].length,
    }));
    for (let first = 0; first < groups.length; first++) {
      let digits = '';
      let lastMatch = -1;
      for (let last = first; last < groups.length; last++) {
        if (digits.length + groups[last].digits.length > 19) break;
        digits += groups[last].digits;
        if (digits.length >= 13 && passesLuhn(digits)) lastMatch = last;
      }
      if (lastMatch < 0) continue;
      const span = { start: groups[first].start, end: groups[lastMatch].end };
      const previous = spans.at(-1);
      if (previous && span.start < previous.end) previous.end = Math.max(previous.end, span.end);
      else spans.push(span);
    }
  }
  if (!spans.length) return { text, count: 0 };
  let cursor = 0;
  const parts: string[] = [];
  for (const span of spans) {
    parts.push(text.slice(cursor, span.start), PLACEHOLDER);
    cursor = span.end;
  }
  parts.push(text.slice(cursor));
  return { text: parts.join(''), count: spans.length };
}

export const containsPaymentCard = (text: string): boolean => maskPaymentCards(text).count > 0;
