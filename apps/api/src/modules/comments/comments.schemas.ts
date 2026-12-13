import { safeText } from '../../lib/sanitize.js';
import { z } from '../../lib/zod.js';

export const CommentParams = z.object({
  projectId: z.uuid(),
  taskId: z.uuid(),
  commentId: z.uuid(),
});
export const CommentBody = z
  .object({ body: safeText(5000).pipe(z.string().min(1, 'Comment must not be empty')) })
  .openapi('CommentRequest');

export const CommentSchema = z
  .object({
    id: z.uuid(),
    taskId: z.uuid(),
    body: z.string(),
    author: z.object({ id: z.uuid(), name: z.string() }),
    createdAt: z.string(),
    updatedAt: z.string(),
    edited: z.boolean(),
  })
  .openapi('Comment');
