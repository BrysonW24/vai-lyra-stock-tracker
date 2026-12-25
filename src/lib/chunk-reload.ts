/**
 * A tab left open across a deploy asks for page files that no longer exist, and the page breaks.
 * One full reload fetches the new ones. This decides when that reload is allowed, so it can never loop:
 *
 * - a marker is set before reloading; while it is there, no second reload;
 * - the marker is cleared only after a page has stayed up for a while with no such error;
 * - whatever happens, a tab reloads itself at most MAX_RELOADS times;
 * - it never reloads itself while the browser says there is no connection;
 * - it never reloads itself for a file that is still on the server. Safari reports a file as failed when a person
 *   leaves a page that was still fetching it, and a reload then brings back the page they left.
 *
 * Without sessionStorage there is nothing to remember a reload by, so none happens.
 */
const MARKER = 'lyra:chunk-reload';
const COUNT = 'lyra:chunk-reload-count';
export const MAX_RELOADS = 3;
/** How long a page must stay up before the next missing file may reload it again. */
export const SETTLED_MS = 30_000;

/** How long a page waits before it says a file did not load, when the file is still on the server. A page being left is gone by then. */
export const STILL_HERE_MS = 3_000;

/**
 * How long a page that has started to leave counts as leaving. It says nothing in that time, because the bar's Reload would
 * cancel the visit. A visit that never happens gets the bar after it. This hangs on `beforeunload`, which an iPhone may
 * not send: there the bar can show while the next page is slow to answer. A file that is still on the server never reloads
 * the page, with that signal or without it.
 */
export const LEAVING_MS = 20_000;

const CHUNK_MESSAGE = /Loading (CSS )?chunk [^ ]+ failed|Failed to fetch dynamically imported module|error loading dynamically imported module|Importing a module script failed/i;

/** The address of a page file, as a failure's own words give it. */
const FILE_ADDRESS = /https?:[^\s)]+\/_next\/static\/[^\s)]+/;

type Store = Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>;

let failedThisLoad = false;

/** The words every surface uses when a page's files could not be loaded (a deploy removed them, or the connection dropped - we cannot tell which, so the words are true for both). */
export const UPDATED_TITLE = 'Lyra could not load part of this page';
// One sentence, as system-states.html draws it. The inline guard below reuses it, so change it here only.
export const UPDATED_HINT = 'Lyra may have just been updated.';
export const UPDATED_BUTTON = 'Reload';

export function isChunkLoadError(error: unknown): boolean {
  const { name, message } = (error ?? {}) as { name?: unknown; message?: unknown };
  return name === 'ChunkLoadError' || (typeof message === 'string' && CHUNK_MESSAGE.test(message));
}

/**
 * With no connection a reload cannot fetch the missing file. It swaps the page for the browser's own error page and
 * loses whatever was typed, so the page stays and offers Reload instead. Only a plain "no" from the browser counts.
 */
const offline = (): boolean => typeof navigator !== 'undefined' && navigator.onLine === false;

/** The file that failed, when the error says which one. */
function failedFile(error: unknown): string | null {
  const { request, message } = (error ?? {}) as { request?: unknown; message?: unknown };
  return FILE_ADDRESS.exec(`${request ?? ''} ${message ?? ''}`)?.[0] ?? null;
}

/** True when the server no longer has the file, or the error doesn't say which file it was. The inline guard below asks the same way. */
export async function fileIsGone(error: unknown): Promise<boolean> {
  const file = failedFile(error);
  if (!file) return true;
  const answer = await fetch(file, { method: 'HEAD', cache: 'no-store' }).catch(() => null);
  return answer !== null && !answer.ok;
}

/** True once per broken page: the caller should reload now. */
export function claimReload(error: unknown, storage: () => Store = () => window.sessionStorage): boolean {
  if (!isChunkLoadError(error)) return false;
  failedThisLoad = true;
  if (offline()) return false;
  try {
    const store = storage();
    const used = Number(store.getItem(COUNT) ?? 0);
    if (store.getItem(MARKER) || used >= MAX_RELOADS) return false;
    store.setItem(MARKER, '1');
    store.setItem(COUNT, String(used + 1));
    // A browser can accept a write and keep nothing; reload only if the marker really stayed.
    return store.getItem(MARKER) === '1';
  } catch {
    return false;
  }
}

/** Called once a page has stayed up for SETTLED_MS. */
export function clearAfterGoodLoad(storage: () => Store = () => window.sessionStorage): void {
  if (failedThisLoad || (typeof window !== 'undefined' && (window as { __lyraChunkFailed?: boolean }).__lyraChunkFailed)) return;
  try {
    storage().removeItem(MARKER);
  } catch {
    /* nothing was remembered, so there is nothing to clear */
  }
}

export function resetChunkReloadForTests(): void {
  failedThisLoad = false;
}

/**
 * The same guard as claimReload, as plain text for an inline <script> in the page head. It has to be
 * inline: when a deploy removed the page's own script files, nothing that lives in a chunk can run, and
 * React never starts, so no error boundary can catch it. It asks the server whether the file is gone (or reads that
 * the browser was already told so), and reloads once if it is (same marker, same cap). It never reloads a page that is on its way out. If the file is still there, or
 * the reload is spent, it puts a visible "Lyra could not load part of this page - Reload" bar on the page instead of leaving it blank.
 */
export const CHUNK_GUARD_SCRIPT = `(function(){
var W=window,M=${JSON.stringify(MARKER)},C=${JSON.stringify(COUNT)},MAX=${MAX_RELOADS},RE=new RegExp(${JSON.stringify(CHUNK_MESSAGE.source)},'i'),AT=new RegExp(${JSON.stringify(FILE_ADDRESS.source)}),LEFT=0,GOING=0;
function claim(){try{var s=W.sessionStorage,u=Number(s.getItem(C)||0);if(s.getItem(M)||u>=MAX)return false;s.setItem(M,'1');s.setItem(C,String(u+1));return s.getItem(M)==='1'}catch(e){return false}}
function bar(){W.__lyraChunkFailed=true;var d=W.document;if(!d||d.getElementById('lyra-updated'))return;var b=d.createElement('div');b.id='lyra-updated';b.setAttribute('role','alert');
b.style.cssText='position:fixed;left:0;right:0;top:0;z-index:2147483647;display:flex;gap:12px;align-items:center;justify-content:center;padding:12px 16px;background:#2a1f0f;color:#eef3f8;border-bottom:1px solid #9a6a1f;font:14px -apple-system,BlinkMacSystemFont,system-ui,sans-serif';
var t=d.createElement('span');t.textContent=${JSON.stringify(UPDATED_TITLE + ' - ' + UPDATED_HINT)};var k=d.createElement('button');k.type='button';k.textContent=${JSON.stringify(UPDATED_BUTTON)};
k.style.cssText='padding:0 18px;min-height:44px;min-width:44px;border-radius:8px;border:1px solid #9a6a1f;background:#f3a33a;color:#07090c;font:inherit;font-weight:600;cursor:pointer';k.onclick=function(){W.location.reload()};
b.appendChild(t);b.appendChild(k);(d.body||d.documentElement).appendChild(b)}
function act(){W.__lyraChunkFailed=true;if(claim())W.location.reload();else bar()}
function told(u){try{return W.performance.getEntriesByName(u).some(function(e){return e.responseStatus>=400})}catch(e){return false}}
function leaving(){return GOING+${LEAVING_MS}-Date.now()}
function hit(u){if(W.navigator&&W.navigator.onLine===false)return bar();if(!u||!W.fetch)return act();
var here=LEFT,wait=setTimeout(say,${STILL_HERE_MS});
function say(){if(LEFT!==here)return;var more=leaving();if(more>0)wait=setTimeout(say,more);else bar()}
function answer(gone){if((gone||told(u))&&LEFT===here&&leaving()<=0){clearTimeout(wait);act()}}
W.fetch(u,{method:'HEAD',cache:'no-store'}).then(function(r){answer(!r.ok)},function(){answer(false)})}
function file(r){var m=AT.exec((r.request||'')+' '+(r.message||''));return m&&m[0]}
W.addEventListener('pagehide',function(){LEFT++});
W.addEventListener('beforeunload',function(){GOING=Date.now()});
W.addEventListener('error',function(e){var t=e&&e.target;if(t&&(t.tagName==='SCRIPT'||t.tagName==='LINK')){var u=String(t.src||t.href||'');if(u.indexOf('/_next/static/')>-1)hit(u);return}
if(e&&e.message&&RE.test(String(e.message)))hit(file(e))},true);
W.addEventListener('unhandledrejection',function(e){var r=(e&&e.reason)||{};if(r.name==='ChunkLoadError'||RE.test(String(r.message||'')))hit(file(r))});
})();`;
