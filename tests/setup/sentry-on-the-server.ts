import { createRequire } from 'node:module';
import { createServer, type IncomingHttpHeaders } from 'node:http';
import type { AddressInfo } from 'node:net';

/**
 * Runs Lyra's own server or edge Sentry setup file on the real Sentry build for that runtime, and keeps what it would
 * send instead of sending it. One runtime for each test file: Sentry starts once in a process.
 */
type Runtime = 'server' | 'edge';
type Options = Record<string, unknown>;
/** How the page was opened: its Next.js span, and the trace headers its request came with, if any. */
export type Visit = { address: string; pattern: string; middleware?: boolean; from?: { sentryTrace: string; baggage: string } };
type Span = { setAttributes(attributes: Options): void; updateName(name: string): void; end(): void };
type Build = Record<string, unknown> & { init(options: Options): unknown; captureException(error: unknown): string; continueTrace<T>(from: Visit['from'], run: () => T): T; flush(ms: number): Promise<boolean> };

const packages = `${process.cwd()}/node_modules`;
const load = createRequire(`${packages}/@sentry/nextjs/package.json`);
const sent: string[] = [];

/** The runtime's Sentry, with every page timed and nothing leaving this process. */
export function sentryBuild(runtime: Runtime): Build {
  const build = load(`${packages}/@sentry/nextjs/build/cjs/${runtime}/index.js`) as Build;
  const { createTransport } = load('@sentry/core') as { createTransport(options: Options, send: (request: { body: string | Uint8Array }) => Promise<Options>): unknown };
  const transport = () =>
    createTransport({ recordDroppedEvent() {} }, async ({ body }) => {
      sent.push(typeof body === 'string' ? body : new TextDecoder().decode(body));
      return { statusCode: 200 };
    });
  return { ...build, init: (options: Options) => build.init({ ...options, tracesSampleRate: 1, transport }) };
}

/** Lines of Lyra's own code are part of a report, and this test's lines hold the made-up name. */
const withoutCode = (key: string, value: unknown) => (['pre_context', 'context_line', 'post_context'].includes(key) ? undefined : value);

/** Opens a page as Next.js does, calls another service from it, and throws. Gives every report and that service's headers. */
export async function openPageThatBreaks(build: Build, { address, pattern, middleware, from }: Visit, message: string) {
  const { trace, context, ROOT_CONTEXT } = load('@opentelemetry/api') as {
    trace: { getTracer(name: string): { startActiveSpan<T>(name: string, options: Options, run: (span: Span) => T): T } };
    context: { with<T>(at: unknown, run: () => T): T };
    ROOT_CONTEXT: unknown;
  };
  let received: IncomingHttpHeaders = {};
  const service = createServer((request, reply) => {
    received = request.headers;
    reply.end('ok');
  });
  await new Promise<void>((ready) => service.listen(0, '127.0.0.1', ready));
  const { port } = service.address() as AddressInfo;
  sent.length = 0;
  const name = middleware ? `middleware GET ${address}` : 'GET';
  const attributes = { 'http.method': 'GET', 'http.target': address, 'next.span_type': middleware ? 'Middleware.execute' : 'BaseServer.handleRequest', 'next.span_name': name };
  const open = () =>
    trace.getTracer('next.js').startActiveSpan(name, { kind: 1, attributes }, async (span) => {
      await (await fetch(`http://127.0.0.1:${port}${address}`)).text();
      build.captureException(new Error(message));
      // The report is written while the page is still open, before Next.js knows its pattern.
      await new Promise((later) => setTimeout(later, 10));
      if (!middleware) {
        span.setAttributes({ 'next.route': pattern, 'http.route': pattern, 'http.status_code': 200 });
        span.updateName(`GET ${pattern}`);
      }
      span.end();
    });
  await context.with(ROOT_CONTEXT, () => (from ? build.continueTrace(from, open) : open()));
  await build.flush(3000);
  service.close();
  const reports = sent.map((one) => {
    const [header, kind, body] = one.split('\n').map((line) => JSON.parse(line || '{}', withoutCode) as { type?: string; trace?: { trace_id?: string; transaction?: string } });
    return { header, type: kind.type, body: JSON.stringify(body) };
  });
  return { reports, received };
}

const page = { address: '/tickers/QZXW?date=QZXW', pattern: '/tickers/[symbol]' };
const traceId = '0af7651916cd43dd8448eb211c80319c';
/** The ways a page is opened. The last is a tab still running an earlier version, whose requests bring a named header. */
export const visits: [string, Visit][] = [
  ['opened by itself', page],
  ['in middleware', { ...page, middleware: true }],
  ['from a tab opened earlier', { ...page, from: { sentryTrace: `${traceId}-b7ad6b7169203331-1`, baggage: `sentry-trace_id=${traceId},sentry-public_key=key,sentry-sampled=true,sentry-sample_rand=0.1,sentry-transaction=%2Ftickers%2FQZXW` } }],
];
