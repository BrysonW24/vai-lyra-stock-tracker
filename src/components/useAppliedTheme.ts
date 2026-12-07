'use client';

import { useEffect, useState } from 'react';
import { DEFAULT_THEME, type Theme } from '@/lib/theme';

const applied = (): Theme => (document.documentElement.getAttribute('data-theme') === 'light' ? 'light' : 'dark');

/** The theme currently on <html>, kept up to date for things that cannot read CSS tokens (embeds). */
export function useAppliedTheme(): Theme {
  // Read at first render in the browser (nothing server-rendered depends on it), so an embed is
  // built once with the right theme.
  const [theme, setTheme] = useState<Theme>(() => (typeof document === 'undefined' ? DEFAULT_THEME : applied()));

  useEffect(() => {
    const root = document.documentElement;
    const read = () => setTheme(applied());
    read();
    const observer = new MutationObserver(read);
    observer.observe(root, { attributes: true, attributeFilter: ['data-theme'] });
    return () => observer.disconnect();
  }, []);

  return theme;
}
