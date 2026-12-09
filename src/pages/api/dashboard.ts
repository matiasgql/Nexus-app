import type { APIRoute } from 'astro';
import { and, asc, desc, eq, gte, lte, ne } from 'drizzle-orm';
import {
  habitLogs,
  habits,
  healthDailySummaries,
  moodLogs,
  tasks,
  timeBlocks,
} from '../../db/schema';
import { addDaysIso, computeHabitStreaks, todayIsoDate } from '../../lib/dates';
import { errorJson, json } from '../../lib/http';

export const GET: APIRoute = async ({ locals, url }) => {
  if (!locals.user) return errorJson('Unauthorized', 401);
  const userId = locals.user.id;
  const tzOffset = url.searchParams.get('tzOffset')
    ? Number(url.searchParams.get('tzOffset'))
    : undefined;
  const today = todayIsoDate(Number.isFinite(tzOffset) ? tzOffset : undefined);
  const yearAgo = addDaysIso(today, -365);
  const todayStartIso = `${today}T00:00:00`;
  const todayEndIso = `${today}T23:59:59`;

  const [
    todayHealthRows,
    latestHealthRows,
    moodRows,
    focusTasks,
    activeHabits,
    habitLogRows,
    todayBlocks,
  ] = await Promise.all([
    locals.db
      .select()
      .from(healthDailySummaries)
      .where(and(eq(healthDailySummaries.userId, userId), eq(healthDailySummaries.date, today)))
      .limit(1),
    locals.db
      .select()
      .from(healthDailySummaries)
      .where(eq(healthDailySummaries.userId, userId))
      .orderBy(desc(healthDailySummaries.date))
      .limit(1),
    locals.db
      .select()
      .from(moodLogs)
      .where(eq(moodLogs.userId, userId))
      .orderBy(desc(moodLogs.timestamp))
      .limit(1),
    locals.db
      .select()
      .from(tasks)
      .where(and(eq(tasks.userId, userId), ne(tasks.status, 'completado')))
      .orderBy(asc(tasks.dueDate), desc(tasks.createdAt)),
    locals.db
      .select()
      .from(habits)
      .where(and(eq(habits.userId, userId), eq(habits.archived, false)))
      .orderBy(asc(habits.createdAt)),
    locals.db
      .select()
      .from(habitLogs)
      .where(and(eq(habitLogs.userId, userId), gte(habitLogs.date, yearAgo))),
    locals.db
      .select()
      .from(timeBlocks)
      .where(
        and(
          eq(timeBlocks.userId, userId),
          gte(timeBlocks.startTime, todayStartIso),
          lte(timeBlocks.startTime, todayEndIso)
        )
      )
      .orderBy(asc(timeBlocks.startTime)),
  ]);

  // Focus tasks: due today/overdue OR priority === 'alta'
  const filteredFocusTasks = focusTasks
    .filter((t) => t.priority === 'alta' || (t.dueDate !== null && t.dueDate <= today))
    .slice(0, 10);

  const logsByHabit = new Map<string, typeof habitLogRows>();
  for (const l of habitLogRows) {
    const arr = logsByHabit.get(l.habitId) ?? [];
    arr.push(l);
    logsByHabit.set(l.habitId, arr);
  }

  const habitsToday = activeHabits.map((h) => {
    const hLogs = logsByHabit.get(h.id) ?? [];
    const todayLog = hLogs.find((l) => l.date === today) ?? null;
    const completedDates = new Set(hLogs.filter((l) => l.completed).map((l) => l.date));
    const streaks = computeHabitStreaks(completedDates, today);
    return {
      ...h,
      todayLog,
      currentStreak: streaks.currentStreak,
      bestStreak: streaks.bestStreak,
    };
  });

  return json({
    today,
    user: {
      id: locals.user.id,
      name: locals.user.name,
      email: locals.user.email,
      role: locals.user.role,
    },
    healthToday: todayHealthRows[0] ?? null,
    latestHealth: latestHealthRows[0] ?? null,
    latestMood: moodRows[0] ?? null,
    focusTasks: filteredFocusTasks,
    habitsToday,
    todayBlocks,
  });
};
