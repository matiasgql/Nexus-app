import type { APIRoute } from 'astro';
import { and, eq } from 'drizzle-orm';
import { z } from 'zod';
import { timeBlocks } from '../../../db/schema';
import { errorJson, json, parseBody } from '../../../lib/http';

const updateTimeBlockSchema = z.object({
  title: z.string().trim().min(1).max(160).optional(),
  taskId: z.string().trim().nullable().optional(),
  projectId: z.string().trim().nullable().optional(),
  startTime: z.string().trim().min(1).optional(),
  endTime: z.string().trim().min(1).optional(),
  color: z.string().trim().regex(/^#[0-9a-fA-F]{6}$/).optional(),
  completed: z.boolean().optional(),
});

export const PATCH: APIRoute = async ({ params, request, locals }) => {
  if (!locals.user) return errorJson('Unauthorized', 401);
  const id = params.id;
  if (!id) return errorJson('Missing timeBlock id', 400);

  const parsed = await parseBody(request, updateTimeBlockSchema);
  if (!parsed.ok) return parsed.response;

  const existing = await locals.db
    .select()
    .from(timeBlocks)
    .where(and(eq(timeBlocks.id, id), eq(timeBlocks.userId, locals.user.id)))
    .limit(1);

  if (!existing.length) return errorJson('Time block not found', 404);

  await locals.db
    .update(timeBlocks)
    .set(parsed.data)
    .where(and(eq(timeBlocks.id, id), eq(timeBlocks.userId, locals.user.id)));

  return json({ timeBlock: { ...existing[0], ...parsed.data } });
};

export const DELETE: APIRoute = async ({ params, locals }) => {
  if (!locals.user) return errorJson('Unauthorized', 401);
  const id = params.id;
  if (!id) return errorJson('Missing timeBlock id', 400);

  await locals.db
    .delete(timeBlocks)
    .where(and(eq(timeBlocks.id, id), eq(timeBlocks.userId, locals.user.id)));

  return json({ ok: true });
};
