import { useCallback, useEffect, useLayoutEffect, useMemo, useState } from 'preact/hooks';
import { addDaysIso, todayIsoDate } from '../lib/dates';
import { getCached, setCached } from '../lib/swr-cache';
import type { HabitDTO } from '../lib/types';
import { IconPlus, IconTrash } from './Icons';

function HabitHeatmap({
  completedMap,
  color,
  today,
}: {
  completedMap: Map<string, number>;
  color: string;
  today: string;
}) {
  // 52 weeks x 7 days grid
  const weeks = 52;
  const cells = useMemo(() => {
    const out: { date: string; col: number; row: number; count: number }[] = [];
    const totalDays = weeks * 7;
    for (let i = 0; i < totalDays; i++) {
      const offset = -(totalDays - 1 - i);
      const date = addDaysIso(today, offset);
      out.push({
        date,
        col: Math.floor(i / 7),
        row: i % 7,
        count: completedMap.get(date) ?? 0,
      });
    }
    return out;
  }, [completedMap, today]);

  return (
    <div class="overflow-x-auto pb-1">
      <svg
        width={weeks * 13}
        height={7 * 13}
        viewBox={`0 0 ${weeks * 13} ${7 * 13}`}
        class="block"
      >
        {cells.map((c) => {
          const opacity = c.count === 0 ? 1 : Math.min(1, 0.35 + c.count * 0.25);
          return (
            <rect
              key={c.date}
              x={c.col * 13}
              y={c.row * 13}
              width={10}
              height={10}
              rx={2}
              fill={c.count > 0 ? color : '#141418'}
              fill-opacity={opacity}
            >
              <title>{`${c.date}: ${c.count}`}</title>
            </rect>
          );
        })}
      </svg>
    </div>
  );
}

export function HabitsView() {
  const [habits, setHabits] = useState<HabitDTO[]>([]);
  const [today, setToday] = useState(() => todayIsoDate(new Date().getTimezoneOffset()));
  const [loading, setLoading] = useState(true);

  useLayoutEffect(() => {
    const cached = getCached<{ habits?: HabitDTO[]; today?: string }>('habits');
    if (cached) {
      setHabits(cached.habits ?? []);
      if (cached.today) setToday(cached.today);
      setLoading(false);
    }
  }, []);

  const [name, setName] = useState('');
  const [color, setColor] = useState('#0A84FF');
  const [frequencyType, setFrequencyType] = useState<'daily' | 'weekly_count' | 'specific_days'>('daily');
  const [weeklyTarget, setWeeklyTarget] = useState('3');

  const load = useCallback(async () => {
    const tzOffset = new Date().getTimezoneOffset();
    try {
      const res = await fetch(`/api/habits?tzOffset=${tzOffset}`);
      if (res.ok) {
        const d = (await res.json()) as { habits?: HabitDTO[]; today?: string };
        setCached('habits', d);
        setHabits(d.habits ?? []);
        if (d.today) setToday(d.today);
      }
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const createHabit = async (e: Event) => {
    e.preventDefault();
    if (!name.trim()) return;
    const frequencyConfig =
      frequencyType === 'weekly_count'
        ? { countPerWeek: parseInt(weeklyTarget || '3', 10) || 3 }
        : {};
    const res = await fetch('/api/habits', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        name: name.trim(),
        color,
        frequencyType,
        frequencyConfig,
      }),
    });
    if (res.ok) {
      const { habit } = (await res.json()) as { habit: HabitDTO };
      setHabits((prev) => [...prev, habit]);
      setName('');
    }
  };

  const toggleDate = async (habit: HabitDTO, date: string) => {
    const logs = habit.logs ?? [];
    const existing = logs.find((l) => l.date === date);
    const nextCompleted = !existing?.completed;
    const nextValue = nextCompleted ? habit.targetValue : 0;

    setHabits((prev) =>
      prev.map((h) => {
        if (h.id !== habit.id) return h;
        const otherLogs = (h.logs ?? []).filter((l) => l.date !== date);
        const updatedLogs = [
          ...otherLogs,
          {
            id: existing?.id ?? 'temp',
            habitId: h.id,
            userId: h.userId,
            date,
            value: nextValue,
            completed: nextCompleted,
            updatedAt: new Date().toISOString(),
          },
        ];
        return {
          ...h,
          logs: updatedLogs,
          currentStreak: nextCompleted
            ? h.currentStreak + 1
            : Math.max(0, h.currentStreak - 1),
        };
      })
    );

    await fetch('/api/habit-logs', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        habitId: habit.id,
        date,
        value: nextValue,
        completed: nextCompleted,
      }),
    });
    load();
  };

  const deleteHabit = async (id: string) => {
    setHabits((prev) => prev.filter((h) => h.id !== id));
    await fetch(`/api/habits/${id}`, { method: 'DELETE' });
  };

  const last7Days = useMemo(() => {
    return Array.from({ length: 7 }, (_, i) => addDaysIso(today, i - 6));
  }, [today]);

  const globalMap = useMemo(() => {
    const map = new Map<string, number>();
    for (const h of habits) {
      for (const l of h.logs ?? []) {
        if (l.completed) {
          map.set(l.date, (map.get(l.date) ?? 0) + 1);
        }
      }
    }
    return map;
  }, [habits]);

  return (
    <div class="space-y-6">
      <div>
        <h1 class="text-2xl font-semibold tracking-tight text-white">Hábitos & Rachas</h1>
        <p class="text-xs text-[#8E8E93]">
          Consistencia diaria y seguimiento anual
        </p>
      </div>

      {/* Create Habit */}
      <form
        onSubmit={createHabit}
        class="flex flex-wrap items-center gap-2 rounded-2xl border border-[#1F1F24] bg-[#0D0D0F] p-3"
      >
        <input
          type="text"
          value={name}
          onInput={(e) => setName((e.target as HTMLInputElement).value)}
          placeholder="Nuevo hábito (ej. Meditar 10m, Leer, Entrenar)..."
          class="flex-1 min-w-[200px] rounded-xl border border-[#1F1F24] bg-black px-3.5 py-2 text-sm text-white placeholder-[#8E8E93] focus:border-[#0A84FF] focus:outline-none"
        />
        <select
          value={frequencyType}
          onChange={(e) =>
            setFrequencyType(
              (e.target as HTMLSelectElement).value as 'daily' | 'weekly_count' | 'specific_days'
            )
          }
          class="rounded-xl border border-[#1F1F24] bg-black px-2.5 py-2 text-xs text-white"
        >
          <option value="daily">Diario</option>
          <option value="weekly_count">X veces / semana</option>
        </select>
        {frequencyType === 'weekly_count' && (
          <input
            type="number"
            min={1}
            max={7}
            value={weeklyTarget}
            onInput={(e) => setWeeklyTarget((e.target as HTMLInputElement).value)}
            class="w-16 rounded-xl border border-[#1F1F24] bg-black px-2.5 py-2 text-xs text-white"
          />
        )}
        <input
          type="color"
          value={color}
          onInput={(e) => setColor((e.target as HTMLInputElement).value)}
          class="h-8 w-10 cursor-pointer rounded border border-[#1F1F24] bg-black p-0.5"
        />
        <button
          type="submit"
          class="inline-flex items-center gap-1.5 rounded-xl bg-[#0A84FF] px-4 py-2 text-xs font-medium text-white hover:bg-[#0070E0]"
        >
          <IconPlus className="h-4 w-4" />
          <span>Crear Hábito</span>
        </button>
      </form>

      {/* Global Consistency Heatmap */}
      <div class="rounded-2xl border border-[#1F1F24] bg-[#0D0D0F] p-4">
        <div class="mb-3 flex items-center justify-between">
          <h2 class="text-sm font-medium text-white">Consistencia Global (365 días)</h2>
          <span class="text-xs text-[#8E8E93]">{habits.length} hábitos activos</span>
        </div>
        <HabitHeatmap completedMap={globalMap} color="var(--accent)" today={today} />
      </div>

      {/* Individual Habits */}
      {loading ? (
        <div key="habits-loading" class="h-40 rounded-2xl border border-[#1F1F24] bg-[#0D0D0F]" />
      ) : habits.length === 0 ? (
        <div key="habits-empty" class="rounded-2xl border border-[#1F1F24] bg-[#0D0D0F] p-8 text-center text-sm text-[#8E8E93]">
          Agregá tu primer hábito arriba para empezar a registrar rachas.
        </div>
      ) : (
        <div key="habits-list" class="space-y-4">
          {habits.map((h) => {
            const completedSet = new Set(
              (h.logs ?? []).filter((l) => l.completed).map((l) => l.date)
            );
            const hMap = new Map<string, number>();
            completedSet.forEach((d) => hMap.set(d, 1));

            return (
              <div
                key={h.id}
                class="rounded-2xl border border-[#1F1F24] bg-[#0D0D0F] p-4 space-y-4"
              >
                <div class="flex flex-wrap items-center justify-between gap-3">
                  <div class="flex items-center gap-2.5">
                    <span
                      class="h-3 w-3 rounded-full"
                      style={{ backgroundColor: h.color }}
                    />
                    <h3 class="text-base font-medium text-white">{h.name}</h3>
                    <span class="rounded-full border border-[#1F1F24] bg-black px-2.5 py-0.5 text-[11px] text-[#8E8E93]">
                      Racha: {h.currentStreak}d
                    </span>
                    <span class="rounded-full border border-[#1F1F24] bg-black px-2.5 py-0.5 text-[11px] text-[#8E8E93]">
                      Mejor: {h.bestStreak}d
                    </span>
                  </div>

                  <div class="flex items-center gap-2">
                    <div class="flex items-center gap-1">
                      {last7Days.map((d) => {
                        const done = completedSet.has(d);
                        return (
                          <button
                            key={d}
                            type="button"
                            title={d}
                            onClick={() => toggleDate(h, d)}
                            class={`flex h-7 w-7 items-center justify-center rounded-lg border text-[10px] transition ${
                              done
                                ? 'border-transparent text-white font-semibold'
                                : 'border-[#1F1F24] bg-black text-[#8E8E93] hover:text-white'
                            }`}
                            style={done ? { backgroundColor: h.color } : undefined}
                          >
                            {d.slice(8)}
                          </button>
                        );
                      })}
                    </div>
                    <button
                      type="button"
                      onClick={() => deleteHabit(h.id)}
                      class="rounded-lg p-1.5 text-[#8E8E93] hover:bg-red-500/10 hover:text-red-400"
                    >
                      <IconTrash className="h-4 w-4" />
                    </button>
                  </div>
                </div>

                <HabitHeatmap completedMap={hMap} color={h.color} today={today} />
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
