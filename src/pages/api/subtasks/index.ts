import type { APIRoute } from 'astro';
import { and, count, eq } from 'drizzle-orm';
import { z } from 'zod';
import { subtasks, tasks } from '../../../db/schema';
import { errorJson, json, parseBody } from '../../../lib/http';

const createSubtaskSchema = z.object({
  taskId: z.string().trim().min(1),
  title: z.string().trim().min(1).max(200),
});

export const POST: APIRoute = async ({ request, locals }) => {
  if (!locals.user) return errorJson('Unauthorized', 401);
  const parsed = await parseBody(request, createSubtaskSchema);
  if (!parsed.ok) return parsed.response;

  const taskCheck = await locals.db
    .select({ id: tasks.id })
    .from(tasks)
    .where(and(eq(tasks.id, parsed.data.taskId), eq(tasks.userId, locals.user.id)))
    .limit(1);

  if (!taskCheck.length) return errorJson('Parent task not found', 404);

  const [{ total }] = await locals.db
    .select({ total: count() })
    .from(subtasks)
    .where(eq(subtasks.taskId, parsed.data.taskId));

  const item = {
    id: crypto.randomUUID(),
    taskId: parsed.data.taskId,
    userId: locals.user.id,
    title: parsed.data.title,
    completed: false,
    position: total,
  };

  await locals.db.insert(subtasks).values(item);
  return json({ subtask: item }, 201);
};
