/**
 * App theme (light by default, dark by choice). The server renders data-theme="light" on <html> (the
 * token layer + globals.css light overrides do the rest). Dark is the absence of the attribute, so the
 * no-FOUC script in layout.tsx only ever REMOVES it, for someone who chose dark.
 */
export type Theme = 'dark' | 'light';

export const THEME_KEY = 'lyra-theme';
export const DEFAULT_THEME: Theme = 'light';

/** The inline script string run before paint in layout.tsx. Takes light off before the body renders
 * so someone who chose dark never sees a light flash. Kept tiny and dependency-free by design. */
export const THEME_INIT_SCRIPT =
  "(function(){try{if(localStorage.getItem('lyra-theme')==='dark'){document.documentElement.removeAttribute('data-theme');}}catch(e){}})();";

export function getStoredTheme(): Theme {
  if (typeof window === 'undefined') return DEFAULT_THEME;
  try {
    const t = window.localStorage.getItem(THEME_KEY);
    return t === 'light' || t === 'dark' ? t : DEFAULT_THEME;
  } catch {
    return DEFAULT_THEME;
  }
}

/** Reflect a theme onto <html> without persisting. Dark removes the attribute. */
export function applyTheme(theme: Theme): void {
  if (typeof document === 'undefined') return;
  const root = document.documentElement;
  if (theme === 'light') root.setAttribute('data-theme', 'light');
  else root.removeAttribute('data-theme');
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
