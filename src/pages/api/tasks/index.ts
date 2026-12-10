import type { APIRoute } from 'astro';
import { asc, desc, eq } from 'drizzle-orm';
import { z } from 'zod';
import { subtasks, tasks } from '../../../db/schema';
import { errorJson, json, parseBody } from '../../../lib/http';

const createTaskSchema = z.object({
  title: z.string().trim().min(1).max(200),
  description: z.string().max(4000).optional(),
  projectId: z.string().trim().nullable().optional(),
  priority: z.enum(['alta', 'media', 'baja']).optional(),
  status: z.enum(['incompleto', 'en_progreso', 'completado']).optional(),
  dueDate: z.string().trim().nullable().optional(),
  goalId: z.string().trim().nullable().optional(),
  goalCurrent: z.number().int().min(0).nullable().optional(),
  goalTarget: z.number().int().min(1).nullable().optional(),
  goalUnit: z.string().trim().max(32).nullable().optional(),
});

export const GET: APIRoute = async ({ locals }) => {
  if (!locals.user) return errorJson('Unauthorized', 401);
  const userId = locals.user.id;

  const [taskRows, subtaskRows] = await Promise.all([
    locals.db
      .select()
      .from(tasks)
      .where(eq(tasks.userId, userId))
      .orderBy(desc(tasks.createdAt)),
    locals.db
      .select()
      .from(subtasks)
      .where(eq(subtasks.userId, userId))
      .orderBy(asc(subtasks.position)),
  ]);

  const subByTask = new Map<string, typeof subtaskRows>();
  for (const s of subtaskRows) {
    const list = subByTask.get(s.taskId) ?? [];
    list.push(s);
    subByTask.set(s.taskId, list);
  }

  const enriched = taskRows.map((t) => ({
    ...t,
    subtasks: subByTask.get(t.id) ?? [],
  }));

  return json({ tasks: enriched });
};

export const POST: APIRoute = async ({ request, locals }) => {
  if (!locals.user) return errorJson('Unauthorized', 401);
  const parsed = await parseBody(request, createTaskSchema);
  if (!parsed.ok) return parsed.response;

  const data = parsed.data;
  const now = new Date().toISOString();
  const status = data.status ?? 'incompleto';

  const item = {
    id: crypto.randomUUID(),
    userId: locals.user.id,
    projectId: data.projectId ?? null,
    title: data.title,
    description: data.description ?? '',
    priority: data.priority ?? ('media' as const),
    status,
    dueDate: data.dueDate ?? null,
    goalId: data.goalId ?? null,
    goalCurrent: data.goalTarget ? (data.goalCurrent ?? 0) : null,
    goalTarget: data.goalTarget ?? null,
    goalUnit: data.goalUnit ?? null,
    createdAt: now,
    completedAt: status === 'completado' ? now : null,
  };

  await locals.db.insert(tasks).values(item);
  return json({ task: { ...item, subtasks: [] } }, 201);
};
