/// <reference types="astro/client" />
/// <reference types="@cloudflare/workers-types" />

import type { AppDb } from './db';
import type { AuthInstance } from './lib/auth';

export interface Env {
  DB: D1Database;
  BETTER_AUTH_SECRET: string;
  BETTER_AUTH_URL?: string;
  ADMIN_EMAIL?: string;
}

export interface SessionUser {
  id: string;
  name: string;
  email: string;
  emailVerified: boolean;
  image?: string | null;
  role: 'admin' | 'user';
  themeMode: 'system' | 'dark' | 'light';
  accentColor: string;
  createdAt: Date;
  updatedAt: Date;
}

export interface SessionRecord {
  id: string;
  userId: string;
  token: string;
  expiresAt: Date;
}

declare global {
  namespace App {
    interface Locals {
      runtime: {
        env: Env;
        cf?: IncomingRequestCfProperties;
        ctx?: ExecutionContext;
      };
      db: AppDb;
      auth: AuthInstance;
      user: SessionUser | null;
      session: SessionRecord | null;
    }
  }
}
