import { useEffect, useMemo, useState } from 'preact/hooks';
import type { FinanceAccountDTO, FinanceCategoryDTO } from '../lib/types';

interface Props {
  open: boolean;
  onClose: () => void;
}

function parseFinanceQuickInput(raw: string): {
  type: 'expense' | 'income';
  amount: number;
  title: string;
} | null {
  const trimmed = raw.trim();
  if (!trimmed) return null;
  const match = trimmed.match(/^([+-]?)\s*(\d+(?:[.,]\d{1,2})?)\s+(.+)$/);
  if (!match) return null;
  const sign = match[1];
  const num = parseFloat(match[2].replace(',', '.'));
  if (!Number.isFinite(num) || num <= 0) return null;
  return {
    type: sign === '+' ? 'income' : 'expense',
    amount: num,
    title: match[3].trim(),
  };
}

export function QuickCaptureModal({ open, onClose }: Props) {
  const [mode, setMode] = useState<'task' | 'note' | 'finance' | 'food'>('task');
  const [foodAction, setFoodAction] = useState<'plate' | 'grocery'>('plate');
  const [foodMealType, setFoodMealType] = useState<'desayuno' | 'almuerzo' | 'merienda' | 'cena' | 'snack'>('almuerzo');
  const [title, setTitle] = useState('');
  const [extra, setExtra] = useState('');
  const [priority, setPriority] = useState<'alta' | 'media' | 'baja'>('media');

  // Finance quick capture
  const [finInput, setFinInput] = useState('');
  const [accounts, setAccounts] = useState<FinanceAccountDTO[]>([]);
  const [categories, setCategories] = useState<FinanceCategoryDTO[]>([]);
  const [accountId, setAccountId] = useState('');
  const [categoryId, setCategoryId] = useState('');
  const [paymentMethod, setPaymentMethod] = useState('debit');

  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    if (!open || mode !== 'finance') return;
    Promise.all([fetch('/api/finance/accounts'), fetch('/api/finance/categories')])
      .then(async ([aRes, cRes]) => {
        if (aRes.ok) {
          const ad = (await aRes.json()) as { accounts?: FinanceAccountDTO[] };
          const list = ad.accounts ?? [];
          setAccounts(list);
          if (!accountId && list[0]) setAccountId(list[0].id);
        }
        if (cRes.ok) {
          const cd = (await cRes.json()) as { categories?: FinanceCategoryDTO[] };
          setCategories(cd.categories ?? []);
        }
      })
      .catch(() => {});
  }, [open, mode, accountId]);

  const parsedFin = useMemo(() => parseFinanceQuickInput(finInput), [finInput]);

  if (!open) return null;

  const submit = async (e: Event) => {
    e.preventDefault();
    if (saving) return;

    if (mode === 'food') {
      if (!title.trim()) return;
      setSaving(true);
      setError('');
      try {
        const res =
          foodAction === 'plate'
            ? await fetch('/api/food/plates', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                  title: title.trim(),
                  mealType: foodMealType,
                  context: 'casa',
                  tzOffset: new Date().getTimezoneOffset(),
                }),
              })
            : await fetch('/api/food/groceries', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                  action: 'add_item',
                  name: title.trim(),
                }),
              });
        if (!res.ok) throw new Error('No se pudo guardar');
        setTitle('');
        onClose();
        window.dispatchEvent(new CustomEvent('nexus:data-changed'));
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Error');
      } finally {
        setSaving(false);
      }
      return;
    }

    if (mode === 'finance') {
      if (!parsedFin) {
        setError('Usá formato: -12500 café  o  +500000 proyecto');
        return;
      }
      setSaving(true);
      setError('');
      try {
        const res = await fetch('/api/finance/transactions', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            type: parsedFin.type,
            amount: parsedFin.amount,
            title: parsedFin.title,
            accountId: accountId || undefined,
            categoryId: categoryId || null,
            paymentMethod,
          }),
        });
        if (!res.ok) {
          const d = (await res.json().catch(() => ({}))) as { error?: string };
          throw new Error(d.error || 'Error guardando movimiento');
        }
        setFinInput('');
        onClose();
        window.dispatchEvent(new CustomEvent('nexus:data-changed'));
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Error');
      } finally {
        setSaving(false);
      }
      return;
    }

    if (!title.trim()) return;
    setSaving(true);
    setError('');
    try {
      const endpoint = mode === 'task' ? '/api/tasks' : '/api/notes';
      const body =
        mode === 'task'
          ? { title: title.trim(), description: extra.trim(), priority }
          : { title: title.trim(), content: extra.trim() };
      const res = await fetch(endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      });
      if (!res.ok) {
        const d = (await res.json().catch(() => ({}))) as { error?: string };
        throw new Error(d.error || 'Error guardando');
      }
      setTitle('');
      setExtra('');
      onClose();
      window.dispatchEvent(new CustomEvent('nexus:data-changed'));
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Error');
    } finally {
      setSaving(false);
    }
  };

  const filteredCats = categories.filter(
    (c) => c.type === (parsedFin?.type === 'income' ? 'income' : 'expense')
  );

  return (
    <div
      class="fixed inset-0 z-50 flex items-start justify-center bg-black/80 px-4 pt-20 backdrop-blur-xs"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div class="w-full max-w-lg rounded-2xl border border-[#1F1F24] bg-[#0D0D0F] p-5 shadow-2xl">
        <div class="mb-4 flex items-center justify-between">
          <div class="flex gap-1.5 rounded-lg border border-[#1F1F24] bg-black p-1">
            <button
              type="button"
              onClick={() => {
                setMode('task');
                setError('');
              }}
              class={`rounded-md px-3 py-1 text-xs font-medium transition ${
                mode === 'task'
                  ? 'bg-[#0A84FF] text-white'
                  : 'text-[#8E8E93] hover:text-[#F4F4F5]'
              }`}
            >
              Tarea
            </button>
            <button
              type="button"
              onClick={() => {
                setMode('finance');
                setError('');
              }}
              class={`rounded-md px-3 py-1 text-xs font-medium transition ${
                mode === 'finance'
                  ? 'bg-[#0A84FF] text-white'
                  : 'text-[#8E8E93] hover:text-[#F4F4F5]'
              }`}
            >
              Finanzas
            </button>
            <button
              type="button"
              onClick={() => {
                setMode('food');
                setError('');
              }}
              class={`rounded-md px-3 py-1 text-xs font-medium transition ${
                mode === 'food'
                  ? 'bg-[#0A84FF] text-white'
                  : 'text-[#8E8E93] hover:text-[#F4F4F5]'
              }`}
            >
              Comida
            </button>
            <button
              type="button"
              onClick={() => {
                setMode('note');
                setError('');
              }}
              class={`rounded-md px-3 py-1 text-xs font-medium transition ${
                mode === 'note'
                  ? 'bg-[#0A84FF] text-white'
                  : 'text-[#8E8E93] hover:text-[#F4F4F5]'
              }`}
            >
              Brain Dump
            </button>
          </div>
          <button
            type="button"
            onClick={onClose}
            class="text-xs text-[#8E8E93] hover:text-white"
          >
            ESC
          </button>
        </div>

        <form onSubmit={submit} class="space-y-3">
          {mode === 'finance' ? (
            <>
              <input
                type="text"
                autoFocus
                value={finInput}
                onInput={(e) => setFinInput((e.target as HTMLInputElement).value)}
                placeholder="Ej: -12500 café   o   +500000 proyecto"
                class="w-full rounded-xl border border-[#1F1F24] bg-black px-3.5 py-2.5 text-sm text-[#F4F4F5] placeholder-[#8E8E93] focus:border-[#0A84FF] focus:outline-none"
              />
              {parsedFin && (
                <div class="flex items-center justify-between rounded-xl border border-[#1F1F24] bg-black px-3 py-2 text-xs">
                  <span
                    class={
                      parsedFin.type === 'income' ? 'text-emerald-400' : 'text-red-400'
                    }
                  >
                    {parsedFin.type === 'income' ? '+ Ingreso' : '- Gasto'} ·{' '}
                    ${parsedFin.amount.toLocaleString('es-AR')}
                  </span>
                  <span class="text-[#F4F4F5] font-medium">{parsedFin.title}</span>
                </div>
              )}
              <div class="grid grid-cols-3 gap-2">
                <select
                  value={accountId}
                  onChange={(e) => setAccountId((e.target as HTMLSelectElement).value)}
                  class="rounded-xl border border-[#1F1F24] bg-black px-2.5 py-2 text-xs text-[#F4F4F5]"
                >
                  {accounts.length === 0 ? (
                    <option value="">Efectivo (auto)</option>
                  ) : (
                    accounts
                      .filter((a) => !a.archived)
                      .map((a) => (
                        <option key={a.id} value={a.id}>
                          {a.name} ({a.currency})
                        </option>
                      ))
                  )}
                </select>
                <select
                  value={categoryId}
                  onChange={(e) => setCategoryId((e.target as HTMLSelectElement).value)}
                  class="rounded-xl border border-[#1F1F24] bg-black px-2.5 py-2 text-xs text-[#F4F4F5]"
                >
                  <option value="">Categoría…</option>
                  {filteredCats.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name}
                    </option>
                  ))}
                </select>
                <select
                  value={paymentMethod}
                  onChange={(e) =>
                    setPaymentMethod((e.target as HTMLSelectElement).value)
                  }
                  class="rounded-xl border border-[#1F1F24] bg-black px-2.5 py-2 text-xs text-[#F4F4F5]"
                >
                  <option value="debit">Débito</option>
                  <option value="credit">Crédito</option>
                  <option value="transfer">Transferencia</option>
                  <option value="cash">Efectivo</option>
                  <option value="qr">QR</option>
                  <option value="other">Otro</option>
                </select>
              </div>
            </>
          ) : mode === 'food' ? null : (
            <>
              <input
                type="text"
                autoFocus
                value={title}
                onInput={(e) => setTitle((e.target as HTMLInputElement).value)}
                placeholder={
                  mode === 'task' ? 'Título de la tarea...' : 'Título de la nota...'
                }
                class="w-full rounded-xl border border-[#1F1F24] bg-black px-3.5 py-2.5 text-sm text-[#F4F4F5] placeholder-[#8E8E93] focus:border-[#0A84FF] focus:outline-none"
              />

              <textarea
                rows={mode === 'task' ? 2 : 4}
                value={extra}
                onInput={(e) => setExtra((e.target as HTMLTextAreaElement).value)}
                placeholder={
                  mode === 'task' ? 'Descripción opcional...' : 'Escribí en Markdown...'
                }
                class="w-full rounded-xl border border-[#1F1F24] bg-black px-3.5 py-2.5 text-sm text-[#F4F4F5] placeholder-[#8E8E93] focus:border-[#0A84FF] focus:outline-none"
              />

              {mode === 'task' && (
                <div class="flex items-center gap-2">
                  <span class="text-xs text-[#8E8E93]">Prioridad:</span>
                  {(['alta', 'media', 'baja'] as const).map((p) => (
                    <button
                      key={p}
                      type="button"
                      onClick={() => setPriority(p)}
                      class={`rounded-full border px-2.5 py-0.5 text-xs capitalize transition ${
                        priority === p
                          ? p === 'alta'
                            ? 'border-red-500/40 bg-red-500/20 text-red-400'
                            : p === 'media'
                            ? 'border-amber-500/40 bg-amber-500/20 text-amber-400'
                            : 'border-emerald-500/40 bg-emerald-500/20 text-emerald-400'
                          : 'border-[#1F1F24] bg-black text-[#8E8E93]'
                      }`}
                    >
                      {p}
                    </button>
                  ))}
                </div>
              )}
            </>
          )}

          {mode === 'food' && (
            <div class="space-y-3">
              <div class="flex gap-1.5">
                <button
                  type="button"
                  onClick={() => setFoodAction('plate')}
                  class={`rounded-full border px-3 py-1 text-xs ${
                    foodAction === 'plate'
                      ? 'border-[#0A84FF] bg-[#0A84FF]/15 text-[#0A84FF]'
                      : 'border-[#1F1F24] text-[#8E8E93]'
                  }`}
                >
                  🍽️ Registrar plato hoy
                </button>
                <button
                  type="button"
                  onClick={() => setFoodAction('grocery')}
                  class={`rounded-full border px-3 py-1 text-xs ${
                    foodAction === 'grocery'
                      ? 'border-[#0A84FF] bg-[#0A84FF]/15 text-[#0A84FF]'
                      : 'border-[#1F1F24] text-[#8E8E93]'
                  }`}
                >
                  🛒 A lista de compras
                </button>
              </div>
              <input
                type="text"
                autoFocus
                value={title}
                onInput={(e) => setTitle((e.target as HTMLInputElement).value)}
                placeholder={
                  foodAction === 'plate'
                    ? '¿Qué comiste?'
                    : 'Producto para el super (ej. Palta)'
                }
                class="w-full rounded-xl border border-[#1F1F24] bg-black px-3.5 py-2.5 text-sm text-white placeholder-[#8E8E93] focus:border-[#0A84FF] focus:outline-none"
              />
              {foodAction === 'plate' && (
                <select
                  value={foodMealType}
                  onChange={(e) =>
                    setFoodMealType(
                      (e.target as HTMLSelectElement).value as typeof foodMealType
                    )
                  }
                  class="rounded-xl border border-[#1F1F24] bg-black px-3 py-2 text-xs text-white"
                >
                  <option value="desayuno">Desayuno</option>
                  <option value="almuerzo">Almuerzo</option>
                  <option value="merienda">Merienda</option>
                  <option value="cena">Cena</option>
                  <option value="snack">Snack</option>
                </select>
              )}
            </div>
          )}

          {error && <p class="text-xs text-red-400">{error}</p>}

          <div class="flex justify-end gap-2 pt-1">
            <button
              type="button"
              onClick={onClose}
              class="rounded-xl border border-[#1F1F24] px-3.5 py-2 text-xs text-[#8E8E93] hover:text-white"
            >
              Cancelar
            </button>
            <button
              type="submit"
              disabled={
                saving ||
                (mode === 'finance' ? !parsedFin : !title.trim())
              }
              class="rounded-xl bg-[#0A84FF] px-4 py-2 text-xs font-medium text-white hover:bg-[#0070E0] disabled:opacity-40"
            >
              {saving ? 'Guardando...' : 'Guardar'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
