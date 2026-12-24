/**
 * "New sentences, new lines" (lyra-ux/PATTERNS.md). For copy that arrives as one string, such as a
 * message from the server. Words never change, only where the lines break.
 */

// An end mark, a space, a capital: "Vivacity.ai" and "$5.50" are one piece. The scan in
// scripts/check-sentence-lines.mjs reads source with the same rule.
const JOIN = /[a-z0-9)%"'’\]][.!?]["'’”)]? +(?=[A-Z"“])/g;
const SHORT_FORMS = /(?:\b(?:e\.g|i\.e|vs|approx|etc|Mr|Mrs|Dr|St|No|U\.S|a\.m|p\.m))$/i;

export function splitSentences(text: string): string[] {
  const parts: string[] = [];
  let from = 0;
  for (const match of text.matchAll(JOIN)) {
    if (SHORT_FORMS.test(text.slice(0, match.index + 1))) continue;
    const end = match.index + match[0].length;
    parts.push(text.slice(from, end).trim());
    from = end;
  }
  parts.push(text.slice(from).trim());
  return parts.filter(Boolean);
}
