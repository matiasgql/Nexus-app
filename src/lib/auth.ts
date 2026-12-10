import { betterAuth } from 'better-auth';
import { drizzleAdapter } from 'better-auth/adapters/drizzle';
import { getDb, schema } from '../db';
import type { Env } from '../env';

const PBKDF2_ITERATIONS = 100_000;

function toHex(bytes: Uint8Array): string {
  return Array.from(bytes)
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

function fromHex(hex: string): Uint8Array {
  const arr = new Uint8Array(hex.length / 2);
  for (let i = 0; i < arr.length; i++) {
    arr[i] = parseInt(hex.slice(i * 2, i * 2 + 2), 16);
  }
  return arr;
}

async function deriveKey(password: string, salt: Uint8Array): Promise<Uint8Array> {
  const enc = new TextEncoder();
  const baseKey = await crypto.subtle.importKey(
    'raw',
    enc.encode(password),
    { name: 'PBKDF2' },
    false,
    ['deriveBits']
  );
  const bits = await crypto.subtle.deriveBits(
    {
      name: 'PBKDF2',
      salt: salt.buffer as ArrayBuffer,
      iterations: PBKDF2_ITERATIONS,
      hash: 'SHA-256',
    },
    baseKey,
    256
  );
  return new Uint8Array(bits);
}

async function hashPassword(password: string): Promise<string> {
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const derived = await deriveKey(password, salt);
  return `pbkdf2:${PBKDF2_ITERATIONS}:${toHex(salt)}:${toHex(derived)}`;
}

async function verifyPassword({ hash, password }: { hash: string; password: string }): Promise<boolean> {
  const parts = hash.split(':');
  if (parts.length !== 4 || parts[0] !== 'pbkdf2') return false;
  const salt = fromHex(parts[2]);
  const expected = fromHex(parts[3]);
  const derived = await deriveKey(password, salt);
  if (derived.length !== expected.length) return false;
  let diff = 0;
  for (let i = 0; i < derived.length; i++) {
    diff |= derived[i] ^ expected[i];
  }
  return diff === 0;
}

export function createAuth(env: Env, requestUrl?: string) {
  const db = getDb(env);
  const origin = requestUrl ? new URL(requestUrl).origin : undefined;
  const baseURL = env.BETTER_AUTH_URL || origin || 'http://localhost:4321';
  const isProd = baseURL.startsWith('https://');

  const trustedOrigins = Array.from(
    new Set(
      [
        baseURL,
        origin,
        'http://localhost:4321',
        'http://127.0.0.1:4321',
        'capacitor://localhost',
        'http://localhost',
        'https://localhost',
      ].filter((v): v is string => Boolean(v))
    )
  );

  return betterAuth({
    database: drizzleAdapter(db, {
      provider: 'sqlite',
      schema: {
        user: schema.users,
        session: schema.sessions,
        account: schema.accounts,
        verification: schema.verifications,
      },
    }),
    secret: env.BETTER_AUTH_SECRET || 'dev-fallback-secret-change-in-production-32chars',
    baseURL,
    trustedOrigins,
    emailAndPassword: {
      enabled: true,
      autoSignIn: true,
      minPasswordLength: 8,
      password: {
        hash: hashPassword,
        verify: verifyPassword,
      },
    },
    user: {
      additionalFields: {
        role: {
          type: 'string',
          defaultValue: 'user',
          input: false,
        },
        themeMode: {
          type: 'string',
          defaultValue: 'dark',
          input: false,
        },
        accentColor: {
          type: 'string',
          defaultValue: '#0A84FF',
          input: false,
        },
      },
    },
    session: {
      expiresIn: 60 * 60 * 24 * 365, // 365 days
      updateAge: 60 * 60 * 24, // refresh daily on activity
      cookieCache: {
        enabled: true,
        maxAge: 60 * 15, // 15 min local validation without hitting D1
      },
    },
    advanced: {
      useSecureCookies: isProd,
      defaultCookieAttributes: {
        httpOnly: true,
        secure: isProd,
        sameSite: 'lax',
        path: '/',
        maxAge: 60 * 60 * 24 * 365,
      },
    },
  });
}

export type AuthInstance = ReturnType<typeof createAuth>;
