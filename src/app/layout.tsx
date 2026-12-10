import type { Metadata, Viewport } from 'next';
import { Analytics } from '@vercel/analytics/next';
import { SpeedInsights } from '@vercel/speed-insights/next';
import './globals.css';
import { BRAND_NAME, BRAND_TAGLINE } from '@/lib/brand';
import { PinGate } from '@/components/PinGate';
import { UsageTracker } from '@/components/UsageTracker';
import { ChunkReloadReset } from '@/components/ChunkReloadReset';
import { NotificationEngagementBeacon } from '@/components/NotificationEngagementBeacon';
import ExternalLinkBoundary from '@/components/native/ExternalLinkBoundary';
import { THEME_INIT_SCRIPT, THEME_COLOR } from '@/lib/theme';
import { CHUNK_GUARD_SCRIPT } from '@/lib/chunk-reload';

export const metadata: Metadata = {
  metadataBase: new URL(process.env.NEXT_PUBLIC_APP_URL || 'https://lyra.vivacityai.com.au'),
  // Template so every page can set a one-word title and still carry the brand -
  // 40 tabs all reading the identical brand string made history/bookmarks useless.
  title: {
    default: `${BRAND_NAME} - ${BRAND_TAGLINE}`,
    template: `%s · ${BRAND_NAME}`,
  },
  description: 'Deterministic momentum, portfolio, watchlist, and market-intelligence console for US technology stocks.',
  openGraph: {
    title: `${BRAND_NAME} - ${BRAND_TAGLINE}`,
    description: 'US tech signals - scored, explained, overlaid on your book. Research, not advice; alerts when your setups trigger.',
    siteName: BRAND_NAME,
    type: 'website',
    images: [{ url: '/icons/icon-512.png', width: 512, height: 512, alt: `${BRAND_NAME} logo` }],
  },
  twitter: {
    card: 'summary',
    title: `${BRAND_NAME} - ${BRAND_TAGLINE}`,
    description: 'US tech signals - scored, explained, overlaid on your book.',
    images: ['/icons/icon-512.png'],
  },
  manifest: '/manifest.webmanifest',
  appleWebApp: {
    capable: true,
    title: 'Lyra',
    statusBarStyle: 'default',
  },
  icons: {
    icon: [
      { url: '/icons/icon-192.png', sizes: '192x192', type: 'image/png' },
      { url: '/icons/icon-512.png', sizes: '512x512', type: 'image/png' },
    ],
    apple: [{ url: '/icons/icon-192.png', sizes: '192x192', type: 'image/png' }],
  },
};

export const viewport: Viewport = {
  // The default. Someone who chose dark gets the dark bar from lib/theme.
  themeColor: THEME_COLOR.light,
  // Edge-to-edge rendering for the iOS shell and installed PWA. Without cover,
  // env(safe-area-inset-*) is always 0 and every safe-area pad in the app is inert.
  viewportFit: 'cover',
};

// Nothing request-specific may be read here: this layout wraps EVERY route, so one cookie or
// header read makes all of them dynamic - including the public pages that should be prerendered.
// Per-visitor state belongs in the component that needs it (see components/AppShell.tsx).
export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="en" data-theme="light" suppressHydrationWarning>
      <head>
        {/* No-FOUC theme: light is served; this takes it off before paint for someone who chose
            dark. Runs synchronously in <head>. */}
        <script dangerouslySetInnerHTML={{ __html: THEME_INIT_SCRIPT }} />
        {/* A deploy while a tab is open (or loading) removes that page's script files: reload once, or say so. */}
        <script dangerouslySetInnerHTML={{ __html: CHUNK_GUARD_SCRIPT }} />
      </head>
      <body>
        <PinGate />
        {children}
        <NotificationEngagementBeacon />
        <UsageTracker />
        <ExternalLinkBoundary />
        <ChunkReloadReset />
        <Analytics />
        <SpeedInsights />
      </body>
    </html>
  );
}
