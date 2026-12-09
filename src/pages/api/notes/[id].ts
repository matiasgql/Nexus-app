import type { APIRoute } from 'astro';
import { and, eq } from 'drizzle-orm';
import { z } from 'zod';
import { notes } from '../../../db/schema';
import { errorJson, json, parseBody } from '../../../lib/http';

const updateNoteSchema = z.object({
  title: z.string().trim().min(1).max(160).optional(),
  content: z.string().max(50000).optional(),
  projectId: z.string().trim().nullable().optional(),
  pinned: z.boolean().optional(),
});

export const PATCH: APIRoute = async ({ params, request, locals }) => {
  if (!locals.user) return errorJson('Unauthorized', 401);
  const id = params.id;
  if (!id) return errorJson('Missing note id', 400);

  const parsed = await parseBody(request, updateNoteSchema);
  if (!parsed.ok) return parsed.response;

  const existing = await locals.db
    .select()
    .from(notes)
    .where(and(eq(notes.id, id), eq(notes.userId, locals.user.id)))
    .limit(1);

  if (!existing.length) return errorJson('Note not found', 404);

  const patch = {
    ...parsed.data,
    updatedAt: new Date().toISOString(),
  };

  await locals.db
    .update(notes)
    .set(patch)
    .where(and(eq(notes.id, id), eq(notes.userId, locals.user.id)));

  return json({ note: { ...existing[0], ...patch } });
};

export const DELETE: APIRoute = async ({ params, locals }) => {
  if (!locals.user) return errorJson('Unauthorized', 401);
  const id = params.id;
  if (!id) return errorJson('Missing note id', 400);

  await locals.db
    .delete(notes)
    .where(and(eq(notes.id, id), eq(notes.userId, locals.user.id)));

  return json({ ok: true });
};
