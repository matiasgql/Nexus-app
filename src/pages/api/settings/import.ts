import type { APIRoute } from 'astro';
import { z } from 'zod';
import { notes, projects, tasks } from '../../../db/schema';
import { errorJson, json } from '../../../lib/http';

const legacyTaskSchema = z.object({
  title: z.string().trim().min(1).max(200),
  description: z.string().max(4000).optional().nullable(),
  priority: z.string().optional().nullable(),
  status: z.string().optional().nullable(),
  dueDate: z.string().optional().nullable(),
  createdAt: z.string().optional().nullable(),
  goalCurrent: z.coerce.number().int().min(0).optional().nullable(),
  goalTarget: z.coerce.number().int().min(1).optional().nullable(),
  goalUnit: z.string().max(32).optional().nullable(),
  completed: z.boolean().optional(),
});

function normalizePriority(p?: string | null): 'alta' | 'media' | 'baja' {
  const val = (p ?? '').toLowerCase();
  if (val === 'alta' || val === 'high') return 'alta';
  if (val === 'baja' || val === 'low') return 'baja';
  return 'media';
}

function normalizeStatus(
  s?: string | null,
  completed?: boolean
): 'incompleto' | 'en_progreso' | 'completado' {
  if (completed === true) return 'completado';
  const val = (s ?? '').toLowerCase();
  if (val === 'completado' || val === 'completed' || val === 'done') return 'completado';
  if (val === 'en_progreso' || val === 'in_progress') return 'en_progreso';
  return 'incompleto';
}

export const POST: APIRoute = async ({ request, locals }) => {
  if (!locals.user) return errorJson('Unauthorized', 401);
  const userId = locals.user.id;

  let raw: unknown;
  try {
    raw = await request.json();
  } catch {
    return errorJson('Archivo JSON inválido', 400);
  }

  let rawTasks: unknown[] = [];
  let rawProjects: unknown[] = [];
  let rawNotes: unknown[] = [];

  if (Array.isArray(raw)) {
    rawTasks = raw;
  } else if (raw && typeof raw === 'object') {
    const obj = raw as Record<string, unknown>;
    if (Array.isArray(obj.tasks)) rawTasks = obj.tasks;
    if (Array.isArray(obj.projects)) rawProjects = obj.projects;
    if (Array.isArray(obj.notes)) rawNotes = obj.notes;
  } else {
    return errorJson('Formato JSON no reconocido', 400);
  }

  let importedTasks = 0;
  let importedProjects = 0;
  let importedNotes = 0;
  const now = new Date().toISOString();

  for (const rp of rawProjects) {
    if (!rp || typeof rp !== 'object') continue;
    const obj = rp as Record<string, unknown>;
    if (typeof obj.name !== 'string' || !obj.name.trim()) continue;
    await locals.db.insert(projects).values({
      id: crypto.randomUUID(),
      userId,
      name: obj.name.trim().slice(0, 80),
      color: typeof obj.color === 'string' && /^#[0-9a-fA-F]{6}$/.test(obj.color) ? obj.color : '#0A84FF',
      icon: typeof obj.icon === 'string' ? obj.icon.slice(0, 32) : 'folder',
      status: obj.status === 'archived' ? 'archived' : 'active',
      createdAt: now,
    });
    importedProjects++;
  }

  for (const rt of rawTasks) {
    const parsed = legacyTaskSchema.safeParse(rt);
    if (!parsed.success) continue;
    const t = parsed.data;
    const status = normalizeStatus(t.status, t.completed);
    await locals.db.insert(tasks).values({
      id: crypto.randomUUID(),
      userId,
      projectId: null,
      title: t.title,
      description: t.description ?? '',
      priority: normalizePriority(t.priority),
      status,
      dueDate: t.dueDate ? t.dueDate.slice(0, 10) : null,
      goalCurrent: t.goalTarget ? (t.goalCurrent ?? 0) : null,
      goalTarget: t.goalTarget ?? null,
      goalUnit: t.goalUnit ?? null,
      createdAt: t.createdAt ?? now,
      completedAt: status === 'completado' ? now : null,
    });
    importedTasks++;
  }

  for (const rn of rawNotes) {
    if (!rn || typeof rn !== 'object') continue;
    const obj = rn as Record<string, unknown>;
    if (typeof obj.title !== 'string' || !obj.title.trim()) continue;
    await locals.db.insert(notes).values({
      id: crypto.randomUUID(),
      userId,
      projectId: null,
      title: obj.title.trim().slice(0, 160),
      content: typeof obj.content === 'string' ? obj.content : '',
      pinned: Boolean(obj.pinned),
      updatedAt: now,
      createdAt: now,
    });
    importedNotes++;
  }

  return json({
    ok: true,
    imported: {
      tasks: importedTasks,
      projects: importedProjects,
      notes: importedNotes,
    },
  });
};
