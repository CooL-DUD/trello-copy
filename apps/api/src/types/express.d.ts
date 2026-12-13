import 'express-serve-static-core';
import type { ProjectRole } from '../generated/prisma/enums.js';

declare module 'express-serve-static-core' {
  interface Request {
    /** Set by `requireAuth` for authenticated requests. */
    user?: { id: string };
    /** Set by `requireProjectRole` — the caller's membership in `:projectId`. */
    membership?: { projectId: string; role: ProjectRole; archived: boolean };
  }
}
