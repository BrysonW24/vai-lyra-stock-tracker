import type { Metadata, Viewport } from 'next';
import './globals.css';
import { BRAND_NAME } from '@/lib/brand';
import { PageOwnerGuard } from '@/components/PageOwnerGuard';
import { PinGate } from '@/components/PinGate';
import { UsageTracker } from '@/components/UsageTracker';
import { VisitorCounts } from '@/components/VisitorCounts';
import { ChunkReloadReset } from '@/components/ChunkReloadReset';
import { HashLinkHistory } from '@/components/HashLinkHistory';
import { NotificationEngagementBeacon } from '@/components/NotificationEngagementBeacon';
import ExternalLinkBoundary from '@/components/native/ExternalLinkBoundary';
import { THEME_INIT_SCRIPT, THEME_COLOR } from '@/lib/theme';
import { SETUP_FIRST_DRAW_SCRIPT } from '@/lib/setup-first-draw';
import { CHUNK_GUARD_SCRIPT } from '@/lib/chunk-reload';

const SOCIAL_IMAGE = '/landing/lyra-social.jpg';
const WHAT_LYRA_DOES = 'Lyra finds US tech stocks that have fallen, and ranks the ones starting to turn up.';
const SOCIAL_IMAGE_ALT = `${BRAND_NAME}. Market intelligence that never sleeps.`;

export const metadata: Metadata = {
  metadataBase: new URL(process.env.NEXT_PUBLIC_APP_URL || 'https://lyra.vivacityai.com.au'),
  // Template so every page can set a one-word title and still carry the brand -
  // 40 tabs all reading the identical brand string made history/bookmarks useless.
  title: {
    default: BRAND_NAME,
    template: `%s · ${BRAND_NAME}`,
  },
  description: WHAT_LYRA_DOES,
  openGraph: {
    title: BRAND_NAME,
    description: `${WHAT_LYRA_DOES} Research only, not financial advice.`,
    siteName: BRAND_NAME,
    type: 'website',
    // The wide preview picture (1280x640), the same one the GitHub repository shows.
    images: [{ url: SOCIAL_IMAGE, width: 1280, height: 640, alt: SOCIAL_IMAGE_ALT }],
  },
  twitter: {
    card: 'summary_large_image',
    title: BRAND_NAME,
    description: WHAT_LYRA_DOES,
    images: [{ url: SOCIAL_IMAGE, width: 1280, height: 640, alt: SOCIAL_IMAGE_ALT }],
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
    <html lang="en" data-theme="light" data-scroll-behavior="smooth" suppressHydrationWarning>
      <head>
        {/* No-FOUC theme: light is served; this takes it off before paint for someone who chose
            dark. Runs synchronously in <head>. It also notes who has put Home's setup row away or finished it,
            so the row is right in the first paint (lib/setup-first-draw). */}
        <script dangerouslySetInnerHTML={{ __html: THEME_INIT_SCRIPT + SETUP_FIRST_DRAW_SCRIPT }} />
        {/* A deploy while a tab is open (or loading) removes that page's script files: reload once, or say so. */}
        <script dangerouslySetInnerHTML={{ __html: CHUNK_GUARD_SCRIPT }} />
      </head>
      <body>
        <PinGate />
        <PageOwnerGuard />
        {children}
        <NotificationEngagementBeacon />
        <UsageTracker />
        <ExternalLinkBoundary />
        <ChunkReloadReset />
        <HashLinkHistory />
        <VisitorCounts />
      </body>
    </html>
  );
}
