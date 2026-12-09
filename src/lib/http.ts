import type { SessionUser } from '../env';

export function json(data: unknown, status = 200): Response {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
    },
  });
}

export function errorJson(message: string, status = 400, details?: unknown): Response {
  return json({ error: message, ...(details ? { details } : {}) }, status);
}

export function requireUser(locals: App.Locals): SessionUser {
  if (!locals.user) {
    throw new Response(JSON.stringify({ error: 'Unauthorized' }), {
      status: 401,
      headers: { 'Content-Type': 'application/json' },
    });
  }
  return locals.user;
}

export function requireAdmin(locals: App.Locals): SessionUser {
  const user = requireUser(locals);
  if (user.role !== 'admin') {
    throw new Response(JSON.stringify({ error: 'Forbidden: admin required' }), {
      status: 403,
      headers: { 'Content-Type': 'application/json' },
    });
  }
  return user;
}

export async function parseBody<T>(
  request: Request,
  schema: { safeParse: (input: unknown) => { success: true; data: T } | { success: false; error: { flatten: () => unknown } } }
): Promise<{ ok: true; data: T } | { ok: false; response: Response }> {
  let raw: unknown;
  try {
    raw = await request.json();
  } catch {
    return { ok: false, response: errorJson('Invalid JSON payload', 400) };
  }
  const parsed = schema.safeParse(raw);
  if (!parsed.success) {
    return {
      ok: false,
      response: errorJson('Validation failed', 400, parsed.error.flatten()),
    };
  }
  return { ok: true, data: parsed.data };
}
