import type { APIRoute } from 'astro';
import { and, asc, eq, gte, lte } from 'drizzle-orm';
import { z } from 'zod';
import { timeBlocks } from '../../../db/schema';
import { errorJson, json, parseBody } from '../../../lib/http';

const createTimeBlockSchema = z.object({
  title: z.string().trim().min(1).max(160),
  taskId: z.string().trim().nullable().optional(),
  projectId: z.string().trim().nullable().optional(),
  startTime: z.string().trim().min(1),
  endTime: z.string().trim().min(1),
  color: z.string().trim().regex(/^#[0-9a-fA-F]{6}$/).optional(),
  completed: z.boolean().optional(),
});

export const GET: APIRoute = async ({ locals, url }) => {
  if (!locals.user) return errorJson('Unauthorized', 401);
  const from = url.searchParams.get('from');
  const to = url.searchParams.get('to');

  const conditions = [eq(timeBlocks.userId, locals.user.id)];
  if (from) conditions.push(gte(timeBlocks.startTime, from));
  if (to) conditions.push(lte(timeBlocks.startTime, to));

  const rows = await locals.db
    .select()
    .from(timeBlocks)
    .where(and(...conditions))
    .orderBy(asc(timeBlocks.startTime));

  return json({ timeBlocks: rows });
};

export const POST: APIRoute = async ({ request, locals }) => {
  if (!locals.user) return errorJson('Unauthorized', 401);
  const parsed = await parseBody(request, createTimeBlockSchema);
  if (!parsed.ok) return parsed.response;

  const d = parsed.data;
  const item = {
    id: crypto.randomUUID(),
    userId: locals.user.id,
    title: d.title,
    taskId: d.taskId ?? null,
    projectId: d.projectId ?? null,
    startTime: d.startTime,
    endTime: d.endTime,
    color: d.color ?? '#0A84FF',
    completed: d.completed ?? false,
  };

  await locals.db.insert(timeBlocks).values(item);
  return json({ timeBlock: item }, 201);
};
