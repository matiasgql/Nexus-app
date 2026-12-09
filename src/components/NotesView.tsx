import { useCallback, useEffect, useMemo, useState } from 'preact/hooks';
import type { NoteDTO, ProjectDTO } from '../lib/types';
import { IconPlus, IconTrash } from './Icons';

export function NotesView() {
  const [notes, setNotes] = useState<NoteDTO[]>([]);
  const [projects, setProjects] = useState<ProjectDTO[]>([]);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [query, setQuery] = useState('');
  const [projectFilter, setProjectFilter] = useState('all');

  const [title, setTitle] = useState('');
  const [content, setContent] = useState('');
  const [projectId, setProjectId] = useState<string>('');
  const [saving, setSaving] = useState(false);

  const load = useCallback(async () => {
    const [nRes, pRes] = await Promise.all([fetch('/api/notes'), fetch('/api/projects')]);
    if (nRes.ok) {
      const list = ((await nRes.json()) as { notes?: NoteDTO[] }).notes ?? [];
      setNotes(list);
    }
    if (pRes.ok) {
      setProjects(((await pRes.json()) as { projects?: ProjectDTO[] }).projects ?? []);
    }
  }, []);

  useEffect(() => {
    load();
    const handler = () => load();
    window.addEventListener('nexus:data-changed', handler);
    return () => window.removeEventListener('nexus:data-changed', handler);
  }, [load]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return notes.filter((n) => {
      if (projectFilter !== 'all' && n.projectId !== projectFilter) return false;
      if (!q) return true;
      return (
        n.title.toLowerCase().includes(q) || n.content.toLowerCase().includes(q)
      );
    });
  }, [notes, query, projectFilter]);

  const selectNote = (n: NoteDTO) => {
    setSelectedId(n.id);
    setTitle(n.title);
    setContent(n.content);
    setProjectId(n.projectId ?? '');
  };

  const createNewNote = async () => {
    const res = await fetch('/api/notes', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        title: 'Nueva nota',
        content: '',
        projectId: projectFilter !== 'all' ? projectFilter : null,
      }),
    });
    if (res.ok) {
      const { note } = (await res.json()) as { note: NoteDTO };
      setNotes((prev) => [note, ...prev]);
      selectNote(note);
    }
  };

  const saveCurrent = async () => {
    if (!selectedId || !title.trim()) return;
    setSaving(true);
    try {
      const res = await fetch(`/api/notes/${selectedId}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          title: title.trim(),
          content,
          projectId: projectId || null,
        }),
      });
      if (res.ok) {
        const { note } = (await res.json()) as { note: NoteDTO };
        setNotes((prev) => prev.map((x) => (x.id === note.id ? note : x)));
      }
    } finally {
      setSaving(false);
    }
  };

  const togglePin = async (n: NoteDTO) => {
    const nextPinned = !n.pinned;
    setNotes((prev) =>
      prev
        .map((x) => (x.id === n.id ? { ...x, pinned: nextPinned } : x))
        .sort((a, b) => Number(b.pinned) - Number(a.pinned))
    );
    await fetch(`/api/notes/${n.id}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ pinned: nextPinned }),
    });
  };

  const deleteNote = async (id: string) => {
    setNotes((prev) => prev.filter((n) => n.id !== id));
    if (selectedId === id) {
      setSelectedId(null);
      setTitle('');
      setContent('');
    }
    await fetch(`/api/notes/${id}`, { method: 'DELETE' });
  };

  return (
    <div class="space-y-5">
      <div class="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 class="text-2xl font-semibold tracking-tight text-white">Brain Dump</h1>
          <p class="text-xs text-[#8E8E93]">Notas rápidas en Markdown con búsqueda instantánea</p>
        </div>
        <button
          type="button"
          onClick={createNewNote}
          class="inline-flex items-center gap-1.5 rounded-xl bg-[#0A84FF] px-4 py-2 text-xs font-medium text-white hover:bg-[#0070E0]"
        >
          <IconPlus className="h-4 w-4" />
          <span>Nueva Nota</span>
        </button>
      </div>

      <div class="grid grid-cols-1 lg:grid-cols-3 gap-4">
        {/* Sidebar List */}
        <div class="space-y-3 rounded-2xl border border-[#1F1F24] bg-[#0D0D0F] p-3.5">
          <input
            type="search"
            value={query}
            onInput={(e) => setQuery((e.target as HTMLInputElement).value)}
            placeholder="Buscar notas..."
            class="w-full rounded-xl border border-[#1F1F24] bg-black px-3 py-2 text-xs text-white placeholder-[#8E8E93] focus:border-[#0A84FF] focus:outline-none"
          />
          <select
            value={projectFilter}
            onChange={(e) => setProjectFilter((e.target as HTMLSelectElement).value)}
            class="w-full rounded-xl border border-[#1F1F24] bg-black px-3 py-1.5 text-xs text-[#8E8E93]"
          >
            <option value="all">Todos los proyectos</option>
            {projects.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name}
              </option>
            ))}
          </select>

          <div class="space-y-1.5 max-h-[520px] overflow-y-auto">
            {filtered.length === 0 ? (
              <p class="py-6 text-center text-xs text-[#8E8E93]">Sin notas.</p>
            ) : (
              filtered.map((n) => (
                <div
                  key={n.id}
                  onClick={() => selectNote(n)}
                  class={`cursor-pointer rounded-xl border p-3 transition ${
                    selectedId === n.id
                      ? 'border-[#0A84FF]/60 bg-[#121215]'
                      : 'border-[#1F1F24] bg-black hover:border-[#2E2E36]'
                  }`}
                >
                  <div class="flex items-center justify-between gap-2">
                    <p class="truncate text-xs font-medium text-white">{n.title}</p>
                    <div class="flex items-center gap-1.5 shrink-0">
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          togglePin(n);
                        }}
                        title="Fijar nota"
                        class={`text-xs ${
                          n.pinned ? 'text-[#0A84FF]' : 'text-[#8E8E93] hover:text-white'
                        }`}
                      >
                        ★
                      </button>
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          deleteNote(n.id);
                        }}
                        class="text-[#8E8E93] hover:text-red-400"
                      >
                        <IconTrash className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </div>
                  <p class="mt-1 line-clamp-2 text-[11px] text-[#8E8E93]">
                    {n.content || 'Nota vacía'}
                  </p>
                </div>
              ))
            )}
          </div>
        </div>

        {/* Editor */}
        <div class="lg:col-span-2 rounded-2xl border border-[#1F1F24] bg-[#0D0D0F] p-4 flex flex-col">
          {selectedId ? (
            <>
              <div class="mb-3 flex flex-wrap items-center justify-between gap-2 border-b border-[#1F1F24] pb-3">
                <input
                  type="text"
                  value={title}
                  onInput={(e) => setTitle((e.target as HTMLInputElement).value)}
                  class="flex-1 bg-transparent text-lg font-semibold text-white focus:outline-none"
                />
                <div class="flex items-center gap-2">
                  <select
                    value={projectId}
                    onChange={(e) =>
                      setProjectId((e.target as HTMLSelectElement).value)
                    }
                    class="rounded-xl border border-[#1F1F24] bg-black px-2.5 py-1.5 text-xs text-[#8E8E93]"
                  >
                    <option value="">Sin proyecto</option>
                    {projects.map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.name}
                      </option>
                    ))}
                  </select>
                  <button
                    type="button"
                    onClick={saveCurrent}
                    disabled={saving}
                    class="rounded-xl bg-[#0A84FF] px-3.5 py-1.5 text-xs font-medium text-white hover:bg-[#0070E0]"
                  >
                    {saving ? 'Guardando...' : 'Guardar'}
                  </button>
                </div>
              </div>
              <textarea
                rows={16}
                value={content}
                onInput={(e) => setContent((e.target as HTMLTextAreaElement).value)}
                onBlur={saveCurrent}
                placeholder="Escribí tus ideas en Markdown..."
                class="flex-1 w-full resize-none rounded-xl border border-[#1F1F24] bg-black p-4 font-mono text-xs leading-relaxed text-[#F4F4F5] focus:border-[#0A84FF] focus:outline-none"
              />
            </>
          ) : (
            <div class="flex flex-1 items-center justify-center py-20 text-xs text-[#8E8E93]">
              Seleccioná una nota o creá una nueva para empezar a escribir.
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
