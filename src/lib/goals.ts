import { desc, eq } from 'drizzle-orm';
import type { DrizzleD1Database } from 'drizzle-orm/d1';
import {
  financeAccounts,
  financeTransactions,
  goalKeyResults,
  goals,
  habitLogs,
  habits,
  healthDailySummaries,
  healthWorkouts,
  projects,
  tasks,
} from '../db/schema';
import type { GoalDTO, GoalKeyResultDTO, GoalMetricType, GoalPace } from './types';

function clampPct(n: number): number {
  if (!Number.isFinite(n)) return 0;
  return Math.max(0, Math.min(100, Math.round(n)));
}

function round1(n: number): number {
  return Math.round(n * 10) / 10;
}

function computeProgressPct(
  current: number,
  target: number,
  start: number | null
): number {
  if (start !== null && Number.isFinite(start) && start !== target) {
    if (target < start) {
      // Decreasing target (e.g. lose weight: 86 kg -> 75 kg)
      return clampPct(((start - current) / (start - target)) * 100);
    }
    // Increasing from a baseline (e.g. savings 100k -> 500k, or gain weight 65 -> 72)
    return clampPct(((current - start) / (target - start)) * 100);
  }
  const denom = target > 0 ? target : 1;
  return clampPct((current / denom) * 100);
}

export const GOAL_METRIC_TYPES = [
  'manual_number',
  'tasks_linked',
  'project_progress',
  'habit_streak',
  'finance_account',
  'finance_savings_total',
  'health_weight',
  'health_steps_total',
  'health_steps_avg',
  'health_workouts_count',
  'health_sleep_avg',
] as const;

export async function getComputedGoals(
  db: DrizzleD1Database<Record<string, unknown>>,
  userId: string
): Promise<GoalDTO[]> {
  const [
    goalRows,
    krRows,
    taskRows,
    projectRows,
    habitRows,
    logRows,
    accRows,
    txRows,
    healthRows,
    workoutRows,
  ] = await Promise.all([
    db
      .select()
      .from(goals)
      .where(eq(goals.userId, userId))
      .orderBy(desc(goals.pinned), desc(goals.createdAt)),
    db.select().from(goalKeyResults).where(eq(goalKeyResults.userId, userId)),
    db
      .select({
        id: tasks.id,
        goalId: tasks.goalId,
        projectId: tasks.projectId,
        status: tasks.status,
      })
      .from(tasks)
      .where(eq(tasks.userId, userId)),
    db
      .select({ id: projects.id, name: projects.name })
      .from(projects)
      .where(eq(projects.userId, userId)),
    db
      .select({ id: habits.id, name: habits.name })
      .from(habits)
      .where(eq(habits.userId, userId)),
    db
      .select({
        habitId: habitLogs.habitId,
        date: habitLogs.date,
        completed: habitLogs.completed,
      })
      .from(habitLogs)
      .where(eq(habitLogs.userId, userId)),
    db
      .select({
        id: financeAccounts.id,
        name: financeAccounts.name,
        type: financeAccounts.type,
        currency: financeAccounts.currency,
        archived: financeAccounts.archived,
        initialBalance: financeAccounts.initialBalance,
      })
      .from(financeAccounts)
      .where(eq(financeAccounts.userId, userId)),
    db
      .select({
        type: financeTransactions.type,
        amount: financeTransactions.amount,
        accountId: financeTransactions.accountId,
        toAccountId: financeTransactions.toAccountId,
      })
      .from(financeTransactions)
      .where(eq(financeTransactions.userId, userId)),
    db
      .select({
        date: healthDailySummaries.date,
        steps: healthDailySummaries.steps,
        sleepTotalMinutes: healthDailySummaries.sleepTotalMinutes,
        weightKg: healthDailySummaries.weightKg,
      })
      .from(healthDailySummaries)
      .where(eq(healthDailySummaries.userId, userId))
      .orderBy(desc(healthDailySummaries.date)),
    db
      .select({
        id: healthWorkouts.id,
        startTime: healthWorkouts.startTime,
      })
      .from(healthWorkouts)
      .where(eq(healthWorkouts.userId, userId)),
  ]);

  if (goalRows.length === 0) return [];

  // Finance account current balances
  const accBalance = new Map<string, number>();
  const accInfo = new Map<string, (typeof accRows)[number]>();
  for (const a of accRows) {
    accBalance.set(a.id, a.initialBalance ?? 0);
    accInfo.set(a.id, a);
  }
  for (const t of txRows) {
    if (t.type === 'income') {
      accBalance.set(t.accountId, (accBalance.get(t.accountId) ?? 0) + t.amount);
    } else if (t.type === 'expense') {
      accBalance.set(t.accountId, (accBalance.get(t.accountId) ?? 0) - t.amount);
    } else if (t.type === 'transfer') {
      accBalance.set(t.accountId, (accBalance.get(t.accountId) ?? 0) - t.amount);
      if (t.toAccountId) {
        accBalance.set(t.toAccountId, (accBalance.get(t.toAccountId) ?? 0) + t.amount);
      }
    }
  }

  // Liquid savings totals by currency
  const liquidByCurrency = new Map<string, number>();
  for (const a of accRows) {
    if (a.type === 'credit' || a.archived) continue;
    const cur = a.currency.toUpperCase();
    liquidByCurrency.set(cur, (liquidByCurrency.get(cur) ?? 0) + (accBalance.get(a.id) ?? 0));
  }

  // Tasks by goalId & projectId
  const tasksByGoal = new Map<string, { total: number; done: number }>();
  const tasksByProject = new Map<string, { total: number; done: number }>();
  for (const t of taskRows) {
    if (t.goalId) {
      const cur = tasksByGoal.get(t.goalId) ?? { total: 0, done: 0 };
      cur.total += 1;
      if (t.status === 'completado') cur.done += 1;
      tasksByGoal.set(t.goalId, cur);
    }
    if (t.projectId) {
      const cur = tasksByProject.get(t.projectId) ?? { total: 0, done: 0 };
      cur.total += 1;
      if (t.status === 'completado') cur.done += 1;
      tasksByProject.set(t.projectId, cur);
    }
  }

  const projectNames = new Map(projectRows.map((p) => [p.id, p.name]));
  const habitNames = new Map(habitRows.map((h) => [h.id, h.name]));

  // Habit logs by habitId
  const logsByHabit = new Map<string, string[]>();
  for (const l of logRows) {
    if (!l.completed) continue;
    const arr = logsByHabit.get(l.habitId) ?? [];
    arr.push(l.date);
    logsByHabit.set(l.habitId, arr);
  }

  // Health aggregates (healthRows is sorted date DESC)
  const weightEntries = healthRows.filter((r) => r.weightKg !== null && r.weightKg > 0);
  const latestWeight = weightEntries.length > 0 ? weightEntries[0].weightKg! : null;

  const recentSteps = healthRows
    .filter((r) => r.steps !== null && r.steps > 0)
    .slice(0, 14);
  const avgSteps14 =
    recentSteps.length > 0
      ? Math.round(recentSteps.reduce((acc, r) => acc + (r.steps ?? 0), 0) / recentSteps.length)
      : 0;

  const recentSleep = healthRows
    .filter((r) => r.sleepTotalMinutes !== null && r.sleepTotalMinutes > 0)
    .slice(0, 14);
  const avgSleepHours14 =
    recentSleep.length > 0
      ? round1(
          recentSleep.reduce((acc, r) => acc + (r.sleepTotalMinutes ?? 0), 0) /
            recentSleep.length /
            60
        )
      : 0;

  // Group KRs by goalId
  const krsByGoal = new Map<string, typeof krRows>();
  for (const kr of krRows) {
    const arr = krsByGoal.get(kr.goalId) ?? [];
    arr.push(kr);
    krsByGoal.set(kr.goalId, arr);
  }

  const nowMs = Date.now();

  return goalRows.map((g) => {
    const rawKrs = (krsByGoal.get(g.id) ?? []).sort((a, b) => a.position - b.position);
    const goalCreatedDate = g.createdAt.slice(0, 10);

    const keyResults: GoalKeyResultDTO[] = rawKrs.map((kr) => {
      const mType = kr.metricType as GoalMetricType;
      let computedCurrent = kr.currentValue;
      let computedTarget = kr.targetValue > 0 ? kr.targetValue : 1;
      let computedStart: number | null = kr.startValue ?? null;
      let hasLiveData = true;
      let linkedLabel: string | null = null;

      if (mType === 'tasks_linked') {
        const stats = tasksByGoal.get(g.id) ?? { total: 0, done: 0 };
        computedCurrent = stats.done;
        computedTarget = stats.total > 0 ? stats.total : kr.targetValue > 0 ? kr.targetValue : 1;
        linkedLabel = `${stats.done}/${stats.total} tareas`;
      } else if (mType === 'project_progress' && kr.linkedProjectId) {
        const stats = tasksByProject.get(kr.linkedProjectId) ?? { total: 0, done: 0 };
        computedCurrent = stats.done;
        computedTarget = stats.total > 0 ? stats.total : kr.targetValue > 0 ? kr.targetValue : 1;
        linkedLabel = projectNames.get(kr.linkedProjectId) ?? 'Proyecto';
      } else if (mType === 'habit_streak' && kr.linkedHabitId) {
        const dates = logsByHabit.get(kr.linkedHabitId) ?? [];
        computedCurrent = dates.filter((d) => d >= goalCreatedDate).length;
        linkedLabel = habitNames.get(kr.linkedHabitId) ?? 'Hábito';
      } else if (mType === 'finance_account' && kr.linkedAccountId) {
        const bal = accBalance.get(kr.linkedAccountId) ?? 0;
        const info = accInfo.get(kr.linkedAccountId);
        computedCurrent = Math.round(bal * 100) / 100;
        linkedLabel = info ? `${info.name} (${info.currency})` : 'Cuenta';
      } else if (mType === 'finance_savings_total') {
        const cur = (kr.unit || 'ARS').trim().toUpperCase();
        computedCurrent = Math.round((liquidByCurrency.get(cur) ?? 0) * 100) / 100;
        linkedLabel = `Liquidez total ${cur}`;
      } else if (mType === 'health_weight') {
        linkedLabel = 'Google Health · Peso';
        if (latestWeight !== null) {
          computedCurrent = round1(latestWeight);
          if (computedStart === null) {
            // Fall back to earliest recorded weight near/after goal creation
            const sinceCreation = weightEntries.filter((w) => w.date >= goalCreatedDate);
            const baseline =
              sinceCreation.length > 0
                ? sinceCreation[sinceCreation.length - 1].weightKg!
                : weightEntries[weightEntries.length - 1].weightKg!;
            computedStart = round1(baseline);
          }
        } else {
          hasLiveData = false;
          computedCurrent = computedStart ?? 0;
        }
      } else if (mType === 'health_steps_total') {
        linkedLabel = 'Health Connect · Pasos';
        computedCurrent = healthRows
          .filter((r) => r.date >= goalCreatedDate)
          .reduce((acc, r) => acc + (r.steps ?? 0), 0);
      } else if (mType === 'health_steps_avg') {
        linkedLabel = 'Health Connect · Prom. 14d';
        computedCurrent = avgSteps14;
        hasLiveData = recentSteps.length > 0;
      } else if (mType === 'health_workouts_count') {
        linkedLabel = 'Health Connect · Entrenos';
        computedCurrent = workoutRows.filter(
          (w) => w.startTime.slice(0, 10) >= goalCreatedDate
        ).length;
      } else if (mType === 'health_sleep_avg') {
        linkedLabel = 'Health Connect · Sueño 14d';
        computedCurrent = avgSleepHours14;
        hasLiveData = recentSleep.length > 0;
      }

      const pct = hasLiveData
        ? computeProgressPct(computedCurrent, computedTarget, computedStart)
        : 0;

      return {
        ...kr,
        metricType: mType,
        startValue: kr.startValue ?? null,
        linkedProjectId: kr.linkedProjectId ?? null,
        computedCurrent,
        computedTarget,
        computedStart,
        hasLiveData,
        linkedLabel,
        pct,
      };
    });

    const progress =
      g.status === 'completed'
        ? 100
        : keyResults.length > 0
          ? clampPct(keyResults.reduce((acc, k) => acc + k.pct, 0) / keyResults.length)
          : 0;

    let daysRemaining: number | null = null;
    let pace: GoalPace = g.status === 'completed' ? 'completed' : 'on_track';

    if (g.targetDate) {
      const targetMs = new Date(`${g.targetDate}T23:59:59Z`).getTime();
      const startMs = new Date(g.createdAt).getTime();
      daysRemaining = Math.ceil((targetMs - nowMs) / 86_400_000);

      if (g.status !== 'completed') {
        const totalSpan = Math.max(1, targetMs - startMs);
        const elapsedPct = clampPct(((nowMs - startMs) / totalSpan) * 100);
        const diff = elapsedPct - progress;
        if (daysRemaining < 0 || diff >= 25) pace = 'behind';
        else if (diff >= 10) pace = 'at_risk';
        else pace = 'on_track';
      }
    }

    return {
      ...g,
      progress,
      pace,
      daysRemaining,
      keyResults,
    };
  });
}
