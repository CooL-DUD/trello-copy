import { describe, expect, it } from 'vitest';
import { clamp } from './board.locks.js';
import { isOverdue } from './board.mappers.js';

describe('isOverdue', () => {
  const now = new Date('2026-06-15T12:00:00Z');
  it('is true for a past due date of an open task', () => {
    expect(isOverdue(new Date('2026-06-14T00:00:00Z'), null, now)).toBe(true);
  });
  it('is false for completed tasks, future dates and no due date', () => {
    expect(isOverdue(new Date('2026-06-14T00:00:00Z'), new Date(), now)).toBe(false);
    expect(isOverdue(new Date('2026-06-16T00:00:00Z'), null, now)).toBe(false);
    expect(isOverdue(null, null, now)).toBe(false);
  });
});

describe('clamp', () => {
  it('limits a value to the range', () => {
    expect(clamp(-1, 0, 3)).toBe(0);
    expect(clamp(5, 0, 3)).toBe(3);
    expect(clamp(2, 0, 3)).toBe(2);
  });
});
