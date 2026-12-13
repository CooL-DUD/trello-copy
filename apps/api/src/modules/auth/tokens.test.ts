import jwt from 'jsonwebtoken';
import { describe, expect, it } from 'vitest';
import {
  hashToken,
  signAccessToken,
  signRefreshToken,
  verifyAccessToken,
  verifyRefreshToken,
} from './tokens.js';

describe('tokens', () => {
  it('round-trips an access token', () => {
    expect(verifyAccessToken(signAccessToken('u1'))).toEqual({ sub: 'u1', type: 'access' });
  });

  it('does not accept a refresh token as an access token and vice versa', () => {
    const refresh = signRefreshToken('u1', 'fam');
    expect(verifyAccessToken(refresh)).toBeNull();
    expect(verifyRefreshToken(signAccessToken('u1'))).toBeNull();
    expect(verifyRefreshToken(refresh)).toMatchObject({ sub: 'u1', fam: 'fam' });
  });

  it('rejects tokens signed with another secret or the "none" algorithm', () => {
    const foreign = jwt.sign({ type: 'access' }, 'x'.repeat(40), {
      subject: 'u1',
      issuer: 'trello-copy',
    });
    const none = jwt.sign({ type: 'access', sub: 'u1', iss: 'trello-copy' }, '', {
      algorithm: 'none',
    });
    expect(verifyAccessToken(foreign)).toBeNull();
    expect(verifyAccessToken(none)).toBeNull();
  });

  it('hashes tokens deterministically to 64 hex chars', () => {
    expect(hashToken('abc')).toHaveLength(64);
    expect(hashToken('abc')).toBe(hashToken('abc'));
  });
});
