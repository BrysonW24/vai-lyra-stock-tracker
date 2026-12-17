'use client';

import * as Sentry from '@sentry/nextjs';
import { useEffect } from 'react';

/**
 * Root-layout error boundary - the last net when even the layout throws. Must render its own
 * <html>/<body> and use zero app imports (anything it imports can be the thing that crashed).
 * The only imports here are vendor (Sentry + React), never app code.
 *
 * Drawn as system-states.html's "Whole-app failure": light, the mark and the word Lyra, one line,
 * one button. Colours are DELIBERATELY literal hexes, not Tailwind token classes or var(--lyra-*):
 * when the root layout crashed, globals.css / lyra-tokens.css may never have loaded. They are
 * copies of the kit tokens - light: ground #f4f7fa, panel #ffffff, ink #12222a, muted (ink-3) #4f5e66,
 * line #e2e8f0, blue tint #e3ecff; dark: ground #07090c, panel #0d141c, ink #eef3f8, muted #93a1b0,
 * line #1b2530, blue tint #0e1e3a; radius 14 (card) and 10 (control); the brand gradient
 * #5b7cf0 > #43d18b > #f3a33a with #07090c text. If the tokens change, update them here too.
 * This file cannot read the reader's theme setting, so dark follows the device.
 */
// Zero app imports here (see above), so the chunk-failure test is repeated rather than imported.
const missingFiles = (error: Error) => error.name === 'ChunkLoadError' || /Loading (CSS )?chunk [^ ]+ failed|dynamically imported module|Importing a module script failed/i.test(error.message ?? '');

const CSS = `
.lyra-ge{margin:0;background:#f4f7fa;color:#12222a;font-family:-apple-system,BlinkMacSystemFont,'SF Pro Text','SF Pro Display',system-ui,'Helvetica Neue',Arial,sans-serif}
.lyra-ge-bar{display:flex;align-items:center;gap:12px;height:56px;padding:0 16px;border-bottom:1px solid #e2e8f0;background:#ffffff}
.lyra-ge-card{background:#ffffff;border:1px solid #e2e8f0;border-radius:14px}
.lyra-ge-muted{color:#4f5e66}
.lyra-ge-tile{background:#e3ecff;color:#1d4ed8}
@media (prefers-color-scheme: dark){
.lyra-ge{background:#07090c;color:#eef3f8}
.lyra-ge-bar,.lyra-ge-card{background:#0d141c;border-color:#1b2530}
.lyra-ge-muted{color:#93a1b0}
.lyra-ge-tile{background:#0e1e3a;color:#7fb0ff}
}`;

export default function GlobalError({ error }: { error: Error & { digest?: string }; reset: () => void }) {
  const updated = missingFiles(error);
  useEffect(() => {
    // Report the crash that reached the root boundary (a no-op when Sentry has no DSN).
    Sentry.captureException(error);
  }, [error]);

  return (
    <html lang="en">
      <head>
        <style dangerouslySetInnerHTML={{ __html: CSS }} />
      </head>
      <body className="lyra-ge">
        <div style={{ minHeight: '100vh', display: 'flex', flexDirection: 'column' }}>
          <header className="lyra-ge-bar">
            <svg width="32" height="32" viewBox="0 0 32 32" fill="none" aria-hidden="true">
              <defs>
                <linearGradient id="lyra-ge-mark" x1="0" y1="32" x2="32" y2="0" gradientUnits="userSpaceOnUse">
                  <stop stopColor="#3b5bdb" />
                  <stop offset="0.55" stopColor="#43d18b" />
                  <stop offset="1" stopColor="#f3a33a" />
                </linearGradient>
              </defs>
              <rect x="0.5" y="0.5" width="31" height="31" rx="7.5" fill="url(#lyra-ge-mark)" />
              <path d="M12 20 L20 12 M20 12 H13.5 M20 12 V18.5" stroke="#ffffff" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" fill="none" />
            </svg>
            <b style={{ fontSize: 16 }}>Lyra</b>
          </header>
          <main style={{ flex: 1, display: 'grid', placeItems: 'center', padding: '32px 16px' }}>
            <div style={{ width: '100%', maxWidth: 420 }}>
              <div className="lyra-ge-card" style={{ display: 'grid', justifyItems: 'center', gap: 12, padding: '32px 16px', textAlign: 'center' }}>
                <span className="lyra-ge-tile" aria-hidden="true" style={{ width: 36, height: 36, borderRadius: 10, display: 'grid', placeItems: 'center' }}>
                  <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round">
                    <path d="M21 12a9 9 0 1 1-2.64-6.36" />
                    <path d="M21 3v6h-6" />
                  </svg>
                </span>
                <h1 style={{ fontSize: 16, fontWeight: 600, margin: 0 }}>{updated ? 'Lyra could not load part of this page' : 'Lyra could not start'}</h1>
                <p className="lyra-ge-muted" style={{ fontSize: 12, margin: 0, maxWidth: '26ch' }}>
                  {updated ? 'Lyra may have just been updated.' : 'Reloading usually fixes it.'}
                </p>
                <button
                  type="button"
                  onClick={() => window.location.reload()}
                  style={{
                    minHeight: 44,
                    padding: '0 16px',
                    fontSize: 16,
                    fontWeight: 600,
                    fontFamily: 'inherit',
                    color: '#07090c',
                    background: 'linear-gradient(90deg, #5b7cf0 0%, #43d18b 50%, #f3a33a 100%)',
                    border: 0,
                    borderRadius: 10,
                    cursor: 'pointer',
                  }}
                >
                  Reload Lyra
                </button>
              </div>
              {error.digest ? (
                <p className="lyra-ge-muted" style={{ fontSize: 12, textAlign: 'center', margin: '12px 0 0' }}>
                  Reference {error.digest}
                </p>
              ) : null}
            </div>
          </main>
        </div>
      </body>
    </html>
  );
}
