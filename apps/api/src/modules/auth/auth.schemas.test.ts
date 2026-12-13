import { describe, expect, it } from 'vitest';
import { ChangePasswordBody, PasswordSchema, RegisterBody } from './auth.schemas.js';

describe('auth schemas', () => {
  it('normalises email to lower case', () => {
    const v = RegisterBody.parse({ email: 'A@B.CO', name: 'x', password: 'abcdefg1' });
    expect(v.email).toBe('a@b.co');
  });

  it.each(['short1', 'onlyletters', '12345678', 'a1'.repeat(40)])(
    'rejects weak password %s',
    (p) => {
      expect(PasswordSchema.safeParse(p).success).toBe(false);
    },
  );

  it('requires a new password different from the current one', () => {
    const r = ChangePasswordBody.safeParse({
      currentPassword: 'abcdefg1',
      newPassword: 'abcdefg1',
    });
    expect(r.success).toBe(false);
  });
});
