import type { APIRoute } from 'astro';
import { and, asc, eq, gte } from 'drizzle-orm';
import { z } from 'zod';
import { habitLogs, habits } from '../../../db/schema';
import { addDaysIso, computeHabitStreaks, todayIsoDate } from '../../../lib/dates';
import { errorJson, json, parseBody } from '../../../lib/http';

const createHabitSchema = z.object({
  name: z.string().trim().min(1).max(100),
  color: z.string().trim().regex(/^#[0-9a-fA-F]{6}$/).optional(),
  icon: z.string().trim().max(32).optional(),
  frequencyType: z.enum(['daily', 'weekly_count', 'specific_days']).optional(),
  frequencyConfig: z.union([z.string(), z.record(z.unknown())]).optional(),
  targetValue: z.number().int().min(1).max(1000).optional(),
});

export const GET: APIRoute = async ({ locals, url }) => {
  if (!locals.user) return errorJson('Unauthorized', 401);
  const userId = locals.user.id;
  const tzOffset = url.searchParams.get('tzOffset')
    ? Number(url.searchParams.get('tzOffset'))
    : undefined;
  const today = todayIsoDate(Number.isFinite(tzOffset) ? tzOffset : undefined);
  const yearAgo = addDaysIso(today, -365);

  const [habitRows, logRows] = await Promise.all([
    locals.db
      .select()
      .from(habits)
      .where(eq(habits.userId, userId))
      .orderBy(asc(habits.createdAt)),
    locals.db
      .select()
      .from(habitLogs)
      .where(and(eq(habitLogs.userId, userId), gte(habitLogs.date, yearAgo))),
  ]);

  const logsByHabit = new Map<string, typeof logRows>();
  for (const log of logRows) {
    const arr = logsByHabit.get(log.habitId) ?? [];
    arr.push(log);
    logsByHabit.set(log.habitId, arr);
  }

  const enriched = habitRows.map((h) => {
    const hLogs = logsByHabit.get(h.id) ?? [];
    const completedDates = new Set(hLogs.filter((l) => l.completed).map((l) => l.date));
    const streaks = computeHabitStreaks(completedDates, today);
    return {
      ...h,
      logs: hLogs,
      currentStreak: streaks.currentStreak,
      bestStreak: streaks.bestStreak,
    };
  });

  return json({ habits: enriched, today });
};

export const POST: APIRoute = async ({ request, locals }) => {
  if (!locals.user) return errorJson('Unauthorized', 401);
  const parsed = await parseBody(request, createHabitSchema);
  if (!parsed.ok) return parsed.response;

  const d = parsed.data;
  const configStr =
    typeof d.frequencyConfig === 'string'
      ? d.frequencyConfig
      : JSON.stringify(d.frequencyConfig ?? {});

  const item = {
    id: crypto.randomUUID(),
    userId: locals.user.id,
    name: d.name,
    color: d.color ?? '#0A84FF',
    icon: d.icon ?? 'check',
    frequencyType: d.frequencyType ?? ('daily' as const),
    frequencyConfig: configStr,
    targetValue: d.targetValue ?? 1,
    archived: false,
    createdAt: new Date().toISOString(),
  };

  await locals.db.insert(habits).values(item);
  return json(
    { habit: { ...item, logs: [], currentStreak: 0, bestStreak: 0 } },
    201
  );
};
