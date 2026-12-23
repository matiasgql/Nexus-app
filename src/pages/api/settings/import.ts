import type { APIRoute } from 'astro';
import { z } from 'zod';
import {
  financeAccounts,
  financeCategories,
  financeRecurring,
  financeTransactions,
  foodPlates,
  groceryItems,
  groceryLists,
  mealMenuItems,
  mealMenus,
  notes,
  projects,
  recipes,
  tasks,
} from '../../../db/schema';
import { ensureDefaultAccount } from '../../../lib/finance';
import { errorJson, json } from '../../../lib/http';

const legacyTaskSchema = z.object({
  title: z.string().trim().min(1).max(200),
  description: z.string().max(4000).optional().nullable(),
  priority: z.string().optional().nullable(),
  status: z.string().optional().nullable(),
  dueDate: z.string().optional().nullable(),
  createdAt: z.string().optional().nullable(),
  goalCurrent: z.coerce.number().int().min(0).optional().nullable(),
  goalTarget: z.coerce.number().int().min(1).optional().nullable(),
  goalUnit: z.string().max(32).optional().nullable(),
  completed: z.boolean().optional(),
});

function normalizePriority(p?: string | null): 'alta' | 'media' | 'baja' {
  const val = (p ?? '').toLowerCase();
  if (val === 'alta' || val === 'high') return 'alta';
  if (val === 'baja' || val === 'low') return 'baja';
  return 'media';
}

function normalizeStatus(
  s?: string | null,
  completed?: boolean
): 'incompleto' | 'en_progreso' | 'completado' {
  if (completed === true) return 'completado';
  const val = (s ?? '').toLowerCase();
  if (val === 'completado' || val === 'completed' || val === 'done') return 'completado';
  if (val === 'en_progreso' || val === 'in_progress') return 'en_progreso';
  return 'incompleto';
}

export const POST: APIRoute = async ({ request, locals }) => {
  if (!locals.user) return errorJson('Unauthorized', 401);
  const userId = locals.user.id;

  let raw: unknown;
  try {
    raw = await request.json();
  } catch {
    return errorJson('Archivo JSON inválido', 400);
  }

  let rawTasks: unknown[] = [];
  let rawProjects: unknown[] = [];
  let rawNotes: unknown[] = [];
  let rawFinAccounts: unknown[] = [];
  let rawFinCategories: unknown[] = [];
  let rawFinTransactions: unknown[] = [];
  let rawFinRecurring: unknown[] = [];
  let rawRecipes: unknown[] = [];
  let rawFoodPlates: unknown[] = [];
  let rawMealMenus: unknown[] = [];
  let rawMealMenuItems: unknown[] = [];
  let rawGroceryLists: unknown[] = [];
  let rawGroceryItems: unknown[] = [];

  if (Array.isArray(raw)) {
    rawTasks = raw;
  } else if (raw && typeof raw === 'object') {
    const obj = raw as Record<string, unknown>;
    if (Array.isArray(obj.tasks)) rawTasks = obj.tasks;
    if (Array.isArray(obj.projects)) rawProjects = obj.projects;
    if (Array.isArray(obj.notes)) rawNotes = obj.notes;
    if (Array.isArray(obj.financeAccounts)) rawFinAccounts = obj.financeAccounts;
    if (Array.isArray(obj.financeCategories)) rawFinCategories = obj.financeCategories;
    if (Array.isArray(obj.financeTransactions)) rawFinTransactions = obj.financeTransactions;
    if (Array.isArray(obj.financeRecurring)) rawFinRecurring = obj.financeRecurring;
    if (Array.isArray(obj.recipes)) rawRecipes = obj.recipes;
    if (Array.isArray(obj.foodPlates)) rawFoodPlates = obj.foodPlates;
    if (Array.isArray(obj.mealMenus)) rawMealMenus = obj.mealMenus;
    if (Array.isArray(obj.mealMenuItems)) rawMealMenuItems = obj.mealMenuItems;
    if (Array.isArray(obj.groceryLists)) rawGroceryLists = obj.groceryLists;
    if (Array.isArray(obj.groceryItems)) rawGroceryItems = obj.groceryItems;
  } else {
    return errorJson('Formato JSON no reconocido', 400);
  }

  let importedTasks = 0;
  let importedProjects = 0;
  let importedNotes = 0;
  let importedFinance = 0;
  let importedFood = 0;
  const now = new Date().toISOString();

  for (const rp of rawProjects) {
    if (!rp || typeof rp !== 'object') continue;
    const obj = rp as Record<string, unknown>;
    if (typeof obj.name !== 'string' || !obj.name.trim()) continue;
    await locals.db.insert(projects).values({
      id: crypto.randomUUID(),
      userId,
      name: obj.name.trim().slice(0, 80),
      color: typeof obj.color === 'string' && /^#[0-9a-fA-F]{6}$/.test(obj.color) ? obj.color : '#0A84FF',
      icon: typeof obj.icon === 'string' ? obj.icon.slice(0, 32) : 'folder',
      status: obj.status === 'archived' ? 'archived' : 'active',
      createdAt: now,
    });
    importedProjects++;
  }

  for (const rt of rawTasks) {
    const parsed = legacyTaskSchema.safeParse(rt);
    if (!parsed.success) continue;
    const t = parsed.data;
    const status = normalizeStatus(t.status, t.completed);
    await locals.db.insert(tasks).values({
      id: crypto.randomUUID(),
      userId,
      projectId: null,
      title: t.title,
      description: t.description ?? '',
      priority: normalizePriority(t.priority),
      status,
      dueDate: t.dueDate ? t.dueDate.slice(0, 10) : null,
      goalCurrent: t.goalTarget ? (t.goalCurrent ?? 0) : null,
      goalTarget: t.goalTarget ?? null,
      goalUnit: t.goalUnit ?? null,
      createdAt: t.createdAt ?? now,
      completedAt: status === 'completado' ? now : null,
    });
    importedTasks++;
  }

  for (const rn of rawNotes) {
    if (!rn || typeof rn !== 'object') continue;
    const obj = rn as Record<string, unknown>;
    if (typeof obj.title !== 'string' || !obj.title.trim()) continue;
    await locals.db.insert(notes).values({
      id: crypto.randomUUID(),
      userId,
      projectId: null,
      title: obj.title.trim().slice(0, 160),
      content: typeof obj.content === 'string' ? obj.content : '',
      pinned: Boolean(obj.pinned),
      updatedAt: now,
      createdAt: now,
    });
    importedNotes++;
  }

  // Import Finance data (mapping old IDs -> new IDs safely)
  const accIdMap = new Map<string, string>();
  for (const ra of rawFinAccounts) {
    if (!ra || typeof ra !== 'object') continue;
    const obj = ra as Record<string, unknown>;
    if (typeof obj.name !== 'string' || !obj.name.trim()) continue;
    const newId = crypto.randomUUID();
    if (typeof obj.id === 'string') accIdMap.set(obj.id, newId);
    await locals.db.insert(financeAccounts).values({
      id: newId,
      userId,
      name: obj.name.trim().slice(0, 60),
      type:
        obj.type === 'cash' ||
        obj.type === 'wallet' ||
        obj.type === 'savings' ||
        obj.type === 'credit'
          ? obj.type
          : 'bank',
      currency: typeof obj.currency === 'string' ? obj.currency.slice(0, 6) : 'ARS',
      initialBalance: Number(obj.initialBalance) || 0,
      color: typeof obj.color === 'string' && /^#[0-9a-fA-F]{6}$/.test(obj.color) ? obj.color : '#0A84FF',
      icon: typeof obj.icon === 'string' ? obj.icon.slice(0, 32) : 'wallet',
      archived: Boolean(obj.archived),
      createdAt: now,
    });
    importedFinance++;
  }

  const catIdMap = new Map<string, string>();
  for (const rc of rawFinCategories) {
    if (!rc || typeof rc !== 'object') continue;
    const obj = rc as Record<string, unknown>;
    if (typeof obj.name !== 'string' || !obj.name.trim()) continue;
    const newId = crypto.randomUUID();
    if (typeof obj.id === 'string') catIdMap.set(obj.id, newId);
    await locals.db.insert(financeCategories).values({
      id: newId,
      userId,
      name: obj.name.trim().slice(0, 60),
      type: obj.type === 'income' ? 'income' : 'expense',
      color: typeof obj.color === 'string' && /^#[0-9a-fA-F]{6}$/.test(obj.color) ? obj.color : '#0A84FF',
      icon: typeof obj.icon === 'string' ? obj.icon.slice(0, 32) : 'tag',
      budgetLimit: obj.budgetLimit != null ? Number(obj.budgetLimit) : null,
    });
    importedFinance++;
  }

  if (rawFinTransactions.length > 0 || rawFinRecurring.length > 0) {
    const fallbackAcc = await ensureDefaultAccount(locals.db, userId);

    for (const rt of rawFinTransactions) {
      if (!rt || typeof rt !== 'object') continue;
      const obj = rt as Record<string, unknown>;
      const amt = Number(obj.amount);
      if (!Number.isFinite(amt) || amt <= 0 || typeof obj.title !== 'string') continue;
      const mappedAcc =
        (typeof obj.accountId === 'string' && accIdMap.get(obj.accountId)) ||
        fallbackAcc.id;
      const mappedTo =
        typeof obj.toAccountId === 'string' ? (accIdMap.get(obj.toAccountId) ?? null) : null;
      const mappedCat =
        typeof obj.categoryId === 'string' ? (catIdMap.get(obj.categoryId) ?? null) : null;
      await locals.db.insert(financeTransactions).values({
        id: crypto.randomUUID(),
        userId,
        type:
          obj.type === 'income' || obj.type === 'transfer' ? obj.type : 'expense',
        amount: amt,
        currency: typeof obj.currency === 'string' ? obj.currency.slice(0, 6) : 'ARS',
        accountId: mappedAcc,
        toAccountId: mappedTo,
        categoryId: mappedCat,
        title: obj.title.trim().slice(0, 160),
        notes: typeof obj.notes === 'string' ? obj.notes : null,
        paymentMethod: 'other',
        tags: typeof obj.tags === 'string' ? obj.tags : JSON.stringify(Array.isArray(obj.tags) ? obj.tags : []),
        date: typeof obj.date === 'string' ? obj.date.slice(0, 10) : now.slice(0, 10),
        installmentGroupId: null,
        installmentCurrent: obj.installmentCurrent != null ? Number(obj.installmentCurrent) : null,
        installmentTotal: obj.installmentTotal != null ? Number(obj.installmentTotal) : null,
        createdAt: now,
      });
      importedFinance++;
    }

    for (const rr of rawFinRecurring) {
      if (!rr || typeof rr !== 'object') continue;
      const obj = rr as Record<string, unknown>;
      const amt = Number(obj.amount);
      if (!Number.isFinite(amt) || amt <= 0 || typeof obj.title !== 'string') continue;
      const mappedAcc =
        (typeof obj.accountId === 'string' && accIdMap.get(obj.accountId)) ||
        fallbackAcc.id;
      const mappedCat =
        typeof obj.categoryId === 'string' ? (catIdMap.get(obj.categoryId) ?? null) : null;
      await locals.db.insert(financeRecurring).values({
        id: crypto.randomUUID(),
        userId,
        title: obj.title.trim().slice(0, 120),
        amount: amt,
        currency: typeof obj.currency === 'string' ? obj.currency.slice(0, 6) : 'ARS',
        accountId: mappedAcc,
        categoryId: mappedCat,
        frequency:
          obj.frequency === 'weekly' || obj.frequency === 'yearly'
            ? obj.frequency
            : 'monthly',
        nextDueDate:
          typeof obj.nextDueDate === 'string'
            ? obj.nextDueDate.slice(0, 10)
            : now.slice(0, 10),
        active: obj.active !== false,
        createdAt: now,
      });
      importedFinance++;
    }
  }

  // Import Food / Comidas data (mapping old IDs -> new IDs safely)
  const recipeIdMap = new Map<string, string>();
  const validRecipeCats = new Set([
    'desayuno',
    'almuerzo',
    'cena',
    'snack',
    'postre',
    'bebida',
    'otro',
  ]);
  for (const rr of rawRecipes) {
    if (!rr || typeof rr !== 'object') continue;
    const obj = rr as Record<string, unknown>;
    if (typeof obj.title !== 'string' || !obj.title.trim()) continue;
    const newId = crypto.randomUUID();
    if (typeof obj.id === 'string') recipeIdMap.set(obj.id, newId);
    const cat = typeof obj.category === 'string' && validRecipeCats.has(obj.category)
      ? (obj.category as 'desayuno' | 'almuerzo' | 'cena' | 'snack' | 'postre' | 'bebida' | 'otro')
      : 'almuerzo';
    await locals.db.insert(recipes).values({
      id: newId,
      userId,
      title: obj.title.trim().slice(0, 160),
      description: typeof obj.description === 'string' ? obj.description : null,
      photoId: null,
      category: cat,
      prepMinutes: obj.prepMinutes != null ? Number(obj.prepMinutes) || null : null,
      cookMinutes: obj.cookMinutes != null ? Number(obj.cookMinutes) || null : null,
      servings: Math.max(1, Number(obj.servings) || 2),
      ingredientsJson:
        typeof obj.ingredientsJson === 'string'
          ? obj.ingredientsJson
          : JSON.stringify(Array.isArray(obj.ingredients) ? obj.ingredients : []),
      stepsJson:
        typeof obj.stepsJson === 'string'
          ? obj.stepsJson
          : JSON.stringify(Array.isArray(obj.steps) ? obj.steps : []),
      sourceUrl: typeof obj.sourceUrl === 'string' ? obj.sourceUrl : null,
      isFavorite: Boolean(obj.isFavorite),
      tagsJson:
        typeof obj.tagsJson === 'string'
          ? obj.tagsJson
          : JSON.stringify(Array.isArray(obj.tags) ? obj.tags : []),
      createdAt: typeof obj.createdAt === 'string' ? obj.createdAt : now,
      updatedAt: typeof obj.updatedAt === 'string' ? obj.updatedAt : now,
    });
    importedFood++;
  }

  const validMealTypes = new Set(['desayuno', 'almuerzo', 'merienda', 'cena', 'snack']);
  const validContexts = new Set(['casa', 'afuera', 'cafe', 'delivery']);
  for (const rp of rawFoodPlates) {
    if (!rp || typeof rp !== 'object') continue;
    const obj = rp as Record<string, unknown>;
    if (typeof obj.title !== 'string' || !obj.title.trim()) continue;
    const mealType = typeof obj.mealType === 'string' && validMealTypes.has(obj.mealType)
      ? (obj.mealType as 'desayuno' | 'almuerzo' | 'merienda' | 'cena' | 'snack')
      : 'almuerzo';
    const context = typeof obj.context === 'string' && validContexts.has(obj.context)
      ? (obj.context as 'casa' | 'afuera' | 'cafe' | 'delivery')
      : 'casa';
    const mappedRecipeId =
      typeof obj.recipeId === 'string' ? (recipeIdMap.get(obj.recipeId) ?? null) : null;
    await locals.db.insert(foodPlates).values({
      id: crypto.randomUUID(),
      userId,
      title: obj.title.trim().slice(0, 160),
      recipeId: mappedRecipeId,
      photoId: null,
      mealType,
      context,
      eatenAt: typeof obj.eatenAt === 'string' ? obj.eatenAt : now,
      date: typeof obj.date === 'string' ? obj.date.slice(0, 10) : now.slice(0, 10),
      notes: typeof obj.notes === 'string' ? obj.notes : null,
      isFavorite: Boolean(obj.isFavorite),
      createdAt: typeof obj.createdAt === 'string' ? obj.createdAt : now,
    });
    importedFood++;
  }

  const menuIdMap = new Map<string, string>();
  for (const rm of rawMealMenus) {
    if (!rm || typeof rm !== 'object') continue;
    const obj = rm as Record<string, unknown>;
    if (typeof obj.name !== 'string' || !obj.name.trim()) continue;
    const newId = crypto.randomUUID();
    if (typeof obj.id === 'string') menuIdMap.set(obj.id, newId);
    await locals.db.insert(mealMenus).values({
      id: newId,
      userId,
      name: obj.name.trim().slice(0, 120),
      type: obj.type === 'event' ? 'event' : 'weekly',
      startDate: typeof obj.startDate === 'string' ? obj.startDate.slice(0, 10) : null,
      archived: Boolean(obj.archived),
      createdAt: typeof obj.createdAt === 'string' ? obj.createdAt : now,
    });
    importedFood++;
  }

  const validMealSlots = new Set(['desayuno', 'almuerzo', 'merienda', 'cena', 'otro']);
  for (const rmi of rawMealMenuItems) {
    if (!rmi || typeof rmi !== 'object') continue;
    const obj = rmi as Record<string, unknown>;
    const mappedMenuId = typeof obj.menuId === 'string' ? menuIdMap.get(obj.menuId) : undefined;
    if (!mappedMenuId || typeof obj.customTitle !== 'string' || !obj.customTitle.trim()) continue;
    const mealSlot = typeof obj.mealSlot === 'string' && validMealSlots.has(obj.mealSlot)
      ? (obj.mealSlot as 'desayuno' | 'almuerzo' | 'merienda' | 'cena' | 'otro')
      : 'almuerzo';
    const mappedRecipeId =
      typeof obj.recipeId === 'string' ? (recipeIdMap.get(obj.recipeId) ?? null) : null;
    await locals.db.insert(mealMenuItems).values({
      id: crypto.randomUUID(),
      menuId: mappedMenuId,
      userId,
      dayOfWeek: obj.dayOfWeek != null ? Number(obj.dayOfWeek) : null,
      date: typeof obj.date === 'string' ? obj.date.slice(0, 10) : null,
      mealSlot,
      recipeId: mappedRecipeId,
      customTitle: obj.customTitle.trim().slice(0, 160),
      servings: Math.max(1, Number(obj.servings) || 2),
      done: Boolean(obj.done),
      position: Number(obj.position) || 0,
    });
    importedFood++;
  }

  const groceryListIdMap = new Map<string, string>();
  for (const rgl of rawGroceryLists) {
    if (!rgl || typeof rgl !== 'object') continue;
    const obj = rgl as Record<string, unknown>;
    if (typeof obj.name !== 'string' || !obj.name.trim()) continue;
    const newId = crypto.randomUUID();
    if (typeof obj.id === 'string') groceryListIdMap.set(obj.id, newId);
    await locals.db.insert(groceryLists).values({
      id: newId,
      userId,
      name: obj.name.trim().slice(0, 120),
      archived: Boolean(obj.archived),
      createdAt: typeof obj.createdAt === 'string' ? obj.createdAt : now,
    });
    importedFood++;
  }

  const validAisles = new Set([
    'verduleria',
    'carniceria',
    'lacteos',
    'almacen',
    'panaderia',
    'congelados',
    'bebidas',
    'limpieza',
    'otros',
  ]);
  for (const rgi of rawGroceryItems) {
    if (!rgi || typeof rgi !== 'object') continue;
    const obj = rgi as Record<string, unknown>;
    const mappedListId =
      typeof obj.listId === 'string' ? groceryListIdMap.get(obj.listId) : undefined;
    if (!mappedListId || typeof obj.name !== 'string' || !obj.name.trim()) continue;
    const aisle = typeof obj.aisle === 'string' && validAisles.has(obj.aisle)
      ? (obj.aisle as
          | 'verduleria'
          | 'carniceria'
          | 'lacteos'
          | 'almacen'
          | 'panaderia'
          | 'congelados'
          | 'bebidas'
          | 'limpieza'
          | 'otros')
      : 'otros';
    const mappedRecipeId =
      typeof obj.sourceRecipeId === 'string'
        ? (recipeIdMap.get(obj.sourceRecipeId) ?? null)
        : null;
    await locals.db.insert(groceryItems).values({
      id: crypto.randomUUID(),
      listId: mappedListId,
      userId,
      name: obj.name.trim().slice(0, 120),
      quantity: typeof obj.quantity === 'string' ? obj.quantity.slice(0, 60) : null,
      aisle,
      checked: Boolean(obj.checked),
      sourceRecipeId: mappedRecipeId,
      createdAt: typeof obj.createdAt === 'string' ? obj.createdAt : now,
    });
    importedFood++;
  }

  return json({
    ok: true,
    imported: {
      tasks: importedTasks,
      projects: importedProjects,
      notes: importedNotes,
      finance: importedFinance,
      food: importedFood,
    },
  });
};
