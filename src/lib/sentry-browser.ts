import * as Sentry from '@sentry/nextjs';
import { plainEnvelopes, scrubSentryEvent, scrubSentrySpan } from './sentry-scrub';

/**
 * How Sentry runs in the browser. It keeps no note of what was pressed, typed or printed to the console, and everything
 * else passes the same last step as on the server. Its screen recording and its own feedback box are separate parts that
 * are not added here, so neither runs.
 */
export function browserSentryOptions(dsn: string) {
  return {
    dsn,
    // Full traces in dev for visibility; 10% in production to stay within quota.
    tracesSampleRate: process.env.NODE_ENV === 'development' ? 1 : 0.1,
    // No network address, cookie or person.
    sendDefaultPii: false,
    integrations: [Sentry.breadcrumbsIntegration({ dom: false, console: false }), plainEnvelopes],
    beforeSend: <E extends object>(event: E) => scrubSentryEvent(event),
    beforeSendTransaction: <E extends object>(event: E) => scrubSentryEvent(event),
    // A press's own timing is sent by itself, past the two above.
    beforeSendSpan: <S extends object>(span: S) => scrubSentrySpan(span),
  };
}
