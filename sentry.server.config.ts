// Sentry server-runtime init - runs when the Node server handles a request (loaded from
// src/instrumentation.ts). Optional by design: with no DSN configured (demo mode, self-host, or a
// fork of this public repo) Sentry stays a complete no-op, so nothing is ever sent.
// https://docs.sentry.io/platforms/javascript/guides/nextjs/
import * as Sentry from '@sentry/nextjs';
import { plainEnvelopes, scrubSentryEvent } from './src/lib/sentry-scrub';

const dsn = process.env.SENTRY_DSN ?? process.env.NEXT_PUBLIC_SENTRY_DSN;

if (dsn) {
  Sentry.init({
    dsn,
    // Full traces in dev for visibility; 10% in production to stay within quota.
    tracesSampleRate: process.env.NODE_ENV === 'development' ? 1 : 0.1,
    // Send structured logs (Sentry.logger.*) to Sentry.
    enableLogs: true,
    // Never attach IPs, cookies or user identifiers on our behalf...
    sendDefaultPii: false,
    // ...and keep only what is safe of everything that does go out: no request body, no address,
    // no query and two plain headers (see src/lib/sentry-scrub.ts).
    integrations: [plainEnvelopes],
    beforeSend: (event) => scrubSentryEvent(event),
    beforeSendTransaction: (event) => scrubSentryEvent(event),
    // No request to another service carries Sentry's headers.
    tracePropagationTargets: [],
  });
}
