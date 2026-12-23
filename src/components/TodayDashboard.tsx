import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'preact/hooks';
import { formatMinutesAsHours } from '../lib/dates';
import { isAndroidNative, runNativeHealthSyncNow } from '../lib/native-health';
import { getCached, setCached } from '../lib/swr-cache';
import type {
  FinanceRecurringDTO,
  GoalDTO,
  HabitDTO,
  HealthSummaryDTO,
  MoodLogDTO,
  NoteDTO,
  ProjectDTO,
  TaskDTO,
  TimeBlockDTO,
} from '../lib/types';
import { IconPlus, IconSync } from './Icons';

interface DashboardPayload {
  today: string;
  pinnedGoals?: GoalDTO[];
  foodToday?: {
    plates: { id: string; title: string; photoUrl: string | null; mealType: string; context: string }[];
    planned: { id: string; customTitle: string; mealSlot: string; done: boolean }[];
  };
  user: { id: string; name: string; email: string; role: string };
  dailyScore: number;
  globalStreak: number;
  healthToday: HealthSummaryDTO | null;
  latestHealth: HealthSummaryDTO | null;
  latestMood: MoodLogDTO | null;
  focusTasks: TaskDTO[];
  projects: ProjectDTO[];
  habitsToday: HabitDTO[];
  todayBlocks: TimeBlockDTO[];
  financeMonth?: {
    month: string;
    income: number;
    expense: number;
    net: number;
    currency: string;
  };
  upcomingRecurring?: FinanceRecurringDTO[];
  scratchpadNote?: NoteDTO | null;
}

const TIMELINE_HOURS = Array.from({ length: 17 }, (_, i) => i + 7); // 07:00 .. 23:00

function relativeMinutesAgo(iso: string | null | undefined): string {
  if (!iso) return 'Sin sincronizar';
  const diffMin = Math.max(0, Math.round((Date.now() - new Date(iso).getTime()) / 60_000));
  if (diffMin < 1) return 'Sincronizado ahora';
  if (diffMin < 60) return `Hace ${diffMin}m`;
  const h = Math.floor(diffMin / 60);
  if (h < 24) return `Hace ${h}h`;
  return `Hace ${Math.floor(h / 24)}d`;
}

function greetingForHour(): string {
  const h = new Date().getHours();
  if (h < 12) return 'Buenos días';
  if (h < 19) return 'Buenas tardes';
  return 'Buenas noches';
}

function HealthRing({
  pct,
  color,
  label,
  value,
  sub,
}: {
  pct: number;
  color: string;
  label: string;
  value: string;
  sub: string;
}) {
  const clamped = Math.max(0, Math.min(100, pct));
  const r = 24;
  const c = 2 * Math.PI * r;
  const offset = c - (clamped / 100) * c;

  return (
    <div class="flex flex-col items-center rounded-xl border border-[#1F1F24] bg-black p-3 text-center transition-all duration-150 hover:border-[#2E2E36]">
      <div class="relative flex h-16 w-16 items-center justify-center">
        <svg viewBox="0 0 60 60" class="h-16 w-16 -rotate-90">
          <circle
            cx="30"
            cy="30"
            r={r}
            fill="none"
            stroke="#1F1F24"
            stroke-width="5"
          />
          <circle
            cx="30"
            cy="30"
            r={r}
            fill="none"
            stroke={color}
            stroke-width="5"
            stroke-linecap="round"
            stroke-dasharray={c}
            stroke-dashoffset={offset}
            class="transition-all duration-300"
          />
        </svg>
        <span class="absolute text-[11px] font-semibold tabular-nums text-white">
          {Math.round(clamped)}%
        </span>
      </div>
      <p class="mt-1.5 text-[11px] font-medium text-[#8E8E93]">{label}</p>
      <p class="text-xs font-semibold tabular-nums text-white">{value}</p>
      <p class="text-[10px] tabular-nums text-[#8E8E93]">{sub}</p>
    </div>
  );
}

export function TodayDashboard() {
  const [data, setData] = useState<DashboardPayload | null>(null);
  const [loading, setLoading] = useState(true);

  useLayoutEffect(() => {
    const cached = getCached<DashboardPayload>('dashboard');
    if (cached) {
      setData(cached);
      setLoading(false);
      if (cached.latestMood && cached.latestMood.timestamp.slice(0, 10) === cached.today) {
        setEnergy(cached.latestMood.energyLevel);
        setMood(cached.latestMood.moodLevel);
      }
      if (cached.scratchpadNote) {
        setScratchNoteId(cached.scratchpadNote.id);
        setScratchText(cached.scratchpadNote.content);
      }
    }
  }, []);
  const [nativeAndroid, setNativeAndroid] = useState(false);
  const [syncing, setSyncing] = useState(false);
  const [energy, setEnergy] = useState<number>(3);
  const [mood, setMood] = useState<number>(3);
  const [moodSaved, setMoodSaved] = useState(false);
  const [nowMinutes, setNowMinutes] = useState(() => {
    const d = new Date();
    return d.getHours() * 60 + d.getMinutes();
  });

  // Quick Timeline Block Modal
  const [blockModalOpen, setBlockModalOpen] = useState(false);
  const [blockTitle, setBlockTitle] = useState('');
  const [blockStart, setBlockStart] = useState('09:00');
  const [blockEnd, setBlockEnd] = useState('10:00');
  const [blockTaskId, setBlockTaskId] = useState<string | null>(null);
  const [blockProjectId, setBlockProjectId] = useState<string>('');

  // Quick Manual Health Modal
  const [manualHealthOpen, setManualHealthOpen] = useState(false);
  const [mSteps, setMSteps] = useState('');
  const [mSleepHours, setMSleepHours] = useState('');
  const [mCal, setMCal] = useState('');

  // Scratchpad state
  const [scratchText, setScratchText] = useState('');
  const [scratchNoteId, setScratchNoteId] = useState<string | null>(null);
  const [scratchStatus, setScratchStatus] = useState('');
  const scratchTimer = useRef<number | null>(null);

  const load = useCallback(async () => {
    const tzOffset = new Date().getTimezoneOffset();
    try {
      const res = await fetch(`/api/dashboard?tzOffset=${tzOffset}`);
      if (!res.ok) return;
      const json = (await res.json()) as DashboardPayload;
      setCached('dashboard', json);
      setData(json);
      if (json.latestMood && json.latestMood.timestamp.slice(0, 10) === json.today) {
        setEnergy(json.latestMood.energyLevel);
        setMood(json.latestMood.moodLevel);
      }
      if (json.scratchpadNote) {
        setScratchNoteId(json.scratchpadNote.id);
        setScratchText(json.scratchpadNote.content);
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
    const clock = window.setInterval(() => {
      const d = new Date();
      setNowMinutes(d.getHours() * 60 + d.getMinutes());
    }, 60_000);
    return () => {
      window.removeEventListener('nexus:data-changed', handler);
      window.clearInterval(clock);
    };
  }, [load]);

  useEffect(() => {
    const prefetch = () => {
      const month = new Date().toISOString().slice(0, 7);
      const targets: Array<[string, string]> = [
        ['tasks', '/api/tasks'],
        [`finance:summary:${month}`, `/api/finance/summary?month=${month}`],
        ['health:summary:30', '/api/health/summary?days=30'],
      ];
      for (const [key, url] of targets) {
        if (!getCached(key)) {
          fetch(url)
            .then((r) => (r.ok ? r.json() : null))
            .then((d) => {
              if (d) setCached(key, d);
            })
            .catch(() => {});
        }
      }
    };
    const ric = (window as unknown as { requestIdleCallback?: (cb: () => void) => number }).requestIdleCallback;
    if (ric) {
      const id = ric(prefetch);
      return () => (window as unknown as { cancelIdleCallback?: (id: number) => void }).cancelIdleCallback?.(id);
    }
    const t = window.setTimeout(prefetch, 800);
    return () => window.clearTimeout(t);
  }, []);

  const projectMap = useMemo(() => {
    const m = new Map<string, ProjectDTO>();
    for (const p of data?.projects ?? []) m.set(p.id, p);
    return m;
  }, [data]);

  // Dynamic client-side Daily Score (40% habits, 40% tasks, 20% health)
  const liveScore = useMemo(() => {
    if (!data) return 0;
    const habits = data.habitsToday;
    const habitPct =
      habits.length > 0
        ? habits.filter((h) => h.todayLog?.completed).length / habits.length
        : 1;

    const tasks = data.focusTasks;
    const taskPct =
      tasks.length > 0
        ? tasks.filter((t) => t.status === 'completado').length / tasks.length
        : 1;

    const h = data.healthToday;
    const healthPct = h
      ? (Math.min(1, (h.steps ?? 0) / 10000) +
          Math.min(1, (h.sleepTotalMinutes ?? 0) / 480)) /
        2
      : 0;

    return Math.round(habitPct * 40 + taskPct * 40 + healthPct * 20);
  }, [data]);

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

    setData({
      ...data,
      habitsToday: data.habitsToday.map((h) =>
        h.id === habit.id
          ? {
              ...h,
              currentStreak: nextCompleted
                ? h.currentStreak + 1
                : Math.max(0, h.currentStreak - 1),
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

  const openBlockModalForHour = (hour: number, task?: TaskDTO) => {
    const startStr = `${String(hour).padStart(2, '0')}:00`;
    const endHour = Math.min(23, hour + 1);
    const endStr = `${String(endHour).padStart(2, '0')}:00`;
    setBlockStart(startStr);
    setBlockEnd(endStr);
    setBlockTitle(task ? task.title : '');
    setBlockTaskId(task ? task.id : null);
    setBlockProjectId(task?.projectId ?? '');
    setBlockModalOpen(true);
  };

  const scheduleTaskNow = (task: TaskDTO) => {
    const nextH = Math.min(22, Math.max(7, new Date().getHours() + 1));
    openBlockModalForHour(nextH, task);
  };

  const submitTimelineBlock = async (e: Event) => {
    e.preventDefault();
    if (!data || !blockTitle.trim()) return;
    const proj = blockProjectId ? projectMap.get(blockProjectId) : null;
    const res = await fetch('/api/time-blocks', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        title: blockTitle.trim(),
        taskId: blockTaskId,
        projectId: blockProjectId || null,
        startTime: `${data.today}T${blockStart}:00`,
        endTime: `${data.today}T${blockEnd}:00`,
        color: proj?.color ?? '#0A84FF',
      }),
    });
    if (res.ok) {
      const { timeBlock } = (await res.json()) as { timeBlock: TimeBlockDTO };
      setData({
        ...data,
        todayBlocks: [...data.todayBlocks, timeBlock].sort((a, b) =>
          a.startTime.localeCompare(b.startTime)
        ),
      });
      setBlockModalOpen(false);
    }
  };

  const toggleTimelineBlock = async (b: TimeBlockDTO) => {
    if (!data) return;
    const next = !b.completed;
    setData({
      ...data,
      todayBlocks: data.todayBlocks.map((x) =>
        x.id === b.id ? { ...x, completed: next } : x
      ),
    });
    await fetch(`/api/time-blocks/${b.id}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ completed: next }),
    });
  };

  const submitQuickHealth = async (e: Event) => {
    e.preventDefault();
    if (!data) return;
    const sleepMins = mSleepHours ? Math.round(parseFloat(mSleepHours) * 60) : undefined;
    const res = await fetch('/api/health/ingest', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        summaries: [
          {
            date: data.today,
            steps: mSteps ? parseInt(mSteps, 10) : undefined,
            sleepTotalMinutes: sleepMins,
            activeCalories: mCal ? parseFloat(mCal) : undefined,
          },
        ],
        workouts: [],
      }),
    });
    if (res.ok) {
      setManualHealthOpen(false);
      setMSteps('');
      setMSleepHours('');
      setMCal('');
      await load();
    }
  };

  const saveScratchpad = async (content: string) => {
    if (!data) return;
    setScratchStatus('Guardando...');
    if (scratchNoteId) {
      const res = await fetch(`/api/notes/${scratchNoteId}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ content }),
      });
      setScratchStatus(res.ok ? 'Guardado' : 'Error');
    } else if (content.trim()) {
      const res = await fetch('/api/notes', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          title: `Scratchpad · ${data.today}`,
          content,
        }),
      });
      if (res.ok) {
        const { note } = (await res.json()) as { note: NoteDTO };
        setScratchNoteId(note.id);
        setScratchStatus('Guardado');
      }
    } else {
      setScratchStatus('');
    }
  };

  const handleScratchInput = (val: string) => {
    setScratchText(val);
    setScratchStatus('Editando...');
    if (scratchTimer.current) window.clearTimeout(scratchTimer.current);
    scratchTimer.current = window.setTimeout(() => {
      saveScratchpad(val);
    }, 700);
  };

  if (loading || !data) {
    return (
      <div key="today-skeleton" class="space-y-4">
        <div class="h-16 rounded-2xl border border-[#1F1F24] bg-[#0D0D0F]" />
        <div class="grid grid-cols-1 lg:grid-cols-12 gap-4">
          <div class="lg:col-span-7 h-96 rounded-2xl border border-[#1F1F24] bg-[#0D0D0F]" />
          <div class="lg:col-span-5 h-96 rounded-2xl border border-[#1F1F24] bg-[#0D0D0F]" />
        </div>
      </div>
    );
  }

  const health = data.healthToday ?? data.latestHealth;
  const todayHasHealth = Boolean(data.healthToday);
  const sleepMins = health?.sleepTotalMinutes ?? 0;
  const steps = health?.steps ?? 0;
  const activeCal = health?.activeCalories ?? 0;

  const sleepPct = (sleepMins / 480) * 100;
  const stepsPct = (steps / 10000) * 100;
  const calPct = (activeCal / 500) * 100;

  const habitsDoneCount = data.habitsToday.filter((h) => h.todayLog?.completed).length;
  const habitsPct =
    data.habitsToday.length > 0
      ? Math.round((habitsDoneCount / data.habitsToday.length) * 100)
      : 0;

  const formattedDate = new Date().toLocaleDateString('es-AR', {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
  });

  const fin = data.financeMonth;
  const finTotalFlow = fin ? Math.max(1, fin.income + fin.expense) : 1;
  const finIncPct = fin ? Math.round((fin.income / finTotalFlow) * 100) : 50;
  const finExpPct = fin ? 100 - finIncPct : 50;

  const currentHour = Math.floor(nowMinutes / 60);
  const currentMinuteInHour = nowMinutes % 60;

  return (
    <div key="today-content" class="space-y-5">
      {/* 1. Header de Momentum & Score Diario */}
      <header class="rounded-2xl border border-[#1F1F24] bg-[#0D0D0F] p-4 sm:p-5 transition-all duration-150">
        <div class="flex flex-wrap items-center justify-between gap-4">
          <div>
            <p class="text-[11px] font-medium uppercase tracking-widest text-[#8E8E93] capitalize">
              {formattedDate}
            </p>
            <h1 class="mt-0.5 text-2xl font-semibold tracking-tight text-white">
              {greetingForHour()}, {data.user.name.split(' ')[0]}
            </h1>
          </div>

          <div class="flex flex-wrap items-center gap-3">
            <div class="flex items-center gap-2 rounded-full border border-[#1F1F24] bg-black px-3 py-1.5 text-xs">
              <span>🔥</span>
              <span class="text-[#8E8E93]">Racha Global</span>
              <span class="font-semibold tabular-nums text-white">
                {data.globalStreak}d
              </span>
            </div>

            <div class="flex items-center gap-3 rounded-xl border border-[#1F1F24] bg-black px-3.5 py-2">
              <div>
                <p class="text-[10px] uppercase tracking-wider text-[#8E8E93]">
                  Score del Día
                </p>
                <p class="text-lg font-semibold tabular-nums text-white leading-tight">
                  {liveScore}%
                </p>
              </div>
              <div class="w-24 h-2 overflow-hidden rounded-full bg-[#1F1F24]">
                <div
                  class="h-full rounded-full bg-[#0A84FF] transition-all duration-300"
                  style={{ width: `${liveScore}%` }}
                />
              </div>
            </div>
          </div>
        </div>
      </header>

      {/* 2. Asymmetric 12-Column Bento Grid */}
      <div class="grid grid-cols-1 lg:grid-cols-12 gap-4 items-start">
        {/* LEFT COLUMN (7 cols): Execution & Agenda */}
        <div class="lg:col-span-7 space-y-4">
          {/* Interactive Today Timeline (07:00 - 23:00) */}
          <section class="rounded-2xl border border-[#1F1F24] bg-[#0D0D0F] p-4 transition-all duration-150">
            <div class="mb-3 flex items-center justify-between">
              <div class="flex items-center gap-2">
                <h2 class="text-sm font-semibold text-white">Timeline de Hoy</h2>
                <span class="rounded-full border border-[#1F1F24] bg-black px-2 py-0.5 text-[10px] tabular-nums text-[#8E8E93]">
                  {data.todayBlocks.length} bloques
                </span>
              </div>
              <div class="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => openBlockModalForHour(Math.max(7, Math.min(22, currentHour)))}
                  class="inline-flex items-center gap-1 rounded-lg border border-[#1F1F24] bg-black px-2.5 py-1 text-[11px] text-[#F4F4F5] hover:border-[#0A84FF] transition"
                >
                  <IconPlus className="h-3 w-3" />
                  <span>Bloque</span>
                </button>
                <a href="/calendar" class="text-xs text-[#0A84FF] hover:underline">
                  Calendario
                </a>
              </div>
            </div>

            <div class="max-h-[340px] overflow-y-auto pr-1 divide-y divide-[#1F1F24]/70">
              {TIMELINE_HOURS.map((hour) => {
                const hourPrefix = `${data.today}T${String(hour).padStart(2, '0')}`;
                const blocksAtHour = data.todayBlocks.filter((b) =>
                  b.startTime.startsWith(hourPrefix)
                );
                const isCurrentHour = hour === currentHour;

                return (
                  <div
                    key={hour}
                    class="relative flex items-stretch gap-3 py-1.5 group"
                  >
                    <div class="w-11 shrink-0 pt-1 text-[11px] tabular-nums text-[#8E8E93]">
                      {String(hour).padStart(2, '0')}:00
                    </div>

                    {isCurrentHour && (
                      <div
                        class="pointer-events-none absolute left-11 right-0 z-10 flex items-center"
                        style={{
                          top: `${Math.min(90, Math.round((currentMinuteInHour / 60) * 100))}%`,
                        }}
                      >
                        <span class="h-2 w-2 rounded-full bg-[#0A84FF]" />
                        <div class="h-[1.5px] flex-1 bg-[#0A84FF]" />
                      </div>
                    )}

                    <div class="flex-1 min-w-0 space-y-1">
                      {blocksAtHour.length > 0 ? (
                        blocksAtHour.map((b) => {
                          const proj = b.projectId ? projectMap.get(b.projectId) : null;
                          const color = proj?.color ?? b.color;
                          const startMin =
                            Number(b.startTime.slice(11, 13)) * 60 +
                            Number(b.startTime.slice(14, 16));
                          const endMin =
                            Number(b.endTime.slice(11, 13)) * 60 +
                            Number(b.endTime.slice(14, 16));
                          const durMin = Math.max(15, endMin - startMin);

                          return (
                            <div
                              key={b.id}
                              class="flex items-center justify-between gap-2 rounded-xl border border-[#1F1F24] bg-black px-3 py-1.5 text-xs transition-all duration-150 hover:border-[#2E2E36]"
                              style={{ borderLeftColor: color, borderLeftWidth: '3px' }}
                            >
                              <div class="flex items-center gap-2 min-w-0">
                                <button
                                  type="button"
                                  onClick={() => toggleTimelineBlock(b)}
                                  class={`flex h-4 w-4 shrink-0 items-center justify-center rounded border text-[10px] transition ${
                                    b.completed
                                      ? 'border-[#0A84FF] bg-[#0A84FF] text-white'
                                      : 'border-[#3A3A44] hover:border-[#0A84FF]'
                                  }`}
                                >
                                  {b.completed ? '✓' : ''}
                                </button>
                                <span
                                  class={`truncate font-medium ${
                                    b.completed
                                      ? 'line-through text-[#8E8E93]'
                                      : 'text-white'
                                  }`}
                                >
                                  {b.title}
                                </span>
                                {proj && (
                                  <span class="hidden sm:inline rounded-full border border-[#1F1F24] px-1.5 py-0.5 text-[10px] text-[#8E8E93]">
                                    {proj.name}
                                  </span>
                                )}
                              </div>
                              <span class="shrink-0 text-[10px] tabular-nums text-[#8E8E93]">
                                {b.startTime.slice(11, 16)}–{b.endTime.slice(11, 16)} ({durMin}m)
                              </span>
                            </div>
                          );
                        })
                      ) : (
                        <button
                          type="button"
                          onClick={() => openBlockModalForHour(hour)}
                          class="w-full rounded-lg border border-transparent py-1 px-2 text-left text-[11px] text-transparent group-hover:border-[#1F1F24] group-hover:bg-black/60 group-hover:text-[#8E8E93] transition-all duration-150"
                        >
                          + Agendar a las {String(hour).padStart(2, '0')}:00
                        </button>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          </section>

          {/* Foco del Día (Tasks) */}
          <section class="rounded-2xl border border-[#1F1F24] bg-[#0D0D0F] p-4 transition-all duration-150">
            <div class="mb-3 flex items-center justify-between">
              <h2 class="text-sm font-semibold text-white">Foco del Día</h2>
              <a href="/tasks" class="text-xs text-[#0A84FF] hover:underline">
                Ver todas
              </a>
            </div>

            {data.focusTasks.length === 0 ? (
              <div class="flex flex-col items-center justify-center rounded-xl border border-dashed border-[#1F1F24] bg-black/50 py-6 text-center">
                <p class="text-xs text-[#8E8E93]">
                  Sin tareas urgentes o con vencimiento hoy.
                </p>
                <a
                  href="/tasks"
                  class="mt-2 inline-flex items-center gap-1 rounded-lg bg-[#0A84FF] px-3 py-1.5 text-xs font-medium text-white"
                >
                  <IconPlus className="h-3.5 w-3.5" />
                  <span>Agregar tarea</span>
                </a>
              </div>
            ) : (
              <div class="divide-y divide-[#1F1F24]">
                {data.focusTasks.map((t) => {
                  const done = t.status === 'completado';
                  const hasGoal = Boolean(t.goalTarget && t.goalTarget > 0);
                  const pct = hasGoal
                    ? Math.min(
                        100,
                        Math.round(((t.goalCurrent ?? 0) / t.goalTarget!) * 100)
                      )
                    : 0;
                  const proj = t.projectId ? projectMap.get(t.projectId) : null;

                  return (
                    <div
                      key={t.id}
                      class="flex flex-wrap items-center justify-between gap-2.5 py-2.5 transition-all duration-150"
                    >
                      <div class="flex items-center gap-2.5 min-w-0 flex-1">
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
                          <div class="flex items-center gap-2">
                            <p
                              class={`truncate text-sm ${
                                done ? 'line-through text-[#8E8E93]' : 'text-[#F4F4F5]'
                              }`}
                            >
                              {t.title}
                            </p>
                            {proj && (
                              <span
                                class="shrink-0 rounded-full border border-[#1F1F24] px-2 py-0.5 text-[10px] text-[#8E8E93]"
                                style={{ borderColor: `${proj.color}50` }}
                              >
                                {proj.name}
                              </span>
                            )}
                          </div>
                          {t.dueDate && (
                            <p class="text-[11px] tabular-nums text-[#8E8E93]">
                              Vence: {t.dueDate}
                            </p>
                          )}
                        </div>
                      </div>

                      <div class="flex items-center gap-2">
                        {hasGoal && (
                          <div class="flex items-center gap-1.5">
                            <div class="hidden sm:block w-16 h-1.5 rounded-full bg-[#1F1F24] overflow-hidden">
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
                          class={`rounded-full border px-2 py-0.5 text-[10px] capitalize ${
                            t.priority === 'alta'
                              ? 'border-red-500/20 bg-red-500/15 text-red-400'
                              : t.priority === 'media'
                              ? 'border-amber-500/20 bg-amber-500/15 text-amber-400'
                              : 'border-emerald-500/20 bg-emerald-500/15 text-emerald-400'
                          }`}
                        >
                          {t.priority}
                        </span>
                        <button
                          type="button"
                          onClick={() => scheduleTaskNow(t)}
                          title="Agendar en el timeline de hoy"
                          class="rounded-lg border border-[#1F1F24] bg-black px-1.5 py-1 text-xs hover:border-[#0A84FF] transition"
                        >
                          🕒
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </section>

          {/* Metas Fijadas */}
          {(data?.pinnedGoals?.length ?? 0) > 0 && (
            <section class="rounded-2xl border border-[#1F1F24] bg-[#0D0D0F] p-4 space-y-3">
              <div class="flex items-center justify-between">
                <h2 class="text-sm font-semibold text-white">Metas Fijadas</h2>
                <a href="/metas" class="text-xs text-[#0A84FF] hover:underline">
                  Ver todas
                </a>
              </div>
              <div class="space-y-2.5">
                {data!.pinnedGoals!.map((g) => (
                  <a
                    key={g.id}
                    href="/metas"
                    class="block rounded-xl border border-[#1F1F24] bg-black p-3 hover:border-[#2E2E36]"
                  >
                    <div class="flex items-center justify-between text-xs mb-1.5">
                      <span class="font-medium text-white truncate">{g.title}</span>
                      <span class="font-semibold tabular-nums text-[#0A84FF]">{g.progress}%</span>
                    </div>
                    <div class="h-1.5 w-full overflow-hidden rounded-full bg-[#1F1F24]">
                      <div
                        class="h-full rounded-full bg-[#0A84FF]"
                        style={{ width: `${g.progress}%` }}
                      />
                    </div>
                  </a>
                ))}
              </div>
            </section>
          )}

          {/* Comidas de hoy */}
          <section class="rounded-2xl border border-[#1F1F24] bg-[#0D0D0F] p-4 space-y-3">
            <div class="flex items-center justify-between">
              <h2 class="text-sm font-semibold text-white">Comidas de hoy</h2>
              <a
                href="/comidas"
                class="rounded-full border border-[#0A84FF]/40 bg-[#0A84FF]/15 px-2.5 py-0.5 text-[11px] font-medium text-[#0A84FF]"
              >
                + Plato
              </a>
            </div>
            {(data.foodToday?.plates.length ?? 0) === 0 &&
            (data.foodToday?.planned.length ?? 0) === 0 ? (
              <p class="text-xs text-[#8E8E93]">
                Sin platos registrados hoy.{' '}
                <a href="/comidas" class="text-[#0A84FF] hover:underline">
                  Abrir diario →
                </a>
              </p>
            ) : (
              <div class="space-y-2.5">
                {(data.foodToday?.plates.length ?? 0) > 0 && (
                  <div class="flex gap-2 overflow-x-auto pb-1">
                    {data.foodToday!.plates.map((p) => (
                      <a
                        key={p.id}
                        href="/comidas"
                        class="flex shrink-0 items-center gap-2 rounded-xl border border-[#1F1F24] bg-black p-1.5 pr-3 hover:border-[#0A84FF]/40"
                      >
                        {p.photoUrl ? (
                          <img
                            src={p.photoUrl}
                            alt={p.title}
                            class="h-9 w-9 rounded-lg object-cover"
                          />
                        ) : (
                          <div class="flex h-9 w-9 items-center justify-center rounded-lg bg-[#121215] text-base">
                            🍽️
                          </div>
                        )}
                        <div class="min-w-0">
                          <p class="max-w-[120px] truncate text-xs font-medium text-white">
                            {p.title}
                          </p>
                          <p class="text-[10px] capitalize text-[#8E8E93]">{p.mealType}</p>
                        </div>
                      </a>
                    ))}
                  </div>
                )}
                {(data.foodToday?.planned.length ?? 0) > 0 && (
                  <div class="flex flex-wrap gap-1.5">
                    {data.foodToday!.planned.map((pl) => (
                      <a
                        key={pl.id}
                        href="/comidas"
                        class="rounded-full border border-[#1F1F24] bg-black px-2.5 py-1 text-[11px] text-[#8E8E93] hover:text-white"
                      >
                        Plan: <span class="text-white">{pl.customTitle}</span>
                      </a>
                    ))}
                  </div>
                )}
              </div>
            )}
          </section>

          {/* Hábitos de Hoy */}
          <section class="rounded-2xl border border-[#1F1F24] bg-[#0D0D0F] p-4 space-y-3 transition-all duration-150">
            <div class="flex items-center justify-between">
              <div class="flex items-center gap-2">
                <h2 class="text-sm font-semibold text-white">Hábitos de Hoy</h2>
                <span class="text-xs tabular-nums text-[#8E8E93]">
                  {habitsDoneCount}/{data.habitsToday.length} ({habitsPct}%)
                </span>
              </div>
              <a href="/habits" class="text-xs text-[#0A84FF] hover:underline">
                Ver mapa anual
              </a>
            </div>

            {data.habitsToday.length > 0 && (
              <div class="h-1.5 w-full overflow-hidden rounded-full bg-[#1F1F24]">
                <div
                  class="h-full rounded-full bg-[#0A84FF] transition-all duration-300"
                  style={{ width: `${habitsPct}%` }}
                />
              </div>
            )}

            {data.habitsToday.length === 0 ? (
              <div class="flex flex-col items-center justify-center rounded-xl border border-dashed border-[#1F1F24] bg-black/50 py-5 text-center">
                <p class="text-xs text-[#8E8E93]">Todavía no creaste hábitos.</p>
                <a
                  href="/habits"
                  class="mt-2 inline-flex items-center gap-1 rounded-lg bg-[#0A84FF] px-3 py-1.5 text-xs font-medium text-white"
                >
                  <IconPlus className="h-3.5 w-3.5" />
                  <span>Crear primer hábito</span>
                </a>
              </div>
            ) : (
              <div class="flex flex-wrap gap-2">
                {data.habitsToday.map((h) => {
                  const done = Boolean(h.todayLog?.completed);
                  return (
                    <button
                      key={h.id}
                      type="button"
                      onClick={() => toggleHabitToday(h)}
                      class={`flex items-center gap-2 rounded-xl border px-3 py-2 text-xs transition-all duration-150 ${
                        done
                          ? 'border-[#0A84FF]/50 bg-[#0A84FF]/15 text-white'
                          : 'border-[#1F1F24] bg-black text-[#8E8E93] hover:border-[#2E2E36] hover:text-white'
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
                        <span class="text-[10px] tabular-nums text-[#8E8E93]">
                          🔥 {h.currentStreak}d
                        </span>
                      )}
                    </button>
                  );
                })}
              </div>
            )}
          </section>
        </div>

        {/* RIGHT COLUMN (5 cols): Biometrics, Finance & Capture */}
        <div class="lg:col-span-5 space-y-4">
          {/* Anillos de Salud SVG */}
          <section class="rounded-2xl border border-[#1F1F24] bg-[#0D0D0F] p-4 space-y-3 transition-all duration-150">
            <div class="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h2 class="text-sm font-semibold text-white">Anillos de Salud</h2>
                <p class="text-[11px] text-[#8E8E93]">
                  {relativeMinutesAgo(data.latestHealth?.syncedAt)}
                  {health?.hrResting ? ` · Reposo ${health.hrResting} bpm` : ''}
                  {health?.hrAvg ? ` · Prom ${Math.round(health.hrAvg)} bpm` : ''}
                </p>
              </div>
              <div class="flex items-center gap-1.5">
                {!todayHasHealth && (
                  <button
                    type="button"
                    onClick={() => setManualHealthOpen(true)}
                    class="rounded-lg border border-[#1F1F24] bg-black px-2.5 py-1 text-[11px] text-[#F4F4F5] hover:border-[#0A84FF]"
                  >
                    + Cargar
                  </button>
                )}
                {nativeAndroid && (
                  <button
                    type="button"
                    onClick={handleSyncNow}
                    disabled={syncing}
                    class="inline-flex items-center gap-1 rounded-lg bg-[#0A84FF] px-2.5 py-1 text-[11px] font-medium text-white"
                  >
                    <IconSync className={`h-3 w-3 ${syncing ? 'animate-spin' : ''}`} />
                    <span>{syncing ? 'Sync...' : 'Sync'}</span>
                  </button>
                )}
              </div>
            </div>

            <div class="grid grid-cols-3 gap-2.5">
              <HealthRing
                pct={sleepPct}
                color="#A855F7"
                label="Sueño"
                value={sleepMins ? formatMinutesAsHours(sleepMins) : '—'}
                sub="Meta 8h"
              />
              <HealthRing
                pct={stepsPct}
                color="var(--accent)"
                label="Pasos"
                value={steps.toLocaleString('es-AR')}
                sub="Meta 10k"
              />
              <HealthRing
                pct={calPct}
                color="#F43F5E"
                label="Calorías"
                value={activeCal ? `${Math.round(activeCal)}` : '—'}
                sub="Meta 500"
              />
            </div>
          </section>

          {/* Pulso Financiero del Mes */}
          {fin && (
            <section class="rounded-2xl border border-[#1F1F24] bg-[#0D0D0F] p-4 space-y-3 transition-all duration-150">
              <div class="flex items-center justify-between">
                <h2 class="text-sm font-semibold text-white">
                  Pulso Financiero ({fin.month})
                </h2>
                <a href="/finanzas" class="text-xs text-[#0A84FF] hover:underline">
                  Abrir Finanzas
                </a>
              </div>

              <div class="rounded-xl border border-[#1F1F24] bg-black p-3 space-y-2">
                <div class="flex items-baseline justify-between">
                  <span class="text-xs text-[#8E8E93]">Balance Neto</span>
                  <span
                    class={`text-lg font-semibold tabular-nums ${
                      fin.net >= 0 ? 'text-white' : 'text-red-400'
                    }`}
                  >
                    {fin.currency} {fin.net.toLocaleString('es-AR')}
                  </span>
                </div>

                <div class="h-2 w-full overflow-hidden rounded-full bg-[#1F1F24] flex">
                  <div
                    class="h-full bg-emerald-500 transition-all duration-300"
                    style={{ width: `${finIncPct}%` }}
                  />
                  <div
                    class="h-full bg-red-500 transition-all duration-300"
                    style={{ width: `${finExpPct}%` }}
                  />
                </div>

                <div class="flex items-center justify-between text-[11px] tabular-nums">
                  <span class="text-emerald-400">
                    +{fin.currency} {fin.income.toLocaleString('es-AR')}
                  </span>
                  <span class="text-red-400">
                    -{fin.currency} {fin.expense.toLocaleString('es-AR')}
                  </span>
                </div>
              </div>

              {data.upcomingRecurring && data.upcomingRecurring.length > 0 && (
                <div class="space-y-1.5 border-t border-[#1F1F24] pt-2.5">
                  <p class="text-[11px] font-medium text-amber-400">
                    Vencimientos próximos (5 días):
                  </p>
                  <div class="space-y-1.5">
                    {data.upcomingRecurring.map((r) => (
                      <div
                        key={r.id}
                        class="flex items-center justify-between gap-2 rounded-xl border border-amber-500/25 bg-amber-500/10 px-3 py-1.5 text-xs"
                      >
                        <div class="min-w-0">
                          <p class="truncate font-medium text-white">
                            <span class={r.type === 'income' ? 'text-emerald-400 mr-1' : 'text-red-400 mr-1'}>
                              {r.type === 'income' ? '+' : '-'}
                            </span>
                            {r.title}
                          </p>
                          <p class="text-[10px] tabular-nums text-[#8E8E93]">
                            {r.currency} {r.amount.toLocaleString('es-AR')} · {r.nextDueDate}
                          </p>
                        </div>
                        <button
                          type="button"
                          onClick={async () => {
                            await fetch(`/api/finance/recurring/${r.id}/pay`, {
                              method: 'POST',
                            });
                            load();
                          }}
                          class="shrink-0 rounded-lg bg-[#0A84FF] px-2.5 py-1 text-[10px] font-medium text-white"
                        >
                          {r.type === 'income' ? 'Cobrar' : 'Pagar'}
                        </button>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </section>
          )}

          {/* Check-in Rápido + Scratchpad */}
          <section class="rounded-2xl border border-[#1F1F24] bg-[#0D0D0F] p-4 space-y-4 transition-all duration-150">
            <div>
              <div class="flex items-center justify-between">
                <h2 class="text-sm font-semibold text-white">Check-in Rápido</h2>
                {moodSaved && <span class="text-[11px] text-emerald-400">Guardado</span>}
              </div>
              <div class="mt-2.5 grid grid-cols-2 gap-3">
                <div>
                  <p class="mb-1.5 text-[11px] text-[#8E8E93]">Energía (1–5)</p>
                  <div class="flex gap-1">
                    {[1, 2, 3, 4, 5].map((n) => (
                      <button
                        key={n}
                        type="button"
                        onClick={() => submitMood(n, mood)}
                        class={`flex-1 rounded-lg border py-1 text-xs font-medium tabular-nums transition ${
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
                  <p class="mb-1.5 text-[11px] text-[#8E8E93]">Ánimo (1–5)</p>
                  <div class="flex gap-1">
                    {[1, 2, 3, 4, 5].map((n) => (
                      <button
                        key={n}
                        type="button"
                        onClick={() => submitMood(energy, n)}
                        class={`flex-1 rounded-lg border py-1 text-xs font-medium tabular-nums transition ${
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

            <div class="border-t border-[#1F1F24] pt-3">
              <div class="mb-1.5 flex items-center justify-between">
                <h2 class="text-sm font-semibold text-white">Scratchpad de Hoy</h2>
                <span class="text-[10px] text-[#8E8E93]">{scratchStatus}</span>
              </div>
              <textarea
                rows={4}
                value={scratchText}
                onInput={(e) =>
                  handleScratchInput((e.target as HTMLTextAreaElement).value)
                }
                placeholder="Bajá ideas rápidas, recordatorios o notas del día (auto-guardado)..."
                class="w-full resize-none rounded-xl border border-[#1F1F24] bg-black p-3 text-xs leading-relaxed text-[#F4F4F5] placeholder-[#8E8E93]/60 focus:border-[#0A84FF] focus:outline-none"
              />
            </div>
          </section>
        </div>
      </div>

      {/* Quick Timeline Block Modal */}
      {blockModalOpen && (
        <div
          class="fixed inset-0 z-50 flex items-center justify-center bg-black/80 px-4"
          onClick={(e) => {
            if (e.target === e.currentTarget) setBlockModalOpen(false);
          }}
        >
          <div class="w-full max-w-sm rounded-2xl border border-[#1F1F24] bg-[#0D0D0F] p-5">
            <h2 class="mb-3 text-base font-semibold text-white">
              Agendar en Timeline
            </h2>
            <form onSubmit={submitTimelineBlock} class="space-y-3 text-xs">
              <input
                type="text"
                autoFocus
                required
                value={blockTitle}
                onInput={(e) => setBlockTitle((e.target as HTMLInputElement).value)}
                placeholder="Título del bloque..."
                class="w-full rounded-xl border border-[#1F1F24] bg-black px-3 py-2 text-white"
              />
              <div class="grid grid-cols-2 gap-2">
                <input
                  type="time"
                  required
                  value={blockStart}
                  onChange={(e) => setBlockStart((e.target as HTMLInputElement).value)}
                  class="rounded-xl border border-[#1F1F24] bg-black px-3 py-2 text-white"
                />
                <input
                  type="time"
                  required
                  value={blockEnd}
                  onChange={(e) => setBlockEnd((e.target as HTMLInputElement).value)}
                  class="rounded-xl border border-[#1F1F24] bg-black px-3 py-2 text-white"
                />
              </div>
              <select
                value={blockProjectId}
                onChange={(e) =>
                  setBlockProjectId((e.target as HTMLSelectElement).value)
                }
                class="w-full rounded-xl border border-[#1F1F24] bg-black px-3 py-2 text-[#F4F4F5]"
              >
                <option value="">Sin proyecto</option>
                {data.projects.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name}
                  </option>
                ))}
              </select>
              <div class="flex justify-end gap-2 pt-1">
                <button
                  type="button"
                  onClick={() => setBlockModalOpen(false)}
                  class="rounded-xl border border-[#1F1F24] px-3 py-1.5 text-[#8E8E93]"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  class="rounded-xl bg-[#0A84FF] px-4 py-1.5 font-medium text-white"
                >
                  Guardar
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Quick Manual Health Modal */}
      {manualHealthOpen && (
        <div
          class="fixed inset-0 z-50 flex items-center justify-center bg-black/80 px-4"
          onClick={(e) => {
            if (e.target === e.currentTarget) setManualHealthOpen(false);
          }}
        >
          <div class="w-full max-w-sm rounded-2xl border border-[#1F1F24] bg-[#0D0D0F] p-5">
            <h2 class="mb-3 text-base font-semibold text-white">
              Carga rápida de hoy
            </h2>
            <form onSubmit={submitQuickHealth} class="space-y-3 text-xs">
              <input
                type="number"
                min="0"
                value={mSteps}
                onInput={(e) => setMSteps((e.target as HTMLInputElement).value)}
                placeholder="Pasos (ej. 8500)"
                class="w-full rounded-xl border border-[#1F1F24] bg-black px-3 py-2 text-white"
              />
              <input
                type="number"
                step="0.1"
                min="0"
                value={mSleepHours}
                onInput={(e) => setMSleepHours((e.target as HTMLInputElement).value)}
                placeholder="Horas de sueño (ej. 7.5)"
                class="w-full rounded-xl border border-[#1F1F24] bg-black px-3 py-2 text-white"
              />
              <input
                type="number"
                min="0"
                value={mCal}
                onInput={(e) => setMCal((e.target as HTMLInputElement).value)}
                placeholder="Calorías activas (ej. 420)"
                class="w-full rounded-xl border border-[#1F1F24] bg-black px-3 py-2 text-white"
              />
              <div class="flex justify-end gap-2 pt-1">
                <button
                  type="button"
                  onClick={() => setManualHealthOpen(false)}
                  class="rounded-xl border border-[#1F1F24] px-3 py-1.5 text-[#8E8E93]"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  class="rounded-xl bg-[#0A84FF] px-4 py-1.5 font-medium text-white"
                >
                  Guardar
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
