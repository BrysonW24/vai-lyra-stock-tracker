/**
 * The first sentence of a backing note on Home: a whole sentence or the whole note, never a cut that
 * ends on "U.S." or "Inc." or drops a condition such as "up to" or "not yet finalised".
 */
import { describe, expect, it } from 'vitest';
import { leadSentence } from '@/components/simple/award-text';
import { GOV_AWARDS } from '@/lib/gov-awards';
import { SMART_MONEY } from '@/lib/smart-money';
import { CAPITAL_EVENTS } from '@/lib/world-radar';

describe('leadSentence', () => {
  it('cuts after a real sentence end', () => {
    expect(leadSentence('NASA awarded Redwire a contract for in-space manufacturing. The award adds to a string of small contracts.')).toBe(
      'NASA awarded Redwire a contract for in-space manufacturing.',
    );
  });

  it('never ends on an initialism, a company suffix, a title or a figure', () => {
    for (const text of [
      'The U.S. Navy awarded the contract. It funds a clock.',
      'Acme Inc. won the award from the Army. It funds a clock.',
      'Energy Fuels Corp. and the DOE signed it. It funds a mill.',
      'The No. 2 supplier won the award. It funds a mill.',
      'Dr. Smith led the program for the agency. It funds a mill.',
      'The deal was signed on Sept. 4 with the Army. It funds a mill.',
      'A $1.5B award went to the company. It funds a mill.',
    ]) {
      const lead = leadSentence(text);
      expect(text.startsWith(lead), text).toBe(true);
      expect(lead, text).not.toMatch(/\b(U\.S|Inc|Corp|No|Dr|Sept)\.$/);
      expect(lead, text).not.toMatch(/\$1\.$/);
    }
    expect(leadSentence('The U.S. Navy awarded the contract. It funds a clock.')).toBe('The U.S. Navy awarded the contract.');
    expect(leadSentence('Acme Inc. won the award from the Army. It funds a clock.')).toBe('Acme Inc. won the award from the Army.');
  });

  it('keeps the whole note when the rest qualifies the first sentence', () => {
    for (const text of [
      'The Army awarded the company a contract. The award is worth up to 40 million dollars.',
      'The agency selected the company for a grant. The grant is proposed and not yet finalised.',
      'The DOE backed the plant. A follow-on 1.5 million dollar addition brought the total to roughly 12 million dollars.',
      'The DOE chose the design. Cost-shared, pilot-plant program.',
      'The Navy ordered the parts. Delivery is subject to testing.',
      'The DOE awarded the grant. Only part of it has been paid.',
    ]) {
      expect(leadSentence(text), text).toBe(text);
    }
  });

  it('cuts when the rest only adds context, such as the only producer', () => {
    expect(leadSentence('The DOE extended the enrichment contract. Centrus remains the only licensed producer.')).toBe('The DOE extended the enrichment contract.');
  });

  it('keeps the whole note when the first sentence is too short or there is no clear end', () => {
    expect(leadSentence('SBIR. Thin-film chips for NASA.')).toBe('SBIR. Thin-film chips for NASA.');
    expect(leadSentence('One sentence with no second.')).toBe('One sentence with no second.');
    expect(leadSentence('Anchors the cryogenics node.')).toBe('Anchors the cryogenics node.');
  });

  it('over every backing note Lyra holds, gives a whole sentence or the whole note, never a cut that drops a condition', () => {
    const notes = [...GOV_AWARDS.map((a) => a.summary), ...SMART_MONEY.map((s) => s.catalyst), ...CAPITAL_EVENTS.map((e) => e.summary)]
      .map((text) => text?.trim())
      .filter((text): text is string => Boolean(text));
    expect(notes.length).toBeGreaterThan(50);
    let cut = 0;
    for (const note of notes) {
      const lead = leadSentence(note);
      if (lead === note) continue;
      cut += 1;
      expect(note.startsWith(lead), note).toBe(true);
      expect(lead, note).toMatch(/[.!?]["')]?$/);
      expect(lead, note).not.toMatch(/\b(U\.S|U\.K|Inc|Corp|Co|Ltd|No|Dr|St|vs|approx)\.$/i);
      const rest = note.slice(lead.length);
      expect(rest, note).toMatch(/^\s+["'(]?[A-Z0-9$]/);
      expect(rest, note).not.toMatch(/\b(up to|proposed|not yet|pending|subject to|final|option|follow-on|total|million|billion)\b/i);
      expect(lead.length, note).toBeGreaterThanOrEqual(12);
    }
    // The point of it: most notes get shorter on Home.
    expect(cut).toBeGreaterThan(notes.length / 4);
  });
});
