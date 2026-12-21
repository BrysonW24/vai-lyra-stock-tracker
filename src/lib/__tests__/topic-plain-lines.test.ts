// Every topic leads with one short plain line of its own (learn-topic.html).
import { describe, expect, it } from 'vitest';
import { EDUCATION_MODULES } from '@/lib/education';

describe('topic plain lines', () => {
  it('gives every topic one short sentence that is not its definition', () => {
    for (const topic of EDUCATION_MODULES) {
      expect(topic.plain.split(/\s+/).length, topic.id).toBeLessThanOrEqual(15);
      expect(topic.plain, topic.id).toMatch(/^[A-Z0-9][^.!?]*(\.\d[^.!?]*)*\.$/);
      expect(topic.definition, topic.id).not.toContain(topic.plain);
    }
    expect(new Set(EDUCATION_MODULES.map((topic) => topic.plain)).size).toBe(EDUCATION_MODULES.length);
  });
});
