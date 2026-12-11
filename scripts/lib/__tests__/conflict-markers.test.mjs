import { describe, expect, it } from 'vitest';
import { findConflictMarkers, isCheckedPath } from '../conflict-markers.mjs';

// The markers are built here, not written out, so this file is not itself a conflict.
const open = '<'.repeat(7);
const mid = '='.repeat(7);
const close = '>'.repeat(7);

describe('findConflictMarkers (row 611)', () => {
  it('finds the three lines of a conflict, with their line numbers', () => {
    const text = ['a', `${open} HEAD`, 'ours', mid, 'theirs', `${close} origin/main`, 'b'].join('\n');
    expect(findConflictMarkers(text)).toEqual([
      { line: 2, kind: 'opening' },
      { line: 4, kind: 'separator' },
      { line: 6, kind: 'closing' },
    ]);
  });

  it('finds a bare opening or closing marker and reads CRLF files', () => {
    expect(findConflictMarkers(`x\r\n${open}\r\ny`)).toEqual([{ line: 2, kind: 'opening' }]);
    expect(findConflictMarkers(`${close}`)).toEqual([{ line: 1, kind: 'closing' }]);
  });

  it('leaves a Markdown heading underline of equals signs alone', () => {
    expect(findConflictMarkers(['Title', mid, '', 'Text'].join('\n'))).toEqual([]);
  });

  it('leaves arrows and longer or shorter runs alone', () => {
    const six = '<'.repeat(6);
    const eight = '>'.repeat(8);
    expect(findConflictMarkers([`${six} x`, `${eight} x`, `a ${open} b`, `  ${open} x`].join('\n'))).toEqual([]);
  });

  it('counts several conflicts in one file', () => {
    const one = [`${open} a`, mid, `${close} b`];
    expect(findConflictMarkers([...one, 'ok', ...one].join('\n')).length).toBe(6);
  });
});

describe('isCheckedPath', () => {
  it('skips binaries and lock files, checks source and docs', () => {
    expect(isCheckedPath('package-lock.json')).toBe(false);
    expect(isCheckedPath('public/icon.png')).toBe(false);
    expect(isCheckedPath('SKILL-CHAIN.md')).toBe(true);
    expect(isCheckedPath('src/lib/version.ts')).toBe(true);
  });
});
