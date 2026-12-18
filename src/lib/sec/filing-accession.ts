/** SEC accession numbers: pure, safe for the browser (no database client here). */
const ACCESSION = /^\d{10}-\d{2}-\d{6}$/;

/** "0000320193-26-000105" from an EDGAR archive URL (.../data/320193/000032019326000105/doc.htm), or null. */
export function accessionFromUrl(url: string): string | null {
  const match = /\/Archives\/edgar\/data\/\d+\/(\d{18})\//.exec(url);
  if (!match) return null;
  const raw = match[1]!;
  return `${raw.slice(0, 10)}-${raw.slice(10, 12)}-${raw.slice(12)}`;
}

export function isAccession(value: string): boolean {
  return ACCESSION.test(value);
}
