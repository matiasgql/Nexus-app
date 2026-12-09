import type { APIRoute } from 'astro';
import { and, desc, eq } from 'drizzle-orm';
import { z } from 'zod';
import { apiKeys } from '../../../db/schema';
import { generateRawApiKey, hashApiKey } from '../../../lib/api-keys';
import { errorJson, json, parseBody } from '../../../lib/http';

const createKeySchema = z.object({
  label: z.string().trim().min(1).max(60).default('Android Health Connect'),
});

export const GET: APIRoute = async ({ locals }) => {
  if (!locals.user) return errorJson('Unauthorized', 401);
  const rows = await locals.db
    .select({
      id: apiKeys.id,
      label: apiKeys.label,
      prefix: apiKeys.prefix,
      lastUsedAt: apiKeys.lastUsedAt,
      createdAt: apiKeys.createdAt,
    })
    .from(apiKeys)
    .where(eq(apiKeys.userId, locals.user.id))
    .orderBy(desc(apiKeys.createdAt));

  return json({ apiKeys: rows });
};

export const POST: APIRoute = async ({ request, locals }) => {
  if (!locals.user) return errorJson('Unauthorized', 401);
  const parsed = await parseBody(request, createKeySchema);
  if (!parsed.ok) return parsed.response;

  const { rawKey, prefix } = generateRawApiKey();
  const keyHash = await hashApiKey(rawKey);
  const now = new Date().toISOString();

  const record = {
    id: crypto.randomUUID(),
    userId: locals.user.id,
    label: parsed.data.label,
    prefix,
    keyHash,
    lastUsedAt: null,
    createdAt: now,
  };

  await locals.db.insert(apiKeys).values(record);

  return json(
    {
      apiKey: {
        id: record.id,
        label: record.label,
        prefix: record.prefix,
        createdAt: record.createdAt,
      },
      plaintextKey: rawKey,
    },
    201
  );
};

export const DELETE: APIRoute = async ({ locals, url }) => {
  if (!locals.user) return errorJson('Unauthorized', 401);
  const id = url.searchParams.get('id');
  if (!id) return errorJson('Missing apiKey id', 400);

  await locals.db
    .delete(apiKeys)
    .where(and(eq(apiKeys.id, id), eq(apiKeys.userId, locals.user.id)));

  return json({ ok: true });
};
