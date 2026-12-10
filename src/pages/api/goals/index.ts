import type { APIRoute } from 'astro';
import { z } from 'zod';
import { goalKeyResults, goals } from '../../../db/schema';
import { getComputedGoals } from '../../../lib/goals';
import { errorJson, json, parseBody } from '../../../lib/http';

const keyResultInputSchema = z.object({
  title: z.string().trim().min(1).max(120),
  metricType: z
    .enum(['manual_number', 'tasks_linked', 'habit_streak', 'finance_account'])
    .default('manual_number'),
  currentValue: z.number().default(0),
  targetValue: z.number().positive().default(100),
  unit: z.string().trim().max(24).nullable().optional(),
  linkedHabitId: z.string().trim().nullable().optional(),
  linkedAccountId: z.string().trim().nullable().optional(),
});

const createGoalSchema = z.object({
  title: z.string().trim().min(1).max(160),
  description: z.string().trim().max(2000).nullable().optional(),
  category: z.enum(['career', 'finance', 'health', 'projects', 'personal']).default('personal'),
  horizon: z.enum(['monthly', 'quarterly', 'annual', 'long_term']).default('quarterly'),
  targetDate: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/)
    .nullable()
    .optional(),
  pinned: z.boolean().default(false),
  color: z
    .string()
    .regex(/^#[0-9a-fA-F]{6}$/)
    .nullable()
    .optional(),
  keyResults: z.array(keyResultInputSchema).max(15).default([]),
});

export const GET: APIRoute = async ({ locals }) => {
  if (!locals.user) return errorJson('Unauthorized', 401);
  const computed = await getComputedGoals(locals.db, locals.user.id);
  return json({ goals: computed });
};

export const POST: APIRoute = async ({ request, locals }) => {
  if (!locals.user) return errorJson('Unauthorized', 401);
  const parsed = await parseBody(request, createGoalSchema);
  if (!parsed.ok) return parsed.response;

  const now = new Date().toISOString();
  const goalId = crypto.randomUUID();
  const d = parsed.data;

  const goalRow = {
    id: goalId,
    userId: locals.user.id,
    title: d.title,
    description: d.description ?? null,
    category: d.category,
    horizon: d.horizon,
    targetDate: d.targetDate ?? null,
    status: 'active' as const,
    pinned: d.pinned,
    color: d.color ?? null,
    createdAt: now,
    completedAt: null,
  };

  const krRows = d.keyResults.map((kr, idx) => ({
    id: crypto.randomUUID(),
    goalId,
    userId: locals.user!.id,
    title: kr.title,
    metricType: kr.metricType,
    currentValue: kr.currentValue,
    targetValue: kr.targetValue,
    unit: kr.unit ?? null,
    linkedHabitId: kr.linkedHabitId ?? null,
    linkedAccountId: kr.linkedAccountId ?? null,
    position: idx,
    createdAt: now,
  }));

  if (krRows.length > 0) {
    await locals.db.batch([
      locals.db.insert(goals).values(goalRow),
      ...krRows.map((row) => locals.db.insert(goalKeyResults).values(row)),
    ]);
  } else {
    await locals.db.insert(goals).values(goalRow);
  }

  const all = await getComputedGoals(locals.db, locals.user.id);
  const created = all.find((g) => g.id === goalId) ?? null;
  return json({ goal: created }, 201);
};
