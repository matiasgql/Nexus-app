import type { APIRoute } from 'astro';
import { errorJson } from '../../../lib/http';

export const ALL: APIRoute = async ({ request, locals, url }) => {
  // Block direct public Better Auth sign-up; all sign-ups must go through /api/auth/register
  if (url.pathname.endsWith('/sign-up/email') && request.method === 'POST') {
    return errorJson('Registro público deshabilitado. Usá un código de invitación.', 403);
  }
  return locals.auth.handler(request);
};
