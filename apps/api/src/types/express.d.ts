import 'express-serve-static-core';

declare module 'express-serve-static-core' {
  interface Request {
    /** Set by `requireAuth` for authenticated requests. */
    user?: { id: string };
  }
}
