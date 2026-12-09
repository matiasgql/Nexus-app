import type { APIRoute } from 'astro';
import { eq } from 'drizzle-orm';
import { z } from 'zod';
import { users } from '../../../db/schema';
import { errorJson, json, parseBody } from '../../../lib/http';

const appearanceSchema = z.object({
  themeMode: z.enum(['system', 'dark', 'light']).optional(),
  accentColor: z
    .string()
    .trim()
    .regex(/^#[0-9a-fA-F]{6}$/, 'Color HEX inválido')
    .optional(),
});

export const PATCH: APIRoute = async ({ request, locals }) => {
  if (!locals.user) return errorJson('Unauthorized', 401);
  const parsed = await parseBody(request, appearanceSchema);
  if (!parsed.ok) return parsed.response;

  const patch: Partial<typeof users.$inferInsert> = {
    ...(parsed.data.themeMode !== undefined ? { themeMode: parsed.data.themeMode } : {}),
    ...(parsed.data.accentColor !== undefined
      ? { accentColor: parsed.data.accentColor.toUpperCase() }
      : {}),
  };

  if (Object.keys(patch).length > 0) {
    await locals.db.update(users).set(patch).where(eq(users.id, locals.user.id));
  }

  return json({
    ok: true,
    themeMode: patch.themeMode ?? locals.user.themeMode,
    accentColor: patch.accentColor ?? locals.user.accentColor,
  });
};
