import { defineMiddleware } from 'astro:middleware';
import { getDb } from './db';
import { createAuth } from './lib/auth';
import type { SessionUser, SessionRecord } from './env';

const PUBLIC_PAGE_PATHS = new Set(['/login', '/register']);

function isPublicPath(pathname: string): boolean {
  if (PUBLIC_PAGE_PATHS.has(pathname)) return true;
  if (pathname.startsWith('/api/auth/')) return true;
  if (pathname === '/api/health/ingest') return true;
  if (pathname.startsWith('/api/widgets/')) return true;
  if (
    pathname.startsWith('/_astro/') ||
    pathname.startsWith('/favicon') ||
    pathname === '/robots.txt'
  ) {
    return true;
  }
  return false;
}

export const onRequest = defineMiddleware(async (context, next) => {
  const { pathname } = context.url;
  const env = context.locals.runtime?.env;

  if (!env?.DB) {
    if (pathname.startsWith('/api/')) {
      return new Response(JSON.stringify({ error: 'Database binding DB unavailable' }), {
        status: 500,
        headers: { 'Content-Type': 'application/json' },
      });
    }
    return new Response('Database binding DB unavailable', { status: 500 });
  }

  context.locals.db = getDb(env);
  context.locals.auth = createAuth(env, context.request.url);
  context.locals.user = null;
  context.locals.session = null;

  try {
    const sessionRes = await context.locals.auth.api.getSession({
      headers: context.request.headers,
    });
    if (sessionRes?.user && sessionRes?.session) {
      context.locals.user = {
        id: sessionRes.user.id,
        name: sessionRes.user.name,
        email: sessionRes.user.email,
        emailVerified: Boolean(sessionRes.user.emailVerified),
        image: sessionRes.user.image ?? null,
        role: ((sessionRes.user as { role?: string }).role === 'admin' ? 'admin' : 'user'),
        themeMode: (((sessionRes.user as { themeMode?: string }).themeMode as 'system' | 'dark' | 'light') || 'dark'),
        accentColor: ((sessionRes.user as { accentColor?: string }).accentColor || '#0A84FF'),
        createdAt: new Date(sessionRes.user.createdAt),
        updatedAt: new Date(sessionRes.user.updatedAt),
      } satisfies SessionUser;

      context.locals.session = {
        id: sessionRes.session.id,
        userId: sessionRes.session.userId,
        token: sessionRes.session.token,
        expiresAt: new Date(sessionRes.session.expiresAt),
      } satisfies SessionRecord;
    }
  } catch (err) {
    console.error('Session resolution error:', err);
  }

  if (isPublicPath(pathname)) {
    if (PUBLIC_PAGE_PATHS.has(pathname) && context.locals.user) {
      return context.redirect('/');
    }
    return next();
  }

  if (!context.locals.user) {
    if (pathname.startsWith('/api/')) {
      return new Response(JSON.stringify({ error: 'Unauthorized' }), {
        status: 401,
        headers: { 'Content-Type': 'application/json' },
      });
    }
    return context.redirect('/login');
  }

  return next();
});
