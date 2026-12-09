import type { APIRoute } from 'astro';
import { asc, eq } from 'drizzle-orm';
import { z } from 'zod';
import { financeAccounts, financeTransactions } from '../../../../db/schema';
import { computeAccountBalances } from '../../../../lib/finance';
import { errorJson, json, parseBody } from '../../../../lib/http';

const createAccountSchema = z.object({
  name: z.string().trim().min(1).max(60),
  type: z.enum(['bank', 'cash', 'wallet', 'savings', 'credit']).default('bank'),
  currency: z.string().trim().min(2).max(6).toUpperCase().default('ARS'),
  initialBalance: z.number().default(0),
  color: z.string().trim().regex(/^#[0-9a-fA-F]{6}$/).optional(),
  icon: z.string().trim().max(32).optional(),
  closingDay: z.number().int().min(1).max(31).nullable().optional(),
  dueDay: z.number().int().min(1).max(31).nullable().optional(),
  creditLimit: z.number().min(0).nullable().optional(),
  defaultPayFromAccountId: z.string().trim().nullable().optional(),
});

export const GET: APIRoute = async ({ locals, url }) => {
  if (!locals.user) return errorJson('Unauthorized', 401);
  const userId = locals.user.id;
  const month = url.searchParams.get('month') ?? undefined;

  const [accounts, transactions] = await Promise.all([
    locals.db
      .select()
      .from(financeAccounts)
      .where(eq(financeAccounts.userId, userId))
      .orderBy(asc(financeAccounts.createdAt)),
    locals.db
      .select()
      .from(financeTransactions)
      .where(eq(financeTransactions.userId, userId)),
  ]);

  return json({ accounts: computeAccountBalances(accounts, transactions, month) });
};

export const POST: APIRoute = async ({ request, locals }) => {
  if (!locals.user) return errorJson('Unauthorized', 401);
  const parsed = await parseBody(request, createAccountSchema);
  if (!parsed.ok) return parsed.response;

  const d = parsed.data;
  const isCredit = d.type === 'credit';
  const item = {
    id: crypto.randomUUID(),
    userId: locals.user.id,
    name: d.name,
    type: d.type,
    currency: d.currency,
    initialBalance: isCredit ? 0 : d.initialBalance,
    color: d.color ?? '#0A84FF',
    icon: d.icon ?? (isCredit ? 'credit-card' : 'wallet'),
    closingDay: isCredit ? (d.closingDay ?? null) : null,
    dueDay: isCredit ? (d.dueDay ?? null) : null,
    creditLimit: isCredit ? (d.creditLimit ?? null) : null,
    defaultPayFromAccountId: isCredit ? (d.defaultPayFromAccountId || null) : null,
    archived: false,
    createdAt: new Date().toISOString(),
  };

  await locals.db.insert(financeAccounts).values(item);
  return json({ account: { ...item, currentBalance: item.initialBalance } }, 201);
};
