import { useCallback, useEffect, useMemo, useState } from 'preact/hooks';
import { addDaysIso, todayIsoDate } from '../lib/dates';
import type { ProjectDTO, TaskDTO, TimeBlockDTO } from '../lib/types';
import { IconPlus, IconTrash } from './Icons';

export function CalendarView() {
  const [blocks, setBlocks] = useState<TimeBlockDTO[]>([]);
  const [tasks, setTasks] = useState<TaskDTO[]>([]);
  const [projects, setProjects] = useState<ProjectDTO[]>([]);
  const [selectedDate, setSelectedDate] = useState(() =>
    todayIsoDate(new Date().getTimezoneOffset())
  );
  const [mode, setMode] = useState<'day' | 'week'>('day');

  // Form
  const [title, setTitle] = useState('');
  const [startHour, setStartHour] = useState('09:00');
  const [endHour, setEndHour] = useState('10:30');
  const [taskId, setTaskId] = useState('');
  const [projectId, setProjectId] = useState('');
  const [color, setColor] = useState('#0A84FF');

  const load = useCallback(async () => {
    const from =
      mode === 'day'
        ? `${selectedDate}T00:00:00`
        : `${selectedDate}T00:00:00`;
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
  }, [load]);

  const createBlock = async (e: Event) => {
    e.preventDefault();
    if (!title.trim()) return;
    const payload = {
      title: title.trim(),
      taskId: taskId || null,
      projectId: projectId || null,
      startTime: `${selectedDate}T${startHour}:00`,
      endTime: `${selectedDate}T${endHour}:00`,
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
      setTitle('');
      setTaskId('');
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

  const weekDates = useMemo(
    () => Array.from({ length: 7 }, (_, i) => addDaysIso(selectedDate, i)),
    [selectedDate]
  );

  return (
    <div class="space-y-6">
      <div class="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 class="text-2xl font-semibold tracking-tight text-white">
            Calendario & Time-Blocking
          </h1>
          <p class="text-xs text-[#8E8E93]">Bloques horarios vinculados a tus tareas</p>
        </div>
        <div class="flex items-center gap-2">
          <input
            type="date"
            value={selectedDate}
            onChange={(e) => setSelectedDate((e.target as HTMLInputElement).value)}
            class="rounded-xl border border-[#1F1F24] bg-[#0D0D0F] px-3 py-1.5 text-xs text-white"
          />
          <div class="flex rounded-xl border border-[#1F1F24] bg-[#0D0D0F] p-1">
            {(['day', 'week'] as const).map((m) => (
              <button
                key={m}
                type="button"
                onClick={() => setMode(m)}
                class={`rounded-lg px-3 py-1 text-xs font-medium ${
                  mode === m ? 'bg-[#0A84FF] text-white' : 'text-[#8E8E93]'
                }`}
              >
                {m === 'day' ? 'Día' : 'Semana'}
              </button>
            ))}
          </div>
        </div>
      </div>

      {/* Add Block Form */}
      <form
        onSubmit={createBlock}
        class="flex flex-wrap items-center gap-2 rounded-2xl border border-[#1F1F24] bg-[#0D0D0F] p-3"
      >
        <input
          type="text"
          value={title}
          onInput={(e) => setTitle((e.target as HTMLInputElement).value)}
          placeholder="Bloque (ej. Deep Work, Entreno, Estudio)..."
          class="flex-1 min-w-[180px] rounded-xl border border-[#1F1F24] bg-black px-3.5 py-2 text-sm text-white placeholder-[#8E8E93] focus:border-[#0A84FF] focus:outline-none"
        />
        <input
          type="time"
          value={startHour}
          onChange={(e) => setStartHour((e.target as HTMLInputElement).value)}
          class="rounded-xl border border-[#1F1F24] bg-black px-2.5 py-2 text-xs text-white"
        />
        <span class="text-xs text-[#8E8E93]">a</span>
        <input
          type="time"
          value={endHour}
          onChange={(e) => setEndHour((e.target as HTMLInputElement).value)}
          class="rounded-xl border border-[#1F1F24] bg-black px-2.5 py-2 text-xs text-white"
        />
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
          class="rounded-xl border border-[#1F1F24] bg-black px-2.5 py-2 text-xs text-[#8E8E93]"
        >
          <option value="">Vincular tarea...</option>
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
          onChange={(e) => setProjectId((e.target as HTMLSelectElement).value)}
          class="rounded-xl border border-[#1F1F24] bg-black px-2.5 py-2 text-xs text-[#8E8E93]"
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
          class="h-8 w-9 cursor-pointer rounded border border-[#1F1F24] bg-black p-0.5"
        />
        <button
          type="submit"
          class="inline-flex items-center gap-1 rounded-xl bg-[#0A84FF] px-4 py-2 text-xs font-medium text-white"
        >
          <IconPlus className="h-4 w-4" />
          <span>Agendar</span>
        </button>
      </form>

      {mode === 'day' ? (
        <div class="rounded-2xl border border-[#1F1F24] bg-[#0D0D0F] p-4 space-y-2">
          {blocks.length === 0 ? (
            <p class="py-8 text-center text-xs text-[#8E8E93]">
              Sin bloques horarios para {selectedDate}.
            </p>
          ) : (
            blocks.map((b) => (
              <div
                key={b.id}
                class="flex items-center justify-between gap-3 rounded-xl border border-[#1F1F24] bg-black p-3"
              >
                <div class="flex items-center gap-3">
                  <button
                    type="button"
                    onClick={() => toggleBlock(b)}
                    class={`flex h-5 w-5 items-center justify-center rounded border text-xs ${
                      b.completed
                        ? 'border-[#0A84FF] bg-[#0A84FF] text-white'
                        : 'border-[#2E2E36]'
                    }`}
                  >
                    {b.completed ? '✓' : ''}
                  </button>
                  <span
                    class="h-8 w-1 rounded-full"
                    style={{ backgroundColor: b.color }}
                  />
                  <div>
                    <p
                      class={`text-sm font-medium ${
                        b.completed ? 'line-through text-[#8E8E93]' : 'text-white'
                      }`}
                    >
                      {b.title}
                    </p>
                    <p class="text-xs text-[#8E8E93] tabular-nums">
                      {b.startTime.slice(11, 16)} – {b.endTime.slice(11, 16)}
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => deleteBlock(b.id)}
                  class="text-[#8E8E93] hover:text-red-400"
                >
                  <IconTrash className="h-4 w-4" />
                </button>
              </div>
            ))
          )}
        </div>
      ) : (
        <div class="grid grid-cols-1 md:grid-cols-7 gap-2.5">
          {weekDates.map((d) => {
            const dayBlocks = blocks.filter((b) => b.startTime.startsWith(d));
            return (
              <div
                key={d}
                class="rounded-2xl border border-[#1F1F24] bg-[#0D0D0F] p-3 space-y-2"
              >
                <button
                  type="button"
                  onClick={() => {
                    setSelectedDate(d);
                    setMode('day');
                  }}
                  class="text-xs font-medium text-[#8E8E93] hover:text-[#0A84FF]"
                >
                  {d}
                </button>
                {dayBlocks.length === 0 ? (
                  <p class="text-[11px] text-[#8E8E93]/50">Libre</p>
                ) : (
                  dayBlocks.map((b) => (
                    <div
                      key={b.id}
                      class="rounded-lg border border-[#1F1F24] bg-black p-2 text-[11px]"
                      style={{ borderLeftColor: b.color, borderLeftWidth: '3px' }}
                    >
                      <p class="font-medium text-white truncate">{b.title}</p>
                      <p class="text-[#8E8E93]">
                        {b.startTime.slice(11, 16)}–{b.endTime.slice(11, 16)}
                      </p>
                    </div>
                  ))
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
