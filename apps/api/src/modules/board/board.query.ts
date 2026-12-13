import { prisma } from '../../db/client.js';
import { Prisma } from '../../generated/prisma/client.js';
import type { BoardFilters } from './board.schemas.js';

export const DEFAULT_TASKS_PER_COLUMN = 100;

const iso = (column: Prisma.Sql) =>
  Prisma.sql`to_char(${column} AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"')`;

/** Escapes LIKE wildcards so user input is matched literally. */
const likePattern = (q: string) => `%${q.replace(/[\\%_]/g, (c) => `\\${c}`)}%`;

function filterSql(filters: Partial<BoardFilters>): Prisma.Sql {
  const parts: Prisma.Sql[] = [];
  if (filters.q) {
    const pattern = likePattern(filters.q);
    parts.push(Prisma.sql`(t.title ILIKE ${pattern} OR t.description ILIKE ${pattern})`);
  }
  if (filters.assigneeId === 'unassigned') parts.push(Prisma.sql`t.assignee_id IS NULL`);
  else if (filters.assigneeId) parts.push(Prisma.sql`t.assignee_id = ${filters.assigneeId}::uuid`);
  if (filters.labelId) {
    parts.push(
      Prisma.sql`EXISTS (SELECT 1 FROM task_labels f WHERE f.task_id = t.id AND f.label_id = ${filters.labelId}::uuid)`,
    );
  }
  if (filters.priority) parts.push(Prisma.sql`t.priority = ${filters.priority}::"TaskPriority"`);
  if (filters.overdue) parts.push(Prisma.sql`t.completed_at IS NULL AND t.due_date < now()`);
  return parts.length ? Prisma.sql`AND ${Prisma.join(parts, ' AND ')}` : Prisma.empty;
}

/** JSON object of a task summary, identical in shape to `toTaskSummary`. */
const taskJson = Prisma.sql`json_build_object(
  'id', t.id, 'projectId', t.project_id, 'columnId', t.column_id, 'title', t.title,
  'position', t.position, 'priority', t.priority,
  'dueDate', ${iso(Prisma.sql`t.due_date`)},
  'isOverdue', (t.due_date IS NOT NULL AND t.completed_at IS NULL AND t.due_date < now()),
  'completedAt', ${iso(Prisma.sql`t.completed_at`)},
  'assignee', CASE WHEN u.id IS NULL THEN NULL ELSE json_build_object('id', u.id, 'name', u.name) END,
  'labelIds', COALESCE((SELECT json_agg(tl.label_id) FROM task_labels tl WHERE tl.task_id = t.id), '[]'::json),
  'commentCount', (SELECT count(*)::int FROM comments cm WHERE cm.task_id = t.id),
  'version', t.version,
  'updatedAt', ${iso(Prisma.sql`t.updated_at`)}
)`;

/**
 * Builds the whole board as ONE JSON document inside PostgreSQL (json_agg) and returns it
 * as text, so Node neither hydrates ORM objects nor re-serialises them. Each column
 * carries at most `limit` tasks (ordered by position) plus its total `taskCount`.
 */
export async function getBoardJson(
  projectId: string,
  filters: Partial<BoardFilters> = {},
  limit = DEFAULT_TASKS_PER_COLUMN,
) {
  const where = filterSql(filters);
  const rows = await prisma.$queryRaw<{ board: string }[]>`
    WITH ranked AS (
      SELECT t.*, row_number() OVER (PARTITION BY t.column_id ORDER BY t.position) AS rn
      FROM tasks t
      WHERE t.project_id = ${projectId}::uuid ${where}
    )
    SELECT json_build_object(
      'columns', COALESCE((
        SELECT json_agg(json_build_object(
          'id', c.id, 'title', c.title, 'position', c.position, 'isDone', c.is_done,
          'taskCount', (SELECT count(*)::int FROM ranked r WHERE r.column_id = c.id),
          'tasks', COALESCE((
            SELECT json_agg(${taskJson} ORDER BY t.position)
            FROM ranked t LEFT JOIN users u ON u.id = t.assignee_id
            WHERE t.column_id = c.id AND t.rn <= ${limit}
          ), '[]'::json)
        ) ORDER BY c.position)
        FROM columns c WHERE c.project_id = ${projectId}::uuid
      ), '[]'::json),
      'labels', COALESCE((
        SELECT json_agg(json_build_object('id', l.id, 'name', l.name, 'color', l.color) ORDER BY l.name)
        FROM labels l WHERE l.project_id = ${projectId}::uuid
      ), '[]'::json)
    )::text AS board`;
  return rows[0]?.board ?? '{"columns":[],"labels":[]}';
}

/** One page of a column's tasks (for "show more"). */
export async function getColumnTasksJson(
  projectId: string,
  columnId: string,
  filters: Partial<BoardFilters>,
  offset: number,
  limit: number,
) {
  const where = filterSql(filters);
  const rows = await prisma.$queryRaw<{ tasks: string }[]>`
    SELECT COALESCE(json_agg(${taskJson} ORDER BY t.position), '[]'::json)::text AS tasks
    FROM (
      SELECT t.* FROM tasks t
      WHERE t.project_id = ${projectId}::uuid AND t.column_id = ${columnId}::uuid ${where}
      ORDER BY t.position OFFSET ${offset} LIMIT ${limit}
    ) t LEFT JOIN users u ON u.id = t.assignee_id`;
  return rows[0]?.tasks ?? '[]';
}
