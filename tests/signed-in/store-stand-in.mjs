/**
 * A stand-in for the shared store (Upstash Redis over REST), kept in memory, for the pictures of Updates as one
 * read. Only the copy of the app those pictures are taken from is given its address (playwright.signed-in.config.ts),
 * so every other picture is taken with no shared store, as before.
 *
 * It answers the commands the app sends (src/lib/cache.ts and its callers) the way Redis does, expiry included, so a
 * rate limit or a claim behaves as it would live. `away(true)` makes it answer 503 to everything, as a store that is
 * down does: that is how the "read did not load" picture is reached.
 */
export function makeStore(seed = new Map()) {
  /** key -> { value, until } where `until` is when it expires, in ms, or null. */
  const kept = new Map([...seed].map(([key, value]) => [key, { value, until: null }]));
  let down = false;
  const live = (key) => {
    const entry = kept.get(key);
    if (entry && entry.until !== null && entry.until <= Date.now()) kept.delete(key);
    return kept.get(key);
  };
  const number = (key) => Number(live(key)?.value ?? 0) || 0;
  const put = (key, value, seconds) => kept.set(key, { value, until: seconds ? Date.now() + Number(seconds) * 1000 : (live(key)?.until ?? null) });
  const hash = (key) => {
    const entry = live(key);
    return entry && typeof entry.value === 'object' ? entry.value : {};
  };

  function run([name, ...args]) {
    const key = String(args[0] ?? '');
    switch (String(name).toUpperCase()) {
      case 'PING':
        return 'PONG';
      case 'GET': {
        const entry = live(key);
        return entry === undefined || typeof entry.value === 'object' ? null : String(entry.value);
      }
      case 'SET': {
        const flags = args.slice(2).map((flag) => String(flag).toUpperCase());
        if (flags.includes('NX') && live(key)) return null;
        const ex = flags.indexOf('EX');
        kept.set(key, { value: String(args[1]), until: ex >= 0 ? Date.now() + Number(args[ex + 3]) * 1000 : null });
        return 'OK';
      }
      case 'DEL':
        return args.filter((each) => kept.delete(String(each))).length;
      case 'INCR':
      case 'INCRBY': {
        const next = number(key) + (name.toUpperCase() === 'INCR' ? 1 : Number(args[1]));
        put(key, String(next));
        return next;
      }
      case 'EXPIRE': {
        const entry = live(key);
        if (!entry) return 0;
        entry.until = Date.now() + Number(args[1]) * 1000;
        return 1;
      }
      case 'HINCRBY': {
        const fields = { ...hash(key) };
        fields[args[1]] = (Number(fields[args[1]]) || 0) + Number(args[2]);
        put(key, fields);
        return fields[args[1]];
      }
      case 'HMGET': {
        const fields = hash(key);
        return args.slice(1).map((field) => (fields[field] === undefined ? null : String(fields[field])));
      }
      case 'EVAL': {
        // The one script the app sends (src/lib/market/eodhd-asx.ts): spend from a daily budget unless it would pass the limit.
        const [, , budget, cost, limit] = args;
        if (number(String(budget)) + Number(cost) > Number(limit)) return 0;
        put(String(budget), String(number(String(budget)) + Number(cost)), 172_800);
        return 1;
      }
      default:
        throw new Error(`ERR unknown command '${name}'`);
    }
  }

  return {
    away(on) {
      down = Boolean(on);
    },
    /** The status and body to answer one posted command with. */
    answer(body) {
      if (down) return [503, { error: 'the made-up store is away' }];
      try {
        return [200, { result: run(JSON.parse(body)) }];
      } catch (error) {
        return [400, { error: String(error.message ?? error) }];
      }
    },
  };
}
