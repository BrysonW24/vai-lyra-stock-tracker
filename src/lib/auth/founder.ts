/** The operator's own accounts, from FOUNDER_EMAILS (comma-separated). Unset means nobody. */
export function isFounder(email: string | null | undefined): boolean {
  const allow = (process.env.FOUNDER_EMAILS || '')
    .split(',')
    .map((entry) => entry.trim().toLowerCase())
    .filter(Boolean);
  return Boolean(email) && allow.includes(email!.toLowerCase());
}
