/**
 * App theme. A reader's own choice wins; until they make one, Lyra follows the device's setting
 * (prefers-color-scheme), and light where the device says nothing. The server renders
 * data-theme="light" on <html> (the token layer + globals.css light overrides do the rest). Dark is
 * the absence of the attribute, so the no-FOUC script in layout.tsx only ever REMOVES it.
 */
export type Theme = 'dark' | 'light';

export const THEME_KEY = 'lyra-theme';
export const DEFAULT_THEME: Theme = 'light';

/** The phone browser's bar, per theme: the light chrome token, and the dark Lyra has always sent. */
export const THEME_COLOR: Record<Theme, string> = { light: '#eef2f7', dark: '#0d141c' };

/**
 * The page is served with the light bar colour. Dark adds its own meta ahead of that one (a browser
 * takes the first), which survives navigation because React never manages it.
 */
const DARK_BAR = 'data-lyra-dark-bar';

/** The inline script string run before paint in layout.tsx. Takes light off before the body renders
 * for someone who chose dark, or who has made no choice on a device set to dark, so neither sees a
 * light flash. Kept tiny and dependency-free by design. */
export const THEME_INIT_SCRIPT =
  "(function(){try{var t=localStorage.getItem('lyra-theme');" +
  "if(t==='dark'||(t!=='light'&&window.matchMedia&&window.matchMedia('(prefers-color-scheme: dark)').matches)){var d=document;d.documentElement.removeAttribute('data-theme');" +
  `var m=d.createElement('meta');m.name='theme-color';m.content='${THEME_COLOR.dark}';m.setAttribute('${DARK_BAR}','');` +
  "d.head.insertBefore(m,d.head.firstChild);}}catch(e){}})();";

/** The device's own setting, or the default where it says nothing. */
export function deviceTheme(): Theme {
  if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return DEFAULT_THEME;
  try {
    return window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
  } catch {
    return DEFAULT_THEME;
  }
}

/** The theme in force: the reader's saved choice, else the device's setting. */
export function getStoredTheme(): Theme {
  if (typeof window === 'undefined') return DEFAULT_THEME;
  try {
    const t = window.localStorage.getItem(THEME_KEY);
    return t === 'light' || t === 'dark' ? t : deviceTheme();
  } catch {
    return deviceTheme();
  }
}

/** Reflect a theme onto <html> without persisting. Dark removes the attribute. */
export function applyTheme(theme: Theme): void {
  if (typeof document === 'undefined') return;
  const root = document.documentElement;
  if (theme === 'light') root.setAttribute('data-theme', 'light');
  else root.removeAttribute('data-theme');

  const bar = document.head.querySelector(`meta[${DARK_BAR}]`);
  if (theme === 'light') bar?.remove();
  else if (!bar) {
    const meta = document.createElement('meta');
    meta.name = 'theme-color';
    meta.content = THEME_COLOR.dark;
    meta.setAttribute(DARK_BAR, '');
    document.head.prepend(meta);
  }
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
