import type { APIRoute } from 'astro';
import { and, eq } from 'drizzle-orm';
import { z } from 'zod';
import { financeAccounts, financeTransactions, projects } from '../../../../db/schema';
import { errorJson, json, parseBody } from '../../../../lib/http';

const updateTxSchema = z.object({
  type: z.enum(['expense', 'income', 'transfer']).optional(),
  amount: z.number().positive().optional(),
  accountId: z.string().trim().optional(),
  toAccountId: z.string().trim().nullable().optional(),
  categoryId: z.string().trim().nullable().optional(),
  projectId: z.string().trim().nullable().optional(),
  title: z.string().trim().min(1).max(160).optional(),
  notes: z.string().max(1000).nullable().optional(),
  paymentMethod: z
    .enum(['debit', 'credit', 'transfer', 'cash', 'qr', 'other'])
    .optional(),
  tags: z.array(z.string().trim().max(32)).max(10).optional(),
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
  billingMonth: z.string().regex(/^\d{4}-\d{2}$/).nullable().optional(),
  isPaid: z.boolean().optional(),
});

function serverErrorResponse(err: unknown): Response {
  const message = err instanceof Error ? err.message : String(err);
  return new Response(JSON.stringify({ error: message }), {
    status: 500,
    headers: { 'Content-Type': 'application/json; charset=utf-8' },
  });
}

export const PATCH: APIRoute = async ({ params, request, locals }) => {
  try {
    if (!locals.user) return errorJson('Unauthorized', 401);
    const id = params.id;
    if (!id) return errorJson('Missing transaction id', 400);

    const parsed = await parseBody(request, updateTxSchema);
    if (!parsed.ok) return parsed.response;

    const existing = await locals.db
      .select()
      .from(financeTransactions)
      .where(
        and(eq(financeTransactions.id, id), eq(financeTransactions.userId, locals.user.id))
      )
      .limit(1);

    if (!existing.length) return errorJson('Transaction not found', 404);

    const current = existing[0];
    const d = parsed.data;

    let nextCurrency = current.currency;
    let nextAccountId = current.accountId;

    if (d.accountId !== undefined && d.accountId !== '') {
      const accRows = await locals.db
        .select()
        .from(financeAccounts)
        .where(
          and(
            eq(financeAccounts.id, d.accountId),
            eq(financeAccounts.userId, locals.user.id)
          )
        )
        .limit(1);
      if (!accRows.length) return errorJson('Cuenta no encontrada', 404);
      nextAccountId = accRows[0].id;
      nextCurrency = accRows[0].currency;
    }

    let resolvedProjectId = current.projectId;
    if (d.projectId !== undefined) {
      if (!d.projectId || d.projectId.trim() === '') {
        resolvedProjectId = null;
      } else {
        const projFound = await locals.db
          .select({ id: projects.id })
          .from(projects)
          .where(and(eq(projects.id, d.projectId.trim()), eq(projects.userId, locals.user.id)))
          .limit(1);
        resolvedProjectId = projFound[0]?.id ?? null;
      }
    }

    const patch: Partial<typeof financeTransactions.$inferInsert> = {
      ...(d.type !== undefined ? { type: d.type } : {}),
      ...(d.amount !== undefined ? { amount: +d.amount.toFixed(2) } : {}),
      ...(d.accountId !== undefined
        ? { accountId: nextAccountId, currency: nextCurrency }
        : {}),
      ...(d.toAccountId !== undefined ? { toAccountId: d.toAccountId } : {}),
      ...(d.categoryId !== undefined ? { categoryId: d.categoryId } : {}),
      ...(d.projectId !== undefined ? { projectId: resolvedProjectId } : {}),
      ...(d.title !== undefined ? { title: d.title } : {}),
      ...(d.notes !== undefined ? { notes: d.notes } : {}),
      ...(d.paymentMethod !== undefined ? { paymentMethod: d.paymentMethod } : {}),
      ...(d.tags !== undefined ? { tags: JSON.stringify(d.tags) } : {}),
      ...(d.date !== undefined ? { date: d.date } : {}),
      ...(d.billingMonth !== undefined ? { billingMonth: d.billingMonth } : {}),
      ...(d.isPaid !== undefined ? { isPaid: d.isPaid } : {}),
    };

    await locals.db
      .update(financeTransactions)
      .set(patch)
      .where(
        and(eq(financeTransactions.id, id), eq(financeTransactions.userId, locals.user.id))
      );

    // If this transaction belongs to an installment group and the account changed,
    // propagate the new account (and currency) across all installments in the group.
    if (
      current.installmentGroupId &&
      d.accountId !== undefined &&
      nextAccountId !== current.accountId
    ) {
      await locals.db
        .update(financeTransactions)
        .set({ accountId: nextAccountId, currency: nextCurrency })
        .where(
          and(
            eq(financeTransactions.installmentGroupId, current.installmentGroupId),
            eq(financeTransactions.userId, locals.user.id)
          )
        );
    }

    const merged = { ...current, ...patch };
    return json({
      transaction: {
        ...merged,
        tags: (() => {
          try {
            return JSON.parse(merged.tags) as string[];
          } catch {
            return [];
          }
        })(),
      },
    });
  } catch (err) {
    return serverErrorResponse(err);
  }
};

export const DELETE: APIRoute = async ({ params, locals }) => {
  try {
    if (!locals.user) return errorJson('Unauthorized', 401);
    const id = params.id;
    if (!id) return errorJson('Missing transaction id', 400);

    await locals.db
      .delete(financeTransactions)
      .where(
        and(eq(financeTransactions.id, id), eq(financeTransactions.userId, locals.user.id))
      );

    return json({ ok: true });
  } catch (err) {
    return serverErrorResponse(err);
  }
};
