import type { APIRoute } from 'astro';
import { eq } from 'drizzle-orm';
import {
  financeAccounts,
  financeCategories,
  financeRecurring,
  financeTransactions,
  foodPlates,
  goalKeyResults,
  goals,
  groceryItems,
  groceryLists,
  habitLogs,
  habits,
  healthDailySummaries,
  healthWorkouts,
  mealMenuItems,
  mealMenus,
  moodLogs,
  notes,
  projects,
  recipes,
  subtasks,
  tasks,
  timeBlocks,
} from '../../../db/schema';
import { errorJson } from '../../../lib/http';

export const GET: APIRoute = async ({ locals }) => {
  if (!locals.user) return errorJson('Unauthorized', 401);
  const userId = locals.user.id;

  const [
    userProjects,
    userTasks,
    userSubtasks,
    userHabits,
    userHabitLogs,
    userHealth,
    userWorkouts,
    userMoods,
    userTimeBlocks,
    userNotes,
    userFinAccounts,
    userFinCategories,
    userFinTransactions,
    userFinRecurring,
    userGoals,
    userGoalKeyResults,
    userRecipes,
    userFoodPlates,
    userMealMenus,
    userMealMenuItems,
    userGroceryLists,
    userGroceryItems,
  ] = await Promise.all([
    locals.db.select().from(projects).where(eq(projects.userId, userId)),
    locals.db.select().from(tasks).where(eq(tasks.userId, userId)),
    locals.db.select().from(subtasks).where(eq(subtasks.userId, userId)),
    locals.db.select().from(habits).where(eq(habits.userId, userId)),
    locals.db.select().from(habitLogs).where(eq(habitLogs.userId, userId)),
    locals.db.select().from(healthDailySummaries).where(eq(healthDailySummaries.userId, userId)),
    locals.db.select().from(healthWorkouts).where(eq(healthWorkouts.userId, userId)),
    locals.db.select().from(moodLogs).where(eq(moodLogs.userId, userId)),
    locals.db.select().from(timeBlocks).where(eq(timeBlocks.userId, userId)),
    locals.db.select().from(notes).where(eq(notes.userId, userId)),
    locals.db.select().from(financeAccounts).where(eq(financeAccounts.userId, userId)),
    locals.db.select().from(financeCategories).where(eq(financeCategories.userId, userId)),
    locals.db.select().from(financeTransactions).where(eq(financeTransactions.userId, userId)),
    locals.db.select().from(financeRecurring).where(eq(financeRecurring.userId, userId)),
    locals.db.select().from(goals).where(eq(goals.userId, userId)),
    locals.db.select().from(goalKeyResults).where(eq(goalKeyResults.userId, userId)),
    locals.db.select().from(recipes).where(eq(recipes.userId, userId)),
    locals.db.select().from(foodPlates).where(eq(foodPlates.userId, userId)),
    locals.db.select().from(mealMenus).where(eq(mealMenus.userId, userId)),
    locals.db.select().from(mealMenuItems).where(eq(mealMenuItems.userId, userId)),
    locals.db.select().from(groceryLists).where(eq(groceryLists.userId, userId)),
    locals.db.select().from(groceryItems).where(eq(groceryItems.userId, userId)),
  ]);

  const payload = {
    version: 2,
    exportedAt: new Date().toISOString(),
    user: { id: locals.user.id, name: locals.user.name, email: locals.user.email },
    projects: userProjects,
    tasks: userTasks,
    subtasks: userSubtasks,
    habits: userHabits,
    habitLogs: userHabitLogs,
    healthDailySummaries: userHealth,
    healthWorkouts: userWorkouts,
    moodLogs: userMoods,
    timeBlocks: userTimeBlocks,
    notes: userNotes,
    financeAccounts: userFinAccounts,
    financeCategories: userFinCategories,
    financeTransactions: userFinTransactions,
    financeRecurring: userFinRecurring,
    goals: userGoals,
    goalKeyResults: userGoalKeyResults,
    recipes: userRecipes,
    foodPlates: userFoodPlates,
    mealMenus: userMealMenus,
    mealMenuItems: userMealMenuItems,
    groceryLists: userGroceryLists,
    groceryItems: userGroceryItems,
  };

  return new Response(JSON.stringify(payload, null, 2), {
    status: 200,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      'Content-Disposition': `attachment; filename="nexus-backup-${new Date()
        .toISOString()
        .slice(0, 10)}.json"`,
    },
  });
};
