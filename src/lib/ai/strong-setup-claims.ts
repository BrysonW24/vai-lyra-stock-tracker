/** Repair a scan-wide strong-setup count that contradicts the deterministic grounding. */
export function strongSetupsFromGrounding(system: string): string[] | null {
  const line = /^STRONG SETUPS \((\d+),[^\n]*\): ([^\n]+)/m.exec(system);
  if (!line) return /^STRONG SETUPS: none on the scan right now\./m.test(system) ? [] : null;
  const names = [...line[2].matchAll(/(?:^|, )([A-Z][A-Z0-9.\-]{0,11}) score \d+/g)].map((m) => m[1]);
  return names.length === Number(line[1]) ? names : null;
}

/** Only scan-wide questions use the scan-wide list; book/watchlist and prime questions have another scope. */
function asksForScanStrongSetups(question: string): boolean {
  return /\bstrong setups?\b/i.test(question)
    && !/\b(?:my|mine|our|portfolio|holdings?|watchlist|prime)\b/i.test(question);
}

export function guardStrongSetupClaims(text: string, system: string, question: string): { text: string; corrected: boolean } {
  const names = strongSetupsFromGrounding(system);
  if (!names || !asksForScanStrongSetups(question)) return { text, corrected: false };
  let corrected = false;
  const truth = names.length
    ? `The scan has ${names.length} strong ${names.length === 1 ? 'setup' : 'setups'}: ${names.join(', ')}.`
    : 'The scan has no strong setups right now.';
  const pieces = text.match(/[^.!?\n]+(?:[.!?]+|$)|\n+/g) ?? [text];
  const out = pieces.map((sentence) => {
    const saysStrong = /\bstrong setups?\b/i.test(sentence);
    if (!saysStrong && !/\b(?:only|sole)\b/i.test(sentence)) return sentence;
    if (/\b(?:my|your|our|portfolio|holdings?|watchlist|prime)\b/i.test(sentence)) return sentence;
    const count = /\b(?:only\s+)?(\d+|one|two|three|four|five|no|zero)\s+strong setups?\b/i.exec(sentence);
    const words: Record<string, number> = { one: 1, two: 2, three: 3, four: 4, five: 5, no: 0, zero: 0 };
    const statedCount = count ? (words[count[1].toLowerCase()] ?? Number(count[1])) : null;
    const exclusive = /\b(?:only|sole|single)\b/i.test(sentence);
    const named = names.filter((symbol) => new RegExp(`\\b${symbol.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\b`).test(sentence));
    if ((statedCount !== null && statedCount !== names.length) || (exclusive && named.length > 0 && named.length < names.length)) {
      corrected = true;
      return `${/^\s*/.exec(sentence)?.[0] ?? ''}${truth}`;
    }
    return sentence;
  });
  return { text: out.join(''), corrected };
}
