import type { APIRoute } from 'astro';
import { z } from 'zod';
import { healthDailySummaries, healthWorkouts } from '../../../db/schema';
import { authenticateApiKey } from '../../../lib/api-keys';
import { errorJson, json, parseBody } from '../../../lib/http';

const dailySummaryItem = z.object({
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  steps: z.number().int().min(0).nullable().optional(),
  sleepTotalMinutes: z.number().int().min(0).nullable().optional(),
  sleepDeepMinutes: z.number().int().min(0).nullable().optional(),
  sleepLightMinutes: z.number().int().min(0).nullable().optional(),
  sleepRemMinutes: z.number().int().min(0).nullable().optional(),
  sleepAwakeMinutes: z.number().int().min(0).nullable().optional(),
  hrAvg: z.number().min(0).nullable().optional(),
  hrMin: z.number().int().min(0).nullable().optional(),
  hrMax: z.number().int().min(0).nullable().optional(),
  hrResting: z.number().int().min(0).nullable().optional(),
  activeCalories: z.number().min(0).nullable().optional(),
  totalCalories: z.number().min(0).nullable().optional(),
  distanceMeters: z.number().min(0).nullable().optional(),
  spo2Avg: z.number().min(0).max(100).nullable().optional(),
  weightKg: z.number().min(20).max(400).nullable().optional(),
});

const workoutItem = z.object({
  externalId: z.string().trim().min(1).max(200),
  type: z.string().trim().min(1).max(80),
  startTime: z.string().trim().min(1),
  endTime: z.string().trim().min(1),
  durationMinutes: z.number().int().min(0),
  calories: z.number().min(0).nullable().optional(),
  distanceMeters: z.number().min(0).nullable().optional(),
  avgHr: z.number().int().min(0).nullable().optional(),
});

const ingestSchema = z.object({
  summaries: z.array(dailySummaryItem).max(120).default([]),
  workouts: z.array(workoutItem).max(200).default([]),
});

export const POST: APIRoute = async ({ request, locals }) => {
  // Accept either logged-in web session OR Bearer API Key from Android WorkManager
  let actor = locals.user;
  if (!actor) {
    actor = await authenticateApiKey(locals.db, request);
  }
  if (!actor) {
    return errorJson('Unauthorized: valid session or API key required', 401);
  }

  const parsed = await parseBody(request, ingestSchema);
  if (!parsed.ok) return parsed.response;

  const userId = actor.id;
  const now = new Date().toISOString();
  const { summaries, workouts } = parsed.data;

  for (const s of summaries) {
    await locals.db
      .insert(healthDailySummaries)
      .values({
        id: crypto.randomUUID(),
        userId,
        date: s.date,
        steps: s.steps ?? null,
        sleepTotalMinutes: s.sleepTotalMinutes ?? null,
        sleepDeepMinutes: s.sleepDeepMinutes ?? null,
        sleepLightMinutes: s.sleepLightMinutes ?? null,
        sleepRemMinutes: s.sleepRemMinutes ?? null,
        sleepAwakeMinutes: s.sleepAwakeMinutes ?? null,
        hrAvg: s.hrAvg ?? null,
        hrMin: s.hrMin ?? null,
        hrMax: s.hrMax ?? null,
        hrResting: s.hrResting ?? null,
        activeCalories: s.activeCalories ?? null,
        totalCalories: s.totalCalories ?? null,
        distanceMeters: s.distanceMeters ?? null,
        spo2Avg: s.spo2Avg ?? null,
        weightKg: s.weightKg ?? null,
        syncedAt: now,
      })
      .onConflictDoUpdate({
        target: [healthDailySummaries.userId, healthDailySummaries.date],
        set: {
          ...(s.steps !== undefined ? { steps: s.steps } : {}),
          ...(s.sleepTotalMinutes !== undefined
            ? { sleepTotalMinutes: s.sleepTotalMinutes }
            : {}),
          ...(s.sleepDeepMinutes !== undefined
            ? { sleepDeepMinutes: s.sleepDeepMinutes }
            : {}),
          ...(s.sleepLightMinutes !== undefined
            ? { sleepLightMinutes: s.sleepLightMinutes }
            : {}),
          ...(s.sleepRemMinutes !== undefined
            ? { sleepRemMinutes: s.sleepRemMinutes }
            : {}),
          ...(s.sleepAwakeMinutes !== undefined
            ? { sleepAwakeMinutes: s.sleepAwakeMinutes }
            : {}),
          ...(s.hrAvg !== undefined ? { hrAvg: s.hrAvg } : {}),
          ...(s.hrMin !== undefined ? { hrMin: s.hrMin } : {}),
          ...(s.hrMax !== undefined ? { hrMax: s.hrMax } : {}),
          ...(s.hrResting !== undefined ? { hrResting: s.hrResting } : {}),
          ...(s.activeCalories !== undefined ? { activeCalories: s.activeCalories } : {}),
          ...(s.totalCalories !== undefined ? { totalCalories: s.totalCalories } : {}),
          ...(s.distanceMeters !== undefined ? { distanceMeters: s.distanceMeters } : {}),
          ...(s.spo2Avg !== undefined ? { spo2Avg: s.spo2Avg } : {}),
          ...(s.weightKg !== undefined ? { weightKg: s.weightKg } : {}),
          syncedAt: now,
        },
      });
  }

  for (const w of workouts) {
    await locals.db
      .insert(healthWorkouts)
      .values({
        id: crypto.randomUUID(),
        userId,
        externalId: w.externalId,
        type: w.type,
        startTime: w.startTime,
        endTime: w.endTime,
        durationMinutes: w.durationMinutes,
        calories: w.calories ?? null,
        distanceMeters: w.distanceMeters ?? null,
        avgHr: w.avgHr ?? null,
      })
      .onConflictDoUpdate({
        target: [healthWorkouts.userId, healthWorkouts.externalId],
        set: {
          type: w.type,
          startTime: w.startTime,
          endTime: w.endTime,
          durationMinutes: w.durationMinutes,
          calories: w.calories ?? null,
          distanceMeters: w.distanceMeters ?? null,
          avgHr: w.avgHr ?? null,
        },
      });
  }

  return json({
    ok: true,
    syncedAt: now,
    summariesUpserted: summaries.length,
    workoutsUpserted: workouts.length,
  });
};
