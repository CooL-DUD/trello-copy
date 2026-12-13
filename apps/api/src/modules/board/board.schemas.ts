import { safeLine, safeText } from '../../lib/sanitize.js';
import { z } from '../../lib/zod.js';

export const PrioritySchema = z.enum(['LOW', 'MEDIUM', 'HIGH']).openapi('TaskPriority');

const DueDate = z
  .union([z.iso.datetime({ offset: true }), z.iso.date()])
  .transform((v) => new Date(v))
  .nullable()
  .openapi({
    description: 'ISO date-time or date, e.g. 2026-12-31T18:00:00Z',
    example: '2026-12-31T18:00:00Z',
  });

const LabelIds = z
  .array(z.uuid())
  .max(20)
  .transform((ids) => [...new Set(ids)]);

export const ColumnParams = z.object({ projectId: z.uuid(), columnId: z.uuid() });
export const TaskParams = z.object({ projectId: z.uuid(), taskId: z.uuid() });
export const LabelParams = z.object({ projectId: z.uuid(), labelId: z.uuid() });

// ---------- columns ----------
export const CreateColumnBody = z
  .object({ title: safeLine(100), isDone: z.boolean().default(false) })
  .openapi('CreateColumnRequest');

export const UpdateColumnBody = z
  .object({ title: safeLine(100).optional(), isDone: z.boolean().optional() })
  .refine((v) => Object.keys(v).length > 0, { message: 'At least one field is required' })
  .openapi('UpdateColumnRequest');

export const MoveColumnBody = z
  .object({ position: z.number().int().min(0).openapi({ description: 'Target 0-based index' }) })
  .openapi('MoveColumnRequest');

export const DeleteColumnQuery = z.object({
  force: z
    .enum(['true', 'false'])
    .default('false')
    .transform((v) => v === 'true')
    .openapi({ description: 'Also delete the tasks of a non-empty column' }),
});

// ---------- labels ----------
export const CreateLabelBody = z
  .object({
    name: safeLine(50),
    color: z.string().regex(/^#[0-9a-fA-F]{6}$/, 'Color must be a hex value like #22c55e'),
  })
  .openapi('CreateLabelRequest');

export const UpdateLabelBody = z
  .object({
    name: safeLine(50).optional(),
    color: z
      .string()
      .regex(/^#[0-9a-fA-F]{6}$/)
      .optional(),
  })
  .refine((v) => Object.keys(v).length > 0, { message: 'At least one field is required' })
  .openapi('UpdateLabelRequest');

// ---------- tasks ----------
export const CreateTaskBody = z
  .object({
    columnId: z.uuid(),
    title: safeLine(200),
    description: safeText(10000).default(''),
    assigneeId: z.uuid().nullable().default(null),
    dueDate: DueDate.default(null),
    priority: PrioritySchema.default('MEDIUM'),
    labelIds: LabelIds.default([]),
  })
  .openapi('CreateTaskRequest');

export const UpdateTaskBody = z
  .object({
    version: z
      .number()
      .int()
      .min(1)
      .openapi({ description: 'Version the client last saw (optimistic locking)' }),
    title: safeLine(200).optional(),
    description: safeText(10000).optional(),
    assigneeId: z.uuid().nullable().optional(),
    dueDate: DueDate.optional(),
    priority: PrioritySchema.optional(),
    labelIds: LabelIds.optional(),
  })
  .refine((v) => Object.keys(v).length > 1, { message: 'At least one field to update is required' })
  .openapi('UpdateTaskRequest');

export const MoveTaskBody = z
  .object({
    columnId: z.uuid(),
    position: z.number().int().min(0),
    version: z.number().int().min(1),
  })
  .openapi('MoveTaskRequest');

export const DeleteTaskQuery = z.object({
  version: z.coerce.number().int().min(1).optional(),
});

// ---------- responses ----------
const UserRef = z.object({ id: z.uuid(), name: z.string() });

export const TaskSummarySchema = z
  .object({
    id: z.uuid(),
    projectId: z.uuid(),
    columnId: z.uuid(),
    title: z.string(),
    position: z.number().int(),
    priority: PrioritySchema,
    dueDate: z.string().nullable(),
    isOverdue: z.boolean(),
    completedAt: z.string().nullable(),
    assignee: UserRef.nullable(),
    labelIds: z.array(z.uuid()),
    commentCount: z.number().int(),
    version: z.number().int(),
    updatedAt: z.string(),
  })
  .openapi('TaskSummary');

export const TaskDetailSchema = TaskSummarySchema.extend({
  description: z.string(),
  createdBy: UserRef,
  createdAt: z.string(),
}).openapi('TaskDetail');

export const ColumnSchema = z
  .object({ id: z.uuid(), title: z.string(), position: z.number().int(), isDone: z.boolean() })
  .openapi('Column');

export const LabelSchema = z
  .object({ id: z.uuid(), name: z.string(), color: z.string() })
  .openapi('Label');

export const BoardSchema = z
  .object({
    columns: z.array(
      ColumnSchema.extend({
        taskCount: z.number().int().openapi({ description: 'Matching tasks in the column' }),
        tasks: z.array(TaskSummarySchema),
      }),
    ),
    labels: z.array(LabelSchema),
  })
  .openapi('Board');

export const ActivitySchema = z
  .object({
    id: z.uuid(),
    action: z.string(),
    payload: z.unknown(),
    createdAt: z.string(),
    actor: UserRef,
    taskId: z.uuid().nullable(),
  })
  .openapi('Activity');

export type CreateTaskInput = z.infer<typeof CreateTaskBody>;
export type UpdateTaskInput = z.infer<typeof UpdateTaskBody>;
export type MoveTaskInput = z.infer<typeof MoveTaskBody>;

export const BoardQuery = z
  .object({
    q: z
      .string()
      .trim()
      .max(100)
      .optional()
      .openapi({ description: 'Text search in title and description' }),
    assigneeId: z
      .union([z.uuid(), z.literal('unassigned')])
      .optional()
      .openapi({ description: 'User id or "unassigned"' }),
    labelId: z.uuid().optional(),
    priority: PrioritySchema.optional(),
    overdue: z
      .enum(['true', 'false'])
      .optional()
      .transform((v) => v === 'true')
      .openapi({ description: 'Only overdue open tasks when "true"' }),
    limit: z.coerce
      .number()
      .int()
      .min(1)
      .max(500)
      .default(100)
      .openapi({ description: 'Max tasks returned per column (see `taskCount`)' }),
  })
  .openapi('BoardFilters');

export const ColumnTasksQuery = BoardQuery.omit({ limit: true }).extend({
  offset: z.coerce.number().int().min(0).default(0),
  limit: z.coerce.number().int().min(1).max(500).default(100),
});

export type BoardFilters = z.infer<typeof BoardQuery>;
