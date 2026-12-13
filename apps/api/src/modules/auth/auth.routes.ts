import { Router } from 'express';
import { currentUserId, requireAuth } from '../../middleware/auth.js';
import { createLoginRateLimiter } from '../../middleware/rate-limit.js';
import { validate } from '../../middleware/validate.js';
import { z } from '../../lib/zod.js';
import { authenticated, jsonContent, pickErrors, registry } from '../../openapi/registry.js';
import {
  ChangePasswordBody,
  LoginBody,
  RegisterBody,
  UpdateProfileBody,
  UserSchema,
} from './auth.schemas.js';
import * as authService from './auth.service.js';
import { REFRESH_COOKIE, clearAuthCookies, setAuthCookies } from './cookies.js';

const UserResponse = z.object({ user: UserSchema }).openapi('UserResponse');
const tags = ['Auth'];
const setsCookies = 'Sets httpOnly `access_token` and `refresh_token` cookies.';

registry.registerPath({
  method: 'post',
  path: '/auth/register',
  tags,
  summary: 'Create an account and sign in',
  description: setsCookies,
  request: { body: { content: jsonContent(RegisterBody) } },
  responses: {
    201: { description: 'Registered', content: jsonContent(UserResponse) },
    ...pickErrors(400, 409, 429),
  },
});
registry.registerPath({
  method: 'post',
  path: '/auth/login',
  tags,
  summary: 'Sign in (rate limited per IP + email)',
  description: setsCookies,
  request: { body: { content: jsonContent(LoginBody) } },
  responses: {
    200: { description: 'Signed in', content: jsonContent(UserResponse) },
    ...pickErrors(400, 401, 429),
  },
});
registry.registerPath({
  method: 'post',
  path: '/auth/refresh',
  tags,
  summary: 'Rotate the refresh token and issue a new access token',
  description:
    'Uses the `refresh_token` cookie. A reused (already rotated) token revokes the session family.',
  responses: {
    200: { description: 'Refreshed', content: jsonContent(UserResponse) },
    ...pickErrors(401),
  },
});
registry.registerPath({
  method: 'post',
  path: '/auth/logout',
  tags,
  summary: 'Sign out: revoke refresh token and clear cookies',
  responses: { 204: { description: 'Signed out' } },
});
registry.registerPath({
  method: 'get',
  path: '/auth/me',
  tags,
  summary: 'Current user',
  security: authenticated,
  responses: {
    200: { description: 'Current user', content: jsonContent(UserResponse) },
    ...pickErrors(401),
  },
});
registry.registerPath({
  method: 'patch',
  path: '/auth/me',
  tags,
  summary: 'Update profile (name)',
  security: authenticated,
  request: { body: { content: jsonContent(UpdateProfileBody) } },
  responses: {
    200: { description: 'Updated', content: jsonContent(UserResponse) },
    ...pickErrors(400, 401),
  },
});
registry.registerPath({
  method: 'post',
  path: '/auth/change-password',
  tags,
  summary: 'Change password; all other sessions are signed out',
  security: authenticated,
  request: { body: { content: jsonContent(ChangePasswordBody) } },
  responses: {
    200: { description: 'Password changed', content: jsonContent(UserResponse) },
    ...pickErrors(400, 401),
  },
});

export function createAuthRouter(): Router {
  const router = Router();
  const loginLimiter = createLoginRateLimiter();

  router.post('/register', loginLimiter, validate({ body: RegisterBody }), async (req, res) => {
    const session = await authService.register(req.body, req.get('user-agent'));
    setAuthCookies(res, session.accessToken, session.refreshToken);
    res.status(201).json({ user: authService.toUserDto(session.user) });
  });

  router.post('/login', validate({ body: LoginBody }), loginLimiter, async (req, res) => {
    const session = await authService.login(req.body, req.get('user-agent'));
    setAuthCookies(res, session.accessToken, session.refreshToken);
    res.json({ user: authService.toUserDto(session.user) });
  });

  router.post('/refresh', async (req, res) => {
    try {
      const session = await authService.refresh(
        req.cookies?.[REFRESH_COOKIE],
        req.get('user-agent'),
      );
      setAuthCookies(res, session.accessToken, session.refreshToken);
      res.json({ user: authService.toUserDto(session.user) });
    } catch (err) {
      clearAuthCookies(res);
      throw err;
    }
  });

  router.post('/logout', async (req, res) => {
    await authService.logout(req.cookies?.[REFRESH_COOKIE]);
    clearAuthCookies(res);
    res.status(204).end();
  });

  router.get('/me', requireAuth, async (req, res) => {
    const user = await authService.getUser(currentUserId(req));
    res.json({ user: authService.toUserDto(user) });
  });

  router.patch('/me', requireAuth, validate({ body: UpdateProfileBody }), async (req, res) => {
    const user = await authService.updateProfile(currentUserId(req), req.body.name);
    res.json({ user: authService.toUserDto(user) });
  });

  router.post(
    '/change-password',
    requireAuth,
    validate({ body: ChangePasswordBody }),
    async (req, res) => {
      const session = await authService.changePassword(
        currentUserId(req),
        req.body,
        req.get('user-agent'),
      );
      setAuthCookies(res, session.accessToken, session.refreshToken);
      res.json({ user: authService.toUserDto(session.user) });
    },
  );

  return router;
}
