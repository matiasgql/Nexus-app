import type { APIRoute } from 'astro';
import { and, desc, eq, gte, lte } from 'drizzle-orm';
import { z } from 'zod';
import {
  financeAccounts,
  financeCategories,
  financeTransactions,
  projects,
} from '../../../../db/schema';
import { todayIsoDate } from '../../../../lib/dates';
import {
  addMonthsIso,
  computeDefaultFirstBillingMonth,
  effectiveBillingMonth,
  ensureDefaultAccount,
} from '../../../../lib/finance';
import { errorJson, json, parseBody } from '../../../../lib/http';

const createTxSchema = z.object({
  type: z.enum(['expense', 'income', 'transfer']),
  amount: z.number().positive(),
  currency: z.string().trim().min(2).max(6).toUpperCase().optional(),
  accountId: z.string().trim().optional(),
  toAccountId: z.string().trim().nullable().optional(),
  categoryId: z.string().trim().nullable().optional(),
  projectId: z.string().trim().nullable().optional(),
  title: z.string().trim().min(1).max(160),
  notes: z.string().max(1000).nullable().optional(),
  paymentMethod: z
    .enum(['debit', 'credit', 'transfer', 'cash', 'qr', 'other'])
    .optional(),
  tags: z.array(z.string().trim().max(32)).max(10).optional(),
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
  firstBillingMonth: z.string().regex(/^\d{4}-\d{2}$/).optional(),
  installments: z.number().int().min(1).max(48).optional(),
});

function serverErrorResponse(err: unknown): Response {
  const message = err instanceof Error ? err.message : String(err);
  const stack = err instanceof Error ? err.stack : undefined;
  console.error('Finance transactions error:', message, stack);
  return new Response(JSON.stringify({ error: message, stack }), {
    status: 500,
    headers: { 'Content-Type': 'application/json; charset=utf-8' },
  });
}

export const GET: APIRoute = async ({ locals, url }) => {
  try {
    if (!locals.user) return errorJson('Unauthorized', 401);
    const userId = locals.user.id;

    const month = url.searchParams.get('month');
    const from = url.searchParams.get('from');
    const to = url.searchParams.get('to');
    const accountId = url.searchParams.get('accountId');
    const categoryId = url.searchParams.get('categoryId');
    const projectId = url.searchParams.get('projectId');
    const type = url.searchParams.get('type');
    const q = url.searchParams.get('q')?.trim().toLowerCase() ?? '';

    const conditions = [eq(financeTransactions.userId, userId)];
    if (!month) {
      if (from) conditions.push(gte(financeTransactions.date, from));
      if (to) conditions.push(lte(financeTransactions.date, to));
    }
    if (accountId) conditions.push(eq(financeTransactions.accountId, accountId));
    if (categoryId) conditions.push(eq(financeTransactions.categoryId, categoryId));
    if (projectId) conditions.push(eq(financeTransactions.projectId, projectId));
    if (type === 'expense' || type === 'income' || type === 'transfer') {
      conditions.push(eq(financeTransactions.type, type));
    }

    let rows = await locals.db
      .select()
      .from(financeTransactions)
      .where(and(...conditions))
      .orderBy(desc(financeTransactions.date), desc(financeTransactions.createdAt))
      .limit(1000);

    if (month && /^\d{4}-\d{2}$/.test(month)) {
      rows = rows.filter((r) => effectiveBillingMonth(r) === month);
    }

    if (q) {
      rows = rows.filter(
        (r) =>
          r.title.toLowerCase().includes(q) ||
          (r.notes ?? '').toLowerCase().includes(q) ||
          r.tags.toLowerCase().includes(q)
      );
    }

    return json({
      transactions: rows.slice(0, 500).map((r) => ({
        ...r,
        tags: (() => {
          try {
            return JSON.parse(r.tags) as string[];
          } catch {
            return [];
          }
        })(),
      })),
    });
  } catch (err) {
    return serverErrorResponse(err);
  }
};

export const POST: APIRoute = async ({ request, locals }) => {
  try {
    if (!locals.user) return errorJson('Unauthorized', 401);
    const userId = locals.user.id;
    const parsed = await parseBody(request, createTxSchema);
    if (!parsed.ok) return parsed.response;

    const d = parsed.data;
    let accountRow: typeof financeAccounts.$inferSelect | null = null;
    if (d.accountId) {
      const found = await locals.db
        .select()
        .from(financeAccounts)
        .where(
          and(eq(financeAccounts.id, d.accountId), eq(financeAccounts.userId, userId))
        )
        .limit(1);
      accountRow = found[0] ?? null;
    }
    if (!accountRow) {
      accountRow = await ensureDefaultAccount(locals.db, userId);
    }

    let resolvedToAccountId: string | null = null;
    if (d.type === 'transfer') {
      if (!d.toAccountId || d.toAccountId === accountRow.id) {
        return errorJson('Seleccioná una cuenta destino válida para transferir.', 400);
      }
      const dest = await locals.db
        .select()
        .from(financeAccounts)
        .where(
          and(eq(financeAccounts.id, d.toAccountId), eq(financeAccounts.userId, userId))
        )
        .limit(1);
      if (!dest.length) return errorJson('Cuenta destino no encontrada.', 404);
      resolvedToAccountId = dest[0].id;
    }

    let resolvedCategoryId: string | null = null;
    if (d.type !== 'transfer' && d.categoryId && d.categoryId.trim() !== '') {
      const catFound = await locals.db
        .select({ id: financeCategories.id })
        .from(financeCategories)
        .where(
          and(
            eq(financeCategories.id, d.categoryId.trim()),
            eq(financeCategories.userId, userId)
          )
        )
        .limit(1);
      resolvedCategoryId = catFound[0]?.id ?? null;
    }

    let resolvedProjectId: string | null = null;
    if (d.projectId && d.projectId.trim() !== '') {
      const projFound = await locals.db
        .select({ id: projects.id })
        .from(projects)
        .where(and(eq(projects.id, d.projectId.trim()), eq(projects.userId, userId)))
        .limit(1);
      resolvedProjectId = projFound[0]?.id ?? null;
    }

    const baseDate = d.date ?? todayIsoDate();
    const isCredit = accountRow.type === 'credit' && d.type === 'expense';
    const firstBilling = isCredit
      ? d.firstBillingMonth ??
        computeDefaultFirstBillingMonth(
          baseDate,
          accountRow.closingDay,
          accountRow.dueDay
        )
      : baseDate.slice(0, 7);

    const currency = d.currency ?? accountRow.currency ?? 'ARS';
    const tagsList = d.tags ?? [];
    const tagsJson = JSON.stringify(tagsList);
    const notesVal = d.notes && d.notes.trim() !== '' ? d.notes.trim() : null;
    const now = new Date().toISOString();
    const installments =
      d.type === 'expense' && d.installments && d.installments > 1 ? d.installments : 1;

    if (installments > 1) {
      const groupId = crypto.randomUUID();
      const perInstallment = +(d.amount / installments).toFixed(2);
      const rowsToInsert: Array<typeof financeTransactions.$inferInsert> = [];

      for (let i = 1; i <= installments; i++) {
        const bm = addMonthsIso(`${firstBilling}-01`, i - 1).slice(0, 7);
        rowsToInsert.push({
          id: crypto.randomUUID(),
          userId,
          type: d.type,
          amount: perInstallment,
          currency,
          accountId: accountRow.id,
          toAccountId: null,
          categoryId: resolvedCategoryId,
          projectId: resolvedProjectId,
          title: d.title,
          notes: notesVal,
          paymentMethod: d.paymentMethod ?? 'credit',
          tags: tagsJson,
          date: addMonthsIso(baseDate, i - 1),
          billingMonth: bm,
          isPaid: !isCredit,
          installmentGroupId: groupId,
          installmentCurrent: i,
          installmentTotal: installments,
          createdAt: now,
        });
      }

      const stmts = rowsToInsert.map((row) =>
        locals.db.insert(financeTransactions).values(row)
      );
      await locals.db.batch(stmts as [typeof stmts[0], ...typeof stmts]);

      return json(
        {
          transactions: rowsToInsert.map((r) => ({ ...r, tags: tagsList })),
        },
        201
      );
    }

    const item: typeof financeTransactions.$inferInsert = {
      id: crypto.randomUUID(),
      userId,
      type: d.type,
      amount: +d.amount.toFixed(2),
      currency,
      accountId: accountRow.id,
      toAccountId: resolvedToAccountId,
      categoryId: resolvedCategoryId,
      projectId: resolvedProjectId,
      title: d.title,
      notes: notesVal,
      paymentMethod:
        d.paymentMethod ??
        (d.type === 'transfer' ? 'transfer' : isCredit ? 'credit' : 'debit'),
      tags: tagsJson,
      date: baseDate,
      billingMonth: firstBilling,
      isPaid: !isCredit,
      installmentGroupId: null,
      installmentCurrent: null,
      installmentTotal: null,
      createdAt: now,
    };

    await locals.db.insert(financeTransactions).values(item);
    return json({ transaction: { ...item, tags: tagsList } }, 201);
  } catch (err) {
    return serverErrorResponse(err);
  }
};
