import type { APIRoute } from 'astro';
import { and, desc, eq, isNull } from 'drizzle-orm';
import { z } from 'zod';
import { inviteCodes, users } from '../../../db/schema';
import { errorJson, json, parseBody } from '../../../lib/http';

const createInviteSchema = z.object({
  expiresInDays: z.number().int().min(1).max(90).optional(),
});

function generateInviteCode(): string {
  const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  const bytes = crypto.getRandomValues(new Uint8Array(8));
  let code = 'NXS-';
  for (let i = 0; i < 8; i++) {
    code += alphabet[bytes[i] % alphabet.length];
    if (i === 3) code += '-';
  }
  return code;
}

export const GET: APIRoute = async ({ locals }) => {
  if (!locals.user) return errorJson('Unauthorized', 401);
  if (locals.user.role !== 'admin') return errorJson('Forbidden: admin required', 403);

  const [inviteRows, userRows] = await Promise.all([
    locals.db.select().from(inviteCodes).orderBy(desc(inviteCodes.createdAt)),
    locals.db
      .select({
        id: users.id,
        name: users.name,
        email: users.email,
        role: users.role,
        createdAt: users.createdAt,
      })
      .from(users)
      .orderBy(desc(users.createdAt)),
  ]);

  return json({ invites: inviteRows, users: userRows });
};

export const POST: APIRoute = async ({ request, locals }) => {
  if (!locals.user) return errorJson('Unauthorized', 401);
  if (locals.user.role !== 'admin') return errorJson('Forbidden: admin required', 403);

  const parsed = await parseBody(request, createInviteSchema);
  if (!parsed.ok) return parsed.response;

  const days = parsed.data.expiresInDays ?? 14;
  const now = new Date();
  const expiresAt = new Date(now.getTime() + days * 86_400_000).toISOString();

  const invite = {
    id: crypto.randomUUID(),
    code: generateInviteCode(),
    createdBy: locals.user.id,
    usedBy: null,
    usedAt: null,
    expiresAt,
    createdAt: now.toISOString(),
  };

  await locals.db.insert(inviteCodes).values(invite);
  return json({ invite }, 201);
};

export const DELETE: APIRoute = async ({ locals, url }) => {
  if (!locals.user) return errorJson('Unauthorized', 401);
  if (locals.user.role !== 'admin') return errorJson('Forbidden: admin required', 403);

  const id = url.searchParams.get('id');
  if (!id) return errorJson('Missing invite id', 400);

  await locals.db
    .delete(inviteCodes)
    .where(and(eq(inviteCodes.id, id), isNull(inviteCodes.usedBy)));

  return json({ ok: true });
};
