// Where a model on this machine listens, for `run.mjs --local yes`. Off unless both are set, and
// only an address on this machine: "local" must never quietly mean somebody else's server.
const HERE = new Set(['127.0.0.1', 'localhost', '[::1]']);

export function localEndpoint(env) {
  const url = (env.LYRA_LOCAL_URL ?? '').trim();
  const model = (env.LYRA_LOCAL_MODEL ?? '').trim();
  if (!url || !model) return { error: 'No local model is set. Give LYRA_LOCAL_URL and LYRA_LOCAL_MODEL.' };
  let host = '';
  try {
    const parsed = new URL(url);
    if (parsed.protocol === 'http:' || parsed.protocol === 'https:') host = parsed.hostname;
  } catch {
    host = '';
  }
  if (!HERE.has(host)) return { error: 'LYRA_LOCAL_URL is not an address on this machine (127.0.0.1, localhost or [::1]).' };
  return { endpoint: url.replace(/\/+$/, ''), model };
}
