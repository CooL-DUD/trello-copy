import { z } from '../../lib/zod.js';
import { PrioritySchema, TaskSummarySchema } from '../board/board.schemas.js';

export const MyTasksQuery = z
  .object({
    page: z.coerce.number().int().min(1).default(1),
    pageSize: z.coerce.number().int().min(1).max(100).default(20),
    status: z.enum(['open', 'done', 'all']).default('open'),
    sort: z.enum(['dueDate', 'updatedAt', 'priority']).default('dueDate'),
    q: z.string().trim().max(100).optional(),
    priority: PrioritySchema.optional(),
  })
  .openapi('MyTasksQuery');

export const MyTaskSchema = TaskSummarySchema.extend({
  project: z.object({ id: z.uuid(), name: z.string() }),
  column: z.object({ id: z.uuid(), title: z.string() }),
}).openapi('MyTask');

export const PageSchema = <T extends z.ZodType>(item: T, name: string) =>
  z
    .object({
      items: z.array(item),
      page: z.number().int(),
      pageSize: z.number().int(),
      total: z.number().int(),
      totalPages: z.number().int(),
    })
    .openapi(name);

export type MyTasksParams = z.infer<typeof MyTasksQuery>;
