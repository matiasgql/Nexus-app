import type { APIRoute } from 'astro';
import { and, eq } from 'drizzle-orm';
import { z } from 'zod';
import { habitLogs, habits } from '../../../db/schema';
import { errorJson, json, parseBody } from '../../../lib/http';

const upsertHabitLogSchema = z.object({
  habitId: z.string().trim().min(1),
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  value: z.number().int().min(0).optional(),
  completed: z.boolean().optional(),
});

export const POST: APIRoute = async ({ request, locals }) => {
  if (!locals.user) return errorJson('Unauthorized', 401);
  const parsed = await parseBody(request, upsertHabitLogSchema);
  if (!parsed.ok) return parsed.response;

  const userId = locals.user.id;
  const { habitId, date } = parsed.data;

  const habitRows = await locals.db
    .select()
    .from(habits)
    .where(and(eq(habits.id, habitId), eq(habits.userId, userId)))
    .limit(1);

  if (!habitRows.length) return errorJson('Habit not found', 404);
  const habit = habitRows[0];

  const completed =
    parsed.data.completed !== undefined
      ? parsed.data.completed
      : (parsed.data.value ?? 0) >= habit.targetValue;
  const value =
    parsed.data.value !== undefined
      ? parsed.data.value
      : completed
      ? habit.targetValue
      : 0;
  const now = new Date().toISOString();

  await locals.db
    .insert(habitLogs)
    .values({
      id: crypto.randomUUID(),
      habitId,
      userId,
      date,
      value,
      completed,
      updatedAt: now,
    })
    .onConflictDoUpdate({
      target: [habitLogs.habitId, habitLogs.date],
      set: {
        value,
        completed,
        updatedAt: now,
      },
    });

  const saved = await locals.db
    .select()
    .from(habitLogs)
    .where(and(eq(habitLogs.habitId, habitId), eq(habitLogs.date, date)))
    .limit(1);

  return json({ log: saved[0] });
};
