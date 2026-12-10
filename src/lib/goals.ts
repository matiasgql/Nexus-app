import { desc, eq } from 'drizzle-orm';
import type { DrizzleD1Database } from 'drizzle-orm/d1';
import {
  financeAccounts,
  financeTransactions,
  goalKeyResults,
  goals,
  habitLogs,
  tasks,
} from '../db/schema';
import type { GoalDTO, GoalKeyResultDTO, GoalPace } from './types';

function clampPct(n: number): number {
  if (!Number.isFinite(n)) return 0;
  return Math.max(0, Math.min(100, Math.round(n)));
}

export async function getComputedGoals(
  db: DrizzleD1Database<Record<string, unknown>>,
  userId: string
): Promise<GoalDTO[]> {
  const [goalRows, krRows, taskRows, logRows, accRows, txRows] = await Promise.all([
    db.select().from(goals).where(eq(goals.userId, userId)).orderBy(desc(goals.pinned), desc(goals.createdAt)),
    db.select().from(goalKeyResults).where(eq(goalKeyResults.userId, userId)),
    db
      .select({ id: tasks.id, goalId: tasks.goalId, status: tasks.status })
      .from(tasks)
      .where(eq(tasks.userId, userId)),
    db
      .select({ habitId: habitLogs.habitId, date: habitLogs.date, completed: habitLogs.completed })
      .from(habitLogs)
      .where(eq(habitLogs.userId, userId)),
    db
      .select({ id: financeAccounts.id, initialBalance: financeAccounts.initialBalance })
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
  ]);

  if (goalRows.length === 0) return [];

  // Compute current balance per finance account
  const accBalance = new Map<string, number>();
  for (const a of accRows) accBalance.set(a.id, a.initialBalance ?? 0);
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

  // Group tasks by goalId
  const tasksByGoal = new Map<string, { total: number; done: number }>();
  for (const t of taskRows) {
    if (!t.goalId) continue;
    const cur = tasksByGoal.get(t.goalId) ?? { total: 0, done: 0 };
    cur.total += 1;
    if (t.status === 'completado') cur.done += 1;
    tasksByGoal.set(t.goalId, cur);
  }

  // Group completed habit logs by habitId
  const logsByHabit = new Map<string, string[]>();
  for (const l of logRows) {
    if (!l.completed) continue;
    const arr = logsByHabit.get(l.habitId) ?? [];
    arr.push(l.date);
    logsByHabit.set(l.habitId, arr);
  }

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
      let computedCurrent = kr.currentValue;
      let computedTarget = kr.targetValue > 0 ? kr.targetValue : 1;

      if (kr.metricType === 'tasks_linked') {
        const stats = tasksByGoal.get(g.id) ?? { total: 0, done: 0 };
        computedCurrent = stats.done;
        computedTarget = stats.total > 0 ? stats.total : kr.targetValue > 0 ? kr.targetValue : 1;
      } else if (kr.metricType === 'habit_streak' && kr.linkedHabitId) {
        const dates = logsByHabit.get(kr.linkedHabitId) ?? [];
        computedCurrent = dates.filter((d) => d >= goalCreatedDate).length;
      } else if (kr.metricType === 'finance_account' && kr.linkedAccountId) {
        computedCurrent = Math.max(0, accBalance.get(kr.linkedAccountId) ?? 0);
      }

      const pct = clampPct((computedCurrent / computedTarget) * 100);
      return {
        ...kr,
        computedCurrent,
        computedTarget,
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
