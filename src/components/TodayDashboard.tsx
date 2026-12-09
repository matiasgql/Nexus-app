import { useCallback, useEffect, useState } from 'preact/hooks';
import { formatMinutesAsHours } from '../lib/dates';
import { isAndroidNative, runNativeHealthSyncNow } from '../lib/native-health';
import type {
  HabitDTO,
  HealthSummaryDTO,
  MoodLogDTO,
  TaskDTO,
  TimeBlockDTO,
} from '../lib/types';
import { IconSync } from './Icons';

interface DashboardPayload {
  today: string;
  user: { id: string; name: string; email: string; role: string };
  healthToday: HealthSummaryDTO | null;
  latestHealth: HealthSummaryDTO | null;
  latestMood: MoodLogDTO | null;
  focusTasks: TaskDTO[];
  habitsToday: HabitDTO[];
  todayBlocks: TimeBlockDTO[];
}

function relativeMinutesAgo(iso: string | null | undefined): string {
  if (!iso) return 'Sin sincronizar';
  const diffMin = Math.max(0, Math.round((Date.now() - new Date(iso).getTime()) / 60_000));
  if (diffMin < 1) return 'Sincronizado ahora';
  if (diffMin < 60) return `Última sync hace ${diffMin} min`;
  const h = Math.floor(diffMin / 60);
  if (h < 24) return `Última sync hace ${h}h`;
  return `Última sync hace ${Math.floor(h / 24)}d`;
}

function greetingForHour(): string {
  const h = new Date().getHours();
  if (h < 12) return 'Buenos días';
  if (h < 19) return 'Buenas tardes';
  return 'Buenas noches';
}

export function TodayDashboard() {
  const [data, setData] = useState<DashboardPayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [nativeAndroid, setNativeAndroid] = useState(false);
  const [syncing, setSyncing] = useState(false);
  const [energy, setEnergy] = useState<number>(3);
  const [mood, setMood] = useState<number>(3);
  const [moodSaved, setMoodSaved] = useState(false);

  const load = useCallback(async () => {
    const tzOffset = new Date().getTimezoneOffset();
    try {
      const res = await fetch(`/api/dashboard?tzOffset=${tzOffset}`);
      if (!res.ok) return;
      const json = (await res.json()) as DashboardPayload;
      setData(json);
      if (json.latestMood && json.latestMood.timestamp.slice(0, 10) === json.today) {
        setEnergy(json.latestMood.energyLevel);
        setMood(json.latestMood.moodLevel);
      }
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    setNativeAndroid(isAndroidNative());
    load();
    const handler = () => load();
    window.addEventListener('nexus:data-changed', handler);
    return () => window.removeEventListener('nexus:data-changed', handler);
  }, [load]);

  const handleSyncNow = async () => {
    if (syncing) return;
    setSyncing(true);
    try {
      await runNativeHealthSyncNow(7);
      await load();
    } finally {
      setSyncing(false);
    }
  };

  const submitMood = async (nextEnergy: number, nextMood: number) => {
    setEnergy(nextEnergy);
    setMood(nextMood);
    setMoodSaved(true);
    setTimeout(() => setMoodSaved(false), 1800);
    await fetch('/api/mood', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ energyLevel: nextEnergy, moodLevel: nextMood }),
    });
  };

  const toggleHabitToday = async (habit: HabitDTO) => {
    if (!data) return;
    const currentlyDone = Boolean(habit.todayLog?.completed);
    const nextCompleted = !currentlyDone;
    const nextValue = nextCompleted ? habit.targetValue : 0;

    // Optimistic UI
    setData({
      ...data,
      habitsToday: data.habitsToday.map((h) =>
        h.id === habit.id
          ? {
              ...h,
              currentStreak: nextCompleted ? h.currentStreak + 1 : Math.max(0, h.currentStreak - 1),
              todayLog: {
                id: h.todayLog?.id ?? 'temp',
                habitId: h.id,
                userId: h.userId,
                date: data.today,
                value: nextValue,
                completed: nextCompleted,
                updatedAt: new Date().toISOString(),
              },
            }
          : h
      ),
    });

    await fetch('/api/habit-logs', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        habitId: habit.id,
        date: data.today,
        value: nextValue,
        completed: nextCompleted,
      }),
    });
  };

  const toggleTaskDone = async (task: TaskDTO) => {
    if (!data) return;
    const nextStatus = task.status === 'completado' ? 'incompleto' : 'completado';
    setData({
      ...data,
      focusTasks: data.focusTasks.map((t) =>
        t.id === task.id ? { ...t, status: nextStatus } : t
      ),
    });
    await fetch(`/api/tasks/${task.id}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ status: nextStatus }),
    });
  };

  const stepTaskGoal = async (task: TaskDTO, delta: number) => {
    if (!data || !task.goalTarget) return;
    const nextVal = Math.max(0, (task.goalCurrent ?? 0) + delta);
    const nextStatus = nextVal >= task.goalTarget ? 'completado' : 'incompleto';
    setData({
      ...data,
      focusTasks: data.focusTasks.map((t) =>
        t.id === task.id ? { ...t, goalCurrent: nextVal, status: nextStatus } : t
      ),
    });
    await fetch(`/api/tasks/${task.id}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ goalCurrent: nextVal }),
    });
  };

  if (loading || !data) {
    return (
      <div class="space-y-4 animate-pulse">
        <div class="h-10 w-64 rounded-xl bg-[#0D0D0F]" />
        <div class="grid grid-cols-2 md:grid-cols-4 gap-3">
          {[1, 2, 3, 4].map((i) => (
            <div key={i} class="h-28 rounded-2xl border border-[#1F1F24] bg-[#0D0D0F]" />
          ))}
        </div>
      </div>
    );
  }

  const health = data.healthToday ?? data.latestHealth;
  const steps = health?.steps ?? 0;
  const stepsPct = Math.min(100, Math.round((steps / 10000) * 100));
  const formattedDate = new Date().toLocaleDateString('es-AR', {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
  });

  const nowIso = new Date().toISOString();
  const nextOrCurrentBlock =
    data.todayBlocks.find((b) => b.endTime >= nowIso && !b.completed) ??
    data.todayBlocks[0] ??
    null;

  return (
    <div class="space-y-6">
      {/* Header */}
      <div class="flex flex-wrap items-center justify-between gap-3">
        <div>
          <p class="text-xs uppercase tracking-widest text-[#8E8E93] capitalize">
            {formattedDate}
          </p>
          <h1 class="mt-0.5 text-2xl font-semibold tracking-tight text-white">
            {greetingForHour()}, {data.user.name.split(' ')[0]}
          </h1>
        </div>
        <div class="flex items-center gap-2.5">
          <span class="rounded-full border border-[#1F1F24] bg-[#0D0D0F] px-3 py-1 text-xs text-[#8E8E93]">
            {relativeMinutesAgo(data.latestHealth?.syncedAt)}
          </span>
          {nativeAndroid && (
            <button
              type="button"
              onClick={handleSyncNow}
              disabled={syncing}
              class="inline-flex items-center gap-1.5 rounded-full bg-[#0A84FF] px-3.5 py-1.5 text-xs font-medium text-white hover:bg-[#0070E0] disabled:opacity-50"
            >
              <IconSync className={`h-3.5 w-3.5 ${syncing ? 'animate-spin' : ''}`} />
              <span>{syncing ? 'Sincronizando...' : 'Sincronizar ahora'}</span>
            </button>
          )}
        </div>
      </div>

      {/* Biometrics Cards */}
      <div class="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <div class="rounded-2xl border border-[#1F1F24] bg-[#0D0D0F] p-4">
          <p class="text-xs text-[#8E8E93]">Sueño anoche</p>
          <p class="mt-1.5 text-2xl font-semibold tracking-tight text-white">
            {health?.sleepTotalMinutes
              ? formatMinutesAsHours(health.sleepTotalMinutes)
              : '—'}
          </p>
          <p class="mt-2 text-[11px] text-[#8E8E93]">
            {health?.sleepDeepMinutes != null
              ? `Prof ${health.sleepDeepMinutes}m · REM ${health.sleepRemMinutes ?? 0}m`
              : 'Esperando Health Connect'}
          </p>
        </div>

        <div class="rounded-2xl border border-[#1F1F24] bg-[#0D0D0F] p-4">
          <div class="flex items-center justify-between text-xs text-[#8E8E93]">
            <span>Pasos</span>
            <span>{stepsPct}%</span>
          </div>
          <p class="mt-1.5 text-2xl font-semibold tracking-tight text-white">
            {steps.toLocaleString('es-AR')}
          </p>
          <div class="mt-2.5 h-1.5 w-full overflow-hidden rounded-full bg-[#1F1F24]">
            <div
              class="h-full rounded-full bg-[#0A84FF] transition-all"
              style={{ width: `${stepsPct}%` }}
            />
          </div>
        </div>

        <div class="rounded-2xl border border-[#1F1F24] bg-[#0D0D0F] p-4">
          <p class="text-xs text-[#8E8E93]">Ritmo Cardíaco</p>
          <p class="mt-1.5 text-2xl font-semibold tracking-tight text-white">
            {health?.hrAvg ? `${Math.round(health.hrAvg)} bpm` : '—'}
          </p>
          <p class="mt-2 text-[11px] text-[#8E8E93]">
            {health?.hrResting ? `Reposo ${health.hrResting} bpm` : 'Sin lectura hoy'}
          </p>
        </div>

        <div class="rounded-2xl border border-[#1F1F24] bg-[#0D0D0F] p-4">
          <p class="text-xs text-[#8E8E93]">Calorías activas</p>
          <p class="mt-1.5 text-2xl font-semibold tracking-tight text-white">
            {health?.activeCalories ? `${Math.round(health.activeCalories)} kcal` : '—'}
          </p>
          <p class="mt-2 text-[11px] text-[#8E8E93]">
            {health?.distanceMeters
              ? `${(health.distanceMeters / 1000).toFixed(1)} km recorridos`
              : 'Mi Fitness / Watch'}
          </p>
        </div>
      </div>

      {/* Mood/Energy Check-in + Current Time Block */}
      <div class="grid grid-cols-1 lg:grid-cols-3 gap-4">
        <div class="lg:col-span-2 rounded-2xl border border-[#1F1F24] bg-[#0D0D0F] p-4">
          <div class="flex items-center justify-between">
            <h2 class="text-sm font-medium text-white">Check-in rápido</h2>
            {moodSaved && <span class="text-xs text-emerald-400">Guardado</span>}
          </div>
          <div class="mt-3 grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <p class="mb-2 text-xs text-[#8E8E93]">Energía (1–5)</p>
              <div class="flex gap-1.5">
                {[1, 2, 3, 4, 5].map((n) => (
                  <button
                    key={n}
                    type="button"
                    onClick={() => submitMood(n, mood)}
                    class={`flex-1 rounded-xl border py-1.5 text-xs font-medium transition ${
                      energy === n
                        ? 'border-[#0A84FF] bg-[#0A84FF]/20 text-[#0A84FF]'
                        : 'border-[#1F1F24] bg-black text-[#8E8E93] hover:text-white'
                    }`}
                  >
                    {n}
                  </button>
                ))}
              </div>
            </div>
            <div>
              <p class="mb-2 text-xs text-[#8E8E93]">Ánimo (1–5)</p>
              <div class="flex gap-1.5">
                {[1, 2, 3, 4, 5].map((n) => (
                  <button
                    key={n}
                    type="button"
                    onClick={() => submitMood(energy, n)}
                    class={`flex-1 rounded-xl border py-1.5 text-xs font-medium transition ${
                      mood === n
                        ? 'border-[#0A84FF] bg-[#0A84FF]/20 text-[#0A84FF]'
                        : 'border-[#1F1F24] bg-black text-[#8E8E93] hover:text-white'
                    }`}
                  >
                    {n}
                  </button>
                ))}
              </div>
            </div>
          </div>
        </div>

        <div class="rounded-2xl border border-[#1F1F24] bg-[#0D0D0F] p-4 flex flex-col justify-between">
          <div class="flex items-center justify-between">
            <h2 class="text-sm font-medium text-white">Bloque actual / próximo</h2>
            <a href="/calendar" class="text-xs text-[#0A84FF] hover:underline">
              Agenda
            </a>
          </div>
          {nextOrCurrentBlock ? (
            <div class="mt-3 rounded-xl border border-[#1F1F24] bg-black p-3">
              <div class="flex items-center gap-2">
                <span
                  class="h-2.5 w-2.5 rounded-full shrink-0"
                  style={{ backgroundColor: nextOrCurrentBlock.color }}
                />
                <p class="truncate text-sm font-medium text-white">
                  {nextOrCurrentBlock.title}
                </p>
              </div>
              <p class="mt-1 text-xs text-[#8E8E93]">
                {nextOrCurrentBlock.startTime.slice(11, 16)} –{' '}
                {nextOrCurrentBlock.endTime.slice(11, 16)}
              </p>
            </div>
          ) : (
            <p class="mt-3 text-xs text-[#8E8E93]">
              Sin bloques programados hoy.{' '}
              <a href="/calendar" class="text-[#0A84FF] hover:underline">
                Planificar día
              </a>
            </p>
          )}
        </div>
      </div>

      {/* Today's Habits Strip */}
      <div class="rounded-2xl border border-[#1F1F24] bg-[#0D0D0F] p-4">
        <div class="mb-3 flex items-center justify-between">
          <h2 class="text-sm font-medium text-white">Hábitos de hoy</h2>
          <a href="/habits" class="text-xs text-[#0A84FF] hover:underline">
            Ver todos
          </a>
        </div>
        {data.habitsToday.length === 0 ? (
          <p class="text-xs text-[#8E8E93]">
            Todavía no creaste hábitos.{' '}
            <a href="/habits" class="text-[#0A84FF] hover:underline">
              Crear el primero
            </a>
          </p>
        ) : (
          <div class="flex flex-wrap gap-2">
            {data.habitsToday.map((h) => {
              const done = Boolean(h.todayLog?.completed);
              return (
                <button
                  key={h.id}
                  type="button"
                  onClick={() => toggleHabitToday(h)}
                  class={`flex items-center gap-2 rounded-xl border px-3 py-2 text-xs transition ${
                    done
                      ? 'border-[#0A84FF]/50 bg-[#0A84FF]/15 text-white'
                      : 'border-[#1F1F24] bg-black text-[#8E8E93] hover:text-white'
                  }`}
                >
                  <span
                    class={`flex h-4 w-4 items-center justify-center rounded border text-[10px] ${
                      done
                        ? 'border-[#0A84FF] bg-[#0A84FF] text-white'
                        : 'border-[#3A3A44]'
                    }`}
                  >
                    {done ? '✓' : ''}
                  </span>
                  <span class="font-medium">{h.name}</span>
                  {h.currentStreak > 0 && (
                    <span class="text-[10px] text-[#8E8E93]">🔥 {h.currentStreak}</span>
                  )}
                </button>
              );
            })}
          </div>
        )}
      </div>

      {/* Focus Tasks */}
      <div class="rounded-2xl border border-[#1F1F24] bg-[#0D0D0F] p-4">
        <div class="mb-3 flex items-center justify-between">
          <h2 class="text-sm font-medium text-white">Foco del día</h2>
          <a href="/tasks" class="text-xs text-[#0A84FF] hover:underline">
            Ir a Tareas
          </a>
        </div>
        {data.focusTasks.length === 0 ? (
          <p class="text-xs text-[#8E8E93]">
            No hay tareas urgentes o con vencimiento hoy.
          </p>
        ) : (
          <div class="divide-y divide-[#1F1F24]">
            {data.focusTasks.map((t) => {
              const done = t.status === 'completado';
              const hasGoal = Boolean(t.goalTarget && t.goalTarget > 0);
              const pct = hasGoal
                ? Math.min(100, Math.round(((t.goalCurrent ?? 0) / t.goalTarget!) * 100))
                : 0;
              return (
                <div key={t.id} class="flex flex-wrap items-center justify-between gap-3 py-3">
                  <div class="flex items-center gap-3 min-w-0 flex-1">
                    <button
                      type="button"
                      onClick={() => toggleTaskDone(t)}
                      class={`flex h-5 w-5 shrink-0 items-center justify-center rounded-md border text-xs transition ${
                        done
                          ? 'border-[#0A84FF] bg-[#0A84FF] text-white'
                          : 'border-[#2E2E36] bg-black hover:border-[#0A84FF]'
                      }`}
                    >
                      {done ? '✓' : ''}
                    </button>
                    <div class="min-w-0">
                      <p
                        class={`truncate text-sm ${
                          done ? 'line-through text-[#8E8E93]' : 'text-[#F4F4F5]'
                        }`}
                      >
                        {t.title}
                      </p>
                      {t.dueDate && (
                        <p class="text-[11px] text-[#8E8E93]">Vence: {t.dueDate}</p>
                      )}
                    </div>
                  </div>

                  <div class="flex items-center gap-2.5">
                    {hasGoal && (
                      <div class="flex items-center gap-1.5">
                        <div class="w-20 h-1.5 rounded-full bg-[#1F1F24] overflow-hidden">
                          <div
                            class="h-full bg-[#0A84FF] transition-all"
                            style={{ width: `${pct}%` }}
                          />
                        </div>
                        <button
                          type="button"
                          onClick={() => stepTaskGoal(t, -1)}
                          class="rounded border border-[#1F1F24] bg-black px-1.5 py-0.5 text-xs text-[#8E8E93] hover:text-white"
                        >
                          -
                        </button>
                        <span class="text-xs tabular-nums text-[#F4F4F5]">
                          {t.goalCurrent ?? 0}/{t.goalTarget}
                        </span>
                        <button
                          type="button"
                          onClick={() => stepTaskGoal(t, 1)}
                          class="rounded border border-[#1F1F24] bg-black px-1.5 py-0.5 text-xs text-[#8E8E93] hover:text-white"
                        >
                          +
                        </button>
                      </div>
                    )}
                    <span
                      class={`rounded-full border px-2 py-0.5 text-[11px] capitalize ${
                        t.priority === 'alta'
                          ? 'border-red-500/20 bg-red-500/15 text-red-400'
                          : t.priority === 'media'
                          ? 'border-amber-500/20 bg-amber-500/15 text-amber-400'
                          : 'border-emerald-500/20 bg-emerald-500/15 text-emerald-400'
                      }`}
                    >
                      {t.priority}
                    </span>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}
