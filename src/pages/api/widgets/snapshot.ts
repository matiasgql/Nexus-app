import type { APIRoute } from 'astro';
import { desc, eq } from 'drizzle-orm';
import {
  financeAccounts,
  financeTransactions,
  habitLogs,
  habits,
  healthDailySummaries,
  tasks,
} from '../../../db/schema';
import { authenticateApiKey } from '../../../lib/api-keys';
import { computeHabitStreaks, todayIsoDate } from '../../../lib/dates';
import { getComputedGoals } from '../../../lib/goals';
import { errorJson, json } from '../../../lib/http';

const PRIORITY_RANK: Record<string, number> = {
  alta: 0,
  media: 1,
  baja: 2,
};

export const GET: APIRoute = async ({ request, url, locals }) => {
  let actor = locals.user;
  if (!actor) {
    actor = await authenticateApiKey(locals.db, request);
  }
  if (!actor) {
    return errorJson('Unauthorized: valid session or API key required', 401);
  }

  const userId = actor.id;
  const tzParam = url.searchParams.get('tzOffset');
  const tzOffset = tzParam !== null && !Number.isNaN(parseInt(tzParam, 10))
    ? parseInt(tzParam, 10)
    : undefined;

  const today = todayIsoDate(tzOffset);
  const month = today.slice(0, 7);

  const [
    allTasks,
    activeHabits,
    allHabitLogs,
    recentHealth,
    allAccounts,
    allTransactions,
    allGoals,
  ] = await Promise.all([
    locals.db
      .select({
        id: tasks.id,
        title: tasks.title,
        priority: tasks.priority,
        status: tasks.status,
        dueDate: tasks.dueDate,
        goalCurrent: tasks.goalCurrent,
        goalTarget: tasks.goalTarget,
        completedAt: tasks.completedAt,
        createdAt: tasks.createdAt,
      })
      .from(tasks)
      .where(eq(tasks.userId, userId)),
    locals.db
      .select({
        id: habits.id,
        name: habits.name,
        color: habits.color,
        archived: habits.archived,
      })
      .from(habits)
      .where(eq(habits.userId, userId)),
    locals.db
      .select({
        habitId: habitLogs.habitId,
        date: habitLogs.date,
        completed: habitLogs.completed,
      })
      .from(habitLogs)
      .where(eq(habitLogs.userId, userId)),
    locals.db
      .select({
        date: healthDailySummaries.date,
        steps: healthDailySummaries.steps,
        sleepTotalMinutes: healthDailySummaries.sleepTotalMinutes,
        activeCalories: healthDailySummaries.activeCalories,
        weightKg: healthDailySummaries.weightKg,
      })
      .from(healthDailySummaries)
      .where(eq(healthDailySummaries.userId, userId))
      .orderBy(desc(healthDailySummaries.date))
      .limit(14),
    locals.db
      .select({
        id: financeAccounts.id,
        type: financeAccounts.type,
        currency: financeAccounts.currency,
        initialBalance: financeAccounts.initialBalance,
        archived: financeAccounts.archived,
      })
      .from(financeAccounts)
      .where(eq(financeAccounts.userId, userId)),
    locals.db
      .select({
        type: financeTransactions.type,
        amount: financeTransactions.amount,
        currency: financeTransactions.currency,
        accountId: financeTransactions.accountId,
        toAccountId: financeTransactions.toAccountId,
        date: financeTransactions.date,
        billingMonth: financeTransactions.billingMonth,
        isPaid: financeTransactions.isPaid,
      })
      .from(financeTransactions)
      .where(eq(financeTransactions.userId, userId)),
    getComputedGoals(locals.db, userId),
  ]);

  // --- Tasks ---
  const incompleteTasks = allTasks.filter((t) => t.status !== 'completado');
  const completedTodayCount = allTasks.filter(
    (t) => t.status === 'completado' && t.completedAt?.startsWith(today)
  ).length;

  const topTasks = [...incompleteTasks]
    .sort((a, b) => {
      const aDueUrgent = a.dueDate && a.dueDate <= today ? 0 : 1;
      const bDueUrgent = b.dueDate && b.dueDate <= today ? 0 : 1;
      if (aDueUrgent !== bDueUrgent) return aDueUrgent - bDueUrgent;

      const aPrio = PRIORITY_RANK[a.priority] ?? 1;
      const bPrio = PRIORITY_RANK[b.priority] ?? 1;
      if (aPrio !== bPrio) return aPrio - bPrio;

      if (a.dueDate && b.dueDate) {
        const cmp = a.dueDate.localeCompare(b.dueDate);
        if (cmp !== 0) return cmp;
      } else if (a.dueDate) return -1;
      else if (b.dueDate) return 1;

      return b.createdAt.localeCompare(a.createdAt);
    })
    .slice(0, 5)
    .map((t) => ({
      id: t.id,
      title: t.title,
      priority: t.priority,
      dueDate: t.dueDate,
      goalCurrent: t.goalCurrent,
      goalTarget: t.goalTarget,
    }));

  // --- Habits ---
  const nonArchivedHabits = activeHabits.filter((h) => !h.archived);
  const completedDatesByHabit = new Map<string, Set<string>>();
  for (const log of allHabitLogs) {
    if (!log.completed) continue;
    let set = completedDatesByHabit.get(log.habitId);
    if (!set) {
      set = new Set<string>();
      completedDatesByHabit.set(log.habitId, set);
    }
    set.add(log.date);
  }

  const habitItemsAll = nonArchivedHabits.map((h) => {
    const dates = completedDatesByHabit.get(h.id) ?? new Set<string>();
    const doneToday = dates.has(today);
    const { currentStreak } = computeHabitStreaks(dates, today);
    return {
      id: h.id,
      name: h.name,
      color: h.color,
      doneToday,
      currentStreak,
    };
  });

  const habitsCompletedToday = habitItemsAll.filter((h) => h.doneToday).length;
  const habitItems = [...habitItemsAll]
    .sort((a, b) => {
      if (a.doneToday !== b.doneToday) return a.doneToday ? 1 : -1;
      return b.currentStreak - a.currentStreak;
    })
    .slice(0, 5);

  // --- Health ---
  const todayHealth = recentHealth.find((r) => r.date === today) ?? null;
  const latestHealth = recentHealth[0] ?? null;
  const latestWeightRow = recentHealth.find((r) => r.weightKg !== null && r.weightKg > 0) ?? null;

  const healthSteps = todayHealth?.steps ?? 0;
  const latestSteps = latestHealth?.steps ?? 0;
  const sleepMinutes = todayHealth?.sleepTotalMinutes ?? latestHealth?.sleepTotalMinutes ?? 0;
  const activeCalories = Math.round(
    todayHealth?.activeCalories ?? latestHealth?.activeCalories ?? 0
  );
  const weightKg = latestWeightRow?.weightKg ?? null;

  // --- Goals ---
  const activeGoals = allGoals
    .filter((g) => g.status === 'active')
    .sort((a, b) => (a.pinned === b.pinned ? 0 : a.pinned ? -1 : 1))
    .slice(0, 2)
    .map((g) => ({
      id: g.id,
      title: g.title,
      progress: g.progress,
      category: g.category,
      daysRemaining: g.daysRemaining,
    }));

  // --- Finance ---
  const activeAccounts = allAccounts.filter((a) => !a.archived);
  const liquidAccounts = activeAccounts.filter((a) => a.type !== 'credit');
  const creditAccountIds = new Set(
    activeAccounts.filter((a) => a.type === 'credit').map((a) => a.id)
  );
  const primaryCurrency = liquidAccounts[0]?.currency?.toUpperCase() || 'ARS';

  const balances = new Map<string, number>();
  for (const a of activeAccounts) {
    balances.set(a.id, a.initialBalance ?? 0);
  }
  for (const tx of allTransactions) {
    if (tx.type === 'income') {
      balances.set(tx.accountId, (balances.get(tx.accountId) ?? 0) + tx.amount);
    } else if (tx.type === 'expense') {
      balances.set(tx.accountId, (balances.get(tx.accountId) ?? 0) - tx.amount);
    } else if (tx.type === 'transfer') {
      balances.set(tx.accountId, (balances.get(tx.accountId) ?? 0) - tx.amount);
      if (tx.toAccountId) {
        balances.set(tx.toAccountId, (balances.get(tx.toAccountId) ?? 0) + tx.amount);
      }
    }
  }

  let liquidBalance = 0;
  for (const a of liquidAccounts) {
    if (a.currency.toUpperCase() === primaryCurrency) {
      liquidBalance += balances.get(a.id) ?? 0;
    }
  }

  let monthExpense = 0;
  let cardsDueMonth = 0;
  for (const tx of allTransactions) {
    if (tx.type !== 'expense') continue;
    if (tx.currency.toUpperCase() !== primaryCurrency) continue;
    const effMonth = tx.billingMonth ?? tx.date.slice(0, 7);
    if (effMonth !== month) continue;
    monthExpense += tx.amount;
    if (creditAccountIds.has(tx.accountId) && !tx.isPaid) {
      cardsDueMonth += tx.amount;
    }
  }

  // --- Momentum Score (0-100) ---
  const habitsRatio =
    nonArchivedHabits.length > 0 ? habitsCompletedToday / nonArchivedHabits.length : 0;

  const dueOrActiveTasks = allTasks.filter(
    (t) =>
      (t.status !== 'completado' && t.dueDate && t.dueDate <= today) ||
      (t.status === 'completado' && t.completedAt?.startsWith(today))
  );
  const taskDenominator =
    dueOrActiveTasks.length > 0
      ? dueOrActiveTasks.length
      : Math.max(1, completedTodayCount + Math.min(3, incompleteTasks.length));
  const tasksRatio =
    allTasks.length > 0 ? Math.min(1, completedTodayCount / taskDenominator) : 0;

  const stepsRatio = Math.min(1, (healthSteps > 0 ? healthSteps : latestSteps) / 10000);
  const sleepRatio = Math.min(1, sleepMinutes / 480);
  const healthRatio = (stepsRatio + sleepRatio) / 2;

  const score = Math.max(
    0,
    Math.min(100, Math.round(habitsRatio * 40 + tasksRatio * 40 + healthRatio * 20))
  );

  return json({
    generatedAt: new Date().toISOString(),
    today,
    userName: actor.name,
    accentColor: actor.accentColor || '#0A84FF',
    score,
    tasks: {
      pendingCount: incompleteTasks.length,
      completedTodayCount,
      top: topTasks,
    },
    habits: {
      total: nonArchivedHabits.length,
      completedToday: habitsCompletedToday,
      items: habitItems,
    },
    health: {
      date: latestHealth?.date ?? today,
      steps: healthSteps,
      latestSteps,
      sleepMinutes,
      activeCalories,
      weightKg,
    },
    goals: {
      items: activeGoals,
    },
    finance: {
      month,
      currency: primaryCurrency,
      liquidBalance: Math.round(liquidBalance * 100) / 100,
      monthExpense: Math.round(monthExpense * 100) / 100,
      cardsDueMonth: Math.round(cardsDueMonth * 100) / 100,
    },
  });
};
