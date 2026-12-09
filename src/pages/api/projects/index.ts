import type { APIRoute } from 'astro';
import { asc, eq } from 'drizzle-orm';
import { z } from 'zod';
import { projects } from '../../../db/schema';
import { errorJson, json, parseBody } from '../../../lib/http';

const createProjectSchema = z.object({
  name: z.string().trim().min(1).max(80),
  color: z.string().trim().regex(/^#[0-9a-fA-F]{6}$/).optional(),
  icon: z.string().trim().max(32).optional(),
});

export const GET: APIRoute = async ({ locals }) => {
  if (!locals.user) return errorJson('Unauthorized', 401);
  const rows = await locals.db
    .select()
    .from(projects)
    .where(eq(projects.userId, locals.user.id))
    .orderBy(asc(projects.createdAt));
  return json({ projects: rows });
};

export const POST: APIRoute = async ({ request, locals }) => {
  if (!locals.user) return errorJson('Unauthorized', 401);
  const parsed = await parseBody(request, createProjectSchema);
  if (!parsed.ok) return parsed.response;

  const item = {
    id: crypto.randomUUID(),
    userId: locals.user.id,
    name: parsed.data.name,
    color: parsed.data.color ?? '#0A84FF',
    icon: parsed.data.icon ?? 'folder',
    status: 'active' as const,
    createdAt: new Date().toISOString(),
  };

  await locals.db.insert(projects).values(item);
  return json({ project: item }, 201);
};
