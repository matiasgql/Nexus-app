import type { APIRoute } from 'astro';
import { and, desc, eq } from 'drizzle-orm';
import { z } from 'zod';
import { notes } from '../../../db/schema';
import { errorJson, json, parseBody } from '../../../lib/http';

const createNoteSchema = z.object({
  title: z.string().trim().min(1).max(160),
  content: z.string().max(50000).optional(),
  projectId: z.string().trim().nullable().optional(),
  pinned: z.boolean().optional(),
});

export const GET: APIRoute = async ({ locals, url }) => {
  if (!locals.user) return errorJson('Unauthorized', 401);
  const q = url.searchParams.get('q')?.trim().toLowerCase() ?? '';
  const projectId = url.searchParams.get('projectId');

  const conditions = [eq(notes.userId, locals.user.id)];
  if (projectId) conditions.push(eq(notes.projectId, projectId));

  let rows = await locals.db
    .select()
    .from(notes)
    .where(and(...conditions))
    .orderBy(desc(notes.pinned), desc(notes.updatedAt));

  if (q) {
    rows = rows.filter(
      (n) =>
        n.title.toLowerCase().includes(q) || n.content.toLowerCase().includes(q)
    );
  }

  return json({ notes: rows });
};

export const POST: APIRoute = async ({ request, locals }) => {
  if (!locals.user) return errorJson('Unauthorized', 401);
  const parsed = await parseBody(request, createNoteSchema);
  if (!parsed.ok) return parsed.response;

  const now = new Date().toISOString();
  const item = {
    id: crypto.randomUUID(),
    userId: locals.user.id,
    projectId: parsed.data.projectId ?? null,
    title: parsed.data.title,
    content: parsed.data.content ?? '',
    pinned: parsed.data.pinned ?? false,
    updatedAt: now,
    createdAt: now,
  };

  await locals.db.insert(notes).values(item);
  return json({ note: item }, 201);
};
