export type Priority = 'alta' | 'media' | 'baja';
export type TaskStatus = 'incompleto' | 'en_progreso' | 'completado';

export interface ProjectDTO {
  id: string;
  userId: string;
  name: string;
  color: string;
  icon: string;
  status: 'active' | 'archived';
  createdAt: string;
}

export interface SubtaskDTO {
  id: string;
  taskId: string;
  userId: string;
  title: string;
  completed: boolean;
  position: number;
}

export interface TaskDTO {
  id: string;
  userId: string;
  projectId: string | null;
  title: string;
  description: string;
  priority: Priority;
  status: TaskStatus;
  dueDate: string | null;
  goalId: string | null;
  goalCurrent: number | null;
  goalTarget: number | null;
  goalUnit: string | null;
  createdAt: string;
  completedAt: string | null;
  subtasks: SubtaskDTO[];
}

export interface HabitLogDTO {
  id: string;
  habitId: string;
  userId: string;
  date: string;
  value: number;
  completed: boolean;
  updatedAt: string;
}

export interface HabitDTO {
  id: string;
  userId: string;
  name: string;
  color: string;
  icon: string;
  frequencyType: 'daily' | 'weekly_count' | 'specific_days';
  frequencyConfig: string;
  targetValue: number;
  archived: boolean;
  createdAt: string;
  logs?: HabitLogDTO[];
  todayLog?: HabitLogDTO | null;
  currentStreak: number;
  bestStreak: number;
}

export interface HealthSummaryDTO {
  id: string;
  userId: string;
  date: string;
  steps: number | null;
  sleepTotalMinutes: number | null;
  sleepDeepMinutes: number | null;
  sleepLightMinutes: number | null;
  sleepRemMinutes: number | null;
  sleepAwakeMinutes: number | null;
  hrAvg: number | null;
  hrMin: number | null;
  hrMax: number | null;
  hrResting: number | null;
  activeCalories: number | null;
  totalCalories: number | null;
  distanceMeters: number | null;
  spo2Avg: number | null;
  weightKg: number | null;
  syncedAt: string;
}

export interface HealthWorkoutDTO {
  id: string;
  userId: string;
  externalId: string;
  type: string;
  startTime: string;
  endTime: string;
  durationMinutes: number;
  calories: number | null;
  distanceMeters: number | null;
  avgHr: number | null;
}

export interface MoodLogDTO {
  id: string;
  userId: string;
  timestamp: string;
  energyLevel: number;
  moodLevel: number;
  note: string | null;
}

export interface TimeBlockDTO {
  id: string;
  userId: string;
  title: string;
  taskId: string | null;
  projectId: string | null;
  startTime: string;
  endTime: string;
  color: string;
  completed: boolean;
}

export interface NoteDTO {
  id: string;
  userId: string;
  projectId: string | null;
  title: string;
  content: string;
  pinned: boolean;
  updatedAt: string;
  createdAt: string;
}

export type FinanceAccountType = 'bank' | 'cash' | 'wallet' | 'savings' | 'credit';
export type FinanceTxType = 'expense' | 'income' | 'transfer';
export type FinancePaymentMethod = 'debit' | 'credit' | 'transfer' | 'cash' | 'qr' | 'other';

export interface FinanceAccountDTO {
  id: string;
  userId: string;
  name: string;
  type: FinanceAccountType;
  currency: string;
  initialBalance: number;
  currentBalance?: number;
  projectedBalance?: number;
  closingDay?: number | null;
  dueDay?: number | null;
  creditLimit?: number | null;
  defaultPayFromAccountId?: string | null;
  monthStatement?: number;
  monthUnpaid?: number;
  totalPendingDebt?: number;
  color: string;
  icon: string;
  archived: boolean;
  createdAt: string;
}

export interface FinanceCategoryDTO {
  id: string;
  userId: string;
  name: string;
  type: 'expense' | 'income';
  color: string;
  icon: string;
  budgetLimit: number | null;
  spent?: number;
  pct?: number | null;
}

export interface FinanceTransactionDTO {
  id: string;
  userId: string;
  type: FinanceTxType;
  amount: number;
  currency: string;
  accountId: string;
  toAccountId: string | null;
  categoryId: string | null;
  projectId?: string | null;
  title: string;
  notes: string | null;
  paymentMethod: FinancePaymentMethod;
  tags: string[];
  date: string;
  billingMonth?: string | null;
  isPaid?: boolean;
  installmentGroupId: string | null;
  installmentCurrent: number | null;
  installmentTotal: number | null;
  createdAt: string;
}

export interface FinanceRecurringDTO {
  id: string;
  userId: string;
  type: 'expense' | 'income';
  title: string;
  amount: number;
  currency: string;
  accountId: string;
  categoryId: string | null;
  frequency: 'weekly' | 'monthly' | 'yearly';
  nextDueDate: string;
  active: boolean;
  createdAt: string;
}


export type GoalCategory = 'career' | 'finance' | 'health' | 'projects' | 'personal';
export type GoalHorizon = 'monthly' | 'quarterly' | 'annual' | 'long_term';
export type GoalStatus = 'active' | 'paused' | 'completed' | 'archived';
export type GoalPace = 'on_track' | 'at_risk' | 'behind' | 'completed';
export type GoalMetricType =
  | 'manual_number'
  | 'tasks_linked'
  | 'project_progress'
  | 'habit_streak'
  | 'finance_account'
  | 'finance_savings_total'
  | 'health_weight'
  | 'health_steps_total'
  | 'health_steps_avg'
  | 'health_workouts_count'
  | 'health_sleep_avg';

export interface GoalKeyResultDTO {
  id: string;
  goalId: string;
  userId: string;
  title: string;
  metricType: GoalMetricType;
  startValue: number | null;
  currentValue: number;
  targetValue: number;
  unit: string | null;
  linkedHabitId: string | null;
  linkedAccountId: string | null;
  linkedProjectId: string | null;
  position: number;
  createdAt: string;
  computedCurrent: number;
  computedTarget: number;
  computedStart: number | null;
  hasLiveData: boolean;
  linkedLabel: string | null;
  pct: number;
}

export interface GoalDTO {
  id: string;
  userId: string;
  title: string;
  description: string | null;
  category: GoalCategory;
  horizon: GoalHorizon;
  targetDate: string | null;
  status: GoalStatus;
  pinned: boolean;
  color: string | null;
  createdAt: string;
  completedAt: string | null;
  progress: number;
  pace: GoalPace;
  daysRemaining: number | null;
  keyResults: GoalKeyResultDTO[];
}
