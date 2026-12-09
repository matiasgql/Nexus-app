import { useCallback, useEffect, useMemo, useState } from 'preact/hooks';
import { addDaysIso, todayIsoDate } from '../lib/dates';
import type { ProjectDTO, TaskDTO, TimeBlockDTO } from '../lib/types';
import { IconPlus, IconTrash } from './Icons';

const HOURS = Array.from({ length: 17 }, (_, i) => i + 7); // 07:00 .. 23:00
const HOUR_HEIGHT = 52; // px per hour

function parseMinutesOfDay(iso: string): number {
  const hh = parseInt(iso.slice(11, 13), 10) || 0;
  const mm = parseInt(iso.slice(14, 16), 10) || 0;
  return hh * 60 + mm;
}

export function CalendarView() {
  const [blocks, setBlocks] = useState<TimeBlockDTO[]>([]);
  const [tasks, setTasks] = useState<TaskDTO[]>([]);
  const [projects, setProjects] = useState<ProjectDTO[]>([]);
  const [selectedDate, setSelectedDate] = useState(() =>
    todayIsoDate(new Date().getTimezoneOffset())
  );
  const [mode, setMode] = useState<'day' | 'week'>('day');
  const [nowMinutes, setNowMinutes] = useState(() => {
    const d = new Date();
    return d.getHours() * 60 + d.getMinutes();
  });

  // Modal Form
  const [modalOpen, setModalOpen] = useState(false);
  const [modalDate, setModalDate] = useState(selectedDate);
  const [title, setTitle] = useState('');
  const [startHour, setStartHour] = useState('09:00');
  const [endHour, setEndHour] = useState('10:00');
  const [taskId, setTaskId] = useState('');
  const [projectId, setProjectId] = useState('');
  const [color, setColor] = useState('#0A84FF');

  const load = useCallback(async () => {
    const from = `${selectedDate}T00:00:00`;
    const to =
      mode === 'day'
        ? `${selectedDate}T23:59:59`
        : `${addDaysIso(selectedDate, 6)}T23:59:59`;

    const [bRes, tRes, pRes] = await Promise.all([
      fetch(`/api/time-blocks?from=${encodeURIComponent(from)}&to=${encodeURIComponent(to)}`),
      fetch('/api/tasks'),
      fetch('/api/projects'),
    ]);
    if (bRes.ok) setBlocks(((await bRes.json()) as { timeBlocks?: TimeBlockDTO[] }).timeBlocks ?? []);
    if (tRes.ok) setTasks(((await tRes.json()) as { tasks?: TaskDTO[] }).tasks ?? []);
    if (pRes.ok) setProjects(((await pRes.json()) as { projects?: ProjectDTO[] }).projects ?? []);
  }, [selectedDate, mode]);

  useEffect(() => {
    load();
    const timer = window.setInterval(() => {
      const d = new Date();
      setNowMinutes(d.getHours() * 60 + d.getMinutes());
    }, 60_000);
    return () => window.clearInterval(timer);
  }, [load]);

  const openModalForCell = (dateStr: string, hour: number) => {
    setModalDate(dateStr);
    setStartHour(`${String(hour).padStart(2, '0')}:00`);
    setEndHour(`${String(Math.min(23, hour + 1)).padStart(2, '0')}:00`);
    setTitle('');
    setTaskId('');
    setProjectId('');
    setColor('#0A84FF');
    setModalOpen(true);
  };

  const createBlock = async (e: Event) => {
    e.preventDefault();
    if (!title.trim()) return;
    const payload = {
      title: title.trim(),
      taskId: taskId || null,
      projectId: projectId || null,
      startTime: `${modalDate}T${startHour}:00`,
      endTime: `${modalDate}T${endHour}:00`,
      color,
    };
    const res = await fetch('/api/time-blocks', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
    if (res.ok) {
      const { timeBlock } = (await res.json()) as { timeBlock: TimeBlockDTO };
      setBlocks((prev) =>
        [...prev, timeBlock].sort((a, b) => a.startTime.localeCompare(b.startTime))
      );
      setModalOpen(false);
    }
  };

  const toggleBlock = async (b: TimeBlockDTO) => {
    const next = !b.completed;
    setBlocks((prev) =>
      prev.map((x) => (x.id === b.id ? { ...x, completed: next } : x))
    );
    await fetch(`/api/time-blocks/${b.id}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ completed: next }),
    });
  };

  const deleteBlock = async (id: string) => {
    setBlocks((prev) => prev.filter((b) => b.id !== id));
    await fetch(`/api/time-blocks/${id}`, { method: 'DELETE' });
  };

  const today = useMemo(() => todayIsoDate(new Date().getTimezoneOffset()), []);
  const columns = useMemo(
    () =>
      mode === 'day'
        ? [selectedDate]
        : Array.from({ length: 7 }, (_, i) => addDaysIso(selectedDate, i)),
    [selectedDate, mode]
  );

  const gridTotalHeight = HOURS.length * HOUR_HEIGHT;
  const nowTopPx = ((nowMinutes - 7 * 60) / 60) * HOUR_HEIGHT;
  const showNowLine = nowMinutes >= 7 * 60 && nowMinutes <= 23 * 60 + 59;

  return (
    <div class="space-y-5">
      {/* Header */}
      <div class="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 class="text-2xl font-semibold tracking-tight text-white">
            Calendario & Time-Blocking
          </h1>
          <p class="text-xs text-[#8E8E93]">
            Hacé clic en cualquier franja horaria para agendar un bloque
          </p>
        </div>
        <div class="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setSelectedDate(today)}
            class="rounded-xl border border-[#1F1F24] bg-[#0D0D0F] px-3 py-1.5 text-xs text-[#F4F4F5] hover:border-[#0A84FF]"
          >
            Hoy
          </button>
          <input
            type="date"
            value={selectedDate}
            onChange={(e) => setSelectedDate((e.target as HTMLInputElement).value)}
            class="rounded-xl border border-[#1F1F24] bg-[#0D0D0F] px-3 py-1.5 text-xs tabular-nums text-white"
          />
          <div class="flex rounded-xl border border-[#1F1F24] bg-[#0D0D0F] p-1">
            {(['day', 'week'] as const).map((m) => (
              <button
                key={m}
                type="button"
                onClick={() => setMode(m)}
                class={`rounded-lg px-3 py-1 text-xs font-medium transition ${
                  mode === m ? 'bg-[#0A84FF] text-white' : 'text-[#8E8E93] hover:text-white'
                }`}
              >
                {m === 'day' ? 'Día' : 'Semana'}
              </button>
            ))}
          </div>
          <button
            type="button"
            onClick={() => openModalForCell(selectedDate, Math.max(7, Math.min(22, new Date().getHours())))}
            class="inline-flex items-center gap-1 rounded-xl bg-[#0A84FF] px-3.5 py-1.5 text-xs font-medium text-white hover:bg-[#0070E0]"
          >
            <IconPlus className="h-3.5 w-3.5" />
            <span>Agendar</span>
          </button>
        </div>
      </div>

      {/* Visual Hourly Grid */}
      <div class="overflow-x-auto rounded-2xl border border-[#1F1F24] bg-[#0D0D0F]">
        <div class={mode === 'week' ? 'min-w-[820px]' : 'w-full'}>
          {/* Column Headers */}
          <div
            class="grid border-b border-[#1F1F24] bg-black/50"
            style={{
              gridTemplateColumns: `56px repeat(${columns.length}, minmax(0, 1fr))`,
            }}
          >
            <div class="px-2 py-2.5 text-[10px] uppercase tracking-wider text-[#8E8E93]">
              Hora
            </div>
            {columns.map((d) => {
              const isToday = d === today;
              const dt = new Date(`${d}T12:00:00`);
              const label = dt.toLocaleDateString('es-AR', {
                weekday: 'short',
                day: 'numeric',
                month: 'short',
              });
              return (
                <button
                  key={d}
                  type="button"
                  onClick={() => {
                    setSelectedDate(d);
                    if (mode === 'week') setMode('day');
                  }}
                  class={`border-l border-[#1F1F24] px-3 py-2.5 text-left text-xs font-medium capitalize transition hover:bg-[#121215] ${
                    isToday ? 'text-[#0A84FF]' : 'text-[#F4F4F5]'
                  }`}
                >
                  {label}
                </button>
              );
            })}
          </div>

          {/* Grid Body */}
          <div
            class="relative grid"
            style={{
              gridTemplateColumns: `56px repeat(${columns.length}, minmax(0, 1fr))`,
              height: `${gridTotalHeight}px`,
            }}
          >
            {/* Hour labels column */}
            <div class="relative border-r border-[#1F1F24]">
              {HOURS.map((h) => (
                <div
                  key={h}
                  class="border-b border-[#1F1F24]/60 px-2 pt-1 text-[11px] tabular-nums text-[#8E8E93]"
                  style={{ height: `${HOUR_HEIGHT}px` }}
                >
                  {String(h).padStart(2, '0')}:00
                </div>
              ))}
            </div>

            {/* Day columns */}
            {columns.map((d) => {
              const dayBlocks = blocks.filter((b) => b.startTime.startsWith(d));
              const isToday = d === today;
              return (
                <div key={d} class="relative border-l border-[#1F1F24]">
                  {/* Clickable Hour Cells */}
                  {HOURS.map((h) => (
                    <button
                      key={h}
                      type="button"
                      onClick={() => openModalForCell(d, h)}
                      title={`Agendar ${d} ${String(h).padStart(2, '0')}:00`}
                      class="block w-full border-b border-[#1F1F24]/50 text-left hover:bg-[#0A84FF]/5 transition-colors"
                      style={{ height: `${HOUR_HEIGHT}px` }}
                    />
                  ))}

                  {/* Current Time Line */}
                  {isToday && showNowLine && (
                    <div
                      class="pointer-events-none absolute inset-x-0 z-20 flex items-center"
                      style={{ top: `${nowTopPx}px` }}
                    >
                      <span class="h-2 w-2 -ml-1 rounded-full bg-[#0A84FF]" />
                      <div class="h-[1.5px] flex-1 bg-[#0A84FF]" />
                    </div>
                  )}

                  {/* Positioned Blocks */}
                  {dayBlocks.map((b) => {
                    const startMin = parseMinutesOfDay(b.startTime);
                    const endMin = Math.max(startMin + 25, parseMinutesOfDay(b.endTime));
                    const top = Math.max(0, ((startMin - 7 * 60) / 60) * HOUR_HEIGHT);
                    const height = Math.max(
                      24,
                      ((endMin - startMin) / 60) * HOUR_HEIGHT - 2
                    );

                    return (
                      <div
                        key={b.id}
                        onClick={(e) => e.stopPropagation()}
                        class="absolute left-1 right-1 z-10 flex flex-col justify-between overflow-hidden rounded-xl border border-[#1F1F24] bg-black/95 px-2.5 py-1.5 text-xs shadow-sm transition-all duration-150 hover:border-[#0A84FF]/60"
                        style={{
                          top: `${top}px`,
                          height: `${height}px`,
                          borderLeftColor: b.color,
                          borderLeftWidth: '3px',
                        }}
                      >
                        <div class="flex items-start justify-between gap-1.5">
                          <div class="flex items-center gap-1.5 min-w-0">
                            <button
                              type="button"
                              onClick={() => toggleBlock(b)}
                              class={`flex h-3.5 w-3.5 shrink-0 items-center justify-center rounded border text-[9px] ${
                                b.completed
                                  ? 'border-[#0A84FF] bg-[#0A84FF] text-white'
                                  : 'border-[#3A3A44]'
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
                          </div>
                          <button
                            type="button"
                            onClick={() => deleteBlock(b.id)}
                            class="shrink-0 text-[#8E8E93] hover:text-red-400"
                          >
                            <IconTrash className="h-3 w-3" />
                          </button>
                        </div>
                        {height >= 38 && (
                          <span class="text-[10px] tabular-nums text-[#8E8E93]">
                            {b.startTime.slice(11, 16)} – {b.endTime.slice(11, 16)}
                          </span>
                        )}
                      </div>
                    );
                  })}
                </div>
              );
            })}
          </div>
        </div>
      </div>

      {/* Quick Block Modal */}
      {modalOpen && (
        <div
          class="fixed inset-0 z-50 flex items-center justify-center bg-black/80 px-4"
          onClick={(e) => {
            if (e.target === e.currentTarget) setModalOpen(false);
          }}
        >
          <div class="w-full max-w-md rounded-2xl border border-[#1F1F24] bg-[#0D0D0F] p-5">
            <h2 class="mb-4 text-base font-semibold text-white">
              Agendar bloque ({modalDate})
            </h2>
            <form onSubmit={createBlock} class="space-y-3 text-xs">
              <input
                type="text"
                autoFocus
                required
                value={title}
                onInput={(e) => setTitle((e.target as HTMLInputElement).value)}
                placeholder="Bloque (ej. Deep Work, Entreno, Estudio)..."
                class="w-full rounded-xl border border-[#1F1F24] bg-black px-3.5 py-2 text-sm text-white focus:border-[#0A84FF] focus:outline-none"
              />
              <div class="grid grid-cols-3 gap-2">
                <input
                  type="date"
                  required
                  value={modalDate}
                  onChange={(e) => setModalDate((e.target as HTMLInputElement).value)}
                  class="rounded-xl border border-[#1F1F24] bg-black px-2.5 py-2 text-white"
                />
                <input
                  type="time"
                  required
                  value={startHour}
                  onChange={(e) => setStartHour((e.target as HTMLInputElement).value)}
                  class="rounded-xl border border-[#1F1F24] bg-black px-2.5 py-2 text-white"
                />
                <input
                  type="time"
                  required
                  value={endHour}
                  onChange={(e) => setEndHour((e.target as HTMLInputElement).value)}
                  class="rounded-xl border border-[#1F1F24] bg-black px-2.5 py-2 text-white"
                />
              </div>
              <div class="grid grid-cols-3 gap-2">
                <select
                  value={taskId}
                  onChange={(e) => {
                    const val = (e.target as HTMLSelectElement).value;
                    setTaskId(val);
                    if (val && !title) {
                      const t = tasks.find((x) => x.id === val);
                      if (t) setTitle(t.title);
                    }
                  }}
                  class="rounded-xl border border-[#1F1F24] bg-black px-2.5 py-2 text-[#F4F4F5]"
                >
                  <option value="">Tarea...</option>
                  {tasks
                    .filter((t) => t.status !== 'completado')
                    .map((t) => (
                      <option key={t.id} value={t.id}>
                        {t.title}
                      </option>
                    ))}
                </select>
                <select
                  value={projectId}
                  onChange={(e) => {
                    const val = (e.target as HTMLSelectElement).value;
                    setProjectId(val);
                    const p = projects.find((x) => x.id === val);
                    if (p) setColor(p.color);
                  }}
                  class="rounded-xl border border-[#1F1F24] bg-black px-2.5 py-2 text-[#F4F4F5]"
                >
                  <option value="">Proyecto...</option>
                  {projects.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.name}
                    </option>
                  ))}
                </select>
                <input
                  type="color"
                  value={color}
                  onInput={(e) => setColor((e.target as HTMLInputElement).value)}
                  class="h-9 w-full cursor-pointer rounded border border-[#1F1F24] bg-black p-0.5"
                />
              </div>
              <div class="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setModalOpen(false)}
                  class="rounded-xl border border-[#1F1F24] px-3.5 py-2 text-[#8E8E93]"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  class="rounded-xl bg-[#0A84FF] px-4 py-2 font-medium text-white"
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
