/**
 * App theme: light by default, dark by choice. The server renders data-theme="light" on <html>; dark
 * is the absence of the attribute. A reader's choice wins; with no choice, the system setting does.
 */
export type Theme = 'dark' | 'light';

export const THEME_KEY = 'lyra-theme';
export const DEFAULT_THEME: Theme = 'light';

/** Browser chrome colour per theme: the panel colour at the top of the screen. */
const CHROME: Record<Theme, string> = { light: '#ffffff', dark: '#0d141c' };

/** Run before paint in layout.tsx so a dark reader never sees a light flash. Dependency-free. */
export const THEME_INIT_SCRIPT =
  "(function(){try{var t=localStorage.getItem('lyra-theme');" +
  "if(t==='dark'||(t!=='light'&&window.matchMedia('(prefers-color-scheme: dark)').matches)){" +
  "document.documentElement.removeAttribute('data-theme');" +
  "var m=document.querySelector('meta[name=\"theme-color\"]');if(m)m.setAttribute('content','#0d141c');}}catch(e){}})();";

/** The theme this reader gets: their choice, else the system's, else light. */
export function getStoredTheme(): Theme {
  if (typeof window === 'undefined') return DEFAULT_THEME;
  try {
    const t = window.localStorage.getItem(THEME_KEY);
    if (t === 'light' || t === 'dark') return t;
    return window.matchMedia?.('(prefers-color-scheme: dark)').matches ? 'dark' : DEFAULT_THEME;
  } catch {
    return DEFAULT_THEME;
  }
}

/** Reflect a theme onto <html> without persisting. */
export function applyTheme(theme: Theme): void {
  if (typeof document === 'undefined') return;
  const root = document.documentElement;
  if (theme === 'light') root.setAttribute('data-theme', 'light');
  else root.removeAttribute('data-theme');
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content', CHROME[theme]);
}

/** Persist + apply. */
export function setTheme(theme: Theme): void {
  if (typeof window !== 'undefined') {
    try {
      window.localStorage.setItem(THEME_KEY, theme);
    } catch {
      /* private mode / storage disabled - still apply for this session */
    }
  }
  applyTheme(theme);
}
