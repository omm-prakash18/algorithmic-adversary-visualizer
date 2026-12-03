import { describe, it, expect } from 'vitest';
import { indentSelection, isTypingTarget } from './keys';

describe('indentSelection', () => {
  it('inserts spaces at the caret', () => {
    expect(indentSelection('ab', 1, 1, false)).toEqual({ value: 'a    b', start: 5, end: 5 });
  });

  it('indents and outdents every selected line', () => {
    const src = 'x\ny\nz';
    const ind = indentSelection(src, 0, 3, false);
    expect(ind.value).toBe('    x\n    y\nz');
    const out = indentSelection(ind.value, ind.start, ind.end, true);
    expect(out.value).toBe(src);
  });
});

describe('isTypingTarget', () => {
  it('detects editable elements only', () => {
    expect(isTypingTarget({ tagName: 'TEXTAREA' } as unknown as EventTarget)).toBe(true);
    expect(isTypingTarget({ tagName: 'BUTTON' } as unknown as EventTarget)).toBe(false);
    expect(isTypingTarget(null)).toBe(false);
  });
});
