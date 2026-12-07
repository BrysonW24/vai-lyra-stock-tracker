import { describe, expect, it } from 'vitest';
import type { PublishedRead } from '@/lib/updates/store';
import { writerLabel, writtenBy } from '../view';

const PATH = '/home/runner/work/_temp/local-model/model.gguf';

describe('who wrote it, in a reader\'s words', () => {
  it('never prints the file the model was loaded from', () => {
    const label = writerLabel({ prose: 'Words.', writer: { model: PATH, provider: 'local' } } as PublishedRead)!;
    expect(label.startsWith("Written by an open model running on Lyra's own machine.")).toBe(true);
    expect(label).not.toContain('/home');
    expect(label).not.toContain('gguf');
  });

  it('names a model that has a name, and says plain Lyra for an unknown writer', () => {
    expect(writtenBy('gemma-4-e4b', 'local')).toBe("Written by gemma-4-e4b, an open-source model running on Lyra's own machine");
    expect(writtenBy('@cf/google/gemma-4-26b-a4b-it', 'cloudflare')).toBe('Written by gemma-4-26b-a4b-it, an open-source model on a free hosted tier');
    expect(writtenBy('', '')).toBe('Written by Lyra');
    expect(writtenBy(PATH, 'somewhere')).toBe('Written by Lyra');
  });
});
