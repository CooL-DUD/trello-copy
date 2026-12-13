import type { Express } from 'express';
import request from 'supertest';

export const PASSWORD = 'Passw0rd!';
let seq = 0;

export type Agent = ReturnType<typeof request.agent>;

/** Registers a fresh user and returns a cookie-keeping agent signed in as that user. */
export async function signUp(app: Express, overrides: { email?: string; name?: string } = {}) {
  seq += 1;
  const agent = request.agent(app);
  const email = overrides.email ?? `user${seq}.${Date.now()}@test.dev`;
  const res = await agent
    .post('/api/auth/register')
    .send({ email, name: overrides.name ?? `User ${seq}`, password: PASSWORD })
    .expect(201);
  return { agent, user: res.body.user as { id: string; email: string; name: string } };
}

/** Extracts `name=value` pairs from Set-Cookie headers. */
export function cookieMap(setCookie: string[] | string | undefined): Record<string, string> {
  const list = Array.isArray(setCookie) ? setCookie : setCookie ? [setCookie] : [];
  return Object.fromEntries(
    list.map((c) => {
      const [pair] = c.split(';');
      const idx = pair!.indexOf('=');
      return [pair!.slice(0, idx), pair!.slice(idx + 1)];
    }),
  );
}
