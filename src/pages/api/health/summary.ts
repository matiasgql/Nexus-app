import type { APIRoute } from 'astro';
import { and, asc, desc, eq, gte } from 'drizzle-orm';
import { healthDailySummaries, healthWorkouts, moodLogs } from '../../../db/schema';
import { addDaysIso, todayIsoDate } from '../../../lib/dates';
import { errorJson, json } from '../../../lib/http';

export const GET: APIRoute = async ({ locals, url }) => {
  if (!locals.user) return errorJson('Unauthorized', 401);
  const userId = locals.user.id;
  const daysParam = Number(url.searchParams.get('days') || '30');
  const days = daysParam === 7 || daysParam === 90 ? daysParam : 30;
  const tzOffset = url.searchParams.get('tzOffset')
    ? Number(url.searchParams.get('tzOffset'))
    : undefined;
  const today = todayIsoDate(Number.isFinite(tzOffset) ? tzOffset : undefined);
  const startDate = addDaysIso(today, -(days - 1));
  const startIso = `${startDate}T00:00:00.000Z`;

  const [summaries, workouts, moods, latestSyncRow] = await Promise.all([
    locals.db
      .select()
      .from(healthDailySummaries)
      .where(
        and(
          eq(healthDailySummaries.userId, userId),
          gte(healthDailySummaries.date, startDate)
        )
      )
      .orderBy(asc(healthDailySummaries.date)),
    locals.db
      .select()
      .from(healthWorkouts)
      .where(and(eq(healthWorkouts.userId, userId), gte(healthWorkouts.startTime, startIso)))
      .orderBy(desc(healthWorkouts.startTime)),
    locals.db
      .select()
      .from(moodLogs)
      .where(and(eq(moodLogs.userId, userId), gte(moodLogs.timestamp, startIso)))
      .orderBy(desc(moodLogs.timestamp)),
    locals.db
      .select({ syncedAt: healthDailySummaries.syncedAt })
      .from(healthDailySummaries)
      .where(eq(healthDailySummaries.userId, userId))
      .orderBy(desc(healthDailySummaries.syncedAt))
      .limit(1),
  ]);

  return json({
    days,
    startDate,
    today,
    lastSyncedAt: latestSyncRow[0]?.syncedAt ?? null,
    summaries,
    workouts,
    moods,
  });
};
