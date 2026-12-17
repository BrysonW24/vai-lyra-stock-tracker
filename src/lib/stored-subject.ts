const KINDS: Record<string, string> = { theme: 'theme', sector: 'sector', index: 'index', ticker: 'name', symbol: 'name', commodity: 'commodity' };

/**
 * A stored subject code in words: "theme:semiconductors:us" reads "Semiconductors (theme, US)". Only the
 * kind:name[:region] shape is touched; anything else shows exactly as stored.
 */
export function subjectWords(code: unknown): string {
  if (typeof code !== 'string') return code == null ? '-' : String(code);
  const [kind, name, region, ...rest] = code.split(':');
  if (!kind || !name || rest.length || !(kind in KINDS)) return code;
  const words = name.replace(/[-_]+/g, ' ').trim();
  const shown = KINDS[kind] === 'name' ? words.toUpperCase() : words.charAt(0).toUpperCase() + words.slice(1);
  return `${shown} (${[KINDS[kind], region ? region.toUpperCase() : ''].filter(Boolean).join(', ')})`;
}
