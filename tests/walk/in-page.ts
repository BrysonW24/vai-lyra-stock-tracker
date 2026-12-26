/** The parts of the walk that run inside the page. Each is sent there whole, so none may use anything outside itself. */

export type Seen = {
  /** Its number in this reading; the element carries it as data-walk. */
  id: number;
  name: string;
  role: string;
  href?: string;
  newTab: boolean;
  disabled: boolean;
  /** Already the chosen tab, filter or option: pressing it again is meant to change nothing. */
  chosen: boolean;
  /** In the header, the menus or the footer, which every page shares. */
  shared: boolean;
  /** Rows of one list that look alike have the same row kind. Empty when it is not in a row. */
  row: string;
  /** Closes the sheet or dialog it is in. */
  closes: boolean;
};

export type Reading = { controls: Seen[]; dialog: string | null };

/** Every control a reader can see and press now. With a dialog open, only the ones in the dialog. */
export function readControls(): Reading {
  const PRESSABLE =
    'a[href],button,summary,select,[role=button],[role=tab],[role=switch],[role=menuitem],[role=menuitemradio],[role=link],[role=option],[role=radio],[role=checkbox],input[type=checkbox],input[type=radio],input[type=button],input[type=submit]';
  const shown = (element: Element) => {
    const box = element.getBoundingClientRect();
    if (box.width < 2 || box.height < 2) return false;
    if (!element.checkVisibility({ checkOpacity: true, checkVisibilityCSS: true })) return false;
    // Off to the side, such as a closed drawer or "skip to content" before it has focus.
    if (box.right <= 0 || box.bottom + window.scrollY <= 0) return false;
    return !element.closest('[inert],[aria-hidden=true]');
  };
  const words = (text: string | null | undefined) => (text ?? '').replace(/\s+/g, ' ').trim();
  const nameOf = (element: Element): string => {
    const by = element.getAttribute('aria-labelledby');
    const named = by && words(by.split(/\s+/).map((id) => document.getElementById(id)?.textContent ?? '').join(' '));
    const label = element instanceof HTMLInputElement || element instanceof HTMLSelectElement ? words(element.labels?.[0]?.textContent) : '';
    return (
      words(element.getAttribute('aria-label')) || named || label || words((element as HTMLElement).innerText) || words(element.getAttribute('title')) ||
      words(element.querySelector('img[alt]')?.getAttribute('alt')) ||
      // Safari's innerText leaves out words that are clipped away, such as "Skip to content" before it has the keyboard.
      words(element.textContent) || '(no name)'
    ).slice(0, 90);
  };
  document.querySelectorAll('[data-walk]').forEach((element) => element.removeAttribute('data-walk'));
  const dialogs = [...document.querySelectorAll('dialog[open],[role=dialog],[role=alertdialog]')].filter(shown);
  const dialog = dialogs.at(-1) ?? null;
  // Pressing outside a sheet is often a button the size of the screen, behind it. On a phone the sheet can cover the whole
  // screen, and then there is no outside: nobody can see that button or touch it. One spot of it showing is enough to count.
  const behindItsSheet = (element: Element) => {
    const box = element.getBoundingClientRect();
    if (!dialog || box.left > 1 || box.top > 1 || box.right < window.innerWidth - 1 || box.bottom < window.innerHeight - 1) return false;
    const spots = Array.from({ length: 20 }, (_, i) => (i + 0.5) / 20);
    return spots.every((x) => spots.every((y) => {
      const top = document.elementFromPoint(x * window.innerWidth, y * window.innerHeight);
      return top !== null && top !== element && !element.contains(top) && dialog.contains(top);
    }));
  };
  const controls: Seen[] = [];
  for (const element of (dialog ?? document).querySelectorAll(PRESSABLE)) {
    if (!shown(element) || behindItsSheet(element)) continue;
    // A control inside another (an icon button in a row link) is its own control; a wrapper's label is not.
    const tag = element.tagName.toLowerCase();
    const role = element.getAttribute('role') ?? (tag === 'a' ? 'link' : tag === 'input' ? (element as HTMLInputElement).type : tag === 'select' ? 'combobox' : tag === 'summary' ? 'summary' : 'button');
    const name = nameOf(element);
    const row = element.closest('li,tr,[role=row],[role=listitem],article');
    const id = controls.length + 1;
    element.setAttribute('data-walk', String(id));
    const href = tag === 'a' ? element.getAttribute('href')! : undefined;
    controls.push({
      id, name, role, href,
      newTab: element.getAttribute('target') === '_blank',
      disabled: element.matches(':disabled') || element.getAttribute('aria-disabled') === 'true',
      chosen:
        ['aria-selected', 'aria-checked', 'aria-pressed'].some((state) => element.getAttribute(state) === 'true') && role !== 'switch' && role !== 'checkbox' ||
        Boolean(element.getAttribute('aria-current') && element.getAttribute('aria-current') !== 'false') ||
        (element instanceof HTMLInputElement && element.type === 'radio' && element.checked),
      shared: !dialog && !element.closest('main') && Boolean(element.closest('header,nav,footer,aside')),
      row: row ? `${row.parentElement?.className ?? ''}|${String(element.className)}` : '',
      closes: Boolean(dialog) && /^(close|back|go back|done|cancel|not now|dismiss|skip|got it|maybe later|no thanks|x)\b/i.test(name),
    });
  }
  return { controls, dialog: dialog ? words(dialog.getAttribute('aria-label')) || words(dialog.querySelector('h1,h2,h3')?.textContent) || 'a sheet' : null };
}

/**
 * Starts watching for anything a press could do on the page itself. What moves with nobody touching it (a tape, a
 * clock) is learned first, for `learnMs`, and does not count.
 */
export async function startWatching(learnMs: number): Promise<void> {
  const w = window as unknown as { walk?: { stop: () => void; seen: string[] } };
  w.walk?.stop();
  const restless = new Set<Node>();
  let learning = true;
  const seen: string[] = [];
  const observer = new MutationObserver((changes) => {
    for (const change of changes) {
      const target = change.target;
      const element = target instanceof Element ? target : target.parentElement;
      if (change.attributeName === 'data-walk' || element?.closest('next-route-announcer,[data-nextjs-toast],head')) continue;
      if (learning) {
        restless.add(target);
        if (element) restless.add(element);
        continue;
      }
      if (restless.has(target) || (element && restless.has(element))) continue;
      if (seen.length < 5) seen.push(`${change.type} ${element?.tagName.toLowerCase() ?? ''}${change.attributeName ? ` ${change.attributeName}` : ''}`);
    }
  });
  observer.observe(document.documentElement, { attributes: true, childList: true, characterData: true, subtree: true });
  const focused = document.activeElement;
  const [x, y] = [window.scrollX, window.scrollY];
  const stores = () => JSON.stringify([{ ...localStorage }, { ...sessionStorage }, document.cookie]);
  const stored = stores();
  type Field = HTMLInputElement;
  // A tick box or a list changes its own value when it is pressed, whether or not anything listens to it. That counts
  // only when something does: a handler on it or around it (React keeps them on the element), or a form that sends it.
  const listens = (field: Field) => {
    if (field.form && field.name) return true;
    for (let at: Element | null = field; at; at = at.parentElement) {
      const props = (at as unknown as Record<string, Record<string, unknown> | undefined>)[Object.keys(at).find((key) => key.startsWith('__reactProps')) ?? ''];
      if ((at as HTMLElement).onchange || (at as HTMLElement).oninput || props?.onChange || props?.onInput) return true;
      if (at === field && ((at as HTMLElement).onclick || props?.onClick)) return true;
    }
    return false;
  };
  const typed = (pressed: Element | null) =>
    [...document.querySelectorAll<Field>('input,textarea,select')]
      .filter((field) => field !== pressed || listens(field))
      .map((field) => `${field.value}${field.checked ?? ''}`).join('|');
  const values = new Map([...document.querySelectorAll<Field>('input,textarea,select')].map((field) => [field as Element, typed(field)]));
  const all = typed(null);
  const open = () => document.querySelectorAll('details[open]').length;
  const opened = open();
  Object.assign(window, {
    walk: {
      seen,
      stop: () => observer.disconnect(),
      also: (pressed: Element | null) => {
        const more: string[] = [];
        const now = document.activeElement;
        // Pressing a button gives it the focus. That is the browser, not the button, doing something.
        if (now !== focused && now !== document.body && now !== pressed && !pressed?.contains(now)) more.push('focus moved');
        if (Math.abs(window.scrollX - x) + Math.abs(window.scrollY - y) > 4) more.push('scrolled');
        if (stores() !== stored) more.push('stored something');
        if (typed(pressed) !== ((pressed && values.get(pressed)) ?? all)) more.push('a field changed');
        if (open() !== opened) more.push('opened or closed');
        return more;
      },
    },
  });
  await new Promise((resolve) => setTimeout(resolve, learnMs));
  learning = false;
}

/** What has happened on the page since startWatching. */
export function whatHappened(id: number): string[] {
  const { walk } = window as unknown as { walk?: { seen: string[]; also: (pressed: Element | null) => string[] } };
  if (!walk) return ['a new page']; // The page the watcher was on is gone.
  return [...walk.seen, ...walk.also(document.querySelector(`[data-walk="${id}"]`))];
}

/** The page as a reader finds it, line by line: its words, what is chosen or open, what is typed, and where it is scrolled to. */
export function pageAsRead(): string[] {
  const lines = document.body.innerText.split('\n').map((line) => line.trim()).filter(Boolean);
  for (const element of document.querySelectorAll('[aria-selected],[aria-checked],[aria-pressed],[aria-current],[aria-expanded],details,option')) {
    const state = ['aria-selected', 'aria-checked', 'aria-pressed', 'aria-current', 'aria-expanded'].map((name) => element.getAttribute(name) ?? '').join(',');
    const chosen = element instanceof HTMLOptionElement ? element.selected : element instanceof HTMLDetailsElement ? element.open : '';
    lines.push(`[${element.tagName} ${(element.getAttribute('aria-label') ?? element.textContent ?? '').replace(/\s+/g, ' ').trim().slice(0, 60)}] ${state} ${chosen}`);
  }
  for (const field of document.querySelectorAll('input,textarea')) lines.push(`[field ${field.getAttribute('name') ?? field.getAttribute('aria-label') ?? field.id}] ${(field as HTMLInputElement).value}`);
  // Only which part is on screen, in tenths of the page, so a pixel of movement is not a difference.
  lines.push(`[scrolled] ${Math.round((window.scrollY / Math.max(1, document.documentElement.scrollHeight)) * 10)}`);
  return lines;
}
