import { eq } from 'drizzle-orm';
import type { AppDb } from '../db';
import { apiKeys, users } from '../db/schema';
import type { SessionUser } from '../env';

export async function hashApiKey(rawKey: string): Promise<string> {
  const data = new TextEncoder().encode(rawKey);
  const digest = await crypto.subtle.digest('SHA-256', data);
  return Array.from(new Uint8Array(digest))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

export function generateRawApiKey(): { rawKey: string; prefix: string } {
  const bytes = crypto.getRandomValues(new Uint8Array(32));
  const hex = Array.from(bytes)
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
  const rawKey = `nxs_${hex}`;
  return { rawKey, prefix: rawKey.slice(0, 12) };
}

export async function authenticateApiKey(
  db: AppDb,
  request: Request
): Promise<SessionUser | null> {
  const header = request.headers.get('authorization') || request.headers.get('x-api-key');
  if (!header) return null;

  const token = header.startsWith('Bearer ') ? header.slice(7).trim() : header.trim();
  if (!token.startsWith('nxs_')) return null;

  const keyHash = await hashApiKey(token);
  const rows = await db
    .select({
      keyId: apiKeys.id,
      user: users,
    })
    .from(apiKeys)
    .innerJoin(users, eq(apiKeys.userId, users.id))
    .where(eq(apiKeys.keyHash, keyHash))
    .limit(1);

  if (!rows.length) return null;

  const now = new Date().toISOString();
  await db.update(apiKeys).set({ lastUsedAt: now }).where(eq(apiKeys.id, rows[0].keyId));

  const u = rows[0].user;
  return {
    id: u.id,
    name: u.name,
    email: u.email,
    emailVerified: u.emailVerified,
    image: u.image,
    role: (u.role as 'admin' | 'user') || 'user',
    themeMode: (u.themeMode as 'system' | 'dark' | 'light') || 'dark',
    accentColor: u.accentColor || '#0A84FF',
    createdAt: u.createdAt,
    updatedAt: u.updatedAt,
  };
}
