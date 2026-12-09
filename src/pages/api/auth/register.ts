import type { APIRoute } from 'astro';
import { count, eq } from 'drizzle-orm';
import { z } from 'zod';
import { inviteCodes, users } from '../../../db/schema';
import { ensureDefaultFinanceCategories } from '../../../lib/finance';
import { errorJson, parseBody } from '../../../lib/http';

const registerSchema = z.object({
  name: z.string().trim().min(2, 'Nombre muy corto').max(80),
  email: z.string().trim().email('Email inválido').toLowerCase(),
  password: z.string().min(8, 'La contraseña debe tener al menos 8 caracteres').max(128),
  inviteCode: z.string().trim().optional(),
});

export const POST: APIRoute = async ({ request, locals }) => {
  const parsed = await parseBody(request, registerSchema);
  if (!parsed.ok) return parsed.response;

  const { name, email, password, inviteCode } = parsed.data;
  const db = locals.db;
  const env = locals.runtime.env;

  const existingEmail = await db
    .select({ id: users.id })
    .from(users)
    .where(eq(users.email, email))
    .limit(1);

  if (existingEmail.length > 0) {
    return errorJson('Ya existe una cuenta registrada con ese email.', 409);
  }

  const [{ totalUsers }] = await db.select({ totalUsers: count() }).from(users);
  const adminRows = await db
    .select({ id: users.id })
    .from(users)
    .where(eq(users.role, 'admin'))
    .limit(1);
  const hasAdmin = adminRows.length > 0;
  const configuredAdminEmail = env.ADMIN_EMAIL?.trim().toLowerCase();

  const isBootstrapAdmin =
    totalUsers === 0 || (!hasAdmin && Boolean(configuredAdminEmail && email === configuredAdminEmail));

  let matchedInviteId: string | null = null;

  if (!isBootstrapAdmin) {
    const codeNormalized = inviteCode?.trim().toUpperCase();
    if (!codeNormalized) {
      return errorJson('Se requiere un código de invitación válido para registrarse.', 403);
    }

    const inviteRows = await db
      .select()
      .from(inviteCodes)
      .where(eq(inviteCodes.code, codeNormalized))
      .limit(1);

    if (inviteRows.length === 0) {
      return errorJson('Código de invitación inválido.', 403);
    }

    const invite = inviteRows[0];
    if (invite.usedBy || invite.usedAt) {
      return errorJson('Este código de invitación ya fue utilizado.', 403);
    }
    if (invite.expiresAt && new Date(invite.expiresAt).getTime() < Date.now()) {
      return errorJson('Este código de invitación expiró.', 403);
    }
    matchedInviteId = invite.id;
  }

  // Create user & session cookie via Better Auth internal API
  const signUpResponse = await locals.auth.api.signUpEmail({
    body: {
      name,
      email,
      password,
    },
    headers: request.headers,
    asResponse: true,
  });

  if (!signUpResponse.ok) {
    return signUpResponse;
  }

  const createdUserRows = await db
    .select({ id: users.id })
    .from(users)
    .where(eq(users.email, email))
    .limit(1);

  const createdUserId = createdUserRows[0]?.id;

  if (createdUserId) {
    await ensureDefaultFinanceCategories(db, createdUserId);
    if (isBootstrapAdmin) {
      await db.update(users).set({ role: 'admin' }).where(eq(users.id, createdUserId));
    }
    if (matchedInviteId) {
      await db
        .update(inviteCodes)
        .set({
          usedBy: createdUserId,
          usedAt: new Date().toISOString(),
        })
        .where(eq(inviteCodes.id, matchedInviteId));
    }
  }

  return signUpResponse;
};
