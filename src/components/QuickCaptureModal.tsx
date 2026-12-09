import { useState } from 'preact/hooks';

interface Props {
  open: boolean;
  onClose: () => void;
}

export function QuickCaptureModal({ open, onClose }: Props) {
  const [mode, setMode] = useState<'task' | 'note'>('task');
  const [title, setTitle] = useState('');
  const [extra, setExtra] = useState('');
  const [priority, setPriority] = useState<'alta' | 'media' | 'baja'>('media');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  if (!open) return null;

  const submit = async (e: Event) => {
    e.preventDefault();
    if (!title.trim() || saving) return;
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
              onClick={() => setMode('task')}
              class={`rounded-md px-3 py-1 text-xs font-medium transition ${
                mode === 'task'
                  ? 'bg-[#0A84FF] text-white'
                  : 'text-[#8E8E93] hover:text-[#F4F4F5]'
              }`}
            >
              Nueva Tarea
            </button>
            <button
              type="button"
              onClick={() => setMode('note')}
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
          <input
            type="text"
            autoFocus
            value={title}
            onInput={(e) => setTitle((e.target as HTMLInputElement).value)}
            placeholder={mode === 'task' ? 'Título de la tarea...' : 'Título de la nota...'}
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
              disabled={saving || !title.trim()}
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
