/** Never to be merged. The pictures' stand-in, with one thing added: it answers a sign-in that asks to be renewed. */
import { createServer, request as ask } from 'node:http';
import { appendFileSync, mkdirSync, writeFileSync } from 'node:fs';
import { sessionFor, startStandIn } from '../signed-in/stand-in.mjs';

const LOG = 'proof/requests.txt';
mkdirSync('proof', { recursive: true });
await startStandIn({ port: 54398, logFile: LOG });
writeFileSync(LOG, '');
createServer((request, response) => {
  if (request.url.startsWith('/auth/v1/token')) {
    let body = '';
    request.on('data', (part) => { body += part; });
    request.on('end', () => {
      appendFileSync(LOG, 'auth renewed\n');
      const { refresh_token: token = '' } = JSON.parse(body || '{}');
      response.writeHead(200, { 'content-type': 'application/json' });
      response.end(JSON.stringify(sessionFor({ id: token.replace('refresh-', '') })));
    });
    return;
  }
  request.pipe(ask({ port: 54398, host: '127.0.0.1', path: request.url, method: request.method, headers: request.headers }, (answer) => {
    response.writeHead(answer.statusCode, answer.headers);
    answer.pipe(response);
  }));
}).listen(54399, '127.0.0.1');
