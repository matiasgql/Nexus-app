import type { APIRoute } from 'astro';
import { count } from 'drizzle-orm';
import { users } from '../../../db/schema';
import { json } from '../../../lib/http';

export const GET: APIRoute = async ({ locals }) => {
  const [{ totalUsers }] = await locals.db.select({ totalUsers: count() }).from(users);
  return json({ needsBootstrap: totalUsers === 0 });
};
