import type { APIRoute } from 'astro';
import { and, eq } from 'drizzle-orm';
import { z } from 'zod';
import { goalKeyResults, goals } from '../../../db/schema';
import { GOAL_METRIC_TYPES, getComputedGoals } from '../../../lib/goals';
import { errorJson, json, parseBody } from '../../../lib/http';

const krUpsertSchema = z.object({
  id: z.string().optional(),
  title: z.string().trim().min(1).max(120),
  metricType: z.enum(GOAL_METRIC_TYPES).default('manual_number'),
  startValue: z.number().nullable().optional(),
  currentValue: z.number().default(0),
  targetValue: z.number().positive().default(100),
  unit: z.string().trim().max(24).nullable().optional(),
  linkedHabitId: z.string().trim().nullable().optional(),
  linkedAccountId: z.string().trim().nullable().optional(),
  linkedProjectId: z.string().trim().nullable().optional(),
});

const updateGoalSchema = z.object({
  title: z.string().trim().min(1).max(160).optional(),
  description: z.string().trim().max(2000).nullable().optional(),
  category: z.enum(['career', 'finance', 'health', 'projects', 'personal']).optional(),
  horizon: z.enum(['monthly', 'quarterly', 'annual', 'long_term']).optional(),
  targetDate: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/)
    .nullable()
    .optional(),
  status: z.enum(['active', 'paused', 'completed', 'archived']).optional(),
  pinned: z.boolean().optional(),
  color: z
    .string()
    .regex(/^#[0-9a-fA-F]{6}$/)
    .nullable()
    .optional(),
  keyResults: z.array(krUpsertSchema).max(15).optional(),
  addKeyResult: krUpsertSchema.optional(),
});

export const PATCH: APIRoute = async ({ params, request, locals }) => {
  if (!locals.user) return errorJson('Unauthorized', 401);
  const id = params.id;
  if (!id) return errorJson('Missing goal id', 400);

  const parsed = await parseBody(request, updateGoalSchema);
  if (!parsed.ok) return parsed.response;

  const existing = await locals.db
    .select()
    .from(goals)
    .where(and(eq(goals.id, id), eq(goals.userId, locals.user.id)))
    .limit(1);

  if (!existing.length) return errorJson('Goal not found', 404);

  const d = parsed.data;
  const now = new Date().toISOString();

  const updates: Record<string, unknown> = {};
  if (d.title !== undefined) updates.title = d.title;
  if (d.description !== undefined) updates.description = d.description;
  if (d.category !== undefined) updates.category = d.category;
  if (d.horizon !== undefined) updates.horizon = d.horizon;
  if (d.targetDate !== undefined) updates.targetDate = d.targetDate;
  if (d.pinned !== undefined) updates.pinned = d.pinned;
  if (d.color !== undefined) updates.color = d.color;
  if (d.status !== undefined) {
    updates.status = d.status;
    updates.completedAt = d.status === 'completed' ? (existing[0].completedAt ?? now) : null;
  }

  if (Object.keys(updates).length > 0) {
    await locals.db
      .update(goals)
      .set(updates)
      .where(and(eq(goals.id, id), eq(goals.userId, locals.user.id)));
  }

  if (d.addKeyResult) {
    const kr = d.addKeyResult;
    await locals.db.insert(goalKeyResults).values({
      id: crypto.randomUUID(),
      goalId: id,
      userId: locals.user.id,
      title: kr.title,
      metricType: kr.metricType,
      startValue: kr.startValue ?? null,
      currentValue: kr.currentValue,
      targetValue: kr.targetValue,
      unit: kr.unit ?? null,
      linkedHabitId: kr.linkedHabitId ?? null,
      linkedAccountId: kr.linkedAccountId ?? null,
      linkedProjectId: kr.linkedProjectId ?? null,
      position: 99,
      createdAt: now,
    });
  }

  if (d.keyResults) {
    await locals.db
      .delete(goalKeyResults)
      .where(and(eq(goalKeyResults.goalId, id), eq(goalKeyResults.userId, locals.user.id)));

    if (d.keyResults.length > 0) {
      await locals.db.batch(
        d.keyResults.map((kr, idx) =>
          locals.db.insert(goalKeyResults).values({
            id: kr.id || crypto.randomUUID(),
            goalId: id,
            userId: locals.user!.id,
            title: kr.title,
            metricType: kr.metricType,
            startValue: kr.startValue ?? null,
            currentValue: kr.currentValue,
            targetValue: kr.targetValue,
            unit: kr.unit ?? null,
            linkedHabitId: kr.linkedHabitId ?? null,
            linkedAccountId: kr.linkedAccountId ?? null,
            linkedProjectId: kr.linkedProjectId ?? null,
            position: idx,
            createdAt: now,
          })
        )
      );
    }
  }

  const all = await getComputedGoals(locals.db, locals.user.id);
  const updated = all.find((g) => g.id === id) ?? null;
  return json({ goal: updated });
};

export const DELETE: APIRoute = async ({ params, locals }) => {
  if (!locals.user) return errorJson('Unauthorized', 401);
  const id = params.id;
  if (!id) return errorJson('Missing goal id', 400);

  await locals.db
    .delete(goals)
    .where(and(eq(goals.id, id), eq(goals.userId, locals.user.id)));

  return json({ ok: true });
};
