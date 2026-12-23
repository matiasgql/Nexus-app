import type { APIRoute } from 'astro';
import { and, asc, desc, eq, gte, lte } from 'drizzle-orm';
import {
  financeAccounts,
  financeRecurring,
  financeTransactions,
  foodPlates,
  habitLogs,
  habits,
  healthDailySummaries,
  mealMenuItems,
  moodLogs,
  notes,
  projects,
  tasks,
  timeBlocks,
} from '../../db/schema';
import { addDaysIso, computeHabitStreaks, todayIsoDate } from '../../lib/dates';
import { errorJson, json } from '../../lib/http';
import { getComputedGoals } from '../../lib/goals';

export const GET: APIRoute = async ({ locals, url }) => {
  if (!locals.user) return errorJson('Unauthorized', 401);
  const userId = locals.user.id;
  const tzOffset = url.searchParams.get('tzOffset')
    ? Number(url.searchParams.get('tzOffset'))
    : undefined;
  const today = todayIsoDate(Number.isFinite(tzOffset) ? tzOffset : undefined);
  const yearAgo = addDaysIso(today, -365);
  const thirtyDaysAgo = addDaysIso(today, -30);
  const todayStartIso = `${today}T00:00:00`;
  const todayEndIso = `${today}T23:59:59`;
  const monthPrefix = today.slice(0, 7);
  const fiveDaysOut = addDaysIso(today, 5);
  const scratchpadTitle = `Scratchpad · ${today}`;

  const [
    todayHealthRows,
    latestHealthRows,
    recentHealthRows,
    moodRows,
    allTasks,
    activeProjects,
    activeHabits,
    habitLogRows,
    todayBlocks,
    monthFinanceTxs,
    financeAccs,
    dueRecurring,
    scratchpadRows,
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
      .from(healthDailySummaries)
      .where(and(eq(healthDailySummaries.userId, userId), gte(healthDailySummaries.date, thirtyDaysAgo))),
    locals.db
      .select()
      .from(moodLogs)
      .where(eq(moodLogs.userId, userId))
      .orderBy(desc(moodLogs.timestamp))
      .limit(1),
    locals.db
      .select()
      .from(tasks)
      .where(eq(tasks.userId, userId))
      .orderBy(asc(tasks.dueDate), desc(tasks.createdAt)),
    locals.db
      .select()
      .from(projects)
      .where(and(eq(projects.userId, userId), eq(projects.status, 'active'))),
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
    locals.db
      .select()
      .from(financeTransactions)
      .where(
        and(
          eq(financeTransactions.userId, userId),
          gte(financeTransactions.date, `${monthPrefix}-01`),
          lte(financeTransactions.date, `${monthPrefix}-31`)
        )
      ),
    locals.db
      .select()
      .from(financeAccounts)
      .where(eq(financeAccounts.userId, userId)),
    locals.db
      .select()
      .from(financeRecurring)
      .where(
        and(
          eq(financeRecurring.userId, userId),
          eq(financeRecurring.active, true),
          lte(financeRecurring.nextDueDate, fiveDaysOut)
        )
      )
      .orderBy(asc(financeRecurring.nextDueDate)),
    locals.db
      .select()
      .from(notes)
      .where(and(eq(notes.userId, userId), eq(notes.title, scratchpadTitle)))
      .limit(1),
  ]);

  let finIncome = 0;
  let finExpense = 0;
  for (const tx of monthFinanceTxs) {
    if (tx.type === 'income') finIncome += tx.amount;
    else if (tx.type === 'expense') finExpense += tx.amount;
  }
  const primaryCurrency = financeAccs[0]?.currency ?? 'ARS';

  // Focus tasks: due today/overdue OR priority === 'alta' (including completed today for score calculation)
  const focusTasks = allTasks
    .filter((t) => {
      const isFocus = t.priority === 'alta' || (t.dueDate !== null && t.dueDate <= today);
      if (!isFocus) return false;
      if (t.status !== 'completado') return true;
      return Boolean(t.completedAt && t.completedAt.startsWith(today));
    })
    .slice(0, 14);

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

  // Compute Daily Score (0-100%) and Global Streak (consecutive days >= 70%)
  const healthByDate = new Map(recentHealthRows.map((r) => [r.date, r]));
  const scoreForDate = (dateStr: string): number => {
    // 40% habits
    let habitScore = 0;
    if (activeHabits.length > 0) {
      const doneCount = activeHabits.filter((h) =>
        (logsByHabit.get(h.id) ?? []).some((l) => l.date === dateStr && l.completed)
      ).length;
      habitScore = (doneCount / activeHabits.length) * 40;
    } else {
      habitScore = 40;
    }

    // 40% tasks due/completed on dateStr
    const relevantTasks = allTasks.filter(
      (t) => t.dueDate === dateStr || (t.completedAt && t.completedAt.startsWith(dateStr))
    );
    let taskScore = 0;
    if (relevantTasks.length > 0) {
      const doneTasks = relevantTasks.filter((t) => t.status === 'completado').length;
      taskScore = (doneTasks / relevantTasks.length) * 40;
    } else if (dateStr === today) {
      const focusDone = focusTasks.filter((t) => t.status === 'completado').length;
      taskScore = focusTasks.length > 0 ? (focusDone / focusTasks.length) * 40 : 40;
    }

    // 20% health (steps vs 10k & sleep vs 8h)
    const hRow = healthByDate.get(dateStr);
    let healthScore = 0;
    if (hRow) {
      const stepsPct = Math.min(1, (hRow.steps ?? 0) / 10000);
      const sleepPct = Math.min(1, (hRow.sleepTotalMinutes ?? 0) / 480);
      healthScore = ((stepsPct + sleepPct) / 2) * 20;
    }

    return Math.round(habitScore + taskScore + healthScore);
  };

  const dailyScore = scoreForDate(today);
  let globalStreak = 0;
  let cursor = dailyScore >= 70 ? today : addDaysIso(today, -1);
  for (let i = 0; i < 30; i++) {
    if (scoreForDate(cursor) >= 70) {
      globalStreak++;
      cursor = addDaysIso(cursor, -1);
    } else {
      break;
    }
  }

  const allGoals = await getComputedGoals(locals.db, locals.user.id);
  const pinnedGoals = allGoals.filter((g) => g.pinned && g.status === 'active');

  // Food today (plates logged today + planned menu items for current day of week)
  const [y, m, d] = today.split('-').map(Number);
  const dowMon0 = (new Date(Date.UTC(y, m - 1, d)).getUTCDay() + 6) % 7;
  const [todayPlatesRows, menuItemsRows] = await Promise.all([
    locals.db
      .select()
      .from(foodPlates)
      .where(and(eq(foodPlates.userId, userId), eq(foodPlates.date, today)))
      .orderBy(desc(foodPlates.eatenAt)),
    locals.db
      .select()
      .from(mealMenuItems)
      .where(eq(mealMenuItems.userId, userId)),
  ]);
  const plannedToday = menuItemsRows.filter(
    (it) => it.dayOfWeek === dowMon0 || it.date === today
  );

  return json({
    today,
    pinnedGoals,
    foodToday: {
      plates: todayPlatesRows.map((p) => ({
        id: p.id,
        title: p.title,
        photoUrl: p.photoId ? `/api/media/${p.photoId}` : null,
        mealType: p.mealType,
        context: p.context,
      })),
      planned: plannedToday.map((it) => ({
        id: it.id,
        customTitle: it.customTitle,
        mealSlot: it.mealSlot,
        done: it.done,
      })),
    },
    user: {
      id: locals.user.id,
      name: locals.user.name,
      email: locals.user.email,
      role: locals.user.role,
    },
    dailyScore,
    globalStreak,
    healthToday: todayHealthRows[0] ?? null,
    latestHealth: latestHealthRows[0] ?? null,
    latestMood: moodRows[0] ?? null,
    focusTasks,
    projects: activeProjects,
    habitsToday,
    todayBlocks,
    financeMonth: {
      month: monthPrefix,
      income: +finIncome.toFixed(2),
      expense: +finExpense.toFixed(2),
      net: +(finIncome - finExpense).toFixed(2),
      currency: primaryCurrency,
    },
    upcomingRecurring: dueRecurring,
    scratchpadNote: scratchpadRows[0] ?? null,
  });
};
