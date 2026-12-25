import { describe, expect, it } from 'vitest';
import { stoppedBy } from './walker';

const error = (...log: string[]) => new Error(['locator.click: Timeout 3000ms exceeded.', 'Call log:', ...log.map((line) => `\u001b[2m  - ${line}\u001b[22m`)].join('\n'));

describe('what stopped a press', () => {
  it('names what was over the control, from the last try', () => {
    expect(stoppedBy(error('waiting for element to be visible, enabled and stable', 'element is not stable', '<div class="bar"></div> intercepts pointer events', 'retrying click action')))
      .toBe('<div class="bar"></div> intercepts pointer events');
  });

  it('says when it was moving or off the screen', () => {
    expect(stoppedBy(error('element is not stable'))).toBe('element is not stable');
    expect(stoppedBy(error('element is outside of the viewport'))).toBe('element is outside of the viewport');
  });

  it('gives the first line when the browser gave no reason', () => {
    expect(stoppedBy(error('waiting for locator'))).toBe('Error: locator.click: Timeout 3000ms exceeded.');
  });
});
