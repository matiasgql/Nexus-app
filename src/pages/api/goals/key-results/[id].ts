import type { APIRoute } from 'astro';
import { and, eq } from 'drizzle-orm';
import { z } from 'zod';
import { goalKeyResults } from '../../../../db/schema';
import { errorJson, json, parseBody } from '../../../../lib/http';

const patchKrSchema = z.object({
  startValue: z.number().nullable().optional(),
  currentValue: z.number().optional(),
  targetValue: z.number().positive().optional(),
  title: z.string().trim().min(1).max(120).optional(),
});

export const PATCH: APIRoute = async ({ params, request, locals }) => {
  if (!locals.user) return errorJson('Unauthorized', 401);
  const id = params.id;
  if (!id) return errorJson('Missing key result id', 400);

  const parsed = await parseBody(request, patchKrSchema);
  if (!parsed.ok) return parsed.response;

  const existing = await locals.db
    .select()
    .from(goalKeyResults)
    .where(and(eq(goalKeyResults.id, id), eq(goalKeyResults.userId, locals.user.id)))
    .limit(1);

  if (!existing.length) return errorJson('Key result not found', 404);

  await locals.db
    .update(goalKeyResults)
    .set(parsed.data)
    .where(and(eq(goalKeyResults.id, id), eq(goalKeyResults.userId, locals.user.id)));

  return json({ keyResult: { ...existing[0], ...parsed.data } });
};

export const DELETE: APIRoute = async ({ params, locals }) => {
  if (!locals.user) return errorJson('Unauthorized', 401);
  const id = params.id;
  if (!id) return errorJson('Missing key result id', 400);

  await locals.db
    .delete(goalKeyResults)
    .where(and(eq(goalKeyResults.id, id), eq(goalKeyResults.userId, locals.user.id)));

  return json({ ok: true });
};
