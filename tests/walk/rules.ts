/**
 * What the walk does not press or follow, and why. This is the whole list: the report prints every control it matched,
 * with the reason, so nothing is left out quietly.
 *
 * It is about SAFETY, never about faults. A control that is broken is not added here: the fault goes to the lane that
 * owns the screen. Nothing it presses could do harm either: the build has no secret, its database is the made-up one
 * in tests/signed-in, and the walk stops every write in the browser (walker.ts).
 */
export type Control = {
  /** What a screen reader would call it. */
  name: string;
  role: string;
  /** Set for a link: the address as written. */
  href?: string;
};

type Rule = { why: string; name?: RegExp; role?: RegExp; page?: RegExp; except?: RegExp };

export const NOT_PRESSED: Rule[] = [
  { why: 'signs out', name: /\b(sign|log) ?out\b/i },
  { why: 'creates an account', name: /^(create (an )?account|sign up)\b/i, page: /^\/auth\// },
  { why: 'deletes or removes', name: /\b(delete|remove|erase|forget|unsubscribe|revoke|unwatch|unfollow|stop (watching|following|tracking))\b/i },
  { why: 'resets or clears', name: /\b(reset|clear|wipe|start (over|again|fresh)|default order)\b/i, except: /\bclear (the )?(search|filters?)\b/i },
  { why: 'sends, posts or invites', name: /^(re-?send|send|post|publish|invite|submit|share|broadcast|test (message|alert))\b/i },
  { why: 'places or confirms', name: /^(place|confirm|execute|approve|buy|sell|close (the |this )?(position|trade))\b/i },
  { why: 'saves something', name: /^(save|apply|import|record|log (a|this|the|trade)|add (to|it|this))\b/i, except: /^(saved\b|import (from|your)\b|log a trade$)/i },
  { why: 'connects or disconnects an account', name: /^(connect|disconnect|reconnect|pair|link (my|your))\b/i },
  { why: 'changes a setting', name: /^(turn (on|off)|enable|disable|pause|resume|mute|unmute|snooze)\b/i, except: /\btape$/i },
  { why: 'changes a setting', role: /^(switch|checkbox|radio|menuitemradio|combobox)$/, page: /^\/(account|settings|telegram|onboarding|subscribe)\b/ },
];

/**
 * A second value for a key whose first one may be what the page shows without it: /supply-chain opens on one theme, and
 * a link that names that theme looks ignored. The walk then asks for this one, which must change the page.
 */
export const ANOTHER_VALUE: Record<string, string> = { theme: 'power-grid' };

/** Addresses that act when they are opened, or leave Lyra. `/api/demo` is the way in to Look around, so it is followed. */
export function whyNotFollowed(href: string, origin: string): string | null {
  let url: URL;
  try {
    url = new URL(href, origin);
  } catch {
    return null; // Not an address at all. The walk follows it and it fails there, which is right.
  }
  if (!/^https?:$/.test(url.protocol)) return `opens another app (${url.protocol.slice(0, -1)})`;
  if (url.origin !== origin) return 'leaves Lyra';
  if (/^\/(api\/(?!demo$)|auth\/callback)/.test(url.pathname)) return 'an address that acts or downloads';
  return null;
}

export function whyNotPressed(control: Control, page: string, origin: string): string | null {
  if (control.href !== undefined) {
    const left = whyNotFollowed(control.href, origin);
    if (left) return left;
  }
  for (const rule of NOT_PRESSED) {
    // A link only moves the reader, so only what a link itself could set off counts: signing out.
    if (control.href !== undefined && rule.why !== 'signs out') continue;
    // A summary only opens and closes the text under it, and that text's words are not what pressing it does.
    if (control.role === 'summary') continue;
    if (rule.name && !rule.name.test(control.name.slice(0, 40))) continue;
    if (rule.role && !rule.role.test(control.role)) continue;
    if (rule.page && !rule.page.test(page)) continue;
    if (rule.except?.test(control.name)) continue;
    return rule.why;
  }
  return null;
}

/**
 * The kind of address a link is, so sixty rows that each open a stock are one kind: the page, with the parts that name
 * one thing left blank, and which values it carries.
 */
export function kindOfLink(href: string, origin: string, routes: readonly string[]): string {
  const url = new URL(href, origin);
  const parts = url.pathname.split('/');
  const route =
    routes.find((candidate) => candidate === url.pathname) ??
    routes.find((candidate) => {
      const wanted = candidate.split('/');
      return wanted.length === parts.length && wanted.every((part, i) => part.startsWith('[') || part === parts[i]);
    }) ??
    url.pathname;
  const keys = [...new Set(url.searchParams.keys())].sort();
  return `${route}${keys.length ? `?${keys.join('&')}` : ''}${url.hash ? '#' : ''}`;
}

/** The lines of `shown` that are not in both plain readings of the page: what changes by itself, such as a clock. */
export function steadyLines(first: string[], second: string[]): string[] {
  const again = new Set(second);
  return first.filter((line) => again.has(line));
}

/**
 * Whether a page used the value in its address: it must differ from the page without the value by something that does
 * not change by itself between two plain readings.
 */
export function valueWasUsed(withValue: string[], plain: string[], plainAgain: string[]): boolean {
  const moving = new Set([...plain.filter((line) => !plainAgain.includes(line)), ...plainAgain.filter((line) => !plain.includes(line))].map(noFigures));
  const seen = new Set(withValue);
  const before = new Set([...plain, ...plainAgain]);
  const gained = withValue.filter((line) => !before.has(line) && !moving.has(noFigures(line)));
  const lost = steadyLines(plain, plainAgain).filter((line) => !seen.has(line) && !moving.has(noFigures(line)));
  return gained.length + lost.length > 0;
}

const noFigures = (line: string) => line.replace(/\d+/g, '0');
