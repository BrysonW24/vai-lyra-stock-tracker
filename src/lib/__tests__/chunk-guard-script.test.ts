// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { CHUNK_GUARD_SCRIPT } from '../chunk-reload';

const reload = vi.fn();

function install() {
  document.body.innerHTML = '';
  sessionStorage.clear();
  reload.mockClear();
  Object.defineProperty(window, 'location', { configurable: true, value: { ...window.location, reload } });
  new Function(CHUNK_GUARD_SCRIPT)();
}
function failScript(src: string) {
  const el = document.createElement('script');
  el.src = src;
  document.body.appendChild(el);
  el.dispatchEvent(new Event('error')); // a resource error does not bubble; the guard listens in the capture phase
}

beforeEach(install);
afterEach(() => {
  delete (window as { __lyraChunkFailed?: boolean }).__lyraChunkFailed;
});

describe('inline chunk guard', () => {
  it('reloads once when a page script under /_next/static/ fails to load', () => {
    failScript('https://x.test/_next/static/chunks/app/page-abc.js');
    expect(reload).toHaveBeenCalledTimes(1);
    expect(document.getElementById('lyra-updated')).toBeNull();
  });

  it('shows the visible "could not load" bar instead of reloading again, and the button reloads', () => {
    failScript('https://x.test/_next/static/chunks/a.js');
    reload.mockClear();
    failScript('https://x.test/_next/static/chunks/b.js');
    expect(reload).not.toHaveBeenCalled();
    const bar = document.getElementById('lyra-updated');
    expect(bar?.textContent).toContain('Lyra could not load part of this page');
    bar?.querySelector('button')?.click();
    expect(reload).toHaveBeenCalledTimes(1);
  });

  it('ignores failures that are not the app\'s own files', () => {
    failScript('https://cdn.other.test/widget.js');
    expect(reload).not.toHaveBeenCalled();
    expect(document.getElementById('lyra-updated')).toBeNull();
  });

  it('treats a rejected dynamic import as a missing file, but not an ordinary rejection', () => {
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

  it('offline, keeps the page and what was typed, and shows the bar; its button still reloads', () => {
    const onLine = vi.spyOn(window.navigator, 'onLine', 'get').mockReturnValue(false);
    const note = document.createElement('textarea');
    note.value = 'half a note';
    document.body.appendChild(note);
    failScript('https://x.test/_next/static/chunks/a.js');
    expect(reload).not.toHaveBeenCalled();
    expect(document.querySelector('textarea')?.value).toBe('half a note');
    expect(document.getElementById('lyra-updated')?.textContent).toContain('Lyra could not load part of this page');

    onLine.mockReturnValue(true);
    document.getElementById('lyra-updated')?.querySelector('button')?.click();
    expect(reload).toHaveBeenCalledTimes(1);
    onLine.mockRestore();
  });

  it('never reloads more than the cap in one tab', () => {
    for (let i = 0; i < 6; i += 1) {
      sessionStorage.removeItem('lyra:chunk-reload'); // as if each reload had settled
      failScript(`https://x.test/_next/static/chunks/${i}.js`);
    }
    expect(reload).toHaveBeenCalledTimes(3);
    expect(document.getElementById('lyra-updated')).not.toBeNull();
  });
});
