import {
  sqliteTable,
  text,
  integer,
  real,
  index,
  uniqueIndex,
} from 'drizzle-orm/sqlite-core';
import { sql } from 'drizzle-orm';

// ============================================================================
// 1. Auth & Access Control (Better Auth + Invites + API Keys)
// ============================================================================

export const users = sqliteTable('users', {
  id: text('id').primaryKey(),
  name: text('name').notNull(),
  email: text('email').notNull().unique(),
  emailVerified: integer('email_verified', { mode: 'boolean' }).notNull().default(false),
  image: text('image'),
  role: text('role', { enum: ['admin', 'user'] }).notNull().default('user'),
  themeMode: text('theme_mode', { enum: ['system', 'dark', 'light'] })
    .notNull()
    .default('dark'),
  accentColor: text('accent_color').notNull().default('#0A84FF'),
  createdAt: integer('created_at', { mode: 'timestamp_ms' })
    .notNull()
    .default(sql`(cast(unixepoch('subsecond') * 1000 as integer))`),
  updatedAt: integer('updated_at', { mode: 'timestamp_ms' })
    .notNull()
    .default(sql`(cast(unixepoch('subsecond') * 1000 as integer))`),
});

export const sessions = sqliteTable(
  'sessions',
  {
    id: text('id').primaryKey(),
    expiresAt: integer('expires_at', { mode: 'timestamp_ms' }).notNull(),
    token: text('token').notNull().unique(),
    createdAt: integer('created_at', { mode: 'timestamp_ms' })
      .notNull()
      .default(sql`(cast(unixepoch('subsecond') * 1000 as integer))`),
    updatedAt: integer('updated_at', { mode: 'timestamp_ms' })
      .notNull()
      .default(sql`(cast(unixepoch('subsecond') * 1000 as integer))`),
    ipAddress: text('ip_address'),
    userAgent: text('user_agent'),
    userId: text('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
  },
  (table) => [index('idx_sessions_user_id').on(table.userId)]
);

export const accounts = sqliteTable(
  'accounts',
  {
    id: text('id').primaryKey(),
    accountId: text('account_id').notNull(),
    providerId: text('provider_id').notNull(),
    userId: text('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    accessToken: text('access_token'),
    refreshToken: text('refresh_token'),
    idToken: text('id_token'),
    accessTokenExpiresAt: integer('access_token_expires_at', { mode: 'timestamp_ms' }),
    refreshTokenExpiresAt: integer('refresh_token_expires_at', { mode: 'timestamp_ms' }),
    scope: text('scope'),
    password: text('password'),
    createdAt: integer('created_at', { mode: 'timestamp_ms' })
      .notNull()
      .default(sql`(cast(unixepoch('subsecond') * 1000 as integer))`),
    updatedAt: integer('updated_at', { mode: 'timestamp_ms' })
      .notNull()
      .default(sql`(cast(unixepoch('subsecond') * 1000 as integer))`),
  },
  (table) => [index('idx_accounts_user_id').on(table.userId)]
);

export const verifications = sqliteTable(
  'verifications',
  {
    id: text('id').primaryKey(),
    identifier: text('identifier').notNull(),
    value: text('value').notNull(),
    expiresAt: integer('expires_at', { mode: 'timestamp_ms' }).notNull(),
    createdAt: integer('created_at', { mode: 'timestamp_ms' })
      .notNull()
      .default(sql`(cast(unixepoch('subsecond') * 1000 as integer))`),
    updatedAt: integer('updated_at', { mode: 'timestamp_ms' })
      .notNull()
      .default(sql`(cast(unixepoch('subsecond') * 1000 as integer))`),
  },
  (table) => [index('idx_verifications_identifier').on(table.identifier)]
);

export const apiKeys = sqliteTable(
  'api_keys',
  {
    id: text('id').primaryKey(),
    userId: text('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    label: text('label').notNull(),
    prefix: text('prefix').notNull(),
    keyHash: text('key_hash').notNull().unique(),
    lastUsedAt: text('last_used_at'),
    createdAt: text('created_at').notNull(),
  },
  (table) => [index('idx_api_keys_user_id').on(table.userId)]
);

export const inviteCodes = sqliteTable(
  'invite_codes',
  {
    id: text('id').primaryKey(),
    code: text('code').notNull().unique(),
    createdBy: text('created_by')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    usedBy: text('used_by').references(() => users.id, { onDelete: 'set null' }),
    usedAt: text('used_at'),
    expiresAt: text('expires_at'),
    createdAt: text('created_at').notNull(),
  },
  (table) => [index('idx_invite_codes_created_by').on(table.createdBy)]
);

// ============================================================================
// 2. Projects & Tasks
// ============================================================================

export const projects = sqliteTable(
  'projects',
  {
    id: text('id').primaryKey(),
    userId: text('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    name: text('name').notNull(),
    color: text('color').notNull().default('#0A84FF'),
    icon: text('icon').notNull().default('folder'),
    status: text('status', { enum: ['active', 'archived'] }).notNull().default('active'),
    createdAt: text('created_at').notNull(),
  },
  (table) => [index('idx_projects_user_id').on(table.userId)]
);

export const tasks = sqliteTable(
  'tasks',
  {
    id: text('id').primaryKey(),
    userId: text('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    projectId: text('project_id').references(() => projects.id, { onDelete: 'set null' }),
    title: text('title').notNull(),
    description: text('description').notNull().default(''),
    priority: text('priority', { enum: ['alta', 'media', 'baja'] }).notNull().default('media'),
    status: text('status', { enum: ['incompleto', 'en_progreso', 'completado'] })
      .notNull()
      .default('incompleto'),
    dueDate: text('due_date'),
    goalId: text('goal_id'),
    goalCurrent: integer('goal_current'),
    goalTarget: integer('goal_target'),
    goalUnit: text('goal_unit'),
    createdAt: text('created_at').notNull(),
    completedAt: text('completed_at'),
  },
  (table) => [
    index('idx_tasks_user_status').on(table.userId, table.status),
    index('idx_tasks_user_due').on(table.userId, table.dueDate),
    index('idx_tasks_user_project').on(table.userId, table.projectId),
  ]
);

export const subtasks = sqliteTable(
  'subtasks',
  {
    id: text('id').primaryKey(),
    taskId: text('task_id')
      .notNull()
      .references(() => tasks.id, { onDelete: 'cascade' }),
    userId: text('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    type: text('type', { enum: ['expense', 'income'] }).notNull().default('expense'),
    title: text('title').notNull(),
    completed: integer('completed', { mode: 'boolean' }).notNull().default(false),
    position: integer('position').notNull().default(0),
  },
  (table) => [index('idx_subtasks_task_id').on(table.taskId)]
);

// ============================================================================
// 3. Habits & Logs
// ============================================================================

export const habits = sqliteTable(
  'habits',
  {
    id: text('id').primaryKey(),
    userId: text('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    name: text('name').notNull(),
    color: text('color').notNull().default('#0A84FF'),
    icon: text('icon').notNull().default('check'),
    frequencyType: text('frequency_type', {
      enum: ['daily', 'weekly_count', 'specific_days'],
    })
      .notNull()
      .default('daily'),
    frequencyConfig: text('frequency_config').notNull().default('{}'),
    targetValue: integer('target_value').notNull().default(1),
    archived: integer('archived', { mode: 'boolean' }).notNull().default(false),
    createdAt: text('created_at').notNull(),
  },
  (table) => [index('idx_habits_user_archived').on(table.userId, table.archived)]
);

export const habitLogs = sqliteTable(
  'habit_logs',
  {
    id: text('id').primaryKey(),
    habitId: text('habit_id')
      .notNull()
      .references(() => habits.id, { onDelete: 'cascade' }),
    userId: text('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    date: text('date').notNull(), // YYYY-MM-DD
    value: integer('value').notNull().default(0),
    completed: integer('completed', { mode: 'boolean' }).notNull().default(false),
    updatedAt: text('updated_at').notNull(),
  },
  (table) => [
    uniqueIndex('uq_habit_logs_habit_date').on(table.habitId, table.date),
    index('idx_habit_logs_user_date').on(table.userId, table.date),
  ]
);

// ============================================================================
// 4. Health & Biometrics (Health Connect + Mood)
// ============================================================================

export const healthDailySummaries = sqliteTable(
  'health_daily_summaries',
  {
    id: text('id').primaryKey(),
    userId: text('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    date: text('date').notNull(), // YYYY-MM-DD
    steps: integer('steps'),
    sleepTotalMinutes: integer('sleep_total_minutes'),
    sleepDeepMinutes: integer('sleep_deep_minutes'),
    sleepLightMinutes: integer('sleep_light_minutes'),
    sleepRemMinutes: integer('sleep_rem_minutes'),
    sleepAwakeMinutes: integer('sleep_awake_minutes'),
    hrAvg: real('hr_avg'),
    hrMin: integer('hr_min'),
    hrMax: integer('hr_max'),
    hrResting: integer('hr_resting'),
    activeCalories: real('active_calories'),
    totalCalories: real('total_calories'),
    distanceMeters: real('distance_meters'),
    spo2Avg: real('spo2_avg'),
    weightKg: real('weight_kg'),
    syncedAt: text('synced_at').notNull(),
  },
  (table) => [
    uniqueIndex('uq_health_summary_user_date').on(table.userId, table.date),
    index('idx_health_summary_user_date').on(table.userId, table.date),
  ]
);

export const healthWorkouts = sqliteTable(
  'health_workouts',
  {
    id: text('id').primaryKey(),
    userId: text('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    externalId: text('external_id').notNull(),
    type: text('type').notNull(),
    startTime: text('start_time').notNull(),
    endTime: text('end_time').notNull(),
    durationMinutes: integer('duration_minutes').notNull(),
    calories: real('calories'),
    distanceMeters: real('distance_meters'),
    avgHr: integer('avg_hr'),
  },
  (table) => [
    uniqueIndex('uq_health_workout_user_external').on(table.userId, table.externalId),
    index('idx_health_workouts_user_start').on(table.userId, table.startTime),
  ]
);

export const moodLogs = sqliteTable(
  'mood_logs',
  {
    id: text('id').primaryKey(),
    userId: text('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    timestamp: text('timestamp').notNull(),
    energyLevel: integer('energy_level').notNull(),
    moodLevel: integer('mood_level').notNull(),
    note: text('note'),
  },
  (table) => [index('idx_mood_logs_user_ts').on(table.userId, table.timestamp)]
);

// ============================================================================
// 5. Time-Blocking & Notes (Brain Dump)
// ============================================================================

export const timeBlocks = sqliteTable(
  'time_blocks',
  {
    id: text('id').primaryKey(),
    userId: text('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    type: text('type', { enum: ['expense', 'income'] }).notNull().default('expense'),
    title: text('title').notNull(),
    taskId: text('task_id').references(() => tasks.id, { onDelete: 'set null' }),
    projectId: text('project_id').references(() => projects.id, { onDelete: 'set null' }),
    startTime: text('start_time').notNull(),
    endTime: text('end_time').notNull(),
    color: text('color').notNull().default('#0A84FF'),
    completed: integer('completed', { mode: 'boolean' }).notNull().default(false),
  },
  (table) => [index('idx_time_blocks_user_start').on(table.userId, table.startTime)]
);

export const notes = sqliteTable(
  'notes',
  {
    id: text('id').primaryKey(),
    userId: text('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    projectId: text('project_id').references(() => projects.id, { onDelete: 'set null' }),
    title: text('title').notNull(),
    content: text('content').notNull().default(''),
    pinned: integer('pinned', { mode: 'boolean' }).notNull().default(false),
    updatedAt: text('updated_at').notNull(),
    createdAt: text('created_at').notNull(),
  },
  (table) => [index('idx_notes_user_updated').on(table.userId, table.updatedAt)]
);

// ============================================================================
// 6. Finance (Accounts, Categories, Transactions, Recurring)
// ============================================================================

export const financeAccounts = sqliteTable(
  'finance_accounts',
  {
    id: text('id').primaryKey(),
    userId: text('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    name: text('name').notNull(),
    type: text('type', {
      enum: ['bank', 'cash', 'wallet', 'savings', 'credit'],
    })
      .notNull()
      .default('bank'),
    currency: text('currency').notNull().default('ARS'),
    initialBalance: real('initial_balance').notNull().default(0),
    color: text('color').notNull().default('#0A84FF'),
    icon: text('icon').notNull().default('wallet'),
    closingDay: integer('closing_day'),
    dueDay: integer('due_day'),
    creditLimit: real('credit_limit'),
    defaultPayFromAccountId: text('default_pay_from_account_id'),
    archived: integer('archived', { mode: 'boolean' }).notNull().default(false),
    createdAt: text('created_at').notNull(),
  },
  (table) => [index('idx_fin_accounts_user').on(table.userId)]
);

export const financeCategories = sqliteTable(
  'finance_categories',
  {
    id: text('id').primaryKey(),
    userId: text('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    name: text('name').notNull(),
    type: text('type', { enum: ['expense', 'income'] }).notNull().default('expense'),
    color: text('color').notNull().default('#0A84FF'),
    icon: text('icon').notNull().default('tag'),
    budgetLimit: real('budget_limit'),
  },
  (table) => [index('idx_fin_categories_user').on(table.userId)]
);

export const financeTransactions = sqliteTable(
  'finance_transactions',
  {
    id: text('id').primaryKey(),
    userId: text('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    type: text('type', { enum: ['expense', 'income', 'transfer'] }).notNull(),
    amount: real('amount').notNull(),
    currency: text('currency').notNull().default('ARS'),
    accountId: text('account_id')
      .notNull()
      .references(() => financeAccounts.id, { onDelete: 'cascade' }),
    toAccountId: text('to_account_id').references(() => financeAccounts.id, {
      onDelete: 'set null',
    }),
    categoryId: text('category_id').references(() => financeCategories.id, {
      onDelete: 'set null',
    }),
    projectId: text('project_id').references(() => projects.id, {
      onDelete: 'set null',
    }),
    title: text('title').notNull(),
    notes: text('notes'),
    paymentMethod: text('payment_method', {
      enum: ['debit', 'credit', 'transfer', 'cash', 'qr', 'other'],
    })
      .notNull()
      .default('debit'),
    tags: text('tags').notNull().default('[]'),
    date: text('date').notNull(), // YYYY-MM-DD
    billingMonth: text('billing_month'), // YYYY-MM
    isPaid: integer('is_paid', { mode: 'boolean' }).notNull().default(true),
    installmentGroupId: text('installment_group_id'),
    installmentCurrent: integer('installment_current'),
    installmentTotal: integer('installment_total'),
    createdAt: text('created_at').notNull(),
  },
  (table) => [
    index('idx_fin_tx_user_date').on(table.userId, table.date),
    index('idx_fin_tx_user_account').on(table.userId, table.accountId),
    index('idx_fin_tx_user_category').on(table.userId, table.categoryId),
    index('idx_fin_tx_user_billing').on(table.userId, table.billingMonth),
  ]
);

export const financeRecurring = sqliteTable(
  'finance_recurring',
  {
    id: text('id').primaryKey(),
    userId: text('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    type: text('type', { enum: ['expense', 'income'] }).notNull().default('expense'),
    title: text('title').notNull(),
    amount: real('amount').notNull(),
    currency: text('currency').notNull().default('ARS'),
    accountId: text('account_id')
      .notNull()
      .references(() => financeAccounts.id, { onDelete: 'cascade' }),
    categoryId: text('category_id').references(() => financeCategories.id, {
      onDelete: 'set null',
    }),
    projectId: text('project_id').references(() => projects.id, {
      onDelete: 'set null',
    }),
    frequency: text('frequency', {
      enum: ['weekly', 'monthly', 'yearly'],
    })
      .notNull()
      .default('monthly'),
    nextDueDate: text('next_due_date').notNull(),
    active: integer('active', { mode: 'boolean' }).notNull().default(true),
    createdAt: text('created_at').notNull(),
  },
  (table) => [index('idx_fin_recurring_user_due').on(table.userId, table.nextDueDate)]
);

// ============================================================================
// GOALS & KEY RESULTS (/metas)
// ============================================================================

export const goals = sqliteTable(
  'goals',
  {
    id: text('id').primaryKey(),
    userId: text('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    title: text('title').notNull(),
    description: text('description'),
    category: text('category', {
      enum: ['career', 'finance', 'health', 'projects', 'personal'],
    })
      .notNull()
      .default('personal'),
    horizon: text('horizon', {
      enum: ['monthly', 'quarterly', 'annual', 'long_term'],
    })
      .notNull()
      .default('quarterly'),
    targetDate: text('target_date'),
    status: text('status', {
      enum: ['active', 'paused', 'completed', 'archived'],
    })
      .notNull()
      .default('active'),
    pinned: integer('pinned', { mode: 'boolean' }).notNull().default(false),
    color: text('color'),
    createdAt: text('created_at').notNull(),
    completedAt: text('completed_at'),
  },
  (table) => [index('idx_goals_user_status').on(table.userId, table.status)]
);

export const goalKeyResults = sqliteTable(
  'goal_key_results',
  {
    id: text('id').primaryKey(),
    goalId: text('goal_id')
      .notNull()
      .references(() => goals.id, { onDelete: 'cascade' }),
    userId: text('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    title: text('title').notNull(),
    metricType: text('metric_type', {
      enum: [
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
      ],
    })
      .notNull()
      .default('manual_number'),
    startValue: real('start_value'),
    currentValue: real('current_value').notNull().default(0),
    targetValue: real('target_value').notNull().default(100),
    unit: text('unit'),
    linkedHabitId: text('linked_habit_id'),
    linkedAccountId: text('linked_account_id'),
    linkedProjectId: text('linked_project_id'),
    position: integer('position').notNull().default(0),
    createdAt: text('created_at').notNull(),
  },
  (table) => [index('idx_goal_krs_user_goal').on(table.userId, table.goalId)]
);


// ============================================================================
// COMIDAS, RECETARIO, DIARIO VISUAL, MENÚS & COMPRAS (/comidas)
// ============================================================================

export const mediaAssets = sqliteTable(
  'media_assets',
  {
    id: text('id').primaryKey(),
    userId: text('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    mimeType: text('mime_type').notNull(),
    dataBase64: text('data_base64').notNull(),
    width: integer('width'),
    height: integer('height'),
    createdAt: text('created_at').notNull(),
  },
  (table) => [index('idx_media_assets_user_id').on(table.userId, table.id)]
);

export const recipes = sqliteTable(
  'recipes',
  {
    id: text('id').primaryKey(),
    userId: text('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    title: text('title').notNull(),
    description: text('description'),
    photoId: text('photo_id'),
    category: text('category', {
      enum: ['desayuno', 'almuerzo', 'cena', 'snack', 'postre', 'bebida', 'otro'],
    })
      .notNull()
      .default('almuerzo'),
    prepMinutes: integer('prep_minutes'),
    cookMinutes: integer('cook_minutes'),
    servings: integer('servings').notNull().default(2),
    ingredientsJson: text('ingredients_json').notNull().default('[]'),
    stepsJson: text('steps_json').notNull().default('[]'),
    sourceUrl: text('source_url'),
    isFavorite: integer('is_favorite', { mode: 'boolean' }).notNull().default(false),
    tagsJson: text('tags_json').notNull().default('[]'),
    createdAt: text('created_at').notNull(),
    updatedAt: text('updated_at').notNull(),
  },
  (table) => [index('idx_recipes_user_category').on(table.userId, table.category)]
);

export const foodPlates = sqliteTable(
  'food_plates',
  {
    id: text('id').primaryKey(),
    userId: text('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    title: text('title').notNull(),
    recipeId: text('recipe_id').references(() => recipes.id, { onDelete: 'set null' }),
    photoId: text('photo_id'),
    mealType: text('meal_type', {
      enum: ['desayuno', 'almuerzo', 'merienda', 'cena', 'snack'],
    })
      .notNull()
      .default('almuerzo'),
    context: text('context', {
      enum: ['casa', 'afuera', 'cafe', 'delivery'],
    })
      .notNull()
      .default('casa'),
    eatenAt: text('eaten_at').notNull(),
    date: text('date').notNull(),
    notes: text('notes'),
    isFavorite: integer('is_favorite', { mode: 'boolean' }).notNull().default(false),
    createdAt: text('created_at').notNull(),
  },
  (table) => [index('idx_food_plates_user_date').on(table.userId, table.date)]
);

export const mealMenus = sqliteTable(
  'meal_menus',
  {
    id: text('id').primaryKey(),
    userId: text('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    name: text('name').notNull(),
    type: text('type', { enum: ['weekly', 'event'] }).notNull().default('weekly'),
    startDate: text('start_date'),
    archived: integer('archived', { mode: 'boolean' }).notNull().default(false),
    createdAt: text('created_at').notNull(),
  },
  (table) => [index('idx_meal_menus_user_archived').on(table.userId, table.archived)]
);

export const mealMenuItems = sqliteTable(
  'meal_menu_items',
  {
    id: text('id').primaryKey(),
    menuId: text('menu_id')
      .notNull()
      .references(() => mealMenus.id, { onDelete: 'cascade' }),
    userId: text('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    dayOfWeek: integer('day_of_week'),
    date: text('date'),
    mealSlot: text('meal_slot', {
      enum: ['desayuno', 'almuerzo', 'merienda', 'cena', 'otro'],
    })
      .notNull()
      .default('almuerzo'),
    recipeId: text('recipe_id'),
    customTitle: text('custom_title').notNull(),
    servings: integer('servings').notNull().default(2),
    done: integer('done', { mode: 'boolean' }).notNull().default(false),
    position: integer('position').notNull().default(0),
  },
  (table) => [index('idx_meal_menu_items_user_menu').on(table.userId, table.menuId)]
);

export const groceryLists = sqliteTable(
  'grocery_lists',
  {
    id: text('id').primaryKey(),
    userId: text('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    name: text('name').notNull(),
    archived: integer('archived', { mode: 'boolean' }).notNull().default(false),
    createdAt: text('created_at').notNull(),
  },
  (table) => [index('idx_grocery_lists_user_archived').on(table.userId, table.archived)]
);

export const groceryItems = sqliteTable(
  'grocery_items',
  {
    id: text('id').primaryKey(),
    listId: text('list_id')
      .notNull()
      .references(() => groceryLists.id, { onDelete: 'cascade' }),
    userId: text('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    name: text('name').notNull(),
    quantity: text('quantity'),
    aisle: text('aisle', {
      enum: [
        'verduleria',
        'carniceria',
        'lacteos',
        'almacen',
        'panaderia',
        'congelados',
        'bebidas',
        'limpieza',
        'otros',
      ],
    })
      .notNull()
      .default('otros'),
    checked: integer('checked', { mode: 'boolean' }).notNull().default(false),
    sourceRecipeId: text('source_recipe_id'),
    createdAt: text('created_at').notNull(),
  },
  (table) => [index('idx_grocery_items_user_list').on(table.userId, table.listId)]
);
