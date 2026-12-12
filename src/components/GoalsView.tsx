import { useCallback, useEffect, useLayoutEffect, useMemo, useState } from 'preact/hooks';
import { getCached, invalidateCachePrefix, setCached } from '../lib/swr-cache';
import type {
  GoalCategory,
  GoalDTO,
  GoalHorizon,
  GoalMetricType,
  HabitDTO,
  FinanceAccountDTO,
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
  habit_streak: 'Auto · Hábito',
  finance_account: 'Auto · Cuenta',
};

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
  title: string;
  metricType: GoalMetricType;
  targetValue: string;
  unit: string;
  linkedHabitId: string;
  linkedAccountId: string;
}

export function GoalsView() {
  const [goals, setGoals] = useState<GoalDTO[]>([]);
  const [loading, setLoading] = useState(true);

  useLayoutEffect(() => {
    const cached = getCached<{ goals?: GoalDTO[] }>('goals');
    if (cached) {
      setGoals(cached.goals ?? []);
      setLoading(false);
    }
  }, []);
  const [tab, setTab] = useState<'all' | 'active' | 'quarterly' | 'annual' | 'completed'>('active');
  const [catFilter, setCatFilter] = useState<'all' | GoalCategory>('all');

  const [habits, setHabits] = useState<HabitDTO[]>([]);
  const [accounts, setAccounts] = useState<FinanceAccountDTO[]>([]);
  const [tasks, setTasks] = useState<TaskDTO[]>([]);

  // Create modal
  const [modalOpen, setModalOpen] = useState(false);
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [category, setCategory] = useState<GoalCategory>('projects');
  const [horizon, setHorizon] = useState<GoalHorizon>('quarterly');
  const [targetDate, setTargetDate] = useState('');
  const [pinned, setPinned] = useState(true);
  const [krDrafts, setKrDrafts] = useState<KrDraft[]>([
    { title: '', metricType: 'manual_number', targetValue: '10', unit: '', linkedHabitId: '', linkedAccountId: '' },
  ]);

  // Detail drawer
  const [selectedGoalId, setSelectedGoalId] = useState<string | null>(null);
  const [newTaskTitle, setNewTaskTitle] = useState('');

  const loadAll = useCallback(async () => {
    try {
      const [gRes, hRes, aRes, tRes] = await Promise.all([
        fetch('/api/goals'),
        fetch('/api/habits'),
        fetch('/api/finance/accounts'),
        fetch('/api/tasks'),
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
      if (tRes.ok) {
        const td = (await tRes.json()) as { tasks?: TaskDTO[] };
        setTasks(td.tasks ?? []);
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

  const createGoal = async (e: Event) => {
    e.preventDefault();
    if (!title.trim()) return;
    const validKrs = krDrafts
      .filter((k) => k.title.trim())
      .map((k) => ({
        title: k.title.trim(),
        metricType: k.metricType,
        currentValue: 0,
        targetValue: Math.max(1, parseFloat(k.targetValue) || 100),
        unit: k.unit.trim() || null,
        linkedHabitId: k.metricType === 'habit_streak' ? k.linkedHabitId || null : null,
        linkedAccountId: k.metricType === 'finance_account' ? k.linkedAccountId || null : null,
      }));

    const res = await fetch('/api/goals', {
      method: 'POST',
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
      setTitle('');
      setDescription('');
      setTargetDate('');
      setKrDrafts([
        { title: '', metricType: 'manual_number', targetValue: '10', unit: '', linkedHabitId: '', linkedAccountId: '' },
      ]);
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

  return (
    <div class="space-y-5">
      {/* Header */}
      <div class="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 class="text-2xl font-semibold tracking-tight text-white">Metas</h1>
          <p class="text-xs text-[#8E8E93]">Objetivos, Key Results e hitos conectados a tu día</p>
        </div>
        <button
          type="button"
          onClick={() => setModalOpen(true)}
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
        <div key="goals-empty" class="rounded-2xl border border-dashed border-[#1F1F24] bg-[#0D0D0F] p-10 text-center">
          <p class="text-sm font-medium text-white">No hay metas en esta vista</p>
          <p class="mt-1 text-xs text-[#8E8E93]">
            Creá tu primera meta con Key Results medibles o vinculados a tus tareas y hábitos.
          </p>
          <button
            type="button"
            onClick={() => setModalOpen(true)}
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
                  <div class="space-y-2.5 pt-1 border-t border-[#1F1F24]">
                    {g.keyResults.map((kr) => (
                      <div key={kr.id} class="space-y-1">
                        <div class="flex items-center justify-between gap-2 text-xs">
                          <span class="truncate text-[#F4F4F5]">{kr.title}</span>
                          <div class="flex items-center gap-1.5 shrink-0">
                            <span class="rounded-full border border-[#1F1F24] px-1.5 py-0.5 text-[9px] text-[#8E8E93]">
                              {METRIC_LABELS[kr.metricType]}
                            </span>
                            <span class="tabular-nums text-[#8E8E93]">
                              {kr.computedCurrent} / {kr.computedTarget}
                              {kr.unit ? ` ${kr.unit}` : ''}
                            </span>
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
                    ))}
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

      {/* Create Goal Modal */}
      {modalOpen && (
        <div
          class="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4 backdrop-blur-sm"
          onClick={(e) => {
            if (e.target === e.currentTarget) setModalOpen(false);
          }}
        >
          <form
            onSubmit={createGoal}
            class="w-full max-w-lg max-h-[90vh] overflow-y-auto rounded-2xl border border-[#1F1F24] bg-[#0D0D0F] p-5 space-y-4"
          >
            <h2 class="text-base font-semibold text-white">Nueva Meta</h2>
            <input
              type="text"
              required
              placeholder="Título de la meta (ej. Ahorrar USD 5.000)"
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

            <div class="space-y-2">
              <div class="flex items-center justify-between">
                <p class="text-xs font-medium text-white">Key Results (Hitos)</p>
                <button
                  type="button"
                  onClick={() =>
                    setKrDrafts((prev) => [
                      ...prev,
                      { title: '', metricType: 'manual_number', targetValue: '10', unit: '', linkedHabitId: '', linkedAccountId: '' },
                    ])
                  }
                  class="text-xs text-[#0A84FF]"
                >
                  + Agregar hito
                </button>
              </div>
              {krDrafts.map((kr, idx) => (
                <div key={idx} class="rounded-xl border border-[#1F1F24] bg-black p-2.5 space-y-2">
                  <input
                    type="text"
                    placeholder="Nombre del hito"
                    value={kr.title}
                    onInput={(e) =>
                      setKrDrafts((prev) =>
                        prev.map((item, i) =>
                          i === idx ? { ...item, title: (e.target as HTMLInputElement).value } : item
                        )
                      )
                    }
                    class="w-full rounded-lg border border-[#1F1F24] bg-[#0D0D0F] px-2.5 py-1.5 text-xs text-white"
                  />
                  <div class="grid grid-cols-3 gap-2">
                    <select
                      value={kr.metricType}
                      onChange={(e) =>
                        setKrDrafts((prev) =>
                          prev.map((item, i) =>
                            i === idx
                              ? { ...item, metricType: (e.target as HTMLSelectElement).value as GoalMetricType }
                              : item
                          )
                        )
                      }
                      class="rounded-lg border border-[#1F1F24] bg-[#0D0D0F] px-2 py-1.5 text-[11px] text-white"
                    >
                      <option value="manual_number">Manual</option>
                      <option value="tasks_linked">Tareas vinculadas</option>
                      <option value="habit_streak">Días de hábito</option>
                      <option value="finance_account">Saldo de cuenta</option>
                    </select>
                    <input
                      type="number"
                      placeholder="Objetivo"
                      value={kr.targetValue}
                      onInput={(e) =>
                        setKrDrafts((prev) =>
                          prev.map((item, i) =>
                            i === idx ? { ...item, targetValue: (e.target as HTMLInputElement).value } : item
                          )
                        )
                      }
                      class="rounded-lg border border-[#1F1F24] bg-[#0D0D0F] px-2 py-1.5 text-[11px] text-white"
                    />
                    <input
                      type="text"
                      placeholder="Unidad (ej. USD)"
                      value={kr.unit}
                      onInput={(e) =>
                        setKrDrafts((prev) =>
                          prev.map((item, i) =>
                            i === idx ? { ...item, unit: (e.target as HTMLInputElement).value } : item
                          )
                        )
                      }
                      class="rounded-lg border border-[#1F1F24] bg-[#0D0D0F] px-2 py-1.5 text-[11px] text-white"
                    />
                  </div>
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
                      class="w-full rounded-lg border border-[#1F1F24] bg-[#0D0D0F] px-2 py-1.5 text-[11px] text-white"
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
                      onChange={(e) =>
                        setKrDrafts((prev) =>
                          prev.map((item, i) =>
                            i === idx
                              ? { ...item, linkedAccountId: (e.target as HTMLSelectElement).value }
                              : item
                          )
                        )
                      }
                      class="w-full rounded-lg border border-[#1F1F24] bg-[#0D0D0F] px-2 py-1.5 text-[11px] text-white"
                    >
                      <option value="">Elegir cuenta...</option>
                      {accounts.map((a) => (
                        <option key={a.id} value={a.id}>
                          {a.name} ({a.currency})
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
                Crear Meta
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
              <button
                type="button"
                onClick={() => setSelectedGoalId(null)}
                class="rounded-full border border-[#1F1F24] px-2.5 py-1 text-xs text-[#8E8E93]"
              >
                Cerrar
              </button>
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
