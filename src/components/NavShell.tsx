import { useEffect, useState } from 'preact/hooks';
import {
  IconCalendar,
  IconFinance,
  IconFood,
  IconHabits,
  IconHealth,
  IconMore,
  IconNotes,
  IconPlus,
  IconSettings,
  IconTarget,
  IconTasks,
  IconToday,
} from './Icons';
import { QuickCaptureModal } from './QuickCaptureModal';

interface Props {
  currentPath: string;
  userName: string;
  userRole: string;
}

const NAV_ITEMS = [
  { href: '/', label: 'Hoy', Icon: IconToday },
  { href: '/tasks', label: 'Tareas', Icon: IconTasks },
  { href: '/metas', label: 'Metas', Icon: IconTarget },
  { href: '/habits', label: 'Hábitos', Icon: IconHabits },
  { href: '/health', label: 'Salud', Icon: IconHealth },
  { href: '/comidas', label: 'Comidas', Icon: IconFood },
  { href: '/finanzas', label: 'Finanzas', Icon: IconFinance },
  { href: '/calendar', label: 'Calendario', Icon: IconCalendar },
  { href: '/notes', label: 'Notas', Icon: IconNotes },
  { href: '/settings', label: 'Ajustes', Icon: IconSettings },
];

export function NavShell({ currentPath, userName, userRole }: Props) {
  const [activePath, setActivePath] = useState(currentPath);
  const [collapsed, setCollapsed] = useState(false);
  const [quickOpen, setQuickOpen] = useState(false);
  const [moreOpen, setMoreOpen] = useState(false);

  useEffect(() => {
    const syncPath = () => setActivePath(window.location.pathname);
    document.addEventListener('astro:page-load', syncPath);
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setQuickOpen((prev) => !prev);
      } else if (e.key === 'Escape') {
        setQuickOpen(false);
        setMoreOpen(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('astro:page-load', syncPath);
      window.removeEventListener('keydown', onKeyDown);
    };
  }, []);

  const isActive = (href: string) =>
    href === '/' ? activePath === '/' : activePath.startsWith(href);

  const mobilePrimary = [
    NAV_ITEMS[0], // Hoy
    NAV_ITEMS[1], // Tareas
    NAV_ITEMS[6], // Finanzas
    NAV_ITEMS[4], // Salud
  ];
  const mobileSecondary = [
    NAV_ITEMS[2], // Metas
    NAV_ITEMS[3], // Hábitos
    NAV_ITEMS[5], // Comidas
    NAV_ITEMS[7], // Calendario
    NAV_ITEMS[8], // Notas
    NAV_ITEMS[9], // Ajustes
  ];

  return (
    <>
      {/* Desktop Collapsible Sidebar */}
      <aside
        class={`hidden md:flex md:fixed md:inset-y-0 md:left-0 z-30 flex-col border-r border-[#1F1F24] bg-[#0D0D0F] shrink-0 ${
          collapsed ? 'w-16' : 'w-60'
        }`}
      >
        <div class="flex h-14 items-center justify-between border-b border-[#1F1F24] px-3.5">
          {!collapsed && (
            <a href="/" class="flex items-center gap-2 font-semibold tracking-tight text-white">
              <span class="flex h-6 w-6 items-center justify-center rounded-md bg-[#0A84FF] text-xs font-bold text-white">
                N
              </span>
              <span>Nexus</span>
            </a>
          )}
          <button
            type="button"
            onClick={() => setCollapsed((c) => !c)}
            title={collapsed ? 'Expandir menú' : 'Colapsar menú'}
            class="rounded-lg p-1.5 text-[#8E8E93] hover:bg-[#121215] hover:text-white"
          >
            <svg class="h-4 w-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
              {collapsed ? (
                <path d="M9 18l6-6-6-6" />
              ) : (
                <path d="M15 18l-6-6 6-6" />
              )}
            </svg>
          </button>
        </div>

        <div class="p-2.5">
          <button
            type="button"
            onClick={() => setQuickOpen(true)}
            class="flex w-full items-center justify-center gap-2 rounded-full bg-[#0A84FF] px-3.5 py-2.5 text-xs font-semibold text-white transition"
          >
            <IconPlus className="h-4 w-4 shrink-0" />
            {!collapsed && (
              <span class="flex flex-1 items-center justify-between">
                <span>Captura rápida</span>
                <kbd class="rounded-full bg-black/20 px-2 py-0.5 text-[10px]">⌘K</kbd>
              </span>
            )}
          </button>
        </div>

        <nav class="flex-1 space-y-1 px-2.5 py-1">
          {NAV_ITEMS.map(({ href, label, Icon }) => {
            const active = isActive(href);
            return (
              <a
                key={href}
                href={href}
                data-astro-prefetch="viewport"
                class={`flex items-center gap-3 rounded-full px-3.5 py-2 text-sm transition duration-200 ${
                  active
                    ? 'bg-[var(--accent-soft)] font-semibold text-[var(--accent)] ring-1 ring-[var(--accent-border)] shadow-sm'
                    : 'text-[var(--text-secondary)] hover:bg-[var(--bg-elevated)] hover:text-[var(--text-primary)]'
                }`}
              >
                <Icon className={`h-4 w-4 shrink-0 ${active ? 'text-[var(--accent)]' : ''}`} />
                {!collapsed && <span>{label}</span>}
              </a>
            );
          })}
        </nav>

        <div class="border-t border-[#1F1F24] p-3">
          {!collapsed ? (
            <div class="flex items-center justify-between gap-2">
              <div class="min-w-0">
                <p class="truncate text-xs font-medium text-[#F4F4F5]">{userName}</p>
                <p class="text-[11px] uppercase tracking-wider text-[#8E8E93]">{userRole}</p>
              </div>
              <a
                href="/settings"
                class="rounded-lg border border-[#1F1F24] px-2 py-1 text-[11px] text-[#8E8E93] hover:text-white"
              >
                Cuenta
              </a>
            </div>
          ) : (
            <div class="flex justify-center">
              <span class="flex h-7 w-7 items-center justify-center rounded-full border border-[#1F1F24] bg-[#121215] text-xs font-semibold">
                {userName.slice(0, 1).toUpperCase()}
              </span>
            </div>
          )}
        </div>
      </aside>

      {/* Mobile Floating Quick Capture Button */}
      <button
        type="button"
        onClick={() => setQuickOpen(true)}
        aria-label="Captura rápida"
        class="md:hidden fixed right-4 bottom-20 z-30 flex h-12 w-12 items-center justify-center rounded-full bg-[#0A84FF] text-white shadow-lg shadow-[#0A84FF]/30 active:scale-95 transition"
      >
        <IconPlus className="h-5 w-5" />
      </button>

      {/* Mobile "Más" Drawer */}
      {moreOpen && (
        <div
          class="md:hidden fixed inset-0 z-40 flex items-end bg-black/75 backdrop-blur-xs"
          onClick={(e) => {
            if (e.target === e.currentTarget) setMoreOpen(false);
          }}
        >
          <div class="w-full rounded-t-2xl border-t border-[#1F1F24] bg-[#0D0D0F] p-4 pb-8 safe-bottom">
            <div class="mx-auto mb-3 h-1 w-10 rounded-full bg-[#1F1F24]" />
            <p class="mb-3 px-1 text-xs font-medium uppercase tracking-wider text-[#8E8E93]">
              Más módulos
            </p>
            <div class="grid grid-cols-3 gap-2">
              {mobileSecondary.map(({ href, label, Icon }) => {
                const active = isActive(href);
                return (
                  <a
                    key={href}
                    href={href}
                    class={`flex flex-col items-center gap-1.5 rounded-xl border p-3 text-xs ${
                      active
                        ? 'border-[#0A84FF]/50 bg-[#0A84FF]/10 text-white'
                        : 'border-[#1F1F24] bg-[#121215] text-[#8E8E93]'
                    }`}
                  >
                    <Icon className="h-5 w-5" />
                    <span>{label}</span>
                  </a>
                );
              })}
            </div>
          </div>
        </div>
      )}

      {/* Mobile Fixed Bottom Tab Bar */}
      <nav class="md:hidden fixed inset-x-0 bottom-0 z-30 border-t border-[#1F1F24] bg-[#0D0D0F]/95 backdrop-blur-md safe-bottom">
        <div class="grid grid-cols-5 h-15">
          {mobilePrimary.map(({ href, label, Icon }) => {
            const active = isActive(href);
            return (
              <a
                key={href}
                href={href}
                class={`flex flex-col items-center justify-center gap-1 text-[11px] ${
                  active ? 'text-[#0A84FF] font-medium' : 'text-[#8E8E93]'
                }`}
              >
                <Icon className="h-5 w-5" />
                <span>{label}</span>
              </a>
            );
          })}
          <button
            type="button"
            onClick={() => setMoreOpen((o) => !o)}
            class={`flex flex-col items-center justify-center gap-1 text-[11px] ${
              mobileSecondary.some((item) => isActive(item.href))
                ? 'text-[#0A84FF] font-medium'
                : 'text-[#8E8E93]'
            }`}
          >
            <IconMore className="h-5 w-5" />
            <span>Más</span>
          </button>
        </div>
      </nav>

      <QuickCaptureModal open={quickOpen} onClose={() => setQuickOpen(false)} />
    </>
  );
}
