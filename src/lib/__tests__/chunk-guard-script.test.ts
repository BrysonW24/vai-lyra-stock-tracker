// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { CHUNK_GUARD_SCRIPT, LEAVING_MS } from '../chunk-reload';

const reload = vi.fn();
/** What the server says of a file: gone unless a test says otherwise. */
const server = vi.fn(async (_file: string, _init?: RequestInit) => new Response(null, { status: 404 }));

function install() {
  document.body.innerHTML = '';
  sessionStorage.clear();
  reload.mockClear();
  server.mockClear();
  vi.stubGlobal('fetch', server);
  Object.defineProperty(window, 'location', { configurable: true, value: { ...window.location, reload } });
  new Function(CHUNK_GUARD_SCRIPT)();
}
/** The server's answer has come back. */
const answered = () => new Promise((done) => setTimeout(done, 0));
async function failScript(src: string) {
  const el = document.createElement('script');
  el.src = src;
  document.body.appendChild(el);
  el.dispatchEvent(new Event('error')); // a resource error does not bubble; the guard listens in the capture phase
  await answered();
}

beforeEach(install);
afterEach(() => {
  delete (window as { __lyraChunkFailed?: boolean }).__lyraChunkFailed;
  window.dispatchEvent(new Event('pagehide')); // the guard this test installed is done with
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

describe('inline chunk guard', () => {
  it('reloads once when a page script under /_next/static/ fails to load', async () => {
    await failScript('https://x.test/_next/static/chunks/app/page-abc.js');
    expect(reload).toHaveBeenCalledTimes(1);
    expect(document.getElementById('lyra-updated')).toBeNull();
  });

  it('shows the visible "could not load" bar instead of reloading again, and the button reloads', async () => {
    await failScript('https://x.test/_next/static/chunks/a.js');
    reload.mockClear();
    await failScript('https://x.test/_next/static/chunks/b.js');
    expect(reload).not.toHaveBeenCalled();
    const bar = document.getElementById('lyra-updated');
    expect(bar?.textContent).toContain('Lyra could not load part of this page');
    bar?.querySelector('button')?.click();
    expect(reload).toHaveBeenCalledTimes(1);
  });

  it('ignores failures that are not the app\'s own files', async () => {
    await failScript('https://cdn.other.test/widget.js');
    expect(reload).not.toHaveBeenCalled();
    expect(document.getElementById('lyra-updated')).toBeNull();
  });

  it('treats a rejected dynamic import as a missing file, but not an ordinary rejection', async () => {
    const reject = (reason: unknown) => {
      const e = new Event('unhandledrejection');
      Object.assign(e, { reason });
      window.dispatchEvent(e);
    };
    reject(new Error('something else'));
    expect(reload).not.toHaveBeenCalled();
    reject(Object.assign(new Error('Loading chunk 7 failed.'), { name: 'ChunkLoadError' }));
    expect(reload).toHaveBeenCalledTimes(1);
  });

  it('offline, keeps the page and what was typed, and shows the bar; its button still reloads', async () => {
    const onLine = vi.spyOn(window.navigator, 'onLine', 'get').mockReturnValue(false);
    const note = document.createElement('textarea');
    note.value = 'half a note';
    document.body.appendChild(note);
    await failScript('https://x.test/_next/static/chunks/a.js');
    expect(reload).not.toHaveBeenCalled();
    expect(document.querySelector('textarea')?.value).toBe('half a note');
    expect(document.getElementById('lyra-updated')?.textContent).toContain('Lyra could not load part of this page');

    onLine.mockReturnValue(true);
    document.getElementById('lyra-updated')?.querySelector('button')?.click();
    expect(reload).toHaveBeenCalledTimes(1);
    onLine.mockRestore();
  });

  it('never reloads more than the cap in one tab', async () => {
    for (let i = 0; i < 6; i += 1) {
      sessionStorage.removeItem('lyra:chunk-reload'); // as if each reload had settled
      await failScript(`https://x.test/_next/static/chunks/${i}.js`);
    }
    expect(reload).toHaveBeenCalledTimes(3);
    expect(document.getElementById('lyra-updated')).not.toBeNull();
  });

  describe('a file that is still on the server: stopped, not gone', () => {
    const FILE = 'https://x.test/_next/static/chunks/app/disclaimer/page-abc.js';
    const failed = () => (window as { __lyraChunkFailed?: boolean }).__lyraChunkFailed;
    beforeEach(() => {
      vi.useFakeTimers();
      server.mockImplementation(async () => new Response(null, { status: 200 }));
    });
    afterEach(() => { server.mockImplementation(async () => new Response(null, { status: 404 })); });
    const fail = async () => { const failing = failScript(FILE); await vi.advanceTimersByTimeAsync(1); await failing; };

    it('never reloads over the page a person has gone to', async () => {
      await fail();
      window.dispatchEvent(new Event('pagehide'));
      await vi.advanceTimersByTimeAsync(LEAVING_MS * 2);
      expect(server).toHaveBeenCalledWith(FILE, { method: 'HEAD', cache: 'no-store' });
      expect(reload).not.toHaveBeenCalled();
      expect(sessionStorage.getItem('lyra:chunk-reload')).toBeNull();
      expect(document.getElementById('lyra-updated')).toBeNull();
      expect(failed()).toBeUndefined();
    });

    it('nor when the leaving stops the question too', async () => {
      server.mockImplementation(async () => { throw new TypeError('Load failed'); });
      await fail();
      expect(reload).not.toHaveBeenCalled();
    });

    it('nor when the loader reports the same file', async () => {
      const event = new Event('unhandledrejection');
      Object.assign(event, { reason: Object.assign(new Error(`Loading chunk 7819 failed.\n(error: ${FILE})`), { name: 'ChunkLoadError', request: FILE }) });
      window.dispatchEvent(event);
      await vi.advanceTimersByTimeAsync(1);
      expect(server).toHaveBeenCalledWith(FILE, expect.anything());
      expect(reload).not.toHaveBeenCalled();
    });

    it('nor when the file is gone but the page is on its way out', async () => {
      server.mockImplementation(async () => new Response(null, { status: 404 }));
      window.dispatchEvent(new Event('beforeunload'));
      await fail();
      expect(reload).not.toHaveBeenCalled();
      expect(sessionStorage.getItem('lyra:chunk-reload')).toBeNull();
    });

    it.each([['said', true], ['never said, as on an iPhone', false]])('says nothing while a slow next page is on its way, with the leaving %s', async (_words, said) => {
      if (said) window.dispatchEvent(new Event('beforeunload'));
      await fail();
      await vi.advanceTimersByTimeAsync(LEAVING_MS - 1_000);
      expect(document.getElementById('lyra-updated')).toBeNull();
      window.dispatchEvent(new Event('pagehide'));
      await vi.advanceTimersByTimeAsync(LEAVING_MS * 2);
      expect(document.getElementById('lyra-updated')).toBeNull();
      expect(reload).not.toHaveBeenCalled();
    });

    it('says so in the end when the visit never happens, counted from when the leaving began', async () => {
      await fail();
      await vi.advanceTimersByTimeAsync(LEAVING_MS - 1_000);
      window.dispatchEvent(new Event('beforeunload'));
      await vi.advanceTimersByTimeAsync(LEAVING_MS - 1_000);
      expect(document.getElementById('lyra-updated')).toBeNull();
      await vi.advanceTimersByTimeAsync(1_000);
      expect(document.getElementById('lyra-updated')?.textContent).toContain('Lyra could not load part of this page');
      expect(reload).not.toHaveBeenCalled();
    });

    it('says so, with a Reload button, once the page has plainly stayed', async () => {
      await fail();
      expect(document.getElementById('lyra-updated')).toBeNull();
      await vi.advanceTimersByTimeAsync(LEAVING_MS);
      expect(reload).not.toHaveBeenCalled();
      document.getElementById('lyra-updated')?.querySelector('button')?.click();
      expect(reload).toHaveBeenCalledTimes(1);
    });

    it('reloads when the browser was told the file was missing, whatever the server says now', async () => {
      vi.spyOn(window.performance, 'getEntriesByName').mockReturnValue([{ responseStatus: 404 } as unknown as PerformanceEntry]);
      await fail();
      expect(reload).toHaveBeenCalledTimes(1);
      vi.restoreAllMocks();
    });
  });
});
