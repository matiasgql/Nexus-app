import type { APIRoute } from 'astro';
import { and, eq } from 'drizzle-orm';
import { z } from 'zod';
import { projects } from '../../../db/schema';
import { errorJson, json, parseBody } from '../../../lib/http';

const updateProjectSchema = z.object({
  name: z.string().trim().min(1).max(80).optional(),
  color: z.string().trim().regex(/^#[0-9a-fA-F]{6}$/).optional(),
  icon: z.string().trim().max(32).optional(),
  status: z.enum(['active', 'archived']).optional(),
});

export const PATCH: APIRoute = async ({ params, request, locals }) => {
  if (!locals.user) return errorJson('Unauthorized', 401);
  const id = params.id;
  if (!id) return errorJson('Missing project id', 400);

  const parsed = await parseBody(request, updateProjectSchema);
  if (!parsed.ok) return parsed.response;

  const existing = await locals.db
    .select()
    .from(projects)
    .where(and(eq(projects.id, id), eq(projects.userId, locals.user.id)))
    .limit(1);

  if (!existing.length) return errorJson('Project not found', 404);

  const updated = {
    ...existing[0],
    ...parsed.data,
  };

  await locals.db
    .update(projects)
    .set(parsed.data)
    .where(and(eq(projects.id, id), eq(projects.userId, locals.user.id)));

  return json({ project: updated });
};

export const DELETE: APIRoute = async ({ params, locals }) => {
  if (!locals.user) return errorJson('Unauthorized', 401);
  const id = params.id;
  if (!id) return errorJson('Missing project id', 400);

  await locals.db
    .delete(projects)
    .where(and(eq(projects.id, id), eq(projects.userId, locals.user.id)));

  return json({ ok: true });
};
