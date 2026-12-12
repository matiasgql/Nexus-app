import { useCallback, useEffect, useMemo, useState } from 'preact/hooks';
import { todayIsoDate } from '../lib/dates';
import { computeDefaultFirstBillingMonth } from '../lib/finance';
import type {
  FinanceAccountDTO,
  FinanceAccountType,
  FinanceCategoryDTO,
  FinancePaymentMethod,
  FinanceRecurringDTO,
  FinanceTransactionDTO,
  FinanceTxType,
  GoalDTO,
  ProjectDTO,
} from '../lib/types';
import { IconPlus, IconTrash } from './Icons';

interface FinanceSummaryPayload {
  month: string;
  today: string;
  balanceByCurrency: Record<string, number>;
  cardsMonthByCurrency: Record<string, number>;
  cardsTotalDebtByCurrency: Record<string, number>;
  monthIncome: number;
  monthExpense: number;
  netMonth: number;
  savingsRate: number;
  accounts: FinanceAccountDTO[];
  liquidAccounts: FinanceAccountDTO[];
  creditCards: FinanceAccountDTO[];
  categories: FinanceCategoryDTO[];
  categoryBreakdown: Array<FinanceCategoryDTO & { spent: number; pct: number | null }>;
  monthlySeries: Array<{ month: string; income: number; expense: number }>;
  upcomingRecurring: FinanceRecurringDTO[];
}

function fmtMoney(amount: number, currency = 'ARS'): string {
  const sign = amount < 0 ? '-' : '';
  const abs = Math.abs(amount);
  return `${sign}${currency} ${abs.toLocaleString('es-AR', {
    minimumFractionDigits: 0,
    maximumFractionDigits: 2,
  })}`;
}

const MONTH_NAMES_ES = [
  'Enero',
  'Febrero',
  'Marzo',
  'Abril',
  'Mayo',
  'Junio',
  'Julio',
  'Agosto',
  'Septiembre',
  'Octubre',
  'Noviembre',
  'Diciembre',
];

const MONTH_SHORT_ES = [
  'Ene',
  'Feb',
  'Mar',
  'Abr',
  'May',
  'Jun',
  'Jul',
  'Ago',
  'Sep',
  'Oct',
  'Nov',
  'Dic',
];

function shiftYearMonth(ym: string, delta: number): string {
  const [y, m] = ym.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1 + delta, 1));
  return `${dt.getUTCFullYear()}-${String(dt.getUTCMonth() + 1).padStart(2, '0')}`;
}

function formatMonthLabel(ym: string): string {
  const [y, m] = ym.split('-').map(Number);
  const name = MONTH_NAMES_ES[(m - 1) % 12] ?? ym;
  return `${name} ${y}`;
}

export function FinanceView() {
  const currentMonth = useMemo(
    () => todayIsoDate(new Date().getTimezoneOffset()).slice(0, 7),
    []
  );
  const [month, setMonth] = useState(() => currentMonth);
  const [monthPickerOpen, setMonthPickerOpen] = useState(false);
  const [pickerYear, setPickerYear] = useState(() => Number(currentMonth.slice(0, 4)));
  const [summary, setSummary] = useState<FinanceSummaryPayload | null>(null);
  const [transactions, setTransactions] = useState<FinanceTransactionDTO[]>([]);
  const [projects, setProjects] = useState<ProjectDTO[]>([]);
  const [financeGoals, setFinanceGoals] = useState<GoalDTO[]>([]);
  const [hoveredDonutId, setHoveredDonutId] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);

  // Filters
  const [filterAccount, setFilterAccount] = useState('all');
  const [filterCategory, setFilterCategory] = useState('all');
  const [filterProject, setFilterProject] = useState('all');
  const [filterType, setFilterType] = useState<'all' | FinanceTxType>('all');
  const [searchQ, setSearchQ] = useState('');

  // Modals
  const [txModalOpen, setTxModalOpen] = useState(false);
  const [editingTxId, setEditingTxId] = useState<string | null>(null);
  const [accModalOpen, setAccModalOpen] = useState(false);
  const [editingAccId, setEditingAccId] = useState<string | null>(null);
  const [advanceTx, setAdvanceTx] = useState<FinanceTransactionDTO | null>(null);
  const [advanceCount, setAdvanceCount] = useState('1');
  const [advanceError, setAdvanceError] = useState('');
  const [catModalOpen, setCatModalOpen] = useState(false);
  const [recModalOpen, setRecModalOpen] = useState(false);
  const [payCardModal, setPayCardModal] = useState<FinanceAccountDTO | null>(null);
  const [payFromAccountId, setPayFromAccountId] = useState('');
  const [payAmountInput, setPayAmountInput] = useState('');
  const [editingBudgetId, setEditingBudgetId] = useState<string | null>(null);
  const [budgetDraft, setBudgetDraft] = useState('');

  // Tx Form
  const [txType, setTxType] = useState<FinanceTxType>('expense');
  const [txAmount, setTxAmount] = useState('');
  const [txTitle, setTxTitle] = useState('');
  const [txAccountId, setTxAccountId] = useState('');
  const [txToAccountId, setTxToAccountId] = useState('');
  const [txCategoryId, setTxCategoryId] = useState('');
  const [txProjectId, setTxProjectId] = useState('');
  const [txDate, setTxDate] = useState(() =>
    todayIsoDate(new Date().getTimezoneOffset())
  );
  const [txFirstBillingMonth, setTxFirstBillingMonth] = useState(() => currentMonth);
  const [txMethod, setTxMethod] = useState<FinancePaymentMethod>('debit');
  const [txTags, setTxTags] = useState('');
  const [txNotes, setTxNotes] = useState('');
  const [txInstallments, setTxInstallments] = useState('1');

  // Account / Card Form
  const [accName, setAccName] = useState('');
  const [accType, setAccType] = useState<FinanceAccountType>('bank');
  const [accCurrency, setAccCurrency] = useState('ARS');
  const [accInitial, setAccInitial] = useState('0');
  const [accColor, setAccColor] = useState('#0A84FF');
  const [accClosingDay, setAccClosingDay] = useState('27');
  const [accDueDay, setAccDueDay] = useState('10');
  const [accCreditLimit, setAccCreditLimit] = useState('');
  const [accDefaultPayFrom, setAccDefaultPayFrom] = useState('');

  // Category Form
  const [catName, setCatName] = useState('');
  const [catType, setCatType] = useState<'expense' | 'income'>('expense');
  const [catColor, setCatColor] = useState('#0A84FF');
  const [catBudget, setCatBudget] = useState('');

  // Recurring Form
  const [recType, setRecType] = useState<'expense' | 'income'>('expense');
  const [recTitle, setRecTitle] = useState('');
  const [recAmount, setRecAmount] = useState('');
  const [recCurrency, setRecCurrency] = useState<'ARS' | 'USD'>('ARS');
  const [recAccountId, setRecAccountId] = useState('');
  const [recCategoryId, setRecCategoryId] = useState('');
  const [recFreq, setRecFreq] = useState<'weekly' | 'monthly' | 'yearly'>('monthly');
  const [recDue, setRecDue] = useState(() =>
    todayIsoDate(new Date().getTimezoneOffset())
  );

  const loadAll = useCallback(async () => {
    const tzOffset = new Date().getTimezoneOffset();
    const params = new URLSearchParams({ month });
    if (filterAccount !== 'all') params.set('accountId', filterAccount);
    if (filterCategory !== 'all') params.set('categoryId', filterCategory);
    if (filterProject !== 'all') params.set('projectId', filterProject);
    if (filterType !== 'all') params.set('type', filterType);
    if (searchQ.trim()) params.set('q', searchQ.trim());

    try {
      const [sRes, tRes, pRes, gRes] = await Promise.all([
        fetch(`/api/finance/summary?month=${month}&tzOffset=${tzOffset}`),
        fetch(`/api/finance/transactions?${params.toString()}`),
        fetch('/api/projects'),
        fetch('/api/goals'),
      ]);
      if (sRes.ok) {
        const sData = (await sRes.json()) as FinanceSummaryPayload;
        setSummary(sData);
        if (!txAccountId && sData.accounts[0]) setTxAccountId(sData.accounts[0].id);
        if (!recAccountId && sData.accounts[0]) setRecAccountId(sData.accounts[0].id);
      }
      if (tRes.ok) {
        const tData = (await tRes.json()) as { transactions?: FinanceTransactionDTO[] };
        setTransactions(tData.transactions ?? []);
      }
      if (pRes.ok) {
        const pData = (await pRes.json()) as { projects?: ProjectDTO[] };
        setProjects(pData.projects ?? []);
      }
      if (gRes.ok) {
        const gData = (await gRes.json()) as { goals?: GoalDTO[] };
        setFinanceGoals(
          (gData.goals ?? []).filter(
            (g) =>
              g.status === 'active' &&
              (g.category === 'finance' ||
                g.keyResults.some((kr) => kr.metricType.startsWith('finance_')))
          )
        );
      }
    } finally {
      setLoading(false);
    }
  }, [month, filterAccount, filterCategory, filterProject, filterType, searchQ, txAccountId, recAccountId]);

  useEffect(() => {
    loadAll();
    const handler = () => loadAll();
    window.addEventListener('nexus:data-changed', handler);
    return () => window.removeEventListener('nexus:data-changed', handler);
  }, [loadAll]);

  const accountsMap = useMemo(() => {
    const m = new Map<string, FinanceAccountDTO>();
    for (const a of summary?.accounts ?? []) m.set(a.id, a);
    return m;
  }, [summary]);

  const categoriesMap = useMemo(() => {
    const m = new Map<string, FinanceCategoryDTO>();
    for (const c of summary?.categories ?? []) m.set(c.id, c);
    return m;
  }, [summary]);

  const projectsMap = useMemo(() => {
    const m = new Map<string, ProjectDTO>();
    for (const p of projects) m.set(p.id, p);
    return m;
  }, [projects]);

  const selectedTxAccount = accountsMap.get(txAccountId) ?? null;
  const isCreditTxForm = selectedTxAccount?.type === 'credit' && txType === 'expense';

  const recalcBillingMonth = (accId: string, dateStr: string) => {
    const acc = accountsMap.get(accId);
    if (acc?.type === 'credit') {
      setTxFirstBillingMonth(
        computeDefaultFirstBillingMonth(dateStr, acc.closingDay, acc.dueDay)
      );
      setTxMethod('credit');
    } else {
      setTxFirstBillingMonth(dateStr.slice(0, 7));
    }
  };

  const openNewTx = (presetType: FinanceTxType = 'expense') => {
    setEditingTxId(null);
    setTxType(presetType);
    setTxAmount('');
    setTxTitle('');
    setTxCategoryId('');
    setTxProjectId('');
    const today = todayIsoDate(new Date().getTimezoneOffset());
    setTxDate(today);
    setTxToAccountId(summary?.liquidAccounts[1]?.id ?? summary?.accounts[1]?.id ?? '');
    const defaultAccId = txAccountId || summary?.accounts[0]?.id || '';
    setTxAccountId(defaultAccId);
    recalcBillingMonth(defaultAccId, today);
    setTxMethod(presetType === 'transfer' ? 'transfer' : accountsMap.get(defaultAccId)?.type === 'credit' ? 'credit' : 'debit');
    setTxTags('');
    setTxNotes('');
    setTxInstallments('1');
    setTxModalOpen(true);
  };

  const openEditTx = (tx: FinanceTransactionDTO) => {
    setEditingTxId(tx.id);
    setTxType(tx.type);
    setTxAmount(String(tx.amount));
    setTxTitle(tx.title);
    setTxAccountId(tx.accountId);
    setTxToAccountId(tx.toAccountId ?? '');
    setTxCategoryId(tx.categoryId ?? '');
    setTxProjectId(tx.projectId ?? '');
    setTxDate(tx.date);
    setTxFirstBillingMonth(tx.billingMonth ?? tx.date.slice(0, 7));
    setTxMethod(tx.paymentMethod);
    setTxTags(tx.tags.join(', '));
    setTxNotes(tx.notes ?? '');
    setTxInstallments('1');
    setTxModalOpen(true);
  };

  const submitTx = async (e: Event) => {
    e.preventDefault();
    const amount = parseFloat(txAmount);
    if (!Number.isFinite(amount) || amount <= 0 || !txTitle.trim()) return;
    const tags = txTags
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean);

    const body = {
      type: txType,
      amount,
      title: txTitle.trim(),
      accountId: txAccountId || undefined,
      toAccountId: txType === 'transfer' ? txToAccountId || null : null,
      categoryId: txType === 'transfer' ? null : txCategoryId || null,
      projectId: txProjectId || null,
      date: txDate,
      ...(isCreditTxForm ? { firstBillingMonth: txFirstBillingMonth } : {}),
      ...(editingTxId && isCreditTxForm ? { billingMonth: txFirstBillingMonth } : {}),
      paymentMethod: txMethod,
      tags,
      notes: txNotes.trim() || null,
      installments: editingTxId ? 1 : Math.max(1, parseInt(txInstallments, 10) || 1),
    };

    const res = await fetch(
      editingTxId
        ? `/api/finance/transactions/${editingTxId}`
        : '/api/finance/transactions',
      {
        method: editingTxId ? 'PATCH' : 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      }
    );
    if (res.ok) {
      setTxModalOpen(false);
      await loadAll();
    }
  };

  const deleteTx = async (id: string) => {
    setTransactions((prev) => prev.filter((t) => t.id !== id));
    await fetch(`/api/finance/transactions/${id}`, { method: 'DELETE' });
    loadAll();
  };

  const submitAdvance = async (e: Event) => {
    e.preventDefault();
    if (!advanceTx) return;
    setAdvanceError('');
    const res = await fetch(`/api/finance/transactions/${advanceTx.id}/advance`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        targetMonth: month,
        count: Math.max(1, parseInt(advanceCount, 10) || 1),
      }),
    });
    if (!res.ok) {
      const err = (await res.json().catch(() => ({}))) as { error?: string };
      setAdvanceError(err.error || 'No se pudieron adelantar cuotas');
      return;
    }
    setAdvanceTx(null);
    await loadAll();
  };

  const openNewAccount = (presetType: FinanceAccountType = 'bank') => {
    setEditingAccId(null);
    setAccName('');
    setAccType(presetType);
    setAccCurrency('ARS');
    setAccInitial('0');
    setAccColor(presetType === 'credit' ? '#8B5CF6' : '#0A84FF');
    setAccClosingDay('27');
    setAccDueDay('10');
    setAccCreditLimit('');
    setAccDefaultPayFrom(summary?.liquidAccounts[0]?.id ?? '');
    setAccModalOpen(true);
  };

  const openEditAccount = (acc: FinanceAccountDTO) => {
    setEditingAccId(acc.id);
    setAccName(acc.name);
    setAccType(acc.type);
    setAccCurrency(acc.currency);
    setAccInitial(String(acc.initialBalance ?? 0));
    setAccColor(acc.color || '#0A84FF');
    setAccClosingDay(acc.closingDay != null ? String(acc.closingDay) : '');
    setAccDueDay(acc.dueDay != null ? String(acc.dueDay) : '');
    setAccCreditLimit(acc.creditLimit != null ? String(acc.creditLimit) : '');
    setAccDefaultPayFrom(acc.defaultPayFromAccountId ?? '');
    setAccModalOpen(true);
  };

  const submitAccount = async (e: Event) => {
    e.preventDefault();
    if (!accName.trim()) return;
    const isCredit = accType === 'credit';
    const url = editingAccId ? `/api/finance/accounts/${editingAccId}` : '/api/finance/accounts';
    const method = editingAccId ? 'PATCH' : 'POST';
    const res = await fetch(url, {
      method,
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        name: accName.trim(),
        type: accType,
        currency: accCurrency.trim().toUpperCase() || 'ARS',
        initialBalance: isCredit ? 0 : parseFloat(accInitial) || 0,
        color: accColor,
        ...(isCredit
          ? {
              closingDay: accClosingDay ? parseInt(accClosingDay, 10) : null,
              dueDay: accDueDay ? parseInt(accDueDay, 10) : null,
              creditLimit: accCreditLimit ? parseFloat(accCreditLimit) : null,
              defaultPayFromAccountId: accDefaultPayFrom || null,
            }
          : {}),
      }),
    });
    if (res.ok) {
      setAccModalOpen(false);
      await loadAll();
    }
  };

  const deleteAccount = async (id: string) => {
    await fetch(`/api/finance/accounts/${id}`, { method: 'DELETE' });
    await loadAll();
  };

  const openPayStatement = (card: FinanceAccountDTO) => {
    setPayCardModal(card);
    setPayFromAccountId(
      card.defaultPayFromAccountId || summary?.liquidAccounts[0]?.id || ''
    );
    setPayAmountInput(String(card.monthUnpaid ?? 0));
  };

  const submitPayStatement = async (e: Event) => {
    e.preventDefault();
    if (!payCardModal || !payFromAccountId) return;
    const amt = parseFloat(payAmountInput);
    if (!Number.isFinite(amt) || amt <= 0) return;

    const res = await fetch(
      `/api/finance/accounts/${payCardModal.id}/pay-statement`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          month,
          fromAccountId: payFromAccountId,
          amount: amt,
        }),
      }
    );
    if (res.ok) {
      setPayCardModal(null);
      await loadAll();
    }
  };

  const submitCategory = async (e: Event) => {
    e.preventDefault();
    if (!catName.trim()) return;
    const res = await fetch('/api/finance/categories', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        name: catName.trim(),
        type: catType,
        color: catColor,
        budgetLimit: catBudget ? parseFloat(catBudget) : null,
      }),
    });
    if (res.ok) {
      setCatName('');
      setCatBudget('');
      setCatModalOpen(false);
      await loadAll();
    }
  };

  const saveCategoryBudget = async (catId: string) => {
    const val = budgetDraft.trim() ? parseFloat(budgetDraft) : null;
    setEditingBudgetId(null);
    await fetch(`/api/finance/categories/${catId}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        budgetLimit: val && Number.isFinite(val) && val > 0 ? val : null,
      }),
    });
    await loadAll();
  };

  const submitRecurring = async (e: Event) => {
    e.preventDefault();
    const amount = parseFloat(recAmount);
    if (!recTitle.trim() || !Number.isFinite(amount) || amount <= 0) return;
    const res = await fetch('/api/finance/recurring', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        type: recType,
        title: recTitle.trim(),
        amount,
        currency: recCurrency,
        accountId: recAccountId || undefined,
        categoryId: recCategoryId || null,
        frequency: recFreq,
        nextDueDate: recDue,
      }),
    });
    if (res.ok) {
      setRecTitle('');
      setRecAmount('');
      setRecModalOpen(false);
      await loadAll();
    }
  };

  const payRecurring = async (id: string) => {
    const res = await fetch(`/api/finance/recurring/${id}/pay`, { method: 'POST' });
    if (res.ok) await loadAll();
  };

  const deleteRecurring = async (id: string) => {
    await fetch(`/api/finance/recurring/${id}`, { method: 'DELETE' });
    await loadAll();
  };

  const donutSlices = useMemo(() => {
    const list = (summary?.categoryBreakdown ?? []).filter((c) => c.spent > 0);
    const total = list.reduce((acc, c) => acc + c.spent, 0);
    if (total <= 0) return [];
    const radius = 50;
    const circumference = 2 * Math.PI * radius;
    let offset = 0;
    return list.map((c) => {
      const len = (c.spent / total) * circumference;
      const slice = {
        ...c,
        pctShare: Math.round((c.spent / total) * 100),
        dasharray: `${len} ${circumference - len}`,
        dashoffset: -offset,
      };
      offset += len;
      return slice;
    });
  }, [summary]);

  if (loading && !summary) {
    return (
      <div key="finance-loading" class="space-y-4">
        <div class="h-10 w-64 rounded-xl bg-[#0D0D0F]" />
        <div class="grid grid-cols-2 lg:grid-cols-4 gap-3">
          {[1, 2, 3, 4].map((i) => (
            <div key={i} class="h-24 rounded-2xl border border-[#1F1F24] bg-[#0D0D0F]" />
          ))}
        </div>
      </div>
    );
  }

  const liquidCurrencies = Object.entries(summary?.balanceByCurrency ?? {});
  const cardsMonthCurrencies = Object.entries(summary?.cardsMonthByCurrency ?? {});
  const cardsDebtCurrencies = Object.entries(summary?.cardsTotalDebtByCurrency ?? {});
  const primaryCurrency = liquidCurrencies[0]?.[0] ?? cardsMonthCurrencies[0]?.[0] ?? 'ARS';

  return (
    <div key="finance-content" class="space-y-6">
      {/* Header */}
      <div class="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 class="text-2xl font-semibold tracking-tight text-white">Finanzas</h1>
          <p class="text-xs text-[#8E8E93]">
            Liquidez real, tarjetas por cierre/cuotas, presupuestos y fijos
          </p>
        </div>

        <div class="flex flex-wrap items-center gap-2">
          {/* Visual Month Picker */}
          <div class="relative flex items-center gap-1 rounded-xl border border-[#1F1F24] bg-[#0D0D0F] p-1">
            <button
              type="button"
              onClick={() => setMonth((m) => shiftYearMonth(m, -1))}
              title="Mes anterior"
              class="rounded-lg px-2 py-1 text-xs font-semibold text-[#8E8E93] hover:bg-[#121215] hover:text-white"
            >
              ‹
            </button>
            <button
              type="button"
              onClick={() => {
                setPickerYear(Number(month.slice(0, 4)));
                setMonthPickerOpen((o) => !o);
              }}
              class="min-w-[126px] rounded-lg px-2.5 py-1 text-center text-xs font-medium text-white hover:bg-[#121215]"
            >
              {formatMonthLabel(month)}
            </button>
            <button
              type="button"
              onClick={() => setMonth((m) => shiftYearMonth(m, 1))}
              title="Mes siguiente"
              class="rounded-lg px-2 py-1 text-xs font-semibold text-[#8E8E93] hover:bg-[#121215] hover:text-white"
            >
              ›
            </button>

            {month !== currentMonth && (
              <button
                type="button"
                onClick={() => {
                  setMonth(currentMonth);
                  setMonthPickerOpen(false);
                }}
                class="ml-0.5 rounded-lg bg-[#0A84FF]/15 px-2 py-1 text-[11px] font-medium text-[#0A84FF] hover:bg-[#0A84FF]/20"
              >
                Hoy
              </button>
            )}

            {monthPickerOpen && (
              <>
                <div
                  class="fixed inset-0 z-30"
                  onClick={() => setMonthPickerOpen(false)}
                />
                <div class="absolute right-0 top-full z-40 mt-2 w-64 rounded-2xl border border-[#1F1F24] bg-[#0D0D0F] p-3 shadow-2xl">
                  <div class="mb-2.5 flex items-center justify-between">
                    <button
                      type="button"
                      onClick={() => setPickerYear((y) => Math.max(2020, y - 1))}
                      class="rounded-lg border border-[#1F1F24] bg-black px-2 py-1 text-xs text-[#8E8E93] hover:text-white"
                    >
                      ‹
                    </button>
                    <select
                      value={pickerYear}
                      onChange={(e) =>
                        setPickerYear(Number((e.target as HTMLSelectElement).value))
                      }
                      class="rounded-lg border border-[#1F1F24] bg-black px-2.5 py-1 text-xs font-semibold text-white"
                    >
                      {[2025, 2026, 2027, 2028, 2029, 2030].map((y) => (
                        <option key={y} value={y}>
                          {y}
                        </option>
                      ))}
                    </select>
                    <button
                      type="button"
                      onClick={() => setPickerYear((y) => Math.min(2035, y + 1))}
                      class="rounded-lg border border-[#1F1F24] bg-black px-2 py-1 text-xs text-[#8E8E93] hover:text-white"
                    >
                      ›
                    </button>
                  </div>

                  <div class="grid grid-cols-3 gap-1.5">
                    {MONTH_SHORT_ES.map((label, idx) => {
                      const ym = `${pickerYear}-${String(idx + 1).padStart(2, '0')}`;
                      const selected = ym === month;
                      const isCurrent = ym === currentMonth;
                      return (
                        <button
                          key={ym}
                          type="button"
                          onClick={() => {
                            setMonth(ym);
                            setMonthPickerOpen(false);
                          }}
                          class={`rounded-xl border py-2 text-xs font-medium transition ${
                            selected
                              ? 'border-transparent bg-[#0A84FF] text-white'
                              : isCurrent
                              ? 'border-[#0A84FF]/50 bg-[#0A84FF]/10 text-[#0A84FF]'
                              : 'border-[#1F1F24] bg-black text-[#8E8E93] hover:text-white'
                          }`}
                        >
                          {label}
                        </button>
                      );
                    })}
                  </div>
                </div>
              </>
            )}
          </div>

          <button
            type="button"
            onClick={() => openNewTx('transfer')}
            class="rounded-xl border border-[#1F1F24] bg-[#0D0D0F] px-3 py-1.5 text-xs text-[#F4F4F5] hover:border-[#0A84FF]"
          >
            Transferir
          </button>
          <button
            type="button"
            onClick={() => openNewTx('expense')}
            class="inline-flex items-center gap-1.5 rounded-xl bg-[#0A84FF] px-3.5 py-1.5 text-xs font-medium text-white hover:bg-[#0070E0]"
          >
            <IconPlus className="h-3.5 w-3.5" />
            <span>Nuevo movimiento</span>
          </button>
        </div>
      </div>

      {/* 4 Top KPIs */}
      <div class="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <div class="rounded-2xl border border-[#1F1F24] bg-[#0D0D0F] p-4">
          <p class="text-xs text-[#8E8E93]">Plata Disponible (Líquida)</p>
          {liquidCurrencies.length === 0 ? (
            <p class="mt-1.5 text-xl font-semibold tabular-nums text-white">ARS 0</p>
          ) : (
            <div class="mt-1.5 space-y-0.5">
              {liquidCurrencies.map(([cur, val]) => (
                <p key={cur} class="text-lg font-semibold tracking-tight tabular-nums text-white">
                  {fmtMoney(val, cur)}
                </p>
              ))}
            </div>
          )}
        </div>

        <div class="rounded-2xl border border-[#1F1F24] bg-[#0D0D0F] p-4">
          <p class="text-xs text-[#8E8E93]">A Pagar Tarjetas ({month})</p>
          {cardsMonthCurrencies.length === 0 ? (
            <p class="mt-1.5 text-xl font-semibold tabular-nums text-white">ARS 0</p>
          ) : (
            <div class="mt-1.5 space-y-0.5">
              {cardsMonthCurrencies.map(([cur, val]) => (
                <p key={cur} class="text-lg font-semibold tracking-tight tabular-nums text-amber-400">
                  {fmtMoney(val, cur)}
                </p>
              ))}
            </div>
          )}
          <p class="mt-1 text-[11px] tabular-nums text-[#8E8E93]">
            Deuda total en cuotas:{' '}
            {cardsDebtCurrencies.length > 0
              ? cardsDebtCurrencies.map(([c, v]) => fmtMoney(v, c)).join(' · ')
              : `${primaryCurrency} 0`}
          </p>
        </div>

        <div class="rounded-2xl border border-[#1F1F24] bg-[#0D0D0F] p-4">
          <p class="text-xs text-[#8E8E93]">Ingresos ({month})</p>
          <p class="mt-1.5 text-2xl font-semibold tracking-tight tabular-nums text-emerald-400">
            {fmtMoney(summary?.monthIncome ?? 0, primaryCurrency)}
          </p>
        </div>

        <div class="rounded-2xl border border-[#1F1F24] bg-[#0D0D0F] p-4">
          <div class="flex items-center justify-between text-xs text-[#8E8E93]">
            <span>Gastos & Neto</span>
            <span class="tabular-nums">Ahorro {summary?.savingsRate ?? 0}%</span>
          </div>
          <p class="mt-1.5 text-lg font-semibold tabular-nums text-red-400">
            -{fmtMoney(summary?.monthExpense ?? 0, primaryCurrency)}
          </p>
          <p
            class={`text-xs font-medium tabular-nums ${
              (summary?.netMonth ?? 0) >= 0 ? 'text-white' : 'text-red-400'
            }`}
          >
            Neto: {fmtMoney(summary?.netMonth ?? 0, primaryCurrency)}
          </p>
        </div>
      </div>

      {/* Linked Savings / Finance Goals */}
      {financeGoals.length > 0 && (
        <section class="rounded-2xl border border-[#1F1F24] bg-[#0D0D0F] p-4 space-y-2.5">
          <div class="flex items-center justify-between">
            <h2 class="text-xs font-semibold uppercase tracking-wider text-[#8E8E93]">
              Metas de Ahorro vinculadas
            </h2>
            <a href="/metas" class="text-xs text-[#0A84FF] hover:underline">
              Gestionar en Metas →
            </a>
          </div>
          <div class="grid gap-2.5 sm:grid-cols-2 lg:grid-cols-3">
            {financeGoals.map((g) => (
              <a
                key={g.id}
                href="/metas"
                class="rounded-xl border border-[#1F1F24] bg-black p-3 space-y-1.5 hover:border-[#0A84FF]/40"
              >
                <div class="flex items-center justify-between gap-2 text-xs">
                  <span class="font-medium text-white truncate">{g.title}</span>
                  <span class="font-semibold tabular-nums text-[#0A84FF]">{g.progress}%</span>
                </div>
                <div class="h-1.5 w-full overflow-hidden rounded-full bg-[#1F1F24]">
                  <div class="h-full rounded-full bg-[#0A84FF]" style={{ width: `${g.progress}%` }} />
                </div>
              </a>
            ))}
          </div>
        </section>
      )}

      {/* Liquid Accounts */}
      <section class="space-y-3">
        <div class="flex items-center justify-between">
          <h2 class="text-sm font-semibold text-white">Mis Cuentas (Líquidas)</h2>
          <button
            type="button"
            onClick={() => openNewAccount('bank')}
            class="inline-flex items-center gap-1 text-xs text-[#0A84FF] hover:underline"
          >
            <IconPlus className="h-3.5 w-3.5" />
            <span>Cuenta</span>
          </button>
        </div>

        {!summary?.liquidAccounts.length ? (
          <div class="rounded-2xl border border-[#1F1F24] bg-[#0D0D0F] p-5 text-xs text-[#8E8E93]">
            Todavía no creaste cuentas líquidas (Banco, MercadoPago, Efectivo).{' '}
            <button
              type="button"
              onClick={() => openNewAccount('bank')}
              class="text-[#0A84FF] hover:underline"
            >
              Crear primera cuenta
            </button>
          </div>
        ) : (
          <div class="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
            {summary.liquidAccounts.map((a) => (
              <div
                key={a.id}
                class="rounded-2xl border border-[#1F1F24] bg-[#0D0D0F] p-4 flex flex-col justify-between gap-2 transition-all duration-150 hover:border-[#2E2E36]"
              >
                <div class="flex items-center justify-between">
                  <div class="flex items-center gap-2 min-w-0">
                    <span
                      class="h-2.5 w-2.5 rounded-full shrink-0"
                      style={{ backgroundColor: a.color }}
                    />
                    <span class="truncate text-sm font-medium text-white">{a.name}</span>
                  </div>
                  <button
                    type="button"
                    onClick={() => deleteAccount(a.id)}
                    title="Eliminar cuenta"
                    class="text-[#8E8E93] hover:text-red-400"
                  >
                    <IconTrash className="h-3.5 w-3.5" />
                  </button>
                </div>
                <div class="flex items-baseline justify-between">
                  <span class="text-lg font-semibold text-white tabular-nums">
                    {fmtMoney(a.currentBalance ?? a.initialBalance, a.currency)}
                  </span>
                  <span class="rounded-full border border-[#1F1F24] bg-black px-2 py-0.5 text-[10px] uppercase text-[#8E8E93]">
                    {a.type}
                  </span>
                </div>
                {a.projectedBalance !== undefined && (
                  <p class="text-[11px] tabular-nums text-[#8E8E93]">
                    Proy. mes: {fmtMoney(a.projectedBalance, a.currency)}
                  </p>
                )}
              </div>
            ))}
          </div>
        )}
      </section>

      {/* Credit Cards Section */}
      <section class="space-y-3">
        <div class="flex items-center justify-between">
          <h2 class="text-sm font-semibold text-white">Mis Tarjetas de Crédito</h2>
          <button
            type="button"
            onClick={() => openNewAccount('credit')}
            class="inline-flex items-center gap-1 text-xs text-[#0A84FF] hover:underline"
          >
            <IconPlus className="h-3.5 w-3.5" />
            <span>Tarjeta</span>
          </button>
        </div>

        {!summary?.creditCards.length ? (
          <div class="rounded-2xl border border-dashed border-[#1F1F24] bg-[#0D0D0F]/60 p-5 text-xs text-[#8E8E93]">
            Agregá tus tarjetas de crédito (ej. Galicia Visa, NaranjaX) con día de cierre y vencimiento para separar tus cuotas de tu plata disponible.{' '}
            <button
              type="button"
              onClick={() => openNewAccount('credit')}
              class="text-[#0A84FF] hover:underline"
            >
              Agregar tarjeta
            </button>
          </div>
        ) : (
          <div class="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
            {summary.creditCards.map((c) => {
              const unpaid = c.monthUnpaid ?? 0;
              const stmt = c.monthStatement ?? 0;
              const totalDebt = c.totalPendingDebt ?? 0;
              const limitPct =
                c.creditLimit && c.creditLimit > 0
                  ? Math.min(100, Math.round((totalDebt / c.creditLimit) * 100))
                  : null;

              return (
                <div
                  key={c.id}
                  class="rounded-2xl border border-[#1F1F24] bg-[#0D0D0F] p-4 space-y-3 transition-all duration-150 hover:border-[#2E2E36]"
                  style={{ borderTopColor: c.color, borderTopWidth: '3px' }}
                >
                  <div class="flex items-start justify-between gap-2">
                    <div>
                      <p class="text-sm font-semibold text-white">{c.name}</p>
                      <p class="text-[11px] tabular-nums text-[#8E8E93]">
                        Cierre día {c.closingDay ?? '—'} · Vence día {c.dueDay ?? '—'}
                      </p>
                    </div>
                    <div class="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => openEditAccount(c)}
                        title="Editar tarjeta"
                        class="text-xs text-[#8E8E93] hover:text-white"
                      >
                        ✎
                      </button>
                      <button
                        type="button"
                        onClick={() => deleteAccount(c.id)}
                        class="text-[#8E8E93] hover:text-red-400"
                      >
                        <IconTrash className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </div>

                  <div class="grid grid-cols-2 gap-2 rounded-xl border border-[#1F1F24] bg-black p-3 text-xs">
                    <div>
                      <p class="text-[10px] text-[#8E8E93]">Resumen {month}</p>
                      <p class="mt-0.5 font-semibold tabular-nums text-amber-400">
                        {fmtMoney(unpaid > 0 ? unpaid : stmt, c.currency)}
                      </p>
                    </div>
                    <div>
                      <p class="text-[10px] text-[#8E8E93]">Deuda total</p>
                      <p class="mt-0.5 font-semibold tabular-nums text-white">
                        {fmtMoney(totalDebt, c.currency)}
                      </p>
                    </div>
                  </div>

                  {limitPct !== null && (
                    <div class="space-y-1">
                      <div class="flex justify-between text-[10px] tabular-nums text-[#8E8E93]">
                        <span>Límite usado ({limitPct}%)</span>
                        <span>{fmtMoney(c.creditLimit!, c.currency)}</span>
                      </div>
                      <div class="h-1.5 w-full overflow-hidden rounded-full bg-[#1F1F24]">
                        <div
                          class="h-full rounded-full transition-all"
                          style={{
                            width: `${limitPct}%`,
                            backgroundColor: limitPct > 85 ? '#EF4444' : c.color,
                          }}
                        />
                      </div>
                    </div>
                  )}

                  <div class="flex items-center justify-between pt-0.5">
                    {unpaid > 0 ? (
                      <button
                        type="button"
                        onClick={() => openPayStatement(c)}
                        class="rounded-xl bg-[#0A84FF] px-3 py-1.5 text-xs font-medium text-white hover:bg-[#0070E0]"
                      >
                        Pagar resumen
                      </button>
                    ) : (
                      <span class="rounded-full border border-emerald-500/25 bg-emerald-500/15 px-2.5 py-0.5 text-[10px] text-emerald-400">
                        {stmt > 0 ? 'Resumen pagado' : 'Sin consumos'}
                      </span>
                    )}
                    <button
                      type="button"
                      onClick={() => {
                        setTxAccountId(c.id);
                        openNewTx('expense');
                      }}
                      class="text-xs text-[#0A84FF] hover:underline"
                    >
                      + Consumo
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </section>

      {/* Charts: Category Donut + 6-month Income vs Expense */}
      <div class="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <div class="rounded-2xl border border-[#1F1F24] bg-[#0D0D0F] p-4">
          <h2 class="mb-3 text-sm font-medium text-white">
            Distribución de Gastos ({month})
          </h2>
          {donutSlices.length === 0 ? (
            <div class="flex flex-col items-center py-8 text-center">
              <p class="text-xs text-[#8E8E93]">Sin gastos registrados este mes.</p>
              <button
                type="button"
                onClick={() => openNewTx('expense')}
                class="mt-2 rounded-lg bg-[#0A84FF] px-3 py-1 text-xs font-medium text-white"
              >
                Registrar gasto
              </button>
            </div>
          ) : (
            <div class="flex flex-col sm:flex-row items-center gap-5">
              <div class="relative h-40 w-40 shrink-0 flex items-center justify-center">
                <svg
                  viewBox="0 0 140 140"
                  class="h-40 w-40 -rotate-90"
                  onMouseLeave={() => setHoveredDonutId(null)}
                >
                  <circle
                    cx="70"
                    cy="70"
                    r="50"
                    fill="none"
                    stroke="#1F1F24"
                    stroke-width="16"
                  />
                  {donutSlices.map((s) => {
                    const active = hoveredDonutId === s.id;
                    return (
                      <circle
                        key={s.id}
                        cx="70"
                        cy="70"
                        r="50"
                        fill="none"
                        stroke={s.color}
                        stroke-width={active ? '20' : '16'}
                        stroke-dasharray={s.dasharray}
                        stroke-dashoffset={s.dashoffset}
                        opacity={hoveredDonutId && !active ? 0.45 : 1}
                        class="cursor-pointer transition-all duration-150"
                        onMouseEnter={() => setHoveredDonutId(s.id)}
                        onClick={() => setHoveredDonutId(active ? null : s.id)}
                      />
                    );
                  })}
                </svg>
                {(() => {
                  const activeSlice = donutSlices.find((s) => s.id === hoveredDonutId);
                  return (
                    <div class="pointer-events-none absolute inset-0 flex flex-col items-center justify-center text-center px-4">
                      <span class="text-[10px] text-[#8E8E93] truncate max-w-[90px]">
                        {activeSlice ? activeSlice.name : 'Total mes'}
                      </span>
                      <span class="text-xs font-semibold tabular-nums text-white">
                        {fmtMoney(
                          activeSlice ? activeSlice.spent : (summary?.monthExpense ?? 0),
                          primaryCurrency
                        )}
                      </span>
                      {activeSlice && (
                        <span class="text-[10px] tabular-nums text-[#0A84FF]">
                          {activeSlice.pctShare}%
                        </span>
                      )}
                    </div>
                  );
                })()}
              </div>
              <div class="flex-1 space-y-1.5 w-full">
                {donutSlices.slice(0, 7).map((s) => {
                  const active = hoveredDonutId === s.id;
                  return (
                    <button
                      key={s.id}
                      type="button"
                      onMouseEnter={() => setHoveredDonutId(s.id)}
                      onMouseLeave={() => setHoveredDonutId(null)}
                      onClick={() => setHoveredDonutId(active ? null : s.id)}
                      class={`flex w-full items-center justify-between rounded-lg px-2 py-1 text-xs transition ${
                        active ? 'bg-[#121215]' : 'hover:bg-[#121215]/50'
                      }`}
                    >
                      <span class="flex items-center gap-2 text-[#F4F4F5]">
                        <span
                          class="h-2.5 w-2.5 rounded-xs"
                          style={{ backgroundColor: s.color }}
                        />
                        {s.name}
                      </span>
                      <span class="tabular-nums text-[#8E8E93]">
                        {s.pctShare}% · {fmtMoney(s.spent, primaryCurrency)}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>
          )}
        </div>

        <div class="rounded-2xl border border-[#1F1F24] bg-[#0D0D0F] p-4">
          <div class="mb-3 flex items-center justify-between">
            <h2 class="text-sm font-medium text-white">
              Ingresos vs Gastos (6 meses)
            </h2>
            <div class="flex items-center gap-3 text-[10px] text-[#8E8E93]">
              <span class="flex items-center gap-1">
                <span class="h-2 w-2 rounded-xs bg-emerald-400" /> Ingresos
              </span>
              <span class="flex items-center gap-1">
                <span class="h-2 w-2 rounded-xs bg-red-400" /> Gastos
              </span>
            </div>
          </div>
          <svg viewBox="0 0 420 165" class="w-full h-44">
            <line x1="0" y1="140" x2="420" y2="140" stroke="#1F1F24" />
            {(() => {
              const series = summary?.monthlySeries ?? [];
              const maxVal = Math.max(
                1,
                ...series.flatMap((s) => [s.income, s.expense])
              );
              return series.map((s, idx) => {
                const xBase = 18 + idx * 66;
                const hInc = (s.income / maxVal) * 125;
                const hExp = (s.expense / maxVal) * 125;
                return (
                  <g key={s.month}>
                    <rect
                      x={xBase}
                      y={140 - hInc}
                      width="18"
                      height={Math.max(1, hInc)}
                      rx="2"
                      fill="#10B981"
                    >
                      <title>{`${s.month} Ingresos: ${fmtMoney(s.income, primaryCurrency)}`}</title>
                    </rect>
                    <rect
                      x={xBase + 22}
                      y={140 - hExp}
                      width="18"
                      height={Math.max(1, hExp)}
                      rx="2"
                      fill="#F43F5E"
                    >
                      <title>{`${s.month} Gastos: ${fmtMoney(s.expense, primaryCurrency)}`}</title>
                    </rect>
                    <text
                      x={xBase + 20}
                      y="156"
                      text-anchor="middle"
                      fill="#8E8E93"
                      font-size="10"
                    >
                      {s.month.slice(5)}
                    </text>
                  </g>
                );
              });
            })()}
          </svg>
        </div>
      </div>

      {/* Budgets + Recurring (Income & Expense) */}
      <div class="grid grid-cols-1 lg:grid-cols-3 gap-4">
        <div class="lg:col-span-2 rounded-2xl border border-[#1F1F24] bg-[#0D0D0F] p-4 space-y-3">
          <div class="flex items-center justify-between">
            <h2 class="text-sm font-semibold text-white">Presupuestos por Categoría</h2>
            <button
              type="button"
              onClick={() => setCatModalOpen(true)}
              class="inline-flex items-center gap-1 text-xs text-[#0A84FF] hover:underline"
            >
              <IconPlus className="h-3.5 w-3.5" />
              <span>Categoría</span>
            </button>
          </div>

          <div class="space-y-3">
            {(summary?.categoryBreakdown ?? []).map((c) => {
              const hasLimit = Boolean(c.budgetLimit && c.budgetLimit > 0);
              const pct = hasLimit
                ? Math.min(100, Math.round((c.spent / c.budgetLimit!) * 100))
                : 0;
              const rawPct = hasLimit ? (c.spent / c.budgetLimit!) * 100 : 0;
              const barColor =
                rawPct > 100
                  ? '#EF4444'
                  : rawPct > 80
                  ? '#F59E0B'
                  : 'var(--accent)';

              return (
                <div key={c.id} class="space-y-1">
                  <div class="flex items-center justify-between text-xs">
                    <span class="flex items-center gap-2 font-medium text-[#F4F4F5]">
                      <span
                        class="h-2.5 w-2.5 rounded-full"
                        style={{ backgroundColor: c.color }}
                      />
                      {c.name}
                    </span>
                    <div class="flex items-center gap-2 text-[#8E8E93]">
                      <span class="tabular-nums text-[#F4F4F5]">
                        {fmtMoney(c.spent, primaryCurrency)}
                      </span>
                      {editingBudgetId === c.id ? (
                        <span class="flex items-center gap-1">
                          <input
                            type="number"
                            value={budgetDraft}
                            onInput={(e) =>
                              setBudgetDraft((e.target as HTMLInputElement).value)
                            }
                            placeholder="Tope"
                            class="w-20 rounded border border-[#1F1F24] bg-black px-1.5 py-0.5 text-xs text-white"
                          />
                          <button
                            type="button"
                            onClick={() => saveCategoryBudget(c.id)}
                            class="rounded bg-[#0A84FF] px-1.5 py-0.5 text-[10px] text-white"
                          >
                            OK
                          </button>
                        </span>
                      ) : (
                        <button
                          type="button"
                          onClick={() => {
                            setEditingBudgetId(c.id);
                            setBudgetDraft(c.budgetLimit ? String(c.budgetLimit) : '');
                          }}
                          class="hover:text-white tabular-nums"
                        >
                          {hasLimit
                            ? `/ ${fmtMoney(c.budgetLimit!, primaryCurrency)} (${Math.round(rawPct)}%)`
                            : '+ Tope'}
                        </button>
                      )}
                    </div>
                  </div>
                  {hasLimit && (
                    <div class="h-1.5 w-full overflow-hidden rounded-full bg-[#1F1F24]">
                      <div
                        class="h-full rounded-full transition-all"
                        style={{ width: `${pct}%`, backgroundColor: barColor }}
                      />
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </div>

        {/* Movimientos Fijos (Ingresos y Gastos) */}
        <div class="rounded-2xl border border-[#1F1F24] bg-[#0D0D0F] p-4 space-y-3">
          <div class="flex items-center justify-between">
            <h2 class="text-sm font-semibold text-white">Movimientos Fijos</h2>
            <button
              type="button"
              onClick={() => setRecModalOpen(true)}
              class="inline-flex items-center gap-1 text-xs text-[#0A84FF] hover:underline"
            >
              <IconPlus className="h-3.5 w-3.5" />
              <span>Fijo</span>
            </button>
          </div>

          {!summary?.upcomingRecurring.length ? (
            <p class="py-6 text-center text-xs text-[#8E8E93]">
              Agregá sueldos, alquiler o suscripciones para registrarlos en 1 clic.
            </p>
          ) : (
            <div class="space-y-2">
              {summary.upcomingRecurring.map((r) => {
                const acc = accountsMap.get(r.accountId);
                const isInc = r.type === 'income';
                return (
                  <div
                    key={r.id}
                    class="rounded-xl border border-[#1F1F24] bg-black p-3 space-y-2"
                  >
                    <div class="flex items-start justify-between gap-2">
                      <div class="min-w-0">
                        <div class="flex items-center gap-1.5">
                          <span
                            class={`rounded px-1.5 py-0.5 text-[10px] font-bold ${
                              isInc
                                ? 'bg-emerald-500/15 text-emerald-400'
                                : 'bg-red-500/15 text-red-400'
                            }`}
                          >
                            {isInc ? '+' : '-'}
                          </span>
                          <p class="truncate text-xs font-medium text-white">{r.title}</p>
                        </div>
                        <p class="mt-0.5 text-[10px] tabular-nums text-[#8E8E93]">
                          {acc?.name ?? 'Cuenta'} · {r.nextDueDate} ({r.frequency})
                        </p>
                      </div>
                      <span
                        class={`shrink-0 text-xs font-semibold tabular-nums ${
                          isInc ? 'text-emerald-400' : 'text-white'
                        }`}
                      >
                        {fmtMoney(r.amount, r.currency)}
                      </span>
                    </div>
                    <div class="flex items-center justify-between">
                      <button
                        type="button"
                        onClick={() => payRecurring(r.id)}
                        class="rounded-lg bg-[#0A84FF] px-2.5 py-1 text-[11px] font-medium text-white"
                      >
                        {isInc ? 'Registrar cobro' : 'Registrar pago'}
                      </button>
                      <button
                        type="button"
                        onClick={() => deleteRecurring(r.id)}
                        class="text-[#8E8E93] hover:text-red-400"
                      >
                        <IconTrash className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>

      {/* Transaction History */}
      <section class="rounded-2xl border border-[#1F1F24] bg-[#0D0D0F] p-4 space-y-4">
        <div class="flex flex-wrap items-center justify-between gap-2">
          <h2 class="text-sm font-semibold text-white">
            Historial del período {month} ({transactions.length})
          </h2>
          <div class="flex flex-wrap gap-2">
            <input
              type="search"
              value={searchQ}
              onInput={(e) => setSearchQ((e.target as HTMLInputElement).value)}
              placeholder="Buscar comercio o #tag..."
              class="rounded-xl border border-[#1F1F24] bg-black px-3 py-1.5 text-xs text-white placeholder-[#8E8E93]"
            />
            <select
              value={filterType}
              onChange={(e) =>
                setFilterType((e.target as HTMLSelectElement).value as 'all' | FinanceTxType)
              }
              class="rounded-xl border border-[#1F1F24] bg-black px-2.5 py-1.5 text-xs text-[#F4F4F5]"
            >
              <option value="all">Todos</option>
              <option value="expense">Gastos</option>
              <option value="income">Ingresos</option>
              <option value="transfer">Transferencias</option>
            </select>
            <select
              value={filterAccount}
              onChange={(e) =>
                setFilterAccount((e.target as HTMLSelectElement).value)
              }
              class="rounded-xl border border-[#1F1F24] bg-black px-2.5 py-1.5 text-xs text-[#F4F4F5]"
            >
              <option value="all">Todas las cuentas</option>
              {(summary?.accounts ?? []).map((a) => (
                <option key={a.id} value={a.id}>
                  {a.name}
                </option>
              ))}
            </select>
            <select
              value={filterCategory}
              onChange={(e) =>
                setFilterCategory((e.target as HTMLSelectElement).value)
              }
              class="rounded-xl border border-[#1F1F24] bg-black px-2.5 py-1.5 text-xs text-[#F4F4F5]"
            >
              <option value="all">Todas las categorías</option>
              {(summary?.categories ?? []).map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </select>
            <select
              value={filterProject}
              onChange={(e) =>
                setFilterProject((e.target as HTMLSelectElement).value)
              }
              class="rounded-xl border border-[#1F1F24] bg-black px-2.5 py-1.5 text-xs text-[#F4F4F5]"
            >
              <option value="all">Todos los proyectos</option>
              {projects.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name}
                </option>
              ))}
            </select>
          </div>
        </div>

        <div class="overflow-x-auto">
          <table class="w-full min-w-[780px] border-collapse text-left text-xs">
            <thead>
              <tr class="border-b border-[#1F1F24] text-[11px] uppercase tracking-wider text-[#8E8E93]">
                <th class="py-2.5 pr-3 font-medium">Fecha</th>
                <th class="px-3 py-2.5 font-medium">Concepto</th>
                <th class="px-3 py-2.5 font-medium">Categoría</th>
                <th class="px-3 py-2.5 font-medium">Cuenta</th>
                <th class="px-3 py-2.5 font-medium">Estado / Pago</th>
                <th class="px-3 py-2.5 font-medium text-right">Monto</th>
                <th class="pl-3 py-2.5 font-medium text-right">Acciones</th>
              </tr>
            </thead>
            <tbody class="divide-y divide-[#1F1F24]">
              {transactions.length === 0 ? (
                <tr>
                  <td colSpan={7} class="py-8 text-center text-[#8E8E93]">
                    Sin movimientos para estos filtros en {month}.
                  </td>
                </tr>
              ) : (
                transactions.map((tx) => {
                  const acc = accountsMap.get(tx.accountId);
                  const toAcc = tx.toAccountId
                    ? accountsMap.get(tx.toAccountId)
                    : null;
                  const cat = tx.categoryId ? categoriesMap.get(tx.categoryId) : null;
                  const proj = tx.projectId ? projectsMap.get(tx.projectId) : null;
                  return (
                    <tr key={tx.id} class="hover:bg-[#121215]/60">
                      <td class="py-2.5 pr-3 tabular-nums text-[#8E8E93]">
                        {tx.date}
                      </td>
                      <td class="px-3 py-2.5">
                        <div class="flex flex-wrap items-center gap-1.5">
                          <span class="font-medium text-white">{tx.title}</span>
                          {proj && (
                            <span
                              class="rounded-full border px-2 py-0.5 text-[10px] text-[#8E8E93]"
                              style={{ borderColor: `${proj.color}50` }}
                            >
                              {proj.name}
                            </span>
                          )}
                          {tx.installmentTotal && tx.installmentTotal > 1 && (
                            <span class="rounded-full border border-[#0A84FF]/30 bg-[#0A84FF]/15 px-2 py-0.5 text-[10px] text-[#0A84FF]">
                              Cuota {tx.installmentCurrent}/{tx.installmentTotal}
                            </span>
                          )}
                          {tx.installmentGroupId && !tx.isPaid && (
                            <button
                              type="button"
                              onClick={() => {
                                setAdvanceTx(tx);
                                setAdvanceCount('1');
                                setAdvanceError('');
                              }}
                              class="rounded-full border border-[#1F1F24] px-2 py-0.5 text-[10px] text-[#8E8E93] hover:text-white"
                            >
                              Adelantar
                            </button>
                          )}
                          {tx.tags.map((tag) => (
                            <span
                              key={tag}
                              class="rounded-full border border-[#1F1F24] bg-black px-2 py-0.5 text-[10px] text-[#8E8E93]"
                            >
                              #{tag}
                            </span>
                          ))}
                        </div>
                      </td>
                      <td class="px-3 py-2.5 text-[#8E8E93]">
                        {tx.type === 'transfer' ? (
                          <span>Transferencia</span>
                        ) : cat ? (
                          <span class="inline-flex items-center gap-1.5">
                            <span
                              class="h-2 w-2 rounded-full"
                              style={{ backgroundColor: cat.color }}
                            />
                            {cat.name}
                          </span>
                        ) : (
                          '—'
                        )}
                      </td>
                      <td class="px-3 py-2.5 text-[#8E8E93]">
                        {acc?.name ?? '—'}
                        {toAcc ? ` → ${toAcc.name}` : ''}
                      </td>
                      <td class="px-3 py-2.5 text-[10px] text-[#8E8E93]">
                        <span class="uppercase">{tx.paymentMethod}</span>
                        {acc?.type === 'credit' && (
                          <span
                            class={`ml-1.5 rounded-full px-1.5 py-0.5 text-[9px] ${
                              tx.isPaid
                                ? 'bg-emerald-500/15 text-emerald-400'
                                : 'bg-amber-500/15 text-amber-400'
                            }`}
                          >
                            {tx.isPaid ? 'Pagado' : 'Pendiente'}
                          </span>
                        )}
                      </td>
                      <td
                        class={`px-3 py-2.5 text-right font-semibold tabular-nums ${
                          tx.type === 'income'
                            ? 'text-emerald-400'
                            : tx.type === 'expense'
                            ? 'text-red-400'
                            : 'text-[#F4F4F5]'
                        }`}
                      >
                        {tx.type === 'income' ? '+' : tx.type === 'expense' ? '-' : ''}
                        {fmtMoney(tx.amount, tx.currency)}
                      </td>
                      <td class="pl-3 py-2.5 text-right">
                        <div class="inline-flex items-center gap-2">
                          <button
                            type="button"
                            onClick={() => openEditTx(tx)}
                            class="text-[#8E8E93] hover:text-white"
                          >
                            Editar
                          </button>
                          <button
                            type="button"
                            onClick={() => deleteTx(tx.id)}
                            class="text-[#8E8E93] hover:text-red-400"
                          >
                            <IconTrash className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </section>

      {/* Transaction Modal */}
      {txModalOpen && (
        <div
          class="fixed inset-0 z-50 flex items-center justify-center bg-black/80 px-4"
          onClick={(e) => {
            if (e.target === e.currentTarget) setTxModalOpen(false);
          }}
        >
          <div class="w-full max-w-md rounded-2xl border border-[#1F1F24] bg-[#0D0D0F] p-5 max-h-[90vh] overflow-y-auto">
            <h2 class="mb-4 text-base font-semibold text-white">
              {editingTxId ? 'Editar movimiento' : 'Nuevo movimiento'}
            </h2>
            <form onSubmit={submitTx} class="space-y-3 text-xs">
              <div class="grid grid-cols-3 gap-1 rounded-xl border border-[#1F1F24] bg-black p-1">
                {(['expense', 'income', 'transfer'] as const).map((t) => (
                  <button
                    key={t}
                    type="button"
                    onClick={() => setTxType(t)}
                    class={`rounded-lg py-1.5 font-medium ${
                      txType === t ? 'bg-[#0A84FF] text-white' : 'text-[#8E8E93]'
                    }`}
                  >
                    {t === 'expense' ? 'Gasto' : t === 'income' ? 'Ingreso' : 'Transferir'}
                  </button>
                ))}
              </div>

              <div class="grid grid-cols-2 gap-3">
                <div>
                  <label class="mb-1 block text-[#8E8E93]">Monto</label>
                  <input
                    type="number"
                    step="0.01"
                    min="0.01"
                    required
                    value={txAmount}
                    onInput={(e) => setTxAmount((e.target as HTMLInputElement).value)}
                    placeholder="12500"
                    class="w-full rounded-xl border border-[#1F1F24] bg-black px-3 py-2 text-white"
                  />
                </div>
                <div>
                  <label class="mb-1 block text-[#8E8E93]">Fecha compra</label>
                  <input
                    type="date"
                    required
                    value={txDate}
                    onInput={(e) => {
                      const d = (e.target as HTMLInputElement).value;
                      setTxDate(d);
                      if (!editingTxId && d) recalcBillingMonth(txAccountId, d);
                    }}
                    class="w-full rounded-xl border border-[#1F1F24] bg-black px-3 py-2 text-white"
                  />
                </div>
              </div>

              <div>
                <label class="mb-1 block text-[#8E8E93]">Concepto / Comercio</label>
                <input
                  type="text"
                  required
                  value={txTitle}
                  onInput={(e) => setTxTitle((e.target as HTMLInputElement).value)}
                  placeholder="Ej. Supermercado, Sueldo, Notebook..."
                  class="w-full rounded-xl border border-[#1F1F24] bg-black px-3 py-2 text-white"
                />
              </div>

              <div class="grid grid-cols-2 gap-3">
                <div>
                  <label class="mb-1 block text-[#8E8E93]">
                    {txType === 'transfer' ? 'Cuenta origen' : 'Cuenta / Tarjeta'}
                  </label>
                  <select
                    value={txAccountId}
                    onChange={(e) => {
                      const nextId = (e.target as HTMLSelectElement).value;
                      setTxAccountId(nextId);
                      if (!editingTxId) recalcBillingMonth(nextId, txDate);
                    }}
                    class="w-full rounded-xl border border-[#1F1F24] bg-black px-3 py-2 text-white"
                  >
                    {(summary?.accounts ?? []).map((a) => (
                      <option key={a.id} value={a.id}>
                        {a.name} ({a.currency}){a.type === 'credit' ? ' · Crédito' : ''}
                      </option>
                    ))}
                  </select>
                </div>

                {txType === 'transfer' ? (
                  <div>
                    <label class="mb-1 block text-[#8E8E93]">Cuenta destino</label>
                    <select
                      value={txToAccountId}
                      onChange={(e) =>
                        setTxToAccountId((e.target as HTMLSelectElement).value)
                      }
                      class="w-full rounded-xl border border-[#1F1F24] bg-black px-3 py-2 text-white"
                    >
                      {(summary?.accounts ?? []).map((a) => (
                        <option key={a.id} value={a.id}>
                          {a.name} ({a.currency})
                        </option>
                      ))}
                    </select>
                  </div>
                ) : (
                  <div>
                    <label class="mb-1 block text-[#8E8E93]">Categoría</label>
                    <select
                      value={txCategoryId}
                      onChange={(e) =>
                        setTxCategoryId((e.target as HTMLSelectElement).value)
                      }
                      class="w-full rounded-xl border border-[#1F1F24] bg-black px-3 py-2 text-white"
                    >
                      <option value="">Sin categoría</option>
                      {(summary?.categories ?? [])
                        .filter((c) => c.type === txType)
                        .map((c) => (
                          <option key={c.id} value={c.id}>
                            {c.name}
                          </option>
                        ))}
                    </select>
                  </div>
                )}
              </div>

              {isCreditTxForm && (
                <div class="rounded-xl border border-[#0A84FF]/30 bg-[#0A84FF]/10 p-3 space-y-2">
                  <div class="flex items-center justify-between">
                    <span class="font-medium text-white">1ª cuota impacta en</span>
                    <div class="flex gap-1">
                      <button
                        type="button"
                        onClick={() => setTxFirstBillingMonth(currentMonth)}
                        class={`rounded-lg px-2 py-0.5 text-[10px] ${
                          txFirstBillingMonth === currentMonth
                            ? 'bg-[#0A84FF] text-white'
                            : 'border border-[#1F1F24] bg-black text-[#8E8E93]'
                        }`}
                      >
                        Este mes
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          setTxFirstBillingMonth(shiftYearMonth(currentMonth, 1))
                        }
                        class={`rounded-lg px-2 py-0.5 text-[10px] ${
                          txFirstBillingMonth === shiftYearMonth(currentMonth, 1)
                            ? 'bg-[#0A84FF] text-white'
                            : 'border border-[#1F1F24] bg-black text-[#8E8E93]'
                        }`}
                      >
                        Mes siguiente
                      </button>
                    </div>
                  </div>
                  <div class="flex items-center justify-between gap-2">
                    <button
                      type="button"
                      onClick={() =>
                        setTxFirstBillingMonth((m) => shiftYearMonth(m, -1))
                      }
                      class="rounded-lg border border-[#1F1F24] bg-black px-2 py-1 text-white"
                    >
                      ‹
                    </button>
                    <span class="font-semibold tabular-nums text-white">
                      {formatMonthLabel(txFirstBillingMonth)} ({txFirstBillingMonth})
                    </span>
                    <button
                      type="button"
                      onClick={() =>
                        setTxFirstBillingMonth((m) => shiftYearMonth(m, 1))
                      }
                      class="rounded-lg border border-[#1F1F24] bg-black px-2 py-1 text-white"
                    >
                      ›
                    </button>
                  </div>
                </div>
              )}

              <div class="grid grid-cols-2 gap-3">
                <div>
                  <label class="mb-1 block text-[#8E8E93]">Medio de pago</label>
                  <select
                    value={txMethod}
                    onChange={(e) =>
                      setTxMethod(
                        (e.target as HTMLSelectElement).value as FinancePaymentMethod
                      )
                    }
                    class="w-full rounded-xl border border-[#1F1F24] bg-black px-3 py-2 text-white"
                  >
                    <option value="debit">Débito</option>
                    <option value="credit">Crédito</option>
                    <option value="transfer">Transferencia</option>
                    <option value="cash">Efectivo</option>
                    <option value="qr">QR</option>
                    <option value="other">Otro</option>
                  </select>
                </div>

                {!editingTxId && txType === 'expense' && (
                  <div>
                    <label class="mb-1 block text-[#8E8E93]">Cuotas</label>
                    <input
                      type="number"
                      min="1"
                      max="48"
                      value={txInstallments}
                      onInput={(e) =>
                        setTxInstallments((e.target as HTMLInputElement).value)
                      }
                      class="w-full rounded-xl border border-[#1F1F24] bg-black px-3 py-2 text-white"
                    />
                  </div>
                )}
              </div>

              <div>
                <label class="mb-1 block text-[#8E8E93]">Proyecto (opcional)</label>
                <select
                  value={txProjectId}
                  onChange={(e) => setTxProjectId((e.target as HTMLSelectElement).value)}
                  class="w-full rounded-xl border border-[#1F1F24] bg-black px-3 py-2 text-white"
                >
                  <option value="">Sin proyecto</option>
                  {projects.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.name}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label class="mb-1 block text-[#8E8E93]">Etiquetas (separadas por coma)</label>
                <input
                  type="text"
                  value={txTags}
                  onInput={(e) => setTxTags((e.target as HTMLInputElement).value)}
                  placeholder="super, oficina, viaje"
                  class="w-full rounded-xl border border-[#1F1F24] bg-black px-3 py-2 text-white"
                />
              </div>

              <div class="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setTxModalOpen(false)}
                  class="rounded-xl border border-[#1F1F24] px-3.5 py-2 text-[#8E8E93]"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  class="rounded-xl bg-[#0A84FF] px-4 py-2 font-medium text-white"
                >
                  Guardar
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {advanceTx && (
        <div
          class="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4 backdrop-blur-sm"
          onClick={(e) => {
            if (e.target === e.currentTarget) setAdvanceTx(null);
          }}
        >
          <form
            onSubmit={submitAdvance}
            class="w-full max-w-sm rounded-2xl border border-[#1F1F24] bg-[#0D0D0F] p-5 space-y-4 text-xs"
          >
            <div>
              <h3 class="text-sm font-semibold text-white">Adelantar cuotas</h3>
              <p class="mt-0.5 text-[#8E8E93]">
                Traé cuotas futuras de <span class="text-white">{advanceTx.title}</span> al resumen de{' '}
                <span class="font-medium text-[#0A84FF]">{month}</span>.
              </p>
            </div>
            <div>
              <label class="mb-1 block text-[#8E8E93]">Cantidad de cuotas a adelantar</label>
              <input
                type="number"
                min="1"
                max="48"
                value={advanceCount}
                onInput={(e) => setAdvanceCount((e.target as HTMLInputElement).value)}
                class="w-full rounded-xl border border-[#1F1F24] bg-black px-3 py-2 text-white"
              />
            </div>
            {advanceError && <p class="text-red-400">{advanceError}</p>}
            <div class="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setAdvanceTx(null)}
                class="rounded-full border border-[#1F1F24] px-3.5 py-1.5 text-[#8E8E93]"
              >
                Cancelar
              </button>
              <button
                type="submit"
                class="rounded-full bg-[#0A84FF] px-4 py-1.5 font-semibold text-white"
              >
                Adelantar a {month}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Pay Statement Modal */}
      {payCardModal && (
        <div
          class="fixed inset-0 z-50 flex items-center justify-center bg-black/80 px-4"
          onClick={(e) => {
            if (e.target === e.currentTarget) setPayCardModal(null);
          }}
        >
          <div class="w-full max-w-sm rounded-2xl border border-[#1F1F24] bg-[#0D0D0F] p-5">
            <h2 class="mb-3 text-base font-semibold text-white">
              Pagar resumen · {payCardModal.name}
            </h2>
            <form onSubmit={submitPayStatement} class="space-y-3 text-xs">
              <div>
                <label class="mb-1 block text-[#8E8E93]">Pagar desde cuenta líquida</label>
                <select
                  required
                  value={payFromAccountId}
                  onChange={(e) =>
                    setPayFromAccountId((e.target as HTMLSelectElement).value)
                  }
                  class="w-full rounded-xl border border-[#1F1F24] bg-black px-3 py-2 text-white"
                >
                  {(summary?.liquidAccounts ?? []).map((a) => (
                    <option key={a.id} value={a.id}>
                      {a.name} ({fmtMoney(a.currentBalance ?? 0, a.currency)})
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label class="mb-1 block text-[#8E8E93]">Monto ({payCardModal.currency})</label>
                <input
                  type="number"
                  step="0.01"
                  min="0.01"
                  required
                  value={payAmountInput}
                  onInput={(e) =>
                    setPayAmountInput((e.target as HTMLInputElement).value)
                  }
                  class="w-full rounded-xl border border-[#1F1F24] bg-black px-3 py-2 text-white"
                />
              </div>
              <div class="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setPayCardModal(null)}
                  class="rounded-xl border border-[#1F1F24] px-3.5 py-2 text-[#8E8E93]"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  class="rounded-xl bg-[#0A84FF] px-4 py-2 font-medium text-white"
                >
                  Confirmar pago
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Account / Card Modal */}
      {accModalOpen && (
        <div
          class="fixed inset-0 z-50 flex items-center justify-center bg-black/80 px-4"
          onClick={(e) => {
            if (e.target === e.currentTarget) setAccModalOpen(false);
          }}
        >
          <div class="w-full max-w-sm rounded-2xl border border-[#1F1F24] bg-[#0D0D0F] p-5">
            <h2 class="mb-4 text-base font-semibold text-white">
              {accType === 'credit' ? 'Nueva Tarjeta de Crédito' : 'Nueva Cuenta'}
            </h2>
            <form onSubmit={submitAccount} class="space-y-3 text-xs">
              <input
                type="text"
                required
                value={accName}
                onInput={(e) => setAccName((e.target as HTMLInputElement).value)}
                placeholder={
                  accType === 'credit'
                    ? 'Ej. Galicia Visa, NaranjaX Crédito'
                    : 'Ej. Galicia, MercadoPago, Efectivo'
                }
                class="w-full rounded-xl border border-[#1F1F24] bg-black px-3 py-2 text-white"
              />
              <div class="grid grid-cols-2 gap-3">
                <select
                  value={accType}
                  onChange={(e) =>
                    setAccType((e.target as HTMLSelectElement).value as FinanceAccountType)
                  }
                  class="rounded-xl border border-[#1F1F24] bg-black px-3 py-2 text-white"
                >
                  <option value="bank">Banco</option>
                  <option value="wallet">Billetera</option>
                  <option value="cash">Efectivo</option>
                  <option value="savings">Ahorros</option>
                  <option value="credit">Tarjeta de Crédito</option>
                </select>
                <input
                  type="text"
                  value={accCurrency}
                  onInput={(e) => setAccCurrency((e.target as HTMLInputElement).value)}
                  placeholder="ARS / USD"
                  class="rounded-xl border border-[#1F1F24] bg-black px-3 py-2 uppercase text-white"
                />
              </div>

              {accType === 'credit' ? (
                <div class="space-y-3 rounded-xl border border-[#1F1F24] bg-black p-3">
                  <div class="grid grid-cols-2 gap-2">
                    <div>
                      <label class="mb-1 block text-[#8E8E93]">Día de cierre</label>
                      <input
                        type="number"
                        min="1"
                        max="31"
                        value={accClosingDay}
                        onInput={(e) =>
                          setAccClosingDay((e.target as HTMLInputElement).value)
                        }
                        class="w-full rounded-lg border border-[#1F1F24] bg-[#0D0D0F] px-2.5 py-1.5 text-white"
                      />
                    </div>
                    <div>
                      <label class="mb-1 block text-[#8E8E93]">Día vencimiento</label>
                      <input
                        type="number"
                        min="1"
                        max="31"
                        value={accDueDay}
                        onInput={(e) =>
                          setAccDueDay((e.target as HTMLInputElement).value)
                        }
                        class="w-full rounded-lg border border-[#1F1F24] bg-[#0D0D0F] px-2.5 py-1.5 text-white"
                      />
                    </div>
                  </div>
                  <input
                    type="number"
                    min="0"
                    step="0.01"
                    value={accCreditLimit}
                    onInput={(e) =>
                      setAccCreditLimit((e.target as HTMLInputElement).value)
                    }
                    placeholder="Límite de crédito (opcional)"
                    class="w-full rounded-lg border border-[#1F1F24] bg-[#0D0D0F] px-2.5 py-1.5 text-white"
                  />
                  <select
                    value={accDefaultPayFrom}
                    onChange={(e) =>
                      setAccDefaultPayFrom((e.target as HTMLSelectElement).value)
                    }
                    class="w-full rounded-lg border border-[#1F1F24] bg-[#0D0D0F] px-2.5 py-1.5 text-white"
                  >
                    <option value="">Cuenta de pago habitual...</option>
                    {(summary?.liquidAccounts ?? []).map((a) => (
                      <option key={a.id} value={a.id}>
                        {a.name} ({a.currency})
                      </option>
                    ))}
                  </select>
                </div>
              ) : null}

              <div class="flex items-center gap-3">
                {accType !== 'credit' && (
                  <input
                    type="number"
                    step="0.01"
                    value={accInitial}
                    onInput={(e) => setAccInitial((e.target as HTMLInputElement).value)}
                    placeholder="Saldo inicial"
                    class="flex-1 rounded-xl border border-[#1F1F24] bg-black px-3 py-2 text-white"
                  />
                )}
                <input
                  type="color"
                  value={accColor}
                  onInput={(e) => setAccColor((e.target as HTMLInputElement).value)}
                  class="h-9 w-12 cursor-pointer rounded border border-[#1F1F24] bg-black p-0.5"
                />
              </div>

              <div class="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setAccModalOpen(false)}
                  class="rounded-xl border border-[#1F1F24] px-3.5 py-2 text-[#8E8E93]"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  class="rounded-xl bg-[#0A84FF] px-4 py-2 font-medium text-white"
                >
                  Guardar
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {advanceTx && (
        <div
          class="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4 backdrop-blur-sm"
          onClick={(e) => {
            if (e.target === e.currentTarget) setAdvanceTx(null);
          }}
        >
          <form
            onSubmit={submitAdvance}
            class="w-full max-w-sm rounded-2xl border border-[#1F1F24] bg-[#0D0D0F] p-5 space-y-4 text-xs"
          >
            <div>
              <h3 class="text-sm font-semibold text-white">Adelantar cuotas</h3>
              <p class="mt-0.5 text-[#8E8E93]">
                Traé cuotas futuras de <span class="text-white">{advanceTx.title}</span> al resumen de{' '}
                <span class="font-medium text-[#0A84FF]">{month}</span>.
              </p>
            </div>
            <div>
              <label class="mb-1 block text-[#8E8E93]">Cantidad de cuotas a adelantar</label>
              <input
                type="number"
                min="1"
                max="48"
                value={advanceCount}
                onInput={(e) => setAdvanceCount((e.target as HTMLInputElement).value)}
                class="w-full rounded-xl border border-[#1F1F24] bg-black px-3 py-2 text-white"
              />
            </div>
            {advanceError && <p class="text-red-400">{advanceError}</p>}
            <div class="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setAdvanceTx(null)}
                class="rounded-full border border-[#1F1F24] px-3.5 py-1.5 text-[#8E8E93]"
              >
                Cancelar
              </button>
              <button
                type="submit"
                class="rounded-full bg-[#0A84FF] px-4 py-1.5 font-semibold text-white"
              >
                Adelantar a {month}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Category Modal */}
      {catModalOpen && (
        <div
          class="fixed inset-0 z-50 flex items-center justify-center bg-black/80 px-4"
          onClick={(e) => {
            if (e.target === e.currentTarget) setCatModalOpen(false);
          }}
        >
          <div class="w-full max-w-sm rounded-2xl border border-[#1F1F24] bg-[#0D0D0F] p-5">
            <h2 class="mb-4 text-base font-semibold text-white">Nueva Categoría</h2>
            <form onSubmit={submitCategory} class="space-y-3 text-xs">
              <input
                type="text"
                required
                value={catName}
                onInput={(e) => setCatName((e.target as HTMLInputElement).value)}
                placeholder="Nombre categoría"
                class="w-full rounded-xl border border-[#1F1F24] bg-black px-3 py-2 text-white"
              />
              <div class="grid grid-cols-2 gap-3">
                <select
                  value={catType}
                  onChange={(e) =>
                    setCatType((e.target as HTMLSelectElement).value as 'expense' | 'income')
                  }
                  class="rounded-xl border border-[#1F1F24] bg-black px-3 py-2 text-white"
                >
                  <option value="expense">Gasto</option>
                  <option value="income">Ingreso</option>
                </select>
                <input
                  type="color"
                  value={catColor}
                  onInput={(e) => setCatColor((e.target as HTMLInputElement).value)}
                  class="h-9 w-full cursor-pointer rounded border border-[#1F1F24] bg-black p-0.5"
                />
              </div>
              <input
                type="number"
                min="0"
                step="0.01"
                value={catBudget}
                onInput={(e) => setCatBudget((e.target as HTMLInputElement).value)}
                placeholder="Presupuesto mensual opcional"
                class="w-full rounded-xl border border-[#1F1F24] bg-black px-3 py-2 text-white"
              />
              <div class="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setCatModalOpen(false)}
                  class="rounded-xl border border-[#1F1F24] px-3.5 py-2 text-[#8E8E93]"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  class="rounded-xl bg-[#0A84FF] px-4 py-2 font-medium text-white"
                >
                  Crear
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Recurring (Income / Expense) Modal */}
      {recModalOpen && (
        <div
          class="fixed inset-0 z-50 flex items-center justify-center bg-black/80 px-4"
          onClick={(e) => {
            if (e.target === e.currentTarget) setRecModalOpen(false);
          }}
        >
          <div class="w-full max-w-sm rounded-2xl border border-[#1F1F24] bg-[#0D0D0F] p-5">
            <h2 class="mb-4 text-base font-semibold text-white">
              Nuevo Movimiento Fijo
            </h2>
            <form onSubmit={submitRecurring} class="space-y-3 text-xs">
              <div class="grid grid-cols-2 gap-1 rounded-xl border border-[#1F1F24] bg-black p-1">
                <button
                  type="button"
                  onClick={() => setRecType('expense')}
                  class={`rounded-lg py-1.5 font-medium ${
                    recType === 'expense' ? 'bg-red-500/20 text-red-400' : 'text-[#8E8E93]'
                  }`}
                >
                  - Gasto Fijo
                </button>
                <button
                  type="button"
                  onClick={() => setRecType('income')}
                  class={`rounded-lg py-1.5 font-medium ${
                    recType === 'income'
                      ? 'bg-emerald-500/20 text-emerald-400'
                      : 'text-[#8E8E93]'
                  }`}
                >
                  + Ingreso Fijo
                </button>
              </div>

              <input
                type="text"
                required
                value={recTitle}
                onInput={(e) => setRecTitle((e.target as HTMLInputElement).value)}
                placeholder={
                  recType === 'income'
                    ? 'Ej. Sueldo, Alquiler cobrado, Retainer'
                    : 'Ej. Alquiler, Fibra óptica, Spotify'
                }
                class="w-full rounded-xl border border-[#1F1F24] bg-black px-3 py-2 text-white"
              />
              <div class="grid grid-cols-3 gap-2">
                <input
                  type="number"
                  step="0.01"
                  min="0.01"
                  required
                  value={recAmount}
                  onInput={(e) => setRecAmount((e.target as HTMLInputElement).value)}
                  placeholder="Monto"
                  class="rounded-xl border border-[#1F1F24] bg-black px-3 py-2 text-white"
                />
                <select
                  value={recCurrency}
                  onChange={(e) =>
                    setRecCurrency((e.target as HTMLSelectElement).value as 'ARS' | 'USD')
                  }
                  class="rounded-xl border border-[#1F1F24] bg-black px-3 py-2 text-white"
                >
                  <option value="ARS">ARS</option>
                  <option value="USD">USD</option>
                </select>
                <select
                  value={recFreq}
                  onChange={(e) =>
                    setRecFreq(
                      (e.target as HTMLSelectElement).value as
                        | 'weekly'
                        | 'monthly'
                        | 'yearly'
                    )
                  }
                  class="rounded-xl border border-[#1F1F24] bg-black px-3 py-2 text-white"
                >
                  <option value="monthly">Mensual</option>
                  <option value="weekly">Semanal</option>
                  <option value="yearly">Anual</option>
                </select>
              </div>
              <div class="grid grid-cols-2 gap-3">
                <select
                  value={recAccountId}
                  onChange={(e) => setRecAccountId((e.target as HTMLSelectElement).value)}
                  class="rounded-xl border border-[#1F1F24] bg-black px-3 py-2 text-white"
                >
                  {(summary?.accounts ?? []).map((a) => (
                    <option key={a.id} value={a.id}>
                      {a.name}
                    </option>
                  ))}
                </select>
                <select
                  value={recCategoryId}
                  onChange={(e) =>
                    setRecCategoryId((e.target as HTMLSelectElement).value)
                  }
                  class="rounded-xl border border-[#1F1F24] bg-black px-3 py-2 text-white"
                >
                  <option value="">Categoría...</option>
                  {(summary?.categories ?? [])
                    .filter((c) => c.type === recType)
                    .map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.name}
                      </option>
                    ))}
                </select>
              </div>
              <div>
                <label class="mb-1 block text-[#8E8E93]">Próximo vencimiento / cobro</label>
                <input
                  type="date"
                  required
                  value={recDue}
                  onInput={(e) => setRecDue((e.target as HTMLInputElement).value)}
                  class="w-full rounded-xl border border-[#1F1F24] bg-black px-3 py-2 text-white"
                />
              </div>
              <div class="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setRecModalOpen(false)}
                  class="rounded-xl border border-[#1F1F24] px-3.5 py-2 text-[#8E8E93]"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  class="rounded-xl bg-[#0A84FF] px-4 py-2 font-medium text-white"
                >
                  Guardar
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {advanceTx && (
        <div
          class="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4 backdrop-blur-sm"
          onClick={(e) => {
            if (e.target === e.currentTarget) setAdvanceTx(null);
          }}
        >
          <form
            onSubmit={submitAdvance}
            class="w-full max-w-sm rounded-2xl border border-[#1F1F24] bg-[#0D0D0F] p-5 space-y-4 text-xs"
          >
            <div>
              <h3 class="text-sm font-semibold text-white">Adelantar cuotas</h3>
              <p class="mt-0.5 text-[#8E8E93]">
                Traé cuotas futuras de <span class="text-white">{advanceTx.title}</span> al resumen de{' '}
                <span class="font-medium text-[#0A84FF]">{month}</span>.
              </p>
            </div>
            <div>
              <label class="mb-1 block text-[#8E8E93]">Cantidad de cuotas a adelantar</label>
              <input
                type="number"
                min="1"
                max="48"
                value={advanceCount}
                onInput={(e) => setAdvanceCount((e.target as HTMLInputElement).value)}
                class="w-full rounded-xl border border-[#1F1F24] bg-black px-3 py-2 text-white"
              />
            </div>
            {advanceError && <p class="text-red-400">{advanceError}</p>}
            <div class="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setAdvanceTx(null)}
                class="rounded-full border border-[#1F1F24] px-3.5 py-1.5 text-[#8E8E93]"
              >
                Cancelar
              </button>
              <button
                type="submit"
                class="rounded-full bg-[#0A84FF] px-4 py-1.5 font-semibold text-white"
              >
                Adelantar a {month}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
