import type { APIRoute } from 'astro';
import { and, eq } from 'drizzle-orm';
import { z } from 'zod';
import { habits } from '../../../db/schema';
import { errorJson, json, parseBody } from '../../../lib/http';

const updateHabitSchema = z.object({
  name: z.string().trim().min(1).max(100).optional(),
  color: z.string().trim().regex(/^#[0-9a-fA-F]{6}$/).optional(),
  icon: z.string().trim().max(32).optional(),
  frequencyType: z.enum(['daily', 'weekly_count', 'specific_days']).optional(),
  frequencyConfig: z.union([z.string(), z.record(z.unknown())]).optional(),
  targetValue: z.number().int().min(1).max(1000).optional(),
  archived: z.boolean().optional(),
});

export const PATCH: APIRoute = async ({ params, request, locals }) => {
  if (!locals.user) return errorJson('Unauthorized', 401);
  const id = params.id;
  if (!id) return errorJson('Missing habit id', 400);

  const parsed = await parseBody(request, updateHabitSchema);
  if (!parsed.ok) return parsed.response;

  const existing = await locals.db
    .select()
    .from(habits)
    .where(and(eq(habits.id, id), eq(habits.userId, locals.user.id)))
    .limit(1);

  if (!existing.length) return errorJson('Habit not found', 404);

  const d = parsed.data;
  const patch: Partial<typeof habits.$inferInsert> = {
    ...(d.name !== undefined ? { name: d.name } : {}),
    ...(d.color !== undefined ? { color: d.color } : {}),
    ...(d.icon !== undefined ? { icon: d.icon } : {}),
    ...(d.frequencyType !== undefined ? { frequencyType: d.frequencyType } : {}),
    ...(d.frequencyConfig !== undefined
      ? {
          frequencyConfig:
            typeof d.frequencyConfig === 'string'
              ? d.frequencyConfig
              : JSON.stringify(d.frequencyConfig),
        }
      : {}),
    ...(d.targetValue !== undefined ? { targetValue: d.targetValue } : {}),
    ...(d.archived !== undefined ? { archived: d.archived } : {}),
  };

  await locals.db
    .update(habits)
    .set(patch)
    .where(and(eq(habits.id, id), eq(habits.userId, locals.user.id)));

  return json({ habit: { ...existing[0], ...patch } });
};

export const DELETE: APIRoute = async ({ params, locals }) => {
  if (!locals.user) return errorJson('Unauthorized', 401);
  const id = params.id;
  if (!id) return errorJson('Missing habit id', 400);

  await locals.db
    .delete(habits)
    .where(and(eq(habits.id, id), eq(habits.userId, locals.user.id)));

  return json({ ok: true });
};
