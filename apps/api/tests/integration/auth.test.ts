import request from 'supertest';
import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import { createApp } from '../../src/app.js';
import { PASSWORD, cookieMap, signUp } from '../helpers/auth.js';
import { resetDatabase, testPrisma } from '../helpers/db.js';

let app = createApp();

describe('auth', () => {
  beforeEach(async () => {
    await resetDatabase();
    app = createApp(); // fresh rate-limiter store per test
  });
  afterAll(() => testPrisma.$disconnect());

  describe('register', () => {
    it('creates a user, hashes the password and sets httpOnly cookies', async () => {
      const res = await request(app)
        .post('/api/auth/register')
        .send({ email: 'New@Test.dev', name: '  Neo ', password: PASSWORD })
        .expect(201);

      expect(res.body.user).toMatchObject({ email: 'new@test.dev', name: 'Neo' });
      expect(res.body.user.passwordHash).toBeUndefined();

      const raw = res.headers['set-cookie'] as unknown as string[];
      expect(raw.find((c) => c.startsWith('access_token='))).toMatch(/HttpOnly/);
      expect(raw.find((c) => c.startsWith('access_token='))).toMatch(/SameSite=Lax/);
      expect(raw.find((c) => c.startsWith('refresh_token='))).toMatch(/SameSite=Strict/);
      expect(raw.find((c) => c.startsWith('refresh_token='))).toMatch(/Path=\/api\/auth/);

      const stored = await testPrisma.user.findUniqueOrThrow({ where: { email: 'new@test.dev' } });
      expect(stored.passwordHash).toMatch(/^\$2[aby]\$/);
    });

    it('rejects invalid data with field details', async () => {
      const res = await request(app)
        .post('/api/auth/register')
        .send({ email: 'not-an-email', name: '', password: 'short' })
        .expect(400);
      expect(res.body.error.code).toBe('VALIDATION_ERROR');
      const paths = res.body.error.details.map((d: { path: string }) => d.path);
      expect(paths).toEqual(expect.arrayContaining(['email', 'name', 'password']));
    });

    it('returns 409 for an already registered email (case-insensitive)', async () => {
      await signUp(app, { email: 'dup@test.dev' });
      const res = await request(app)
        .post('/api/auth/register')
        .send({ email: 'DUP@test.dev', name: 'Dup', password: PASSWORD })
        .expect(409);
      expect(res.body.error.code).toBe('CONFLICT');
    });
  });

  describe('login / me / logout', () => {
    it('logs in with valid credentials and returns the current user', async () => {
      await signUp(app, { email: 'alice@test.dev', name: 'Alice' });
      const agent = request.agent(app);
      await agent
        .post('/api/auth/login')
        .send({ email: 'alice@test.dev', password: PASSWORD })
        .expect(200);
      const me = await agent.get('/api/auth/me').expect(200);
      expect(me.body.user).toMatchObject({ email: 'alice@test.dev', name: 'Alice' });
    });

    it('rejects a wrong password with a generic message', async () => {
      await signUp(app, { email: 'bob@test.dev' });
      const wrong = await request(app)
        .post('/api/auth/login')
        .send({ email: 'bob@test.dev', password: 'WrongPass1' })
        .expect(401);
      const unknown = await request(app)
        .post('/api/auth/login')
        .send({ email: 'nobody@test.dev', password: 'WrongPass1' })
        .expect(401);
      expect(wrong.body.error.message).toBe(unknown.body.error.message);
    });

    it('returns 401 for /me without a session or with a forged token', async () => {
      await request(app).get('/api/auth/me').expect(401);
      await request(app)
        .get('/api/auth/me')
        .set('Cookie', 'access_token=forged.jwt.token')
        .expect(401);
    });

    it('logout revokes the refresh token and clears cookies', async () => {
      const { agent } = await signUp(app);
      const res = await agent.post('/api/auth/logout').expect(204);
      const cleared = cookieMap(res.headers['set-cookie']);
      expect(cleared['access_token']).toBe('');
      await agent.get('/api/auth/me').expect(401);
      expect(await testPrisma.refreshToken.count({ where: { revokedAt: null } })).toBe(0);
    });
  });

  describe('refresh', () => {
    it('rotates the refresh token and issues a new access token', async () => {
      const { agent } = await signUp(app);
      const res = await agent.post('/api/auth/refresh').expect(200);
      const cookies = cookieMap(res.headers['set-cookie']);
      expect(cookies['access_token']).toBeTruthy();
      expect(cookies['refresh_token']).toBeTruthy();
      await agent.get('/api/auth/me').expect(200);
    });

    it('detects reuse of a rotated refresh token and revokes the whole family', async () => {
      const first = await request(app)
        .post('/api/auth/register')
        .send({ email: 'reuse@test.dev', name: 'R', password: PASSWORD });
      const oldRefresh = cookieMap(first.headers['set-cookie'])['refresh_token']!;

      const rotated = await request(app)
        .post('/api/auth/refresh')
        .set('Cookie', `refresh_token=${oldRefresh}`)
        .expect(200);
      const newRefresh = cookieMap(rotated.headers['set-cookie'])['refresh_token']!;

      // attacker replays the old token
      await request(app)
        .post('/api/auth/refresh')
        .set('Cookie', `refresh_token=${oldRefresh}`)
        .expect(401);
      // legitimate new token is now revoked as well
      await request(app)
        .post('/api/auth/refresh')
        .set('Cookie', `refresh_token=${newRefresh}`)
        .expect(401);
    });

    it('returns 401 without a refresh cookie', async () => {
      const res = await request(app).post('/api/auth/refresh').expect(401);
      expect(res.body.error.code).toBe('UNAUTHORIZED');
    });
  });

  describe('profile', () => {
    it('updates the name', async () => {
      const { agent } = await signUp(app);
      const res = await agent.patch('/api/auth/me').send({ name: 'Renamed' }).expect(200);
      expect(res.body.user.name).toBe('Renamed');
    });

    it('changes the password and signs out other sessions', async () => {
      const { agent, user } = await signUp(app);
      const other = request.agent(app);
      await other
        .post('/api/auth/login')
        .send({ email: user.email, password: PASSWORD })
        .expect(200);

      await agent
        .post('/api/auth/change-password')
        .send({ currentPassword: PASSWORD, newPassword: 'N3wPassword' })
        .expect(200);

      await other.post('/api/auth/refresh').expect(401);
      await request(app)
        .post('/api/auth/login')
        .send({ email: user.email, password: 'N3wPassword' })
        .expect(200);
    });

    it('rejects a wrong current password', async () => {
      const { agent } = await signUp(app);
      const res = await agent
        .post('/api/auth/change-password')
        .send({ currentPassword: 'Wrong1234', newPassword: 'N3wPassword' })
        .expect(400);
      expect(res.body.error.code).toBe('INVALID_CREDENTIALS');
    });
  });

  describe('security', () => {
    it('rate limits repeated failed logins with 429', async () => {
      const attempt = () =>
        request(app)
          .post('/api/auth/login')
          .send({ email: 'victim@test.dev', password: 'Guess1234' });
      for (let i = 0; i < 10; i += 1) await attempt().expect(401);
      const res = await attempt().expect(429);
      expect(res.body.error.code).toBe('RATE_LIMITED');
    });

    it('rejects state-changing requests from a foreign Origin (CSRF)', async () => {
      const { agent } = await signUp(app);
      const res = await agent
        .patch('/api/auth/me')
        .set('Origin', 'https://evil.example')
        .send({ name: 'Hacked' })
        .expect(403);
      expect(res.body.error.code).toBe('CSRF_REJECTED');
    });

    it('accepts state-changing requests from an allowed Origin', async () => {
      const { agent } = await signUp(app);
      await agent
        .patch('/api/auth/me')
        .set('Origin', 'http://localhost:5173')
        .send({ name: 'Ok' })
        .expect(200);
    });
  });
});
