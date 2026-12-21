import { describe, expect, it } from 'vitest';
import type { PublishedRead } from '@/lib/updates/store';
import { writerLabel, writtenBy } from '../view';

const PATH = '/home/runner/work/_temp/local-model/model.gguf';

describe('who wrote it, in a reader\'s words', () => {
  it('never prints the file the model was loaded from', () => {
    const label = writerLabel({ prose: 'Words.', writer: { model: PATH, provider: 'local' } } as PublishedRead)!;
    expect(label.startsWith("Written by an open-source model running on Lyra's own machine.")).toBe(true);
    expect(label).not.toContain('/home');
    expect(label).not.toContain('gguf');
  });

  it('never prints the model\'s id', () => {
    const label = writerLabel({ prose: 'Words.', writer: { model: 'openai/gpt-oss-120b', provider: 'groq' } } as PublishedRead)!;
    expect(label.startsWith('Written by a free open-source model.')).toBe(true);
    expect(label).not.toContain('gpt-oss');
  });

  it('says where the model ran, and plain Lyra for an unknown writer', () => {
    expect(writtenBy('local')).toBe("Written by an open-source model running on Lyra's own machine");
    for (const provider of ['groq', 'cloudflare', 'openrouter']) expect(writtenBy(provider)).toBe('Written by a free open-source model');
    expect(writtenBy('')).toBe('Written by Lyra');
    expect(writtenBy('somewhere')).toBe('Written by Lyra');
  });
});
