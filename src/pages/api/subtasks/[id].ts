import type { APIRoute } from 'astro';
import { and, eq } from 'drizzle-orm';
import { z } from 'zod';
import { subtasks } from '../../../db/schema';
import { errorJson, json, parseBody } from '../../../lib/http';

const updateSubtaskSchema = z.object({
  title: z.string().trim().min(1).max(200).optional(),
  completed: z.boolean().optional(),
  position: z.number().int().min(0).optional(),
});

export const PATCH: APIRoute = async ({ params, request, locals }) => {
  if (!locals.user) return errorJson('Unauthorized', 401);
  const id = params.id;
  if (!id) return errorJson('Missing subtask id', 400);

  const parsed = await parseBody(request, updateSubtaskSchema);
  if (!parsed.ok) return parsed.response;

  const existing = await locals.db
    .select()
    .from(subtasks)
    .where(and(eq(subtasks.id, id), eq(subtasks.userId, locals.user.id)))
    .limit(1);

  if (!existing.length) return errorJson('Subtask not found', 404);

  await locals.db
    .update(subtasks)
    .set(parsed.data)
    .where(and(eq(subtasks.id, id), eq(subtasks.userId, locals.user.id)));

  return json({ subtask: { ...existing[0], ...parsed.data } });
};

export const DELETE: APIRoute = async ({ params, locals }) => {
  if (!locals.user) return errorJson('Unauthorized', 401);
  const id = params.id;
  if (!id) return errorJson('Missing subtask id', 400);

  await locals.db
    .delete(subtasks)
    .where(and(eq(subtasks.id, id), eq(subtasks.userId, locals.user.id)));

  return json({ ok: true });
};
