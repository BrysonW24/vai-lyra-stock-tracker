import { describe, expect, it } from 'vitest';
import { newGroqModels } from '../discover-groq-models.mjs';

describe('read-only Groq model discovery', () => {
  it('lists new active IDs for review without treating them as free or approved', () => {
    const reviewed = new Set(['groq:openai/gpt-oss-120b']);
    expect(newGroqModels({ data: [
      { id: 'openai/gpt-oss-120b', active: true },
      { id: 'qwen/new-27b', active: true },
      { id: 'qwen/new-27b', active: true },
      { id: 'old/model', active: false },
      { id: 'bad|id', active: true },
    ] }, reviewed)).toEqual([{ id: 'qwen/new-27b', review: 'free-tier and task fit required' }]);
  });

  it('rejects malformed catalog responses instead of implying a successful empty scan', () => {
    expect(() => newGroqModels({ data: null }, new Set())).toThrow('malformed');
  });
});
