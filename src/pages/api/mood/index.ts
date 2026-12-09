import type { APIRoute } from 'astro';
import { desc, eq } from 'drizzle-orm';
import { z } from 'zod';
import { moodLogs } from '../../../db/schema';
import { errorJson, json, parseBody } from '../../../lib/http';

const createMoodSchema = z.object({
  energyLevel: z.number().int().min(1).max(5),
  moodLevel: z.number().int().min(1).max(5),
  note: z.string().trim().max(500).optional(),
  timestamp: z.string().optional(),
});

export const GET: APIRoute = async ({ locals }) => {
  if (!locals.user) return errorJson('Unauthorized', 401);
  const rows = await locals.db
    .select()
    .from(moodLogs)
    .where(eq(moodLogs.userId, locals.user.id))
    .orderBy(desc(moodLogs.timestamp))
    .limit(60);

  return json({ moods: rows });
};

export const POST: APIRoute = async ({ request, locals }) => {
  if (!locals.user) return errorJson('Unauthorized', 401);
  const parsed = await parseBody(request, createMoodSchema);
  if (!parsed.ok) return parsed.response;

  const item = {
    id: crypto.randomUUID(),
    userId: locals.user.id,
    timestamp: parsed.data.timestamp ?? new Date().toISOString(),
    energyLevel: parsed.data.energyLevel,
    moodLevel: parsed.data.moodLevel,
    note: parsed.data.note ?? null,
  };

  await locals.db.insert(moodLogs).values(item);
  return json({ mood: item }, 201);
};
