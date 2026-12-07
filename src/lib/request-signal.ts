/** Ask for one name's reading or closes with the ticker in the body, never in the web address. */
export function postSymbol(path: '/api/signals' | '/api/trades/prices', symbol: string): Promise<Response> {
  return fetch(path, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ symbol }) });
}
