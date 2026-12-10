import type { APIRoute } from 'astro';
import { and, asc, eq } from 'drizzle-orm';
import { z } from 'zod';
import { subtasks, tasks } from '../../../db/schema';
import { errorJson, json, parseBody } from '../../../lib/http';

const updateTaskSchema = z.object({
  title: z.string().trim().min(1).max(200).optional(),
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

export const PATCH: APIRoute = async ({ params, request, locals }) => {
  if (!locals.user) return errorJson('Unauthorized', 401);
  const id = params.id;
  if (!id) return errorJson('Missing task id', 400);

  const parsed = await parseBody(request, updateTaskSchema);
  if (!parsed.ok) return parsed.response;

  const existing = await locals.db
    .select()
    .from(tasks)
    .where(and(eq(tasks.id, id), eq(tasks.userId, locals.user.id)))
    .limit(1);

  if (!existing.length) return errorJson('Task not found', 404);

  const cur = existing[0];
  const d = parsed.data;

  let nextStatus = d.status ?? cur.status;
  const nextGoalTarget = d.goalTarget !== undefined ? d.goalTarget : cur.goalTarget;
  let nextGoalCurrent = d.goalCurrent !== undefined ? d.goalCurrent : cur.goalCurrent;

  // If goalTarget is explicitly cleared to null, also clear goalCurrent & goalUnit
  let nextGoalUnit = d.goalUnit !== undefined ? d.goalUnit : cur.goalUnit;
  if (d.goalTarget === null) {
    nextGoalCurrent = null;
    nextGoalUnit = null;
  } else if (nextGoalTarget && nextGoalTarget > 0) {
    nextGoalCurrent = Math.max(0, nextGoalCurrent ?? 0);
    if (d.goalCurrent !== undefined && d.status === undefined) {
      if (nextGoalCurrent >= nextGoalTarget) {
        nextStatus = 'completado';
      } else if (cur.status === 'completado' && nextGoalCurrent < nextGoalTarget) {
        nextStatus = 'incompleto';
      }
    }
  }

  const nextCompletedAt =
    nextStatus === 'completado'
      ? cur.completedAt ?? new Date().toISOString()
      : null;

  const patch = {
    title: d.title ?? cur.title,
    description: d.description ?? cur.description,
    projectId: d.projectId !== undefined ? d.projectId : cur.projectId,
    priority: d.priority ?? cur.priority,
    status: nextStatus,
    dueDate: d.dueDate !== undefined ? d.dueDate : cur.dueDate,
    goalCurrent: nextGoalCurrent,
    goalTarget: nextGoalTarget,
    goalUnit: nextGoalUnit,
    completedAt: nextCompletedAt,
  };

  await locals.db
    .update(tasks)
    .set(patch)
    .where(and(eq(tasks.id, id), eq(tasks.userId, locals.user.id)));

  const subs = await locals.db
    .select()
    .from(subtasks)
    .where(and(eq(subtasks.taskId, id), eq(subtasks.userId, locals.user.id)))
    .orderBy(asc(subtasks.position));

  return json({ task: { ...cur, ...patch, subtasks: subs } });
};

export const DELETE: APIRoute = async ({ params, locals }) => {
  if (!locals.user) return errorJson('Unauthorized', 401);
  const id = params.id;
  if (!id) return errorJson('Missing task id', 400);

  await locals.db
    .delete(tasks)
    .where(and(eq(tasks.id, id), eq(tasks.userId, locals.user.id)));

  return json({ ok: true });
};
