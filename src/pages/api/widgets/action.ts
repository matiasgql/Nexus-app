import type { APIRoute } from 'astro';
import { and, eq } from 'drizzle-orm';
import { z } from 'zod';
import { habitLogs, habits, tasks } from '../../../db/schema';
import { authenticateApiKey } from '../../../lib/api-keys';
import { errorJson, json, parseBody } from '../../../lib/http';

const actionSchema = z.discriminatedUnion('action', [
  z.object({
    action: z.literal('complete_task'),
    taskId: z.string().trim().min(1),
  }),
  z.object({
    action: z.literal('toggle_habit'),
    habitId: z.string().trim().min(1),
    date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  }),
]);

export const POST: APIRoute = async ({ request, locals }) => {
  let actor = locals.user;
  if (!actor) {
    actor = await authenticateApiKey(locals.db, request);
  }
  if (!actor) {
    return errorJson('Unauthorized: valid session or API key required', 401);
  }

  const parsed = await parseBody(request, actionSchema);
  if (!parsed.ok) return parsed.response;

  const userId = actor.id;
  const now = new Date().toISOString();
  const data = parsed.data;

  if (data.action === 'complete_task') {
    await locals.db
      .update(tasks)
      .set({
        status: 'completado',
        completedAt: now,
      })
      .where(and(eq(tasks.id, data.taskId), eq(tasks.userId, userId)));
    return json({ ok: true });
  }

  // toggle_habit
  const [habit] = await locals.db
    .select({ id: habits.id })
    .from(habits)
    .where(and(eq(habits.id, data.habitId), eq(habits.userId, userId)))
    .limit(1);

  if (!habit) {
    return errorJson('Habit not found', 404);
  }

  const [existing] = await locals.db
    .select()
    .from(habitLogs)
    .where(
      and(
        eq(habitLogs.habitId, data.habitId),
        eq(habitLogs.date, data.date),
        eq(habitLogs.userId, userId)
      )
    )
    .limit(1);

  if (existing) {
    const nextCompleted = !existing.completed;
    await locals.db
      .update(habitLogs)
      .set({
        completed: nextCompleted,
        value: nextCompleted ? 1 : 0,
        updatedAt: now,
      })
      .where(and(eq(habitLogs.id, existing.id), eq(habitLogs.userId, userId)));
  } else {
    await locals.db.insert(habitLogs).values({
      id: crypto.randomUUID(),
      habitId: data.habitId,
      userId,
      date: data.date,
      value: 1,
      completed: true,
      updatedAt: now,
    });
  }

  return json({ ok: true });
};
