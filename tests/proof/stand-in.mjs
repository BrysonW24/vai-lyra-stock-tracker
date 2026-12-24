/** Never to be merged. The pictures' stand-in, plus any number of made-up readers who can each save a goal and read it back. */
import { createServer, request as ask } from 'node:http';
import { startStandIn } from '../signed-in/stand-in.mjs';

const goals = new Map();
const readerIn = (authorization) => {
  try { return JSON.parse(Buffer.from(authorization.split(' ')[1].split('.')[1], 'base64url').toString()).sub ?? ''; } catch { return ''; }
};
await startStandIn({ port: 54398, logFile: undefined });
createServer((request, response) => {
  const url = new URL(request.url, 'http://127.0.0.1');
  const id = readerIn(request.headers.authorization);
  const send = (body) => { response.writeHead(200, { 'content-type': 'application/json', 'content-range': '0-0/1' }); response.end(JSON.stringify(body)); };
  const row = (one) => send((request.headers.accept ?? '').includes('vnd.pgrst.object') ? one : [one]);
  if (id.startsWith('aaaaaaaa')) {
    if (url.pathname === '/auth/v1/user') return send({ id, email: 'press-reader@example.test', aud: 'authenticated', role: 'authenticated', app_metadata: { provider: 'email' }, user_metadata: { onboarded: true }, created_at: '2026-10-01T00:00:00Z' });
    if (request.method === 'GET' && url.pathname === '/rest/v1/profiles') return row({ id, display_name: 'Press Reader', base_currency: 'AUD', created_at: '2026-10-01T00:00:00Z' });
    if (request.method === 'GET' && url.pathname === '/rest/v1/operator_profiles') return row({ user_id: id, experience_level: 'beginner', cash_available: 10000, goal_target_amount: goals.get(id) ?? null });
    if (url.pathname === '/rest/v1/rpc/set_goal_figure') {
      let body = '';
      request.on('data', (part) => { body += part; });
      request.on('end', () => { goals.set(id, JSON.parse(body).p_amount); send(null); });
      return undefined;
    }
  }
  return request.pipe(ask({ port: 54398, host: '127.0.0.1', path: request.url, method: request.method, headers: request.headers }, (answer) => {
    response.writeHead(answer.statusCode, answer.headers);
    answer.pipe(response);
  }));
}).listen(54399, '127.0.0.1');
