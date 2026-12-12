import { useCallback, useEffect, useLayoutEffect, useMemo, useState } from 'preact/hooks';
import { getCached, invalidateCachePrefix, setCached } from '../lib/swr-cache';
import type {
  FinanceAccountDTO,
  GoalCategory,
  GoalDTO,
  GoalHorizon,
  GoalKeyResultDTO,
  GoalMetricType,
  HabitDTO,
  ProjectDTO,
  TaskDTO,
} from '../lib/types';
import { IconPlus, IconTrash } from './Icons';

const CATEGORY_LABELS: Record<GoalCategory, string> = {
  career: 'Carrera',
  finance: 'Finanzas',
  health: 'Salud',
  projects: 'Proyectos',
  personal: 'Personal',
};

const HORIZON_LABELS: Record<GoalHorizon, string> = {
  monthly: 'Mensual',
  quarterly: 'Trimestral',
  annual: 'Anual',
  long_term: 'Largo plazo',
};

const METRIC_LABELS: Record<GoalMetricType, string> = {
  manual_number: 'Manual',
  tasks_linked: 'Auto · Tareas',
  project_progress: 'Auto · Proyecto',
  habit_streak: 'Auto · Hábito',
  finance_account: 'Auto · Cuenta',
  finance_savings_total: 'Auto · Ahorro total',
  health_weight: 'Health Connect · Peso',
  health_steps_total: 'Health Connect · Pasos',
  health_steps_avg: 'Health Connect · Pasos/día',
  health_workouts_count: 'Health Connect · Entrenos',
  health_sleep_avg: 'Health Connect · Sueño',
};

function moduleHrefForMetric(m: GoalMetricType): string | null {
  if (m.startsWith('health_')) return '/health';
  if (m.startsWith('finance_')) return '/finanzas';
  if (m === 'habit_streak') return '/habits';
  if (m === 'tasks_linked' || m === 'project_progress') return '/tasks';
  return null;
}

function formatKrValue(val: number, unit: string | null, mType: GoalMetricType): string {
  const numStr =
    mType === 'finance_account' || mType === 'finance_savings_total'
      ? val.toLocaleString('es-AR', { maximumFractionDigits: 0 })
      : mType === 'health_steps_total' || mType === 'health_steps_avg'
        ? Math.round(val).toLocaleString('es-AR')
        : Number.isInteger(val)
          ? String(val)
          : val.toFixed(1);
  return unit ? `${numStr} ${unit}` : numStr;
}

function paceBadge(pace: GoalDTO['pace']) {
  if (pace === 'completed')
    return { label: 'Completada', cls: 'bg-[#0A84FF]/15 text-[#0A84FF] border-[#0A84FF]/30' };
  if (pace === 'on_track')
    return { label: 'En ritmo', cls: 'bg-emerald-500/15 text-emerald-400 border-emerald-500/25' };
  if (pace === 'at_risk')
    return { label: 'En riesgo', cls: 'bg-amber-500/15 text-amber-400 border-amber-500/25' };
  return { label: 'Atrasada', cls: 'bg-red-500/15 text-red-400 border-red-500/25' };
}

interface KrDraft {
  id?: string;
  title: string;
  metricType: GoalMetricType;
  startValue: string;
  currentValue: string;
  targetValue: string;
  unit: string;
  linkedHabitId: string;
  linkedAccountId: string;
  linkedProjectId: string;
}

const emptyKrDraft = (): KrDraft => ({
  title: '',
  metricType: 'manual_number',
  startValue: '',
  currentValue: '0',
  targetValue: '10',
  unit: '',
  linkedHabitId: '',
  linkedAccountId: '',
  linkedProjectId: '',
});

export function GoalsView() {
  const [goals, setGoals] = useState<GoalDTO[]>([]);
  const [loading, setLoading] = useState(true);
  const [tab, setTab] = useState<'all' | 'active' | 'quarterly' | 'annual' | 'completed'>('active');
  const [catFilter, setCatFilter] = useState<'all' | GoalCategory>('all');

  const [habits, setHabits] = useState<HabitDTO[]>([]);
  const [accounts, setAccounts] = useState<FinanceAccountDTO[]>([]);
  const [projects, setProjects] = useState<ProjectDTO[]>([]);
  const [tasks, setTasks] = useState<TaskDTO[]>([]);
  const [latestWeightKg, setLatestWeightKg] = useState<number | null>(null);

  // Create / Edit modal
  const [modalOpen, setModalOpen] = useState(false);
  const [editingGoalId, setEditingGoalId] = useState<string | null>(null);
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [category, setCategory] = useState<GoalCategory>('projects');
  const [horizon, setHorizon] = useState<GoalHorizon>('quarterly');
  const [targetDate, setTargetDate] = useState('');
  const [pinned, setPinned] = useState(true);
  const [krDrafts, setKrDrafts] = useState<KrDraft[]>([emptyKrDraft()]);

  // Detail drawer
  const [selectedGoalId, setSelectedGoalId] = useState<string | null>(null);
  const [newTaskTitle, setNewTaskTitle] = useState('');

  useLayoutEffect(() => {
    const cached = getCached<{ goals?: GoalDTO[] }>('goals');
    if (cached) {
      setGoals(cached.goals ?? []);
      setLoading(false);
    }
  }, []);

  const loadAll = useCallback(async () => {
    try {
      const [gRes, hRes, aRes, pRes, tRes, healthRes] = await Promise.all([
        fetch('/api/goals'),
        fetch('/api/habits'),
        fetch('/api/finance/accounts'),
        fetch('/api/projects'),
        fetch('/api/tasks'),
        fetch('/api/health/summary?days=90'),
      ]);
      if (gRes.ok) {
        const gd = (await gRes.json()) as { goals?: GoalDTO[] };
        setCached('goals', gd);
        setGoals(gd.goals ?? []);
      }
      if (hRes.ok) {
        const hd = (await hRes.json()) as { habits?: HabitDTO[] };
        setHabits(hd.habits ?? []);
      }
      if (aRes.ok) {
        const ad = (await aRes.json()) as { accounts?: FinanceAccountDTO[] };
        setAccounts(ad.accounts ?? []);
      }
      if (pRes.ok) {
        const pd = (await pRes.json()) as { projects?: ProjectDTO[] };
        setProjects(pd.projects ?? []);
      }
      if (tRes.ok) {
        const td = (await tRes.json()) as { tasks?: TaskDTO[] };
        setTasks(td.tasks ?? []);
      }
      if (healthRes.ok) {
        const hd = (await healthRes.json()) as { summaries?: { weightKg?: number | null }[] };
        const weights = (hd.summaries ?? [])
          .map((s) => s.weightKg)
          .filter((w): w is number => typeof w === 'number' && w > 0);
        if (weights.length > 0) setLatestWeightKg(weights[weights.length - 1]);
      }
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadAll();
  }, [loadAll]);

  const kpis = useMemo(() => {
    const active = goals.filter((g) => g.status === 'active');
    const avgProgress = active.length
      ? Math.round(active.reduce((acc, g) => acc + g.progress, 0) / active.length)
      : 0;
    const onTrack = active.filter((g) => g.pace === 'on_track').length;
    const atRisk = active.filter((g) => g.pace === 'at_risk' || g.pace === 'behind').length;
    const year = String(new Date().getFullYear());
    const completedThisYear = goals.filter(
      (g) => g.status === 'completed' && (g.completedAt ?? '').startsWith(year)
    ).length;
    return { activeCount: active.length, avgProgress, onTrack, atRisk, completedThisYear };
  }, [goals]);

  const filtered = useMemo(() => {
    return goals.filter((g) => {
      if (tab === 'active' && g.status !== 'active') return false;
      if (tab === 'quarterly' && g.horizon !== 'quarterly') return false;
      if (tab === 'annual' && g.horizon !== 'annual') return false;
      if (tab === 'completed' && g.status !== 'completed') return false;
      if (catFilter !== 'all' && g.category !== catFilter) return false;
      return true;
    });
  }, [goals, tab, catFilter]);

  const selectedGoal = useMemo(
    () => goals.find((g) => g.id === selectedGoalId) ?? null,
    [goals, selectedGoalId]
  );

  const openCreateModal = () => {
    setEditingGoalId(null);
    setTitle('');
    setDescription('');
    setCategory('projects');
    setHorizon('quarterly');
    setTargetDate('');
    setPinned(true);
    setKrDrafts([emptyKrDraft()]);
    setModalOpen(true);
  };

  const openEditModal = (g: GoalDTO) => {
    setEditingGoalId(g.id);
    setTitle(g.title);
    setDescription(g.description ?? '');
    setCategory(g.category);
    setHorizon(g.horizon);
    setTargetDate(g.targetDate ?? '');
    setPinned(g.pinned);
    setKrDrafts(
      g.keyResults.length > 0
        ? g.keyResults.map((kr) => ({
            id: kr.id,
            title: kr.title,
            metricType: kr.metricType,
            startValue: kr.startValue != null ? String(kr.startValue) : '',
            currentValue: String(kr.currentValue ?? 0),
            targetValue: String(kr.targetValue ?? 100),
            unit: kr.unit ?? '',
            linkedHabitId: kr.linkedHabitId ?? '',
            linkedAccountId: kr.linkedAccountId ?? '',
            linkedProjectId: kr.linkedProjectId ?? '',
          }))
        : [emptyKrDraft()]
    );
    setModalOpen(true);
  };

  const applyPreset = (preset: 'weight' | 'savings' | 'workouts' | 'project' | 'habit') => {
    if (preset === 'weight') {
      setTitle('Bajar de peso');
      setDescription('Seguimiento automático con el peso registrado en Google Health Connect');
      setCategory('health');
      setHorizon('quarterly');
      const startW = latestWeightKg ? String(latestWeightKg) : '85';
      const targetW = latestWeightKg ? String(Math.max(45, Math.round(latestWeightKg - 5))) : '78';
      setKrDrafts([
        {
          title: 'Llegar al peso objetivo',
          metricType: 'health_weight',
          startValue: startW,
          currentValue: '0',
          targetValue: targetW,
          unit: 'kg',
          linkedHabitId: '',
          linkedAccountId: '',
          linkedProjectId: '',
        },
      ]);
    } else if (preset === 'savings') {
      const firstLiquid = accounts.find((a) => a.type !== 'credit' && !a.archived);
      setTitle('Meta de ahorro');
      setDescription('Vinculada al saldo real en Finanzas');
      setCategory('finance');
      setHorizon('annual');
      setKrDrafts([
        {
          title: firstLiquid ? `Ahorrar en ${firstLiquid.name}` : 'Ahorro líquido total',
          metricType: firstLiquid ? 'finance_account' : 'finance_savings_total',
          startValue: '0',
          currentValue: '0',
          targetValue: firstLiquid?.currency === 'USD' ? '5000' : '1000000',
          unit: firstLiquid?.currency ?? 'ARS',
          linkedHabitId: '',
          linkedAccountId: firstLiquid?.id ?? '',
          linkedProjectId: '',
        },
      ]);
    } else if (preset === 'workouts') {
      setTitle('Entrenar con constancia');
      setDescription('Sincronizado con entrenamientos y pasos de Health Connect');
      setCategory('health');
      setHorizon('quarterly');
      setKrDrafts([
        {
          title: 'Completar sesiones de entrenamiento',
          metricType: 'health_workouts_count',
          startValue: '',
          currentValue: '0',
          targetValue: '36',
          unit: 'sesiones',
          linkedHabitId: '',
          linkedAccountId: '',
          linkedProjectId: '',
        },
        {
          title: 'Promedio diario de pasos',
          metricType: 'health_steps_avg',
          startValue: '',
          currentValue: '0',
          targetValue: '10000',
          unit: 'pasos',
          linkedHabitId: '',
          linkedAccountId: '',
          linkedProjectId: '',
        },
      ]);
    } else if (preset === 'project') {
      const firstProj = projects[0];
      setTitle(firstProj ? `Completar ${firstProj.name}` : 'Terminar proyecto');
      setDescription('Avanza automáticamente al completar tareas del proyecto');
      setCategory('projects');
      setHorizon('quarterly');
      setKrDrafts([
        {
          title: 'Tareas del proyecto completadas',
          metricType: firstProj ? 'project_progress' : 'tasks_linked',
          startValue: '',
          currentValue: '0',
          targetValue: '10',
          unit: 'tareas',
          linkedHabitId: '',
          linkedAccountId: '',
          linkedProjectId: firstProj?.id ?? '',
        },
      ]);
    } else if (preset === 'habit') {
      const firstHabit = habits[0];
      setTitle(firstHabit ? `Constancia: ${firstHabit.name}` : 'Construir hábito');
      setDescription('Cuenta días cumplidos en la sección Hábitos');
      setCategory('personal');
      setHorizon('monthly');
      setKrDrafts([
        {
          title: 'Días completados',
          metricType: 'habit_streak',
          startValue: '',
          currentValue: '0',
          targetValue: '25',
          unit: 'días',
          linkedHabitId: firstHabit?.id ?? '',
          linkedAccountId: '',
          linkedProjectId: '',
        },
      ]);
    }
  };

  const saveGoal = async (e: Event) => {
    e.preventDefault();
    if (!title.trim()) return;
    const validKrs = krDrafts
      .filter((k) => k.title.trim())
      .map((k) => {
        const parsedStart = k.startValue.trim() !== '' ? parseFloat(k.startValue) : null;
        return {
          ...(k.id ? { id: k.id } : {}),
          title: k.title.trim(),
          metricType: k.metricType,
          startValue: parsedStart !== null && Number.isFinite(parsedStart) ? parsedStart : null,
          currentValue: parseFloat(k.currentValue) || 0,
          targetValue: Math.max(0.1, parseFloat(k.targetValue) || 100),
          unit:
            k.unit.trim() ||
            (k.metricType === 'health_weight'
              ? 'kg'
              : k.metricType === 'health_sleep_avg'
                ? 'hs'
                : null),
          linkedHabitId: k.metricType === 'habit_streak' ? k.linkedHabitId || null : null,
          linkedAccountId: k.metricType === 'finance_account' ? k.linkedAccountId || null : null,
          linkedProjectId: k.metricType === 'project_progress' ? k.linkedProjectId || null : null,
        };
      });

    const url = editingGoalId ? `/api/goals/${editingGoalId}` : '/api/goals';
    const method = editingGoalId ? 'PATCH' : 'POST';

    const res = await fetch(url, {
      method,
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        title: title.trim(),
        description: description.trim() || null,
        category,
        horizon,
        targetDate: targetDate || null,
        pinned,
        keyResults: validKrs,
      }),
    });
    if (res.ok) {
      setModalOpen(false);
      setEditingGoalId(null);
      invalidateCachePrefix('goals');
      invalidateCachePrefix('dashboard');
      await loadAll();
    }
  };

  const togglePin = async (g: GoalDTO) => {
    setGoals((prev) => prev.map((x) => (x.id === g.id ? { ...x, pinned: !g.pinned } : x)));
    await fetch(`/api/goals/${g.id}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ pinned: !g.pinned }),
    });
    invalidateCachePrefix('goals');
    invalidateCachePrefix('dashboard');
  };

  const toggleComplete = async (g: GoalDTO) => {
    const nextStatus = g.status === 'completed' ? 'active' : 'completed';
    await fetch(`/api/goals/${g.id}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ status: nextStatus }),
    });
    invalidateCachePrefix('goals');
    invalidateCachePrefix('dashboard');
    await loadAll();
  };

  const deleteGoal = async (id: string) => {
    await fetch(`/api/goals/${id}`, { method: 'DELETE' });
    if (selectedGoalId === id) setSelectedGoalId(null);
    invalidateCachePrefix('goals');
    invalidateCachePrefix('dashboard');
    await loadAll();
  };

  const stepKr = async (krId: string, nextVal: number) => {
    const clamped = Math.max(0, nextVal);
    await fetch(`/api/goals/key-results/${krId}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ currentValue: clamped }),
    });
    invalidateCachePrefix('goals');
    invalidateCachePrefix('dashboard');
    await loadAll();
  };

  const createLinkedTask = async (e: Event) => {
    e.preventDefault();
    if (!selectedGoal || !newTaskTitle.trim()) return;
    const res = await fetch('/api/tasks', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        title: newTaskTitle.trim(),
        goalId: selectedGoal.id,
        priority: 'media',
      }),
    });
    if (res.ok) {
      setNewTaskTitle('');
      invalidateCachePrefix('tasks');
      invalidateCachePrefix('goals');
      await loadAll();
    }
  };

  const renderKrSummary = (kr: GoalKeyResultDTO) => {
    if (!kr.hasLiveData && kr.metricType === 'health_weight') {
      return <span class="text-[11px] text-amber-400">Sin peso aún · cargalo en Salud</span>;
    }
    const isDecrease =
      kr.computedStart !== null && kr.computedTarget < kr.computedStart;
    if (isDecrease) {
      return (
        <span class="tabular-nums text-[#8E8E93]">
          <span class="text-white font-medium">
            {formatKrValue(kr.computedCurrent, kr.unit, kr.metricType)}
          </span>{' '}
          → {formatKrValue(kr.computedTarget, kr.unit, kr.metricType)}{' '}
          <span class="text-[10px]">(inicio {kr.computedStart})</span>
        </span>
      );
    }
    return (
      <span class="tabular-nums text-[#8E8E93]">
        <span class="text-white font-medium">
          {formatKrValue(kr.computedCurrent, kr.unit, kr.metricType)}
        </span>{' '}
        / {formatKrValue(kr.computedTarget, kr.unit, kr.metricType)}
      </span>
    );
  };

  return (
    <div class="space-y-5">
      {/* Header */}
      <div class="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 class="text-2xl font-semibold tracking-tight text-white">Metas</h1>
          <p class="text-xs text-[#8E8E93]">
            Objetivos conectados en tiempo real a Salud (Health Connect), Finanzas, Hábitos y Proyectos
          </p>
        </div>
        <button
          type="button"
          onClick={openCreateModal}
          class="inline-flex items-center gap-1.5 rounded-full bg-[#0A84FF] px-4 py-2 text-xs font-semibold text-white"
        >
          <IconPlus className="h-4 w-4" />
          <span>Nueva Meta</span>
        </button>
      </div>

      {/* KPIs */}
      <div class="grid grid-cols-1 gap-3 sm:grid-cols-3">
        <div class="rounded-2xl border border-[#1F1F24] bg-[#0D0D0F] p-4">
          <p class="text-[11px] uppercase tracking-wider text-[#8E8E93]">Metas Activas</p>
          <div class="mt-1 flex items-baseline justify-between">
            <p class="text-2xl font-semibold tabular-nums text-white">{kpis.activeCount}</p>
            <span class="text-xs font-medium tabular-nums text-[#0A84FF]">
              {kpis.avgProgress}% prom.
            </span>
          </div>
        </div>
        <div class="rounded-2xl border border-[#1F1F24] bg-[#0D0D0F] p-4">
          <p class="text-[11px] uppercase tracking-wider text-[#8E8E93]">Ritmo</p>
          <div class="mt-1 flex items-baseline gap-3">
            <span class="text-lg font-semibold tabular-nums text-emerald-400">
              {kpis.onTrack} en ritmo
            </span>
            <span class="text-xs tabular-nums text-amber-400">{kpis.atRisk} en riesgo</span>
          </div>
        </div>
        <div class="rounded-2xl border border-[#1F1F24] bg-[#0D0D0F] p-4">
          <p class="text-[11px] uppercase tracking-wider text-[#8E8E93]">Completadas este año</p>
          <p class="mt-1 text-2xl font-semibold tabular-nums text-white">{kpis.completedThisYear}</p>
        </div>
      </div>

      {/* Filters */}
      <div class="flex flex-wrap items-center justify-between gap-2">
        <div class="flex flex-wrap gap-1.5">
          {(
            [
              ['all', 'Todas'],
              ['active', 'Activas'],
              ['quarterly', 'Trimestral'],
              ['annual', 'Anual'],
              ['completed', 'Completadas'],
            ] as const
          ).map(([id, label]) => (
            <button
              key={id}
              type="button"
              onClick={() => setTab(id)}
              class={`rounded-full border px-3 py-1.5 text-xs font-medium transition ${
                tab === id
                  ? 'bg-[#0A84FF] border-transparent text-white'
                  : 'border-[#1F1F24] text-[#8E8E93] hover:text-white'
              }`}
            >
              {label}
            </button>
          ))}
        </div>
        <select
          value={catFilter}
          onChange={(e) => setCatFilter((e.target as HTMLSelectElement).value as 'all' | GoalCategory)}
          class="rounded-full border border-[#1F1F24] bg-[#0D0D0F] px-3 py-1.5 text-xs text-white"
        >
          <option value="all">Todas las áreas</option>
          {(Object.keys(CATEGORY_LABELS) as GoalCategory[]).map((c) => (
            <option key={c} value={c}>
              {CATEGORY_LABELS[c]}
            </option>
          ))}
        </select>
      </div>

      {/* Goals Grid */}
      {loading ? (
        <div key="goals-loading" class="h-48 rounded-2xl border border-[#1F1F24] bg-[#0D0D0F]" />
      ) : filtered.length === 0 ? (
        <div
          key="goals-empty"
          class="rounded-2xl border border-dashed border-[#1F1F24] bg-[#0D0D0F] p-10 text-center"
        >
          <p class="text-sm font-medium text-white">No hay metas en esta vista</p>
          <p class="mt-1 text-xs text-[#8E8E93]">
            Creá metas vinculadas a tu peso en Health Connect, saldo de cuentas en Finanzas, proyectos o hábitos.
          </p>
          <button
            type="button"
            onClick={openCreateModal}
            class="mt-4 inline-flex items-center gap-1.5 rounded-full bg-[#0A84FF] px-4 py-2 text-xs font-semibold text-white"
          >
            <IconPlus className="h-3.5 w-3.5" />
            <span>Crear Meta</span>
          </button>
        </div>
      ) : (
        <div key="goals-grid" class="grid gap-4 md:grid-cols-2">
          {filtered.map((g) => {
            const badge = paceBadge(g.pace);
            return (
              <div
                key={g.id}
                class="rounded-2xl border border-[#1F1F24] bg-[#0D0D0F] p-5 space-y-4"
              >
                <div class="flex items-start justify-between gap-2">
                  <div class="space-y-1 min-w-0">
                    <div class="flex flex-wrap items-center gap-1.5">
                      <span class="rounded-full border border-[#1F1F24] px-2 py-0.5 text-[10px] font-medium text-[#8E8E93]">
                        {CATEGORY_LABELS[g.category]}
                      </span>
                      <span class="rounded-full border border-[#1F1F24] px-2 py-0.5 text-[10px] font-medium text-[#8E8E93]">
                        {HORIZON_LABELS[g.horizon]}
                      </span>
                      <span class={`rounded-full border px-2 py-0.5 text-[10px] font-medium ${badge.cls}`}>
                        {badge.label}
                      </span>
                    </div>
                    <button
                      type="button"
                      onClick={() => setSelectedGoalId(g.id)}
                      class="block text-left text-base font-semibold text-white hover:text-[#0A84FF]"
                    >
                      {g.title}
                    </button>
                    {g.description && (
                      <p class="line-clamp-2 text-xs text-[#8E8E93]">{g.description}</p>
                    )}
                  </div>
                  <div class="flex items-center gap-1.5 shrink-0">
                    <button
                      type="button"
                      onClick={() => openEditModal(g)}
                      title="Editar meta y vínculos"
                      class="rounded-full border border-[#1F1F24] px-2 py-1 text-xs text-[#8E8E93] hover:text-white"
                    >
                      ✎
                    </button>
                    <button
                      type="button"
                      onClick={() => togglePin(g)}
                      title={g.pinned ? 'Quitar de Hoy' : 'Fijar en Hoy'}
                      class={`rounded-full border px-2 py-1 text-xs ${
                        g.pinned
                          ? 'border-[#0A84FF]/40 bg-[#0A84FF]/15 text-[#0A84FF]'
                          : 'border-[#1F1F24] text-[#8E8E93] hover:text-white'
                      }`}
                    >
                      📌
                    </button>
                    <button
                      type="button"
                      onClick={() => deleteGoal(g.id)}
                      class="rounded-full p-1 text-[#8E8E93] hover:text-red-400"
                    >
                      <IconTrash className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>

                {/* Overall Progress */}
                <div>
                  <div class="mb-1.5 flex items-center justify-between text-xs">
                    <span class="font-semibold tabular-nums text-white">{g.progress}%</span>
                    {g.daysRemaining !== null && (
                      <span class="tabular-nums text-[#8E8E93]">
                        {g.daysRemaining >= 0
                          ? `Faltan ${g.daysRemaining} días`
                          : `Vencida hace ${Math.abs(g.daysRemaining)}d`}
                      </span>
                    )}
                  </div>
                  <div class="h-2.5 w-full overflow-hidden rounded-full bg-[#1F1F24]">
                    <div
                      class="h-full rounded-full bg-[#0A84FF]"
                      style={{ width: `${g.progress}%` }}
                    />
                  </div>
                </div>

                {/* Key Results */}
                {g.keyResults.length > 0 && (
                  <div class="space-y-2.5 pt-2 border-t border-[#1F1F24]">
                    {g.keyResults.map((kr) => {
                      const srcHref = moduleHrefForMetric(kr.metricType);
                      return (
                        <div key={kr.id} class="space-y-1.5">
                          <div class="flex flex-wrap items-center justify-between gap-1.5 text-xs">
                            <div class="flex items-center gap-1.5 min-w-0">
                              <span class="truncate font-medium text-[#F4F4F5]">{kr.title}</span>
                              {srcHref ? (
                                <a
                                  href={srcHref}
                                  class="shrink-0 rounded-full border border-[#0A84FF]/30 bg-[#0A84FF]/10 px-2 py-0.5 text-[9px] font-medium text-[#0A84FF] hover:underline"
                                >
                                  {kr.linkedLabel ?? METRIC_LABELS[kr.metricType]} ↗
                                </a>
                              ) : (
                                <span class="shrink-0 rounded-full border border-[#1F1F24] px-1.5 py-0.5 text-[9px] text-[#8E8E93]">
                                  Manual
                                </span>
                              )}
                            </div>
                            <div class="flex items-center gap-1.5 shrink-0">
                              {renderKrSummary(kr)}
                              {kr.metricType === 'manual_number' && (
                                <div class="flex items-center gap-1">
                                  <button
                                    type="button"
                                    onClick={() => stepKr(kr.id, kr.currentValue - 1)}
                                    class="h-5 w-5 rounded border border-[#1F1F24] text-[11px] text-[#8E8E93] hover:text-white"
                                  >
                                    -
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => stepKr(kr.id, kr.currentValue + 1)}
                                    class="h-5 w-5 rounded border border-[#1F1F24] text-[11px] text-[#8E8E93] hover:text-white"
                                  >
                                    +
                                  </button>
                                </div>
                              )}
                            </div>
                          </div>
                          <div class="h-1.5 w-full overflow-hidden rounded-full bg-[#1F1F24]">
                            <div
                              class="h-full rounded-full bg-[#0A84FF]"
                              style={{ width: `${kr.pct}%` }}
                            />
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}

                <div class="flex items-center justify-between pt-1">
                  <button
                    type="button"
                    onClick={() => setSelectedGoalId(g.id)}
                    class="text-xs font-medium text-[#0A84FF] hover:underline"
                  >
                    Ver detalle y tareas →
                  </button>
                  <button
                    type="button"
                    onClick={() => toggleComplete(g)}
                    class="rounded-full border border-[#1F1F24] px-3 py-1 text-[11px] text-[#8E8E93] hover:text-white"
                  >
                    {g.status === 'completed' ? 'Reabrir' : 'Completar'}
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Create / Edit Goal Modal */}
      {modalOpen && (
        <div
          class="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4 backdrop-blur-sm"
          onClick={(e) => {
            if (e.target === e.currentTarget) setModalOpen(false);
          }}
        >
          <form
            onSubmit={saveGoal}
            class="w-full max-w-xl max-h-[90vh] overflow-y-auto rounded-2xl border border-[#1F1F24] bg-[#0D0D0F] p-5 space-y-4"
          >
            <div class="flex items-center justify-between">
              <h2 class="text-base font-semibold text-white">
                {editingGoalId ? 'Editar Meta' : 'Nueva Meta'}
              </h2>
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                class="text-xs text-[#8E8E93] hover:text-white"
              >
                ✕
              </button>
            </div>

            {/* Quick Presets (only when creating) */}
            {!editingGoalId && (
              <div class="space-y-1.5">
                <p class="text-[11px] text-[#8E8E93]">Plantillas rápidas vinculadas:</p>
                <div class="flex flex-wrap gap-1.5">
                  <button
                    type="button"
                    onClick={() => applyPreset('weight')}
                    class="rounded-full border border-[#1F1F24] px-2.5 py-1 text-[11px] text-white hover:border-[#0A84FF]"
                  >
                    ⚖️ Bajar de peso (Health)
                  </button>
                  <button
                    type="button"
                    onClick={() => applyPreset('savings')}
                    class="rounded-full border border-[#1F1F24] px-2.5 py-1 text-[11px] text-white hover:border-[#0A84FF]"
                  >
                    💰 Ahorrar dinero
                  </button>
                  <button
                    type="button"
                    onClick={() => applyPreset('workouts')}
                    class="rounded-full border border-[#1F1F24] px-2.5 py-1 text-[11px] text-white hover:border-[#0A84FF]"
                  >
                    🏃 Entrenar & Pasos
                  </button>
                  <button
                    type="button"
                    onClick={() => applyPreset('project')}
                    class="rounded-full border border-[#1F1F24] px-2.5 py-1 text-[11px] text-white hover:border-[#0A84FF]"
                  >
                    🚀 Proyecto
                  </button>
                  <button
                    type="button"
                    onClick={() => applyPreset('habit')}
                    class="rounded-full border border-[#1F1F24] px-2.5 py-1 text-[11px] text-white hover:border-[#0A84FF]"
                  >
                    🔥 Hábito
                  </button>
                </div>
              </div>
            )}

            <input
              type="text"
              required
              placeholder="Título de la meta (ej. Bajar a 78 kg / Ahorrar USD 5.000)"
              value={title}
              onInput={(e) => setTitle((e.target as HTMLInputElement).value)}
              class="w-full rounded-xl border border-[#1F1F24] bg-black px-3 py-2 text-sm text-white"
            />
            <textarea
              rows={2}
              placeholder="Descripción o el por qué (opcional)"
              value={description}
              onInput={(e) => setDescription((e.target as HTMLTextAreaElement).value)}
              class="w-full rounded-xl border border-[#1F1F24] bg-black px-3 py-2 text-xs text-white"
            />
            <div class="grid grid-cols-3 gap-2">
              <select
                value={category}
                onChange={(e) => setCategory((e.target as HTMLSelectElement).value as GoalCategory)}
                class="rounded-xl border border-[#1F1F24] bg-black px-2.5 py-2 text-xs text-white"
              >
                {(Object.keys(CATEGORY_LABELS) as GoalCategory[]).map((c) => (
                  <option key={c} value={c}>
                    {CATEGORY_LABELS[c]}
                  </option>
                ))}
              </select>
              <select
                value={horizon}
                onChange={(e) => setHorizon((e.target as HTMLSelectElement).value as GoalHorizon)}
                class="rounded-xl border border-[#1F1F24] bg-black px-2.5 py-2 text-xs text-white"
              >
                {(Object.keys(HORIZON_LABELS) as GoalHorizon[]).map((h) => (
                  <option key={h} value={h}>
                    {HORIZON_LABELS[h]}
                  </option>
                ))}
              </select>
              <input
                type="date"
                value={targetDate}
                onChange={(e) => setTargetDate((e.target as HTMLInputElement).value)}
                class="rounded-xl border border-[#1F1F24] bg-black px-2.5 py-2 text-xs text-white"
              />
            </div>

            <label class="flex items-center gap-2 text-xs text-[#8E8E93]">
              <input
                type="checkbox"
                checked={pinned}
                onChange={(e) => setPinned((e.target as HTMLInputElement).checked)}
                class="accent-[#0A84FF]"
              />
              <span>Fijar en el dashboard "Hoy"</span>
            </label>

            <div class="space-y-2.5">
              <div class="flex items-center justify-between">
                <p class="text-xs font-medium text-white">Key Results / Vínculos automáticos</p>
                <button
                  type="button"
                  onClick={() => setKrDrafts((prev) => [...prev, emptyKrDraft()])}
                  class="text-xs text-[#0A84FF] hover:underline"
                >
                  + Agregar hito
                </button>
              </div>
              {krDrafts.map((kr, idx) => (
                <div key={idx} class="rounded-xl border border-[#1F1F24] bg-black p-3 space-y-2">
                  <div class="flex items-center gap-2">
                    <input
                      type="text"
                      placeholder="Nombre del hito (ej. Peso objetivo / Ahorro cuenta)"
                      value={kr.title}
                      onInput={(e) =>
                        setKrDrafts((prev) =>
                          prev.map((item, i) =>
                            i === idx ? { ...item, title: (e.target as HTMLInputElement).value } : item
                          )
                        )
                      }
                      class="flex-1 rounded-lg border border-[#1F1F24] bg-[#0D0D0F] px-2.5 py-1.5 text-xs text-white"
                    />
                    {krDrafts.length > 1 && (
                      <button
                        type="button"
                        onClick={() => setKrDrafts((prev) => prev.filter((_, i) => i !== idx))}
                        class="text-xs text-[#8E8E93] hover:text-red-400"
                      >
                        ✕
                      </button>
                    )}
                  </div>

                  <select
                    value={kr.metricType}
                    onChange={(e) => {
                      const nextType = (e.target as HTMLSelectElement).value as GoalMetricType;
                      setKrDrafts((prev) =>
                        prev.map((item, i) => {
                          if (i !== idx) return item;
                          const autoUnit =
                            nextType === 'health_weight'
                              ? 'kg'
                              : nextType === 'health_sleep_avg'
                                ? 'hs'
                                : nextType === 'health_steps_avg' || nextType === 'health_steps_total'
                                  ? 'pasos'
                                  : nextType === 'health_workouts_count'
                                    ? 'sesiones'
                                    : nextType === 'finance_savings_total'
                                      ? item.unit || 'ARS'
                                      : item.unit;
                          const autoStart =
                            nextType === 'health_weight' && !item.startValue && latestWeightKg
                              ? String(latestWeightKg)
                              : item.startValue;
                          return {
                            ...item,
                            metricType: nextType,
                            unit: autoUnit,
                            startValue: autoStart,
                          };
                        })
                      );
                    }}
                    class="w-full rounded-lg border border-[#1F1F24] bg-[#0D0D0F] px-2.5 py-1.5 text-xs text-white"
                  >
                    <optgroup label="Salud & Google Health Connect">
                      <option value="health_weight">⚖️ Salud · Peso corporal (kg - bajar o subir)</option>
                      <option value="health_steps_avg">👟 Salud · Promedio diario de pasos</option>
                      <option value="health_steps_total">🥾 Salud · Pasos acumulados</option>
                      <option value="health_workouts_count">🏋️ Salud · Cantidad de entrenamientos</option>
                      <option value="health_sleep_avg">😴 Salud · Promedio de sueño (horas)</option>
                    </optgroup>
                    <optgroup label="Finanzas">
                      <option value="finance_account">🏦 Finanzas · Saldo de una cuenta</option>
                      <option value="finance_savings_total">💵 Finanzas · Liquidez / Ahorro total por moneda</option>
                    </optgroup>
                    <optgroup label="Tareas, Proyectos & Hábitos">
                      <option value="project_progress">📁 Proyectos · Progreso de un proyecto</option>
                      <option value="tasks_linked">✅ Tareas · Tareas vinculadas a esta meta</option>
                      <option value="habit_streak">🔥 Hábitos · Días cumplidos de un hábito</option>
                    </optgroup>
                    <optgroup label="Manual">
                      <option value="manual_number">🔢 Manual · Contador numérico (+ / -)</option>
                    </optgroup>
                  </select>

                  <div class="grid grid-cols-3 gap-2">
                    <div>
                      <label class="mb-0.5 block text-[10px] text-[#8E8E93]">
                        {kr.metricType === 'health_weight' ? 'Peso inicial (kg)' : 'Inicio (opc.)'}
                      </label>
                      <input
                        type="number"
                        step="any"
                        placeholder={kr.metricType === 'health_weight' ? 'ej. 85' : '0'}
                        value={kr.startValue}
                        onInput={(e) =>
                          setKrDrafts((prev) =>
                            prev.map((item, i) =>
                              i === idx
                                ? { ...item, startValue: (e.target as HTMLInputElement).value }
                                : item
                            )
                          )
                        }
                        class="w-full rounded-lg border border-[#1F1F24] bg-[#0D0D0F] px-2.5 py-1.5 text-[11px] text-white"
                      />
                    </div>
                    <div>
                      <label class="mb-0.5 block text-[10px] text-[#8E8E93]">
                        {kr.metricType === 'health_weight' ? 'Peso objetivo (kg)' : 'Objetivo'}
                      </label>
                      <input
                        type="number"
                        step="any"
                        placeholder="Objetivo"
                        value={kr.targetValue}
                        onInput={(e) =>
                          setKrDrafts((prev) =>
                            prev.map((item, i) =>
                              i === idx
                                ? { ...item, targetValue: (e.target as HTMLInputElement).value }
                                : item
                            )
                          )
                        }
                        class="w-full rounded-lg border border-[#1F1F24] bg-[#0D0D0F] px-2.5 py-1.5 text-[11px] text-white"
                      />
                    </div>
                    <div>
                      <label class="mb-0.5 block text-[10px] text-[#8E8E93]">
                        {kr.metricType === 'finance_savings_total' ? 'Moneda' : 'Unidad'}
                      </label>
                      <input
                        type="text"
                        placeholder={kr.metricType === 'finance_savings_total' ? 'ARS / USD' : 'kg, USD...'}
                        value={kr.unit}
                        onInput={(e) =>
                          setKrDrafts((prev) =>
                            prev.map((item, i) =>
                              i === idx ? { ...item, unit: (e.target as HTMLInputElement).value } : item
                            )
                          )
                        }
                        class="w-full rounded-lg border border-[#1F1F24] bg-[#0D0D0F] px-2.5 py-1.5 text-[11px] text-white"
                      />
                    </div>
                  </div>

                  {kr.metricType === 'health_weight' && (
                    <p class="text-[10px] text-[#8E8E93]">
                      {latestWeightKg
                        ? `Último peso detectado en Salud: ${latestWeightKg} kg. Si el objetivo es menor al peso inicial, calcula automáticamente progreso de baja de peso.`
                        : 'Se sincroniza automáticamente desde Google Health Connect (o podés cargar tu peso en la sección Salud).'}
                    </p>
                  )}

                  {kr.metricType === 'habit_streak' && (
                    <select
                      value={kr.linkedHabitId}
                      onChange={(e) =>
                        setKrDrafts((prev) =>
                          prev.map((item, i) =>
                            i === idx
                              ? { ...item, linkedHabitId: (e.target as HTMLSelectElement).value }
                              : item
                          )
                        )
                      }
                      class="w-full rounded-lg border border-[#1F1F24] bg-[#0D0D0F] px-2.5 py-1.5 text-[11px] text-white"
                    >
                      <option value="">Elegir hábito...</option>
                      {habits.map((h) => (
                        <option key={h.id} value={h.id}>
                          {h.name}
                        </option>
                      ))}
                    </select>
                  )}

                  {kr.metricType === 'finance_account' && (
                    <select
                      value={kr.linkedAccountId}
                      onChange={(e) => {
                        const accId = (e.target as HTMLSelectElement).value;
                        const found = accounts.find((a) => a.id === accId);
                        setKrDrafts((prev) =>
                          prev.map((item, i) =>
                            i === idx
                              ? {
                                  ...item,
                                  linkedAccountId: accId,
                                  unit: found?.currency ?? item.unit,
                                }
                              : item
                          )
                        );
                      }}
                      class="w-full rounded-lg border border-[#1F1F24] bg-[#0D0D0F] px-2.5 py-1.5 text-[11px] text-white"
                    >
                      <option value="">Elegir cuenta de Finanzas...</option>
                      {accounts
                        .filter((a) => !a.archived)
                        .map((a) => (
                          <option key={a.id} value={a.id}>
                            {a.name} ({a.currency})
                          </option>
                        ))}
                    </select>
                  )}

                  {kr.metricType === 'project_progress' && (
                    <select
                      value={kr.linkedProjectId}
                      onChange={(e) =>
                        setKrDrafts((prev) =>
                          prev.map((item, i) =>
                            i === idx
                              ? { ...item, linkedProjectId: (e.target as HTMLSelectElement).value }
                              : item
                          )
                        )
                      }
                      class="w-full rounded-lg border border-[#1F1F24] bg-[#0D0D0F] px-2.5 py-1.5 text-[11px] text-white"
                    >
                      <option value="">Elegir proyecto...</option>
                      {projects.map((p) => (
                        <option key={p.id} value={p.id}>
                          {p.name}
                        </option>
                      ))}
                    </select>
                  )}
                </div>
              ))}
            </div>

            <div class="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                class="rounded-full border border-[#1F1F24] px-4 py-1.5 text-xs text-[#8E8E93]"
              >
                Cancelar
              </button>
              <button
                type="submit"
                class="rounded-full bg-[#0A84FF] px-4 py-1.5 text-xs font-semibold text-white"
              >
                {editingGoalId ? 'Guardar cambios' : 'Crear Meta'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Detail Drawer */}
      {selectedGoal && (
        <div
          class="fixed inset-0 z-50 flex justify-end bg-black/60 backdrop-blur-sm"
          onClick={(e) => {
            if (e.target === e.currentTarget) setSelectedGoalId(null);
          }}
        >
          <div class="h-full w-full max-w-md overflow-y-auto border-l border-[#1F1F24] bg-[#0D0D0F] p-5 space-y-4">
            <div class="flex items-start justify-between gap-2">
              <div>
                <p class="text-[11px] text-[#8E8E93]">
                  {CATEGORY_LABELS[selectedGoal.category]} · {HORIZON_LABELS[selectedGoal.horizon]}
                </p>
                <h2 class="text-lg font-semibold text-white">{selectedGoal.title}</h2>
              </div>
              <div class="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => {
                    const g = selectedGoal;
                    setSelectedGoalId(null);
                    openEditModal(g);
                  }}
                  class="rounded-full border border-[#1F1F24] px-2.5 py-1 text-xs text-white"
                >
                  Editar
                </button>
                <button
                  type="button"
                  onClick={() => setSelectedGoalId(null)}
                  class="rounded-full border border-[#1F1F24] px-2.5 py-1 text-xs text-[#8E8E93]"
                >
                  Cerrar
                </button>
              </div>
            </div>
            {selectedGoal.description && (
              <p class="text-xs text-[#8E8E93]">{selectedGoal.description}</p>
            )}
            <div class="space-y-2 border-t border-[#1F1F24] pt-3">
              <p class="text-xs font-medium text-white">Tareas vinculadas a esta meta</p>
              <form onSubmit={createLinkedTask} class="flex gap-2">
                <input
                  type="text"
                  placeholder="Nueva tarea para esta meta..."
                  value={newTaskTitle}
                  onInput={(e) => setNewTaskTitle((e.target as HTMLInputElement).value)}
                  class="flex-1 rounded-xl border border-[#1F1F24] bg-black px-3 py-1.5 text-xs text-white"
                />
                <button
                  type="submit"
                  class="rounded-full bg-[#0A84FF] px-3 py-1.5 text-xs font-semibold text-white"
                >
                  Agregar
                </button>
              </form>
              <div class="space-y-1.5">
                {tasks
                  .filter((t) => t.goalId === selectedGoal.id)
                  .map((t) => (
                    <div
                      key={t.id}
                      class="flex items-center justify-between rounded-xl border border-[#1F1F24] bg-black px-3 py-2 text-xs"
                    >
                      <span class={t.status === 'completado' ? 'line-through text-[#8E8E93]' : 'text-white'}>
                        {t.title}
                      </span>
                      <span class="text-[10px] text-[#8E8E93]">{t.status}</span>
                    </div>
                  ))}
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
