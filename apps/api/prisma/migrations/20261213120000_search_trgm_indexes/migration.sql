-- Performance (docs/performance.md): substring search (ILIKE '%q%') on tasks cannot use a
-- B-tree index; trigram GIN indexes make it index-assisted on large boards.
CREATE EXTENSION IF NOT EXISTS pg_trgm;

CREATE INDEX IF NOT EXISTS "tasks_title_trgm_idx" ON "tasks" USING GIN ("title" gin_trgm_ops);
CREATE INDEX IF NOT EXISTS "tasks_description_trgm_idx" ON "tasks" USING GIN ("description" gin_trgm_ops);

