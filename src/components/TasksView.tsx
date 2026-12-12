import { useCallback, useEffect, useLayoutEffect, useMemo, useState } from 'preact/hooks';
import { addDaysIso, todayIsoDate } from '../lib/dates';
import { getCached, invalidateCachePrefix, setCached } from '../lib/swr-cache';
import type { GoalDTO, Priority, ProjectDTO, TaskDTO, TaskStatus } from '../lib/types';
import { IconPlus, IconTrash } from './Icons';

type ViewMode = 'tabla' | 'hoy' | '7dias' | 'proyectos' | 'kanban';

const PRIORITY_ORDER: Priority[] = ['alta', 'media', 'baja'];

function nextPriority(p: Priority): Priority {
  const idx = PRIORITY_ORDER.indexOf(p);
  return PRIORITY_ORDER[(idx + 1) % PRIORITY_ORDER.length];
}

function priorityPillClass(p: Priority): string {
  if (p === 'alta') return 'border-red-500/20 bg-red-500/15 text-red-400';
  if (p === 'media') return 'border-amber-500/20 bg-amber-500/15 text-amber-400';
  return 'border-emerald-500/20 bg-emerald-500/15 text-emerald-400';
}

export function TasksView() {
  const [tasks, setTasks] = useState<TaskDTO[]>([]);
  const [projects, setProjects] = useState<ProjectDTO[]>([]);
  const [goalsList, setGoalsList] = useState<GoalDTO[]>([]);
  const [loading, setLoading] = useState(true);

  useLayoutEffect(() => {
    const cachedTasks = getCached<{ tasks?: TaskDTO[] }>('tasks');
    const cachedProjects = getCached<{ projects?: ProjectDTO[] }>('projects');
    if (cachedTasks) {
      setTasks(cachedTasks.tasks ?? []);
      setLoading(false);
    }
    if (cachedProjects) {
      setProjects(cachedProjects.projects ?? []);
    }
  }, []);
  const [view, setView] = useState<ViewMode>('tabla');
  const [selectedProjectId, setSelectedProjectId] = useState<string>('all');
  const [drawerTaskId, setDrawerTaskId] = useState<string | null>(null);
  const [draggedTaskId, setDraggedTaskId] = useState<string | null>(null);
  const [dragOverCol, setDragOverCol] = useState<TaskStatus | null>(null);

  // New task state
  const [newTitle, setNewTitle] = useState('');
  const [newPriority, setNewPriority] = useState<Priority>('media');
  const [newDue, setNewDue] = useState('');
  const [newProjectId, setNewProjectId] = useState('');
  const [newGoalId, setNewGoalId] = useState('');
  const [newGoalTarget, setNewGoalTarget] = useState('');

  // New project state
  const [showNewProject, setShowNewProject] = useState(false);
  const [projName, setProjName] = useState('');
  const [projColor, setProjColor] = useState('#0A84FF');

  // Goal creator popover state for existing row
  const [addingGoalFor, setAddingGoalFor] = useState<string | null>(null);
  const [goalTargetInput, setGoalTargetInput] = useState('10');

  // Subtask input inside drawer
  const [newSubtaskTitle, setNewSubtaskTitle] = useState('');

  const loadAll = useCallback(async () => {
    try {
      const [tRes, pRes, gRes] = await Promise.all([
        fetch('/api/tasks'),
        fetch('/api/projects'),
        fetch('/api/goals'),
      ]);
      if (tRes.ok) {
        const td = (await tRes.json()) as { tasks?: TaskDTO[] };
        setCached('tasks', td);
        setTasks(td.tasks ?? []);
      }
      if (pRes.ok) {
        const pd = (await pRes.json()) as { projects?: ProjectDTO[] };
        setCached('projects', pd);
        setProjects(pd.projects ?? []);
      }
      if (gRes.ok) {
        const gd = (await gRes.json()) as { goals?: GoalDTO[] };
        setGoalsList((gd.goals ?? []).filter((g) => g.status === 'active'));
      }
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadAll();
    const handler = () => loadAll();
    window.addEventListener('nexus:data-changed', handler);
    return () => window.removeEventListener('nexus:data-changed', handler);
  }, [loadAll]);

  const today = useMemo(() => todayIsoDate(new Date().getTimezoneOffset()), []);
  const next7 = useMemo(() => addDaysIso(today, 7), [today]);

  const projectMap = useMemo(() => {
    const m = new Map<string, ProjectDTO>();
    for (const p of projects) m.set(p.id, p);
    return m;
  }, [projects]);

  const filteredTasks = useMemo(() => {
    return tasks.filter((t) => {
      if (selectedProjectId !== 'all' && t.projectId !== selectedProjectId) {
        return false;
      }
      if (view === 'hoy') {
        return t.dueDate === today || t.priority === 'alta';
      }
      if (view === '7dias') {
        return Boolean(t.dueDate && t.dueDate >= today && t.dueDate <= next7);
      }
      return true;
    });
  }, [tasks, selectedProjectId, view, today, next7]);

  const drawerTask = useMemo(
    () => tasks.find((t) => t.id === drawerTaskId) ?? null,
    [tasks, drawerTaskId]
  );

  const createTask = async (e: Event) => {
    e.preventDefault();
    if (!newTitle.trim()) return;
    const goalTargetNum = newGoalTarget ? parseInt(newGoalTarget, 10) : null;
    const payload = {
      title: newTitle.trim(),
      priority: newPriority,
      dueDate: newDue || null,
      projectId: newProjectId || null,
      goalId: newGoalId || null,
      goalTarget: goalTargetNum && goalTargetNum > 0 ? goalTargetNum : null,
      goalCurrent: goalTargetNum && goalTargetNum > 0 ? 0 : null,
    };

    const tempId = `temp-${Date.now()}`;
    const optimistic: TaskDTO = {
      id: tempId,
      userId: '',
      projectId: payload.projectId,
      title: payload.title,
      description: '',
      priority: payload.priority,
      status: 'incompleto',
      dueDate: payload.dueDate,
      goalId: payload.goalId,
      goalCurrent: payload.goalCurrent,
      goalTarget: payload.goalTarget,
      goalUnit: null,
      createdAt: new Date().toISOString(),
      completedAt: null,
      subtasks: [],
    };
    setTasks((prev) => [optimistic, ...prev]);
    setNewTitle('');
    setNewDue('');
    setNewGoalTarget('');

    const res = await fetch('/api/tasks', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
    if (res.ok) {
      const { task } = (await res.json()) as { task: TaskDTO };
      setTasks((prev) => prev.map((t) => (t.id === tempId ? task : t)));
      invalidateCachePrefix('goals');
    }
  };

  const patchTask = async (id: string, patch: Record<string, unknown>) => {
    setTasks((prev) =>
      prev.map((t) => {
        if (t.id !== id) return t;
        const next = { ...t, ...patch } as TaskDTO;
        if (patch.goalTarget === null) {
          next.goalCurrent = null;
          next.goalUnit = null;
        }
        if (
          typeof patch.goalCurrent === 'number' &&
          next.goalTarget &&
          patch.status === undefined
        ) {
          next.status =
            patch.goalCurrent >= next.goalTarget ? 'completado' : 'incompleto';
        }
        return next;
      })
    );

    const res = await fetch(`/api/tasks/${id}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(patch),
    });
    if (res.ok) {
      const { task } = (await res.json()) as { task: TaskDTO };
      setTasks((prev) => prev.map((t) => (t.id === id ? task : t)));
    }
  };

  const deleteTask = async (id: string) => {
    setTasks((prev) => prev.filter((t) => t.id !== id));
    if (drawerTaskId === id) setDrawerTaskId(null);
    await fetch(`/api/tasks/${id}`, { method: 'DELETE' });
  };

  const createProject = async (e: Event) => {
    e.preventDefault();
    if (!projName.trim()) return;
    const res = await fetch('/api/projects', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name: projName.trim(), color: projColor }),
    });
    if (res.ok) {
      const { project } = (await res.json()) as { project: ProjectDTO };
      setProjects((prev) => [...prev, project]);
      setProjName('');
      setShowNewProject(false);
    }
  };

  const addSubtask = async (e: Event) => {
    e.preventDefault();
    if (!drawerTask || !newSubtaskTitle.trim()) return;
    const title = newSubtaskTitle.trim();
    setNewSubtaskTitle('');
    const res = await fetch('/api/subtasks', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ taskId: drawerTask.id, title }),
    });
    if (res.ok) {
      const { subtask } = (await res.json()) as { subtask: TaskDTO['subtasks'][number] };
      setTasks((prev) =>
        prev.map((t) =>
          t.id === drawerTask.id
            ? { ...t, subtasks: [...t.subtasks, subtask] }
            : t
        )
      );
    }
  };

  const toggleSubtask = async (taskId: string, subId: string, completed: boolean) => {
    setTasks((prev) =>
      prev.map((t) =>
        t.id === taskId
          ? {
              ...t,
              subtasks: t.subtasks.map((s) =>
                s.id === subId ? { ...s, completed } : s
              ),
            }
          : t
      )
    );
    await fetch(`/api/subtasks/${subId}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ completed }),
    });
  };

  const deleteSubtask = async (taskId: string, subId: string) => {
    setTasks((prev) =>
      prev.map((t) =>
        t.id === taskId
          ? { ...t, subtasks: t.subtasks.filter((s) => s.id !== subId) }
          : t
      )
    );
    await fetch(`/api/subtasks/${subId}`, { method: 'DELETE' });
  };

  const renderProgressCell = (t: TaskDTO) => {
    const hasGoal = Boolean(t.goalTarget && t.goalTarget > 0);
    if (!hasGoal) {
      const done = t.status === 'completado';
      return (
        <button
          type="button"
          onClick={() =>
            patchTask(t.id, {
              status: done ? 'incompleto' : 'completado',
            })
          }
          class={`rounded-full border px-2.5 py-0.5 text-[11px] font-medium tracking-wide transition ${
            done
              ? 'border-emerald-500/25 bg-emerald-500/15 text-emerald-400'
              : t.status === 'en_progreso'
              ? 'border-[#0A84FF]/30 bg-[#0A84FF]/15 text-[#0A84FF]'
              : 'border-[#2A2A32] bg-[#121215] text-[#8E8E93] hover:text-white'
          }`}
        >
          {done
            ? 'COMPLETADO'
            : t.status === 'en_progreso'
            ? 'EN PROGRESO'
            : 'INCOMPLETO'}
        </button>
      );
    }

    const cur = t.goalCurrent ?? 0;
    const target = t.goalTarget!;
    const pct = Math.min(100, Math.round((cur / target) * 100));

    return (
      <div class="flex items-center gap-2 min-w-[180px]">
        <div class="flex-1">
          <div class="mb-1 flex items-center justify-between text-[10px] text-[#8E8E93]">
            <span>{pct}%</span>
            {t.goalUnit && <span>{t.goalUnit}</span>}
          </div>
          <div class="h-1.5 w-full overflow-hidden rounded-full bg-[#1F1F24]">
            <div
              class="h-full rounded-full bg-[#0A84FF] transition-all"
              style={{ width: `${pct}%` }}
            />
          </div>
        </div>
        <div class="flex items-center gap-1 rounded-lg border border-[#1F1F24] bg-black px-1 py-0.5">
          <button
            type="button"
            onClick={() => patchTask(t.id, { goalCurrent: Math.max(0, cur - 1) })}
            class="px-1 text-xs text-[#8E8E93] hover:text-white"
          >
            -
          </button>
          <input
            type="number"
            min={0}
            value={cur}
            onChange={(e) => {
              const val = parseInt((e.target as HTMLInputElement).value || '0', 10);
              patchTask(t.id, { goalCurrent: Math.max(0, isNaN(val) ? 0 : val) });
            }}
            class="w-10 bg-transparent text-center text-xs tabular-nums text-white focus:outline-none"
          />
          <span class="text-xs text-[#8E8E93]">/ {target}</span>
          <button
            type="button"
            onClick={() => patchTask(t.id, { goalCurrent: cur + 1 })}
            class="px-1 text-xs text-[#8E8E93] hover:text-white"
          >
            +
          </button>
        </div>
        <button
          type="button"
          title="Quitar meta numérica"
          onClick={() => patchTask(t.id, { goalTarget: null })}
          class="text-xs text-[#8E8E93] hover:text-red-400"
        >
          ×
        </button>
      </div>
    );
  };

  return (
    <div class="space-y-5">
      {/* Header & View Tabs */}
      <div class="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 class="text-2xl font-semibold tracking-tight text-white">Tareas & Proyectos</h1>
          <p class="text-xs text-[#8E8E93]">
            {tasks.filter((t) => t.status !== 'completado').length} pendientes ·{' '}
            {tasks.filter((t) => t.status === 'completado').length} completadas
          </p>
        </div>
        <div class="flex flex-wrap items-center gap-1.5 rounded-xl border border-[#1F1F24] bg-[#0D0D0F] p-1">
          {(
            [
              ['tabla', 'Tabla rápida'],
              ['hoy', 'Hoy'],
              ['7dias', '7 días'],
              ['proyectos', 'Por Proyecto'],
              ['kanban', 'Kanban'],
            ] as const
          ).map(([id, label]) => (
            <button
              key={id}
              type="button"
              onClick={() => setView(id)}
              class={`rounded-lg px-3 py-1.5 text-xs font-medium transition ${
                view === id
                  ? 'bg-[#0A84FF] text-white'
                  : 'text-[#8E8E93] hover:text-white'
              }`}
            >
              {label}
            </button>
          ))}
        </div>
      </div>

      {/* Project Cards Bar */}
      <div class="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-2.5">
        <button
          type="button"
          onClick={() => setSelectedProjectId('all')}
          class={`rounded-2xl border p-3 text-left transition-all duration-150 ${
            selectedProjectId === 'all'
              ? 'border-[#0A84FF] bg-[#0A84FF]/10'
              : 'border-[#1F1F24] bg-[#0D0D0F] hover:border-[#2E2E36]'
          }`}
        >
          <p class="text-xs font-medium text-white">Todos los proyectos</p>
          <p class="mt-1 text-[11px] tabular-nums text-[#8E8E93]">
            {tasks.filter((t) => t.status === 'completado').length}/{tasks.length} hechas
          </p>
        </button>

        {projects.map((p) => {
          const pTasks = tasks.filter((t) => t.projectId === p.id);
          const pDone = pTasks.filter((t) => t.status === 'completado').length;
          const pPct = pTasks.length > 0 ? Math.round((pDone / pTasks.length) * 100) : 0;
          const active = selectedProjectId === p.id;
          return (
            <button
              key={p.id}
              type="button"
              onClick={() => setSelectedProjectId(active ? 'all' : p.id)}
              class={`rounded-2xl border p-3 text-left transition-all duration-150 ${
                active
                  ? 'border-[#0A84FF] bg-[#0A84FF]/10'
                  : 'border-[#1F1F24] bg-[#0D0D0F] hover:border-[#2E2E36]'
              }`}
            >
              <div class="flex items-center justify-between gap-1.5">
                <span class="flex items-center gap-1.5 truncate text-xs font-medium text-white">
                  <span
                    class="h-2 w-2 rounded-full shrink-0"
                    style={{ backgroundColor: p.color }}
                  />
                  <span class="truncate">{p.name}</span>
                </span>
                <span class="text-[10px] tabular-nums text-[#8E8E93]">
                  {pDone}/{pTasks.length}
                </span>
              </div>
              <div class="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-[#1F1F24]">
                <div
                  class="h-full rounded-full transition-all duration-300"
                  style={{ width: `${pPct}%`, backgroundColor: p.color }}
                />
              </div>
            </button>
          );
        })}

        <button
          type="button"
          onClick={() => setShowNewProject((s) => !s)}
          class="flex items-center justify-center gap-1.5 rounded-2xl border border-dashed border-[#2A2A32] bg-black/40 p-3 text-xs text-[#8E8E93] hover:border-[#0A84FF] hover:text-white transition-all duration-150"
        >
          <IconPlus className="h-3.5 w-3.5" />
          <span>Nuevo Proyecto</span>
        </button>
      </div>

      {showNewProject && (
        <form
          onSubmit={createProject}
          class="flex flex-wrap items-center gap-2 rounded-2xl border border-[#1F1F24] bg-[#0D0D0F] p-3"
        >
          <input
            type="text"
            value={projName}
            onInput={(e) => setProjName((e.target as HTMLInputElement).value)}
            placeholder="Nombre del proyecto..."
            class="flex-1 min-w-[180px] rounded-xl border border-[#1F1F24] bg-black px-3 py-1.5 text-xs text-white focus:border-[#0A84FF] focus:outline-none"
          />
          <input
            type="color"
            value={projColor}
            onInput={(e) => setProjColor((e.target as HTMLInputElement).value)}
            class="h-8 w-10 cursor-pointer rounded border border-[#1F1F24] bg-black p-0.5"
          />
          <button
            type="submit"
            class="rounded-xl bg-[#0A84FF] px-3.5 py-1.5 text-xs font-medium text-white"
          >
            Crear
          </button>
        </form>
      )}

      {/* Quick Add Task Bar */}
      <form
        onSubmit={createTask}
        class="flex flex-wrap items-center gap-2 rounded-2xl border border-[#1F1F24] bg-[#0D0D0F] p-3"
      >
        <input
          type="text"
          value={newTitle}
          onInput={(e) => setNewTitle((e.target as HTMLInputElement).value)}
          placeholder="Agregar nueva tarea..."
          class="flex-1 min-w-[200px] rounded-xl border border-[#1F1F24] bg-black px-3.5 py-2 text-sm text-white placeholder-[#8E8E93] focus:border-[#0A84FF] focus:outline-none"
        />
        <select
          value={newPriority}
          onChange={(e) =>
            setNewPriority((e.target as HTMLSelectElement).value as Priority)
          }
          class="rounded-xl border border-[#1F1F24] bg-black px-2.5 py-2 text-xs text-[#F4F4F5] focus:outline-none"
        >
          <option value="alta">Alta</option>
          <option value="media">Media</option>
          <option value="baja">Baja</option>
        </select>
        <input
          type="date"
          value={newDue}
          onChange={(e) => setNewDue((e.target as HTMLInputElement).value)}
          class="rounded-xl border border-[#1F1F24] bg-black px-2.5 py-2 text-xs text-[#8E8E93] focus:outline-none"
        />
        <select
          value={newProjectId}
          onChange={(e) => setNewProjectId((e.target as HTMLSelectElement).value)}
          class="rounded-xl border border-[#1F1F24] bg-black px-2.5 py-2 text-xs text-[#8E8E93] focus:outline-none"
        >
          <option value="">Sin proyecto</option>
          {projects.map((p) => (
            <option key={p.id} value={p.id}>
              {p.name}
            </option>
          ))}
        </select>
        {goalsList.length > 0 && (
          <select
            value={newGoalId}
            onChange={(e) => setNewGoalId((e.target as HTMLSelectElement).value)}
            class="rounded-xl border border-[#1F1F24] bg-black px-2.5 py-2 text-xs text-[#8E8E93] focus:outline-none"
          >
            <option value="">Sin meta</option>
            {goalsList.map((g) => (
              <option key={g.id} value={g.id}>
                🎯 {g.title}
              </option>
            ))}
          </select>
        )}
        <input
          type="number"
          min={1}
          value={newGoalTarget}
          onInput={(e) => setNewGoalTarget((e.target as HTMLInputElement).value)}
          placeholder="Meta (ej. 10)"
          class="w-28 rounded-xl border border-[#1F1F24] bg-black px-2.5 py-2 text-xs text-white placeholder-[#8E8E93] focus:outline-none"
        />
        <button
          type="submit"
          class="inline-flex items-center gap-1.5 rounded-xl bg-[#0A84FF] px-4 py-2 text-xs font-medium text-white hover:bg-[#0070E0]"
        >
          <IconPlus className="h-4 w-4" />
          <span>Nueva Tarea</span>
        </button>
      </form>

      {/* Main Content Area */}
      {loading ? (
        <div key="tasks-loading" class="h-48 rounded-2xl border border-[#1F1F24] bg-[#0D0D0F]" />
      ) : view === 'kanban' ? (
        <div key="tasks-kanban" class="grid grid-cols-1 md:grid-cols-3 gap-4">
          {(
            [
              ['incompleto', 'Incompleto'],
              ['en_progreso', 'En progreso'],
              ['completado', 'Completado'],
            ] as [TaskStatus, string][]
          ).map(([statusKey, colLabel]) => {
            const colTasks = filteredTasks.filter((t) => t.status === statusKey);
            const isOver = dragOverCol === statusKey;
            return (
              <div
                key={statusKey}
                onDragOver={(e) => {
                  e.preventDefault();
                  setDragOverCol(statusKey);
                }}
                onDragLeave={() => setDragOverCol((c) => (c === statusKey ? null : c))}
                onDrop={(e) => {
                  e.preventDefault();
                  setDragOverCol(null);
                  const droppedId =
                    e.dataTransfer?.getData('text/plain') || draggedTaskId;
                  if (droppedId) {
                    patchTask(droppedId, { status: statusKey });
                  }
                  setDraggedTaskId(null);
                }}
                class={`min-h-[260px] rounded-2xl border p-3.5 space-y-2.5 transition-all duration-150 ${
                  isOver
                    ? 'border-[#0A84FF] bg-[#0A84FF]/10'
                    : 'border-[#1F1F24] bg-[#0D0D0F]'
                }`}
              >
                <div class="flex items-center justify-between px-1">
                  <span class="text-xs font-semibold uppercase tracking-wider text-[#8E8E93]">
                    {colLabel}
                  </span>
                  <span class="rounded-full bg-[#121215] px-2 py-0.5 text-[11px] tabular-nums text-[#8E8E93]">
                    {colTasks.length}
                  </span>
                </div>
                {colTasks.map((t) => {
                  const subDone = t.subtasks.filter((s) => s.completed).length;
                  const proj = t.projectId ? projectMap.get(t.projectId) : null;
                  return (
                    <div
                      key={t.id}
                      draggable
                      onDragStart={(e) => {
                        setDraggedTaskId(t.id);
                        e.dataTransfer?.setData('text/plain', t.id);
                      }}
                      onDragEnd={() => {
                        setDraggedTaskId(null);
                        setDragOverCol(null);
                      }}
                      class="cursor-grab active:cursor-grabbing rounded-xl border border-[#1F1F24] bg-black p-3 space-y-2 transition-all duration-150 hover:border-[#2E2E36]"
                    >
                      <div class="flex items-start justify-between gap-2">
                        <button
                          type="button"
                          onClick={() => setDrawerTaskId(t.id)}
                          class="text-left text-sm font-medium text-white hover:text-[#0A84FF]"
                        >
                          {t.title}
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            patchTask(t.id, { priority: nextPriority(t.priority) })
                          }
                          class={`shrink-0 rounded-full border px-2 py-0.5 text-[10px] capitalize ${priorityPillClass(
                            t.priority
                          )}`}
                        >
                          {t.priority}
                        </button>
                      </div>
                      {t.goalTarget && t.goalTarget > 0 && (
                        <div class="pt-1">{renderProgressCell(t)}</div>
                      )}
                      <div class="flex flex-wrap items-center justify-between gap-1.5 pt-1">
                        <div class="flex flex-wrap items-center gap-1.5">
                          <span class="rounded-md border border-[#1F1F24] bg-[#0D0D0F] px-1.5 py-0.5 text-[10px] tabular-nums text-[#8E8E93]">
                            {t.dueDate || 'Sin fecha'}
                          </span>
                          {t.subtasks.length > 0 && (
                            <span class="rounded-md border border-[#1F1F24] bg-[#0D0D0F] px-1.5 py-0.5 text-[10px] tabular-nums text-[#8E8E93]">
                              ✓ {subDone}/{t.subtasks.length}
                            </span>
                          )}
                          {proj && (
                            <span
                              class="rounded-md border px-1.5 py-0.5 text-[10px] text-[#8E8E93]"
                              style={{ borderColor: `${proj.color}50` }}
                            >
                              {proj.name}
                            </span>
                          )}
                        </div>
                        <select
                          value={t.status}
                          onChange={(e) =>
                            patchTask(t.id, {
                              status: (e.target as HTMLSelectElement).value,
                            })
                          }
                          class="rounded-lg border border-[#1F1F24] bg-[#0D0D0F] px-2 py-0.5 text-[11px] text-[#8E8E93]"
                        >
                          <option value="incompleto">Incompleto</option>
                          <option value="en_progreso">En progreso</option>
                          <option value="completado">Completado</option>
                        </select>
                      </div>
                    </div>
                  );
                })}
              </div>
            );
          })}
        </div>
      ) : view === 'proyectos' ? (
        <div key="tasks-projects" class="space-y-4">
          {[...projects, { id: 'none', name: 'Sin proyecto', color: '#8E8E93' }].map(
            (proj) => {
              const pTasks = filteredTasks.filter((t) =>
                proj.id === 'none' ? !t.projectId : t.projectId === proj.id
              );
              if (pTasks.length === 0) return null;
              return (
                <div
                  key={proj.id}
                  class="rounded-2xl border border-[#1F1F24] bg-[#0D0D0F] p-4 space-y-2"
                >
                  <div class="flex items-center gap-2 pb-1">
                    <span
                      class="h-2.5 w-2.5 rounded-full"
                      style={{ backgroundColor: proj.color }}
                    />
                    <h3 class="text-sm font-semibold text-white">{proj.name}</h3>
                    <span class="text-xs text-[#8E8E93]">({pTasks.length})</span>
                  </div>
                  <div class="divide-y divide-[#1F1F24]">
                    {pTasks.map((t) => (
                      <div
                        key={t.id}
                        class="flex flex-wrap items-center justify-between gap-3 py-2.5"
                      >
                        <button
                          type="button"
                          onClick={() => setDrawerTaskId(t.id)}
                          class="text-left text-sm text-[#F4F4F5] hover:text-[#0A84FF]"
                        >
                          {t.title}
                        </button>
                        <div class="flex items-center gap-3">
                          {renderProgressCell(t)}
                          <button
                            type="button"
                            onClick={() => deleteTask(t.id)}
                            class="text-[#8E8E93] hover:text-red-400"
                          >
                            <IconTrash className="h-4 w-4" />
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              );
            }
          )}
        </div>
      ) : (
        /* Quick Table View */
        <div key="tasks-table" class="overflow-x-auto rounded-2xl border border-[#1F1F24] bg-[#0D0D0F]">
          <table class="w-full min-w-[920px] border-collapse text-left text-xs">
            <thead>
              <tr class="border-b border-[#1F1F24] text-[11px] uppercase tracking-wider text-[#8E8E93]">
                <th class="px-4 py-3 font-medium">Tarea</th>
                <th class="px-3 py-3 font-medium">Creada</th>
                <th class="px-3 py-3 font-medium">Vencimiento</th>
                <th class="px-3 py-3 font-medium">Prioridad</th>
                <th class="px-3 py-3 font-medium">Progreso</th>
                <th class="px-3 py-3 font-medium">Meta</th>
                <th class="px-3 py-3 font-medium">Descripción</th>
                <th class="px-3 py-3 font-medium text-right">Eliminar</th>
              </tr>
            </thead>
            <tbody class="divide-y divide-[#1F1F24]">
              {filteredTasks.length === 0 ? (
                <tr>
                  <td colSpan={8} class="px-4 py-8 text-center text-[#8E8E93]">
                    No hay tareas en esta vista.
                  </td>
                </tr>
              ) : (
                filteredTasks.map((t) => {
                  const proj = t.projectId ? projectMap.get(t.projectId) : null;
                  return (
                    <tr key={t.id} class="hover:bg-[#121215]/70 transition">
                      <td class="px-4 py-3">
                        <div class="flex items-center gap-2">
                          <button
                            type="button"
                            onClick={() => setDrawerTaskId(t.id)}
                            class={`text-left text-sm font-medium hover:text-[#0A84FF] ${
                              t.status === 'completado'
                                ? 'line-through text-[#8E8E93]'
                                : 'text-[#F4F4F5]'
                            }`}
                          >
                            {t.title}
                          </button>
                          {proj && (
                            <span
                              class="rounded-full border border-[#1F1F24] px-2 py-0.5 text-[10px] text-[#8E8E93]"
                              style={{ borderColor: `${proj.color}40` }}
                            >
                              {proj.name}
                            </span>
                          )}
                          {t.subtasks.length > 0 && (
                            <span class="text-[10px] text-[#8E8E93]">
                              ({t.subtasks.filter((s) => s.completed).length}/
                              {t.subtasks.length})
                            </span>
                          )}
                        </div>
                      </td>

                      <td class="px-3 py-3 text-[#8E8E93] tabular-nums whitespace-nowrap">
                        {t.createdAt.slice(0, 10)}
                      </td>

                      <td class="px-3 py-3">
                        <input
                          type="date"
                          value={t.dueDate ?? ''}
                          onChange={(e) =>
                            patchTask(t.id, {
                              dueDate: (e.target as HTMLInputElement).value || null,
                            })
                          }
                          class="rounded-lg border border-[#1F1F24] bg-black px-2 py-1 text-xs text-[#F4F4F5] focus:border-[#0A84FF] focus:outline-none"
                        />
                      </td>

                      <td class="px-3 py-3">
                        <button
                          type="button"
                          onClick={() =>
                            patchTask(t.id, { priority: nextPriority(t.priority) })
                          }
                          class={`rounded-full border px-2.5 py-0.5 text-[11px] capitalize ${priorityPillClass(
                            t.priority
                          )}`}
                        >
                          {t.priority}
                        </button>
                      </td>

                      <td class="px-3 py-3">{renderProgressCell(t)}</td>

                      <td class="px-3 py-3">
                        {t.goalTarget && t.goalTarget > 0 ? (
                          <span class="text-[11px] text-[#8E8E93]">Activa</span>
                        ) : addingGoalFor === t.id ? (
                          <div class="flex items-center gap-1">
                            <input
                              type="number"
                              min={1}
                              value={goalTargetInput}
                              onInput={(e) =>
                                setGoalTargetInput((e.target as HTMLInputElement).value)
                              }
                              class="w-14 rounded border border-[#1F1F24] bg-black px-1.5 py-0.5 text-xs text-white"
                            />
                            <button
                              type="button"
                              onClick={() => {
                                const target = Math.max(
                                  1,
                                  parseInt(goalTargetInput || '10', 10) || 10
                                );
                                patchTask(t.id, { goalTarget: target, goalCurrent: 0 });
                                setAddingGoalFor(null);
                              }}
                              class="rounded bg-[#0A84FF] px-1.5 py-0.5 text-[11px] text-white"
                            >
                              OK
                            </button>
                          </div>
                        ) : (
                          <button
                            type="button"
                            onClick={() => {
                              setGoalTargetInput('10');
                              setAddingGoalFor(t.id);
                            }}
                            title="Agregar meta numérica"
                            class="inline-flex h-6 w-6 items-center justify-center rounded-lg border border-[#1F1F24] bg-black text-[#8E8E93] hover:border-[#0A84FF] hover:text-white"
                          >
                            +
                          </button>
                        )}
                      </td>

                      <td class="px-3 py-3">
                        <input
                          type="text"
                          defaultValue={t.description}
                          placeholder="Agregar nota..."
                          onBlur={(e) => {
                            const val = (e.target as HTMLInputElement).value;
                            if (val !== t.description) {
                              patchTask(t.id, { description: val });
                            }
                          }}
                          class="w-40 rounded-lg border border-transparent bg-transparent px-2 py-1 text-xs text-[#F4F4F5] placeholder-[#8E8E93]/50 focus:border-[#1F1F24] focus:bg-black focus:outline-none"
                        />
                      </td>

                      <td class="px-3 py-3 text-right">
                        <button
                          type="button"
                          onClick={() => deleteTask(t.id)}
                          class="rounded-lg p-1.5 text-[#8E8E93] hover:bg-red-500/10 hover:text-red-400"
                        >
                          <IconTrash className="h-4 w-4" />
                        </button>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      )}

      {/* Subtasks & Details Drawer */}
      {drawerTask && (
        <div
          class="fixed inset-0 z-50 flex justify-end bg-black/75 backdrop-blur-xs"
          onClick={(e) => {
            if (e.target === e.currentTarget) setDrawerTaskId(null);
          }}
        >
          <div class="flex h-full w-full max-w-md flex-col border-l border-[#1F1F24] bg-[#0D0D0F] p-5 overflow-y-auto">
            <div class="flex items-start justify-between gap-3 border-b border-[#1F1F24] pb-4">
              <input
                type="text"
                value={drawerTask.title}
                onBlur={(e) =>
                  patchTask(drawerTask.id, {
                    title: (e.target as HTMLInputElement).value.trim() || drawerTask.title,
                  })
                }
                onInput={(e) => {
                  const val = (e.target as HTMLInputElement).value;
                  setTasks((prev) =>
                    prev.map((t) =>
                      t.id === drawerTask.id ? { ...t, title: val } : t
                    )
                  );
                }}
                class="flex-1 bg-transparent text-lg font-semibold text-white focus:outline-none"
              />
              <button
                type="button"
                onClick={() => setDrawerTaskId(null)}
                class="rounded-lg border border-[#1F1F24] px-2.5 py-1 text-xs text-[#8E8E93] hover:text-white"
              >
                Cerrar
              </button>
            </div>

            <div class="mt-4 space-y-4">
              <div class="grid grid-cols-2 gap-3">
                <div>
                  <label class="mb-1 block text-xs text-[#8E8E93]">Estado</label>
                  <select
                    value={drawerTask.status}
                    onChange={(e) =>
                      patchTask(drawerTask.id, {
                        status: (e.target as HTMLSelectElement).value,
                      })
                    }
                    class="w-full rounded-xl border border-[#1F1F24] bg-black px-3 py-2 text-xs text-white"
                  >
                    <option value="incompleto">Incompleto</option>
                    <option value="en_progreso">En progreso</option>
                    <option value="completado">Completado</option>
                  </select>
                </div>
                <div>
                  <label class="mb-1 block text-xs text-[#8E8E93]">Proyecto</label>
                  <select
                    value={drawerTask.projectId ?? ''}
                    onChange={(e) =>
                      patchTask(drawerTask.id, {
                        projectId: (e.target as HTMLSelectElement).value || null,
                      })
                    }
                    class="w-full rounded-xl border border-[#1F1F24] bg-black px-3 py-2 text-xs text-white"
                  >
                    <option value="">Sin proyecto</option>
                    {projects.map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.name}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              {goalsList.length > 0 && (
                <div>
                  <label class="mb-1 block text-xs text-[#8E8E93]">Meta vinculada</label>
                  <select
                    value={drawerTask.goalId ?? ''}
                    onChange={(e) => {
                      patchTask(drawerTask.id, {
                        goalId: (e.target as HTMLSelectElement).value || null,
                      });
                      invalidateCachePrefix('goals');
                    }}
                    class="w-full rounded-xl border border-[#1F1F24] bg-black px-3 py-2 text-xs text-white"
                  >
                    <option value="">Sin meta</option>
                    {goalsList.map((g) => (
                      <option key={g.id} value={g.id}>
                        🎯 {g.title}
                      </option>
                    ))}
                  </select>
                </div>
              )}

              <div>
                <label class="mb-1 block text-xs text-[#8E8E93]">Descripción</label>
                <textarea
                  rows={3}
                  defaultValue={drawerTask.description}
                  onBlur={(e) =>
                    patchTask(drawerTask.id, {
                      description: (e.target as HTMLTextAreaElement).value,
                    })
                  }
                  class="w-full rounded-xl border border-[#1F1F24] bg-black p-3 text-xs text-white focus:border-[#0A84FF] focus:outline-none"
                />
              </div>

              <div>
                <label class="mb-2 block text-xs font-medium text-[#8E8E93]">
                  Subtareas ({drawerTask.subtasks.filter((s) => s.completed).length}/
                  {drawerTask.subtasks.length})
                </label>
                <div class="space-y-1.5 mb-2.5">
                  {drawerTask.subtasks.map((s) => (
                    <div
                      key={s.id}
                      class="flex items-center justify-between gap-2 rounded-xl border border-[#1F1F24] bg-black px-3 py-2"
                    >
                      <label class="flex items-center gap-2.5 text-xs cursor-pointer flex-1">
                        <input
                          type="checkbox"
                          checked={s.completed}
                          onChange={(e) =>
                            toggleSubtask(
                              drawerTask.id,
                              s.id,
                              (e.target as HTMLInputElement).checked
                            )
                          }
                          class="accent-[#0A84FF]"
                        />
                        <span
                          class={
                            s.completed ? 'line-through text-[#8E8E93]' : 'text-[#F4F4F5]'
                          }
                        >
                          {s.title}
                        </span>
                      </label>
                      <button
                        type="button"
                        onClick={() => deleteSubtask(drawerTask.id, s.id)}
                        class="text-xs text-[#8E8E93] hover:text-red-400"
                      >
                        ×
                      </button>
                    </div>
                  ))}
                </div>

                <form onSubmit={addSubtask} class="flex gap-2">
                  <input
                    type="text"
                    value={newSubtaskTitle}
                    onInput={(e) =>
                      setNewSubtaskTitle((e.target as HTMLInputElement).value)
                    }
                    placeholder="Agregar subtarea..."
                    class="flex-1 rounded-xl border border-[#1F1F24] bg-black px-3 py-2 text-xs text-white focus:border-[#0A84FF] focus:outline-none"
                  />
                  <button
                    type="submit"
                    class="rounded-xl bg-[#0A84FF] px-3 py-2 text-xs font-medium text-white"
                  >
                    +
                  </button>
                </form>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
