import { describe, expect, it } from 'vitest';
import { PresenceTracker } from './presence.js';

const alice = { id: 'a', name: 'Alice' };
const bob = { id: 'b', name: 'Bob' };

describe('PresenceTracker', () => {
  it('lists users on a board sorted by name', () => {
    const p = new PresenceTracker();
    p.join('p1', 's2', bob);
    p.join('p1', 's1', alice);
    expect(p.list('p1')).toEqual([alice, bob]);
    expect(p.list('p2')).toEqual([]);
  });

  it('keeps a user online while at least one tab is open', () => {
    const p = new PresenceTracker();
    expect(p.join('p1', 's1', alice)).toBe(true);
    expect(p.join('p1', 's2', alice)).toBe(false);
    expect(p.leave('p1', 's1', 'a')).toBe(false);
    expect(p.list('p1')).toEqual([alice]);
    expect(p.leave('p1', 's2', 'a')).toBe(true);
    expect(p.list('p1')).toEqual([]);
  });

  it('leaveAll removes a socket from every board', () => {
    const p = new PresenceTracker();
    p.join('p1', 's1', alice);
    p.join('p2', 's1', alice);
    p.join('p2', 's9', bob);
    expect(p.leaveAll('s1', 'a').sort()).toEqual(['p1', 'p2']);
    expect(p.list('p2')).toEqual([bob]);
  });
});
