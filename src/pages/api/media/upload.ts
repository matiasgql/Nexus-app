import type { APIRoute } from 'astro';
import { z } from 'zod';
import { mediaAssets } from '../../../db/schema';
import { errorJson, json, parseBody } from '../../../lib/http';

const uploadSchema = z.object({
  mimeType: z.enum(['image/webp', 'image/jpeg', 'image/png']),
  dataBase64: z.string().min(16).max(450_000),
  width: z.number().int().min(1).max(4000).nullable().optional(),
  height: z.number().int().min(1).max(4000).nullable().optional(),
});

const MAX_BYTES = 300 * 1024;

export const POST: APIRoute = async ({ request, locals }) => {
  if (!locals.user) return errorJson('Unauthorized', 401);
  const parsed = await parseBody(request, uploadSchema);
  if (!parsed.ok) return parsed.response;

  const cleanB64 = parsed.data.dataBase64.replace(/^data:[^;]+;base64,/, '');
  const estimatedBytes = Math.floor((cleanB64.length * 3) / 4);
  if (estimatedBytes > MAX_BYTES) {
    return errorJson('La imagen comprimida supera el límite de 300 KB', 413);
  }

  const id = crypto.randomUUID();
  const now = new Date().toISOString();

  await locals.db.insert(mediaAssets).values({
    id,
    userId: locals.user.id,
    mimeType: parsed.data.mimeType,
    dataBase64: cleanB64,
    width: parsed.data.width ?? null,
    height: parsed.data.height ?? null,
    createdAt: now,
  });

  return json({ id, url: `/api/media/${id}` }, 201);
};
