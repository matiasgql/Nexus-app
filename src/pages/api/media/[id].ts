import type { APIRoute } from 'astro';
import { and, eq } from 'drizzle-orm';
import { mediaAssets } from '../../../db/schema';
import { errorJson } from '../../../lib/http';

export const GET: APIRoute = async ({ params, locals }) => {
  if (!locals.user) return errorJson('Unauthorized', 401);
  const id = params.id;
  if (!id) return errorJson('Missing media id', 400);

  const [row] = await locals.db
    .select({
      mimeType: mediaAssets.mimeType,
      dataBase64: mediaAssets.dataBase64,
    })
    .from(mediaAssets)
    .where(and(eq(mediaAssets.id, id), eq(mediaAssets.userId, locals.user.id)))
    .limit(1);

  if (!row) return errorJson('Not found', 404);

  const binary = atob(row.dataBase64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }

  return new Response(bytes, {
    status: 200,
    headers: {
      'Content-Type': row.mimeType,
      'Cache-Control': 'private, max-age=31536000, immutable',
    },
  });
};
