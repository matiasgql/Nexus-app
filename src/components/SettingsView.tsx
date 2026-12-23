import { useCallback, useEffect, useState } from 'preact/hooks';
import {
  configureNativeHealthSync,
  getAndroidWidgetDiagnostics,
  getHealthBridgeStatus,
  isAndroidNative,
  openAndroidBatterySettings,
  pinAndroidWidget,
  refreshNativeWidgets,
  requestNativeHealthPermissions,
  runNativeHealthSyncNow,
  type AndroidWidgetType,
  type HealthAvailabilityResult,
  type WidgetDiagnosticsResult,
} from '../lib/native-health';
import {
  applyThemeToDocument,
  THEME_PRESETS,
  type ThemeMode,
} from '../lib/theme';
import { IconPlus, IconSync, IconTrash } from './Icons';

interface Props {
  userName: string;
  userEmail: string;
  userRole: 'admin' | 'user';
  initialThemeMode: ThemeMode;
  initialAccentColor: string;
}

interface ApiKeyRow {
  id: string;
  label: string;
  prefix: string;
  lastUsedAt: string | null;
  createdAt: string;
}

interface InviteRow {
  id: string;
  code: string;
  usedBy: string | null;
  usedAt: string | null;
  expiresAt: string | null;
  createdAt: string;
}

interface UserRow {
  id: string;
  name: string;
  email: string;
  role: string;
  createdAt: string;
}

export function SettingsView({
  userName,
  userEmail,
  userRole,
  initialThemeMode,
  initialAccentColor,
}: Props) {
  const [themeMode, setThemeMode] = useState<ThemeMode>(initialThemeMode);
  const [accentColor, setAccentColor] = useState<string>(initialAccentColor);
  const [accentHexInput, setAccentHexInput] = useState<string>(initialAccentColor);
  const [themeSavedMsg, setThemeSavedMsg] = useState('');

  const [apiKeys, setApiKeys] = useState<ApiKeyRow[]>([]);
  const [newKeyLabel, setNewKeyLabel] = useState('Android Health Connect');
  const [createdKeySecret, setCreatedKeySecret] = useState('');

  // Admin state
  const [invites, setInvites] = useState<InviteRow[]>([]);
  const [users, setUsers] = useState<UserRow[]>([]);
  const [copiedCode, setCopiedCode] = useState('');

  // Native Android state
  const [nativeAndroid, setNativeAndroid] = useState(false);
  const [healthStatus, setHealthStatus] = useState<HealthAvailabilityResult | null>(null);
  const [widgetDiag, setWidgetDiag] = useState<WidgetDiagnosticsResult | null>(null);
  const [linkingAndroid, setLinkingAndroid] = useState(false);
  const [androidMsg, setAndroidMsg] = useState('');

  // Import state
  const [importText, setImportText] = useState('');
  const [importMsg, setImportMsg] = useState('');

  const loadSettings = useCallback(async () => {
    const kRes = await fetch('/api/settings/api-keys');
    if (kRes.ok) {
      setApiKeys(((await kRes.json()) as { apiKeys?: ApiKeyRow[] }).apiKeys ?? []);
    }
    if (userRole === 'admin') {
      const aRes = await fetch('/api/admin/invites');
      if (aRes.ok) {
        const d = (await aRes.json()) as { invites?: InviteRow[]; users?: UserRow[] };
        setInvites(d.invites ?? []);
        setUsers(d.users ?? []);
      }
    }
  }, [userRole]);

  useEffect(() => {
    setNativeAndroid(isAndroidNative());
    getHealthBridgeStatus().then(setHealthStatus);
    getAndroidWidgetDiagnostics().then(setWidgetDiag);
    loadSettings();
  }, [loadSettings]);

  const saveAppearance = async (nextMode: ThemeMode, nextAccent: string) => {
    setThemeMode(nextMode);
    setAccentColor(nextAccent);
    setAccentHexInput(nextAccent);
    applyThemeToDocument(nextMode, nextAccent);
    setThemeSavedMsg('Guardando...');
    const res = await fetch('/api/settings/appearance', {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ themeMode: nextMode, accentColor: nextAccent }),
    });
    setThemeSavedMsg(res.ok ? 'Guardado' : 'Error');
    setTimeout(() => setThemeSavedMsg(''), 1500);
  };

  const logout = async () => {
    await fetch('/api/auth/sign-out', { method: 'POST' });
    window.location.href = '/login';
  };

  const createApiKey = async (e: Event) => {
    e.preventDefault();
    const res = await fetch('/api/settings/api-keys', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ label: newKeyLabel.trim() || 'Android Sync' }),
    });
    if (res.ok) {
      const d = (await res.json()) as { plaintextKey: string; apiKey: ApiKeyRow };
      setCreatedKeySecret(d.plaintextKey);
      setApiKeys((prev) => [d.apiKey, ...prev]);
    }
  };

  const revokeApiKey = async (id: string) => {
    setApiKeys((prev) => prev.filter((k) => k.id !== id));
    await fetch(`/api/settings/api-keys?id=${encodeURIComponent(id)}`, {
      method: 'DELETE',
    });
  };

  const linkAndroidApp = async () => {
    setLinkingAndroid(true);
    setAndroidMsg('');
    try {
      const res = await fetch('/api/settings/api-keys', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ label: `Android (${new Date().toISOString().slice(0, 10)})` }),
      });
      if (!res.ok) throw new Error('No se pudo generar la API Key');
      const { plaintextKey, apiKey } = (await res.json()) as {
        plaintextKey: string;
        apiKey: ApiKeyRow;
      };
      setApiKeys((prev) => [apiKey, ...prev]);

      const perm = await requestNativeHealthPermissions();
      await configureNativeHealthSync(window.location.origin, plaintextKey, 2);
      const sync = await runNativeHealthSyncNow(30);
      const nextStatus = await getHealthBridgeStatus();
      setHealthStatus(nextStatus);

      setAndroidMsg(
        sync.ok
          ? `App vinculada. Permisos: ${perm.granted ? 'OK' : 'Pendiente'}. Sincronizados ${sync.summariesSent ?? 0} días y ${sync.workoutsSent ?? 0} entrenamientos.`
          : `App vinculada y sync programado cada 2h. ${sync.error ?? ''}`
      );
    } catch (err) {
      setAndroidMsg(err instanceof Error ? err.message : 'Error vinculando Android');
    } finally {
      setLinkingAndroid(false);
    }
  };

  const generateInvite = async () => {
    const res = await fetch('/api/admin/invites', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ expiresInDays: 14 }),
    });
    if (res.ok) {
      const { invite } = (await res.json()) as { invite: InviteRow };
      setInvites((prev) => [invite, ...prev]);
    }
  };

  const deleteInvite = async (id: string) => {
    setInvites((prev) => prev.filter((i) => i.id !== id));
    await fetch(`/api/admin/invites?id=${encodeURIComponent(id)}`, { method: 'DELETE' });
  };

  const copyInviteLink = async (code: string) => {
    const url = `${window.location.origin}/register?invite=${encodeURIComponent(code)}`;
    await navigator.clipboard.writeText(url);
    setCopiedCode(code);
    setTimeout(() => setCopiedCode(''), 2000);
  };

  const runImport = async (jsonStr: string) => {
    setImportMsg('');
    try {
      const parsed = JSON.parse(jsonStr);
      const res = await fetch('/api/settings/import', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(parsed),
      });
      const d = (await res.json()) as {
        error?: string;
        imported?: { tasks: number; projects: number; notes: number; finance?: number };
      };
      if (!res.ok) throw new Error(d.error || 'Error importando');
      setImportMsg(
        `Importado: ${d.imported?.tasks ?? 0} tareas, ${d.imported?.projects ?? 0} proyectos, ${d.imported?.notes ?? 0} notas, ${d.imported?.finance ?? 0} registros financieros.`
      );
      setImportText('');
    } catch (err) {
      setImportMsg(err instanceof Error ? err.message : 'JSON inválido');
    }
  };

  const handleFileUpload = (e: Event) => {
    const file = (e.target as HTMLInputElement).files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        runImport(reader.result);
      }
    };
    reader.readAsText(file);
  };

  return (
    <div class="space-y-6">
      <div>
        <h1 class="text-2xl font-semibold tracking-tight text-white">Ajustes</h1>
        <p class="text-xs text-[#8E8E93]">Apariencia, cuenta, Health Connect, invitaciones y backup</p>
      </div>

      {/* Appearance */}
      <section class="rounded-2xl border border-[#1F1F24] bg-[#0D0D0F] p-5 space-y-4">
        <div class="flex items-center justify-between">
          <div>
            <h2 class="text-sm font-semibold text-white">Apariencia</h2>
            <p class="text-xs text-[#8E8E93]">
              Tema visual y color acentual sincronizados con tu cuenta
            </p>
          </div>
          {themeSavedMsg && (
            <span class="text-xs text-[#0A84FF]">{themeSavedMsg}</span>
          )}
        </div>

        <div class="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div>
            <p class="mb-2 text-xs text-[#8E8E93]">Modo de tema</p>
            <div class="grid grid-cols-3 gap-1 rounded-xl border border-[#1F1F24] bg-black p-1">
              {(
                [
                  ['system', 'Sistema'],
                  ['dark', 'Oscuro'],
                  ['light', 'Claro'],
                ] as const
              ).map(([m, label]) => (
                <button
                  key={m}
                  type="button"
                  onClick={() => saveAppearance(m, accentColor)}
                  class={`rounded-lg py-1.5 text-xs font-medium transition ${
                    themeMode === m
                      ? 'bg-[#0A84FF] text-white'
                      : 'text-[#8E8E93] hover:text-white'
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>
          </div>

          <div>
            <p class="mb-2 text-xs text-[#8E8E93]">Color acentual</p>
            <div class="flex flex-wrap items-center gap-2">
              {THEME_PRESETS.map((p) => {
                const active = accentColor.toUpperCase() === p.hex.toUpperCase();
                return (
                  <button
                    key={p.hex}
                    type="button"
                    title={p.name}
                    onClick={() => saveAppearance(themeMode, p.hex)}
                    class={`h-7 w-7 rounded-full border transition ${
                      active
                        ? 'scale-110 ring-2 ring-offset-2 ring-offset-black ring-[#0A84FF]'
                        : 'border-[#1F1F24]'
                    }`}
                    style={{ backgroundColor: p.hex }}
                  />
                );
              })}

              <input
                type="color"
                value={accentColor}
                onChange={(e) =>
                  saveAppearance(
                    themeMode,
                    (e.target as HTMLInputElement).value.toUpperCase()
                  )
                }
                class="h-7 w-9 cursor-pointer rounded border border-[#1F1F24] bg-black p-0.5"
              />

              <input
                type="text"
                value={accentHexInput}
                onInput={(e) => {
                  const val = (e.target as HTMLInputElement).value.toUpperCase();
                  setAccentHexInput(val);
                  if (/^#[0-9A-F]{6}$/.test(val)) {
                    saveAppearance(themeMode, val);
                  }
                }}
                placeholder="#0A84FF"
                class="w-22 rounded-xl border border-[#1F1F24] bg-black px-2.5 py-1 font-mono text-xs text-white"
              />
            </div>
          </div>
        </div>
      </section>

      {/* Profile & Session */}
      <section class="rounded-2xl border border-[#1F1F24] bg-[#0D0D0F] p-5">
        <div class="flex flex-wrap items-center justify-between gap-4">
          <div>
            <p class="text-sm font-medium text-white">{userName}</p>
            <p class="text-xs text-[#8E8E93]">
              {userEmail} · <span class="uppercase text-[#0A84FF]">{userRole}</span>
            </p>
          </div>
          <button
            type="button"
            onClick={logout}
            class="rounded-xl border border-red-500/30 bg-red-500/10 px-4 py-2 text-xs font-medium text-red-400 hover:bg-red-500/20"
          >
            Cerrar sesión
          </button>
        </div>
      </section>

      {/* Android / Health Connect */}
      <section class="rounded-2xl border border-[#1F1F24] bg-[#0D0D0F] p-5 space-y-4">
        <div class="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 class="text-sm font-semibold text-white">
              Android & Health Connect (Mi Fitness / Redmi Watch)
            </h2>
            <p class="text-xs text-[#8E8E93]">
              {nativeAndroid
                ? `Disponible: ${healthStatus?.available ? 'Sí' : 'No'} · Permisos: ${
                    healthStatus?.hasPermissions ? 'Concedidos' : 'Pendientes'
                  }`
                : 'Abrí Nexus desde la app Android para vincular Health Connect y los 5 widgets de inicio en 1 clic.'}
            </p>
          </div>

          {nativeAndroid && (
            <div class="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={linkAndroidApp}
                disabled={linkingAndroid}
                class="rounded-xl bg-[#0A84FF] px-4 py-2 text-xs font-medium text-white hover:bg-[#0070E0]"
              >
                {linkingAndroid ? 'Vinculando...' : 'Vincular esta App Android'}
              </button>
              <button
                type="button"
                onClick={async () => {
                  setAndroidMsg('Sincronizando...');
                  const r = await runNativeHealthSyncNow(7);
                  setAndroidMsg(
                    r.ok
                      ? `Sincronizados ${r.summariesSent ?? 0} días`
                      : r.error || 'Error al sincronizar'
                  );
                }}
                class="inline-flex items-center gap-1.5 rounded-xl border border-[#1F1F24] bg-black px-3 py-2 text-xs text-white"
              >
                <IconSync className="h-3.5 w-3.5" />
                <span>Sincronizar ahora</span>
              </button>
              <button
                type="button"
                onClick={async () => {
                  setAndroidMsg('Actualizando widgets...');
                  const r = await refreshNativeWidgets();
                  setAndroidMsg(
                    r.ok
                      ? 'Widgets actualizados correctamente'
                      : 'No se pudieron actualizar los widgets (verificá la vinculación)'
                  );
                }}
                class="rounded-xl border border-[#1F1F24] bg-black px-3 py-2 text-xs text-white"
              >
                Actualizar widgets
              </button>
              <button
                type="button"
                onClick={() => openAndroidBatterySettings()}
                class="rounded-xl border border-[#1F1F24] bg-black px-3 py-2 text-xs text-[#8E8E93] hover:text-white"
              >
                Ajustes de batería
              </button>
            </div>
          )}
        </div>

        {androidMsg && (
          <div class="rounded-xl border border-[#0A84FF]/30 bg-[#0A84FF]/10 px-3.5 py-2.5 text-xs text-[#F4F4F5]">
            {androidMsg}
          </div>
        )}

        {nativeAndroid && (
          <div class="border-t border-[#1F1F24] pt-4 space-y-2.5">
            <div>
              <h3 class="text-xs font-medium uppercase tracking-wider text-[#8E8E93]">
                Widgets de pantalla de inicio
              </h3>
              <p class="mt-0.5 text-[11px] text-[#8E8E93]">
                {widgetDiag
                  ? `Registrados en Android: ${widgetDiag.registeredCount} · Activos en inicio: ${widgetDiag.activeCount} · Fijar automático: ${widgetDiag.pinSupported ? 'Sí' : 'No (bloqueado por el launcher)'}`
                  : 'Agregá cualquier widget en 1 toque (o buscalos en Widgets → Más widgets).'}
              </p>
              {widgetDiag && !widgetDiag.pinSupported && (
                <p class="mt-1 text-[11px] text-amber-400">
                  HyperOS desactiva el fijado automático desde apps. Instalá el APK v1.2, limpiá caché de «Lanzador del sistema» y buscalos en Widgets → Más widgets.
                </p>
              )}
            </div>
            <div class="flex flex-wrap gap-2">
              {(
                [
                  ['today', 'Resumen de Hoy'],
                  ['tasks', 'Tareas y Foco'],
                  ['habits', 'Hábitos y Rachas'],
                  ['health', 'Salud y Metas'],
                  ['finance', 'Finanzas y Accesos'],
                ] as [AndroidWidgetType, string][]
              ).map(([type, label]) => (
                <button
                  key={type}
                  type="button"
                  onClick={async () => {
                    const r = await pinAndroidWidget(type);
                    if (r.supported && r.requested) {
                      setAndroidMsg(
                        `Solicitud enviada para fijar «${label}». Confirmá en el aviso del sistema.`
                      );
                    } else if (!r.supported) {
                      setAndroidMsg(
                        'Tu launcher no permite fijar widgets automáticamente. Agregalo desde Widgets → Widgets de Android → Nexus.'
                      );
                    } else {
                      setAndroidMsg(
                        'No se pudo abrir el diálogo para fijar el widget. Instalá la última versión del APK o agregalo desde el selector de widgets.'
                      );
                    }
                  }}
                  class="rounded-full border border-[#1F1F24] bg-black px-3 py-1.5 text-xs font-medium text-white hover:border-[#0A84FF]"
                >
                  + {label}
                </button>
              ))}
            </div>
          </div>
        )}

        {/* API Keys */}
        <div class="border-t border-[#1F1F24] pt-4 space-y-3">
          <h3 class="text-xs font-medium uppercase tracking-wider text-[#8E8E93]">
            API Keys personales (/api/health/ingest)
          </h3>

          <form onSubmit={createApiKey} class="flex flex-wrap gap-2">
            <input
              type="text"
              value={newKeyLabel}
              onInput={(e) => setNewKeyLabel((e.target as HTMLInputElement).value)}
              placeholder="Etiqueta (ej. Redmi Note)"
              class="flex-1 min-w-[200px] rounded-xl border border-[#1F1F24] bg-black px-3 py-2 text-xs text-white"
            />
            <button
              type="submit"
              class="inline-flex items-center gap-1 rounded-xl border border-[#1F1F24] bg-black px-3.5 py-2 text-xs text-white hover:border-[#0A84FF]"
            >
              <IconPlus className="h-3.5 w-3.5" />
              <span>Generar API Key</span>
            </button>
          </form>

          {createdKeySecret && (
            <div class="rounded-xl border border-emerald-500/30 bg-emerald-500/10 p-3 text-xs">
              <p class="font-medium text-emerald-400">
                Copiá esta API Key ahora (no se vuelve a mostrar):
              </p>
              <code class="mt-1 block break-all font-mono text-white">
                {createdKeySecret}
              </code>
            </div>
          )}

          {apiKeys.length > 0 && (
            <div class="divide-y divide-[#1F1F24] rounded-xl border border-[#1F1F24] bg-black">
              {apiKeys.map((k) => (
                <div key={k.id} class="flex items-center justify-between px-3 py-2 text-xs">
                  <div>
                    <p class="font-medium text-white">{k.label}</p>
                    <p class="text-[11px] text-[#8E8E93]">
                      {k.prefix}… ·{' '}
                      {k.lastUsedAt
                        ? `Último uso: ${new Date(k.lastUsedAt).toLocaleString('es-AR')}`
                        : 'Sin usar aún'}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => revokeApiKey(k.id)}
                    class="text-[#8E8E93] hover:text-red-400"
                  >
                    <IconTrash className="h-4 w-4" />
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>
      </section>

      {/* Admin Panel */}
      {userRole === 'admin' && (
        <section class="rounded-2xl border border-[#1F1F24] bg-[#0D0D0F] p-5 space-y-4">
          <div class="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 class="text-sm font-semibold text-white">
                Panel Admin · Invitaciones & Usuarios
              </h2>
              <p class="text-xs text-[#8E8E93]">
                Códigos de un solo uso para habilitar acceso privado a amigos
              </p>
            </div>
            <button
              type="button"
              onClick={generateInvite}
              class="inline-flex items-center gap-1.5 rounded-xl bg-[#0A84FF] px-3.5 py-2 text-xs font-medium text-white"
            >
              <IconPlus className="h-3.5 w-3.5" />
              <span>Generar invitación</span>
            </button>
          </div>

          <div class="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div class="space-y-2">
              <p class="text-xs font-medium text-[#8E8E93]">Códigos de invitación</p>
              <div class="divide-y divide-[#1F1F24] rounded-xl border border-[#1F1F24] bg-black">
                {invites.length === 0 ? (
                  <p class="p-3 text-xs text-[#8E8E93]">Sin invitaciones generadas.</p>
                ) : (
                  invites.map((inv) => (
                    <div
                      key={inv.id}
                      class="flex items-center justify-between gap-2 px-3 py-2 text-xs"
                    >
                      <div>
                        <code class="font-mono text-white">{inv.code}</code>
                        <p class="text-[11px] text-[#8E8E93]">
                          {inv.usedAt ? 'Usado' : 'Disponible'}
                        </p>
                      </div>
                      <div class="flex items-center gap-2">
                        {!inv.usedAt && (
                          <>
                            <button
                              type="button"
                              onClick={() => copyInviteLink(inv.code)}
                              class="rounded-lg border border-[#1F1F24] px-2 py-1 text-[11px] text-[#0A84FF] hover:bg-[#121215]"
                            >
                              {copiedCode === inv.code ? 'Copiado!' : 'Copiar link'}
                            </button>
                            <button
                              type="button"
                              onClick={() => deleteInvite(inv.id)}
                              class="text-[#8E8E93] hover:text-red-400"
                            >
                              <IconTrash className="h-3.5 w-3.5" />
                            </button>
                          </>
                        )}
                      </div>
                    </div>
                  ))
                )}
              </div>
            </div>

            <div class="space-y-2">
              <p class="text-xs font-medium text-[#8E8E93]">
                Usuarios registrados ({users.length})
              </p>
              <div class="divide-y divide-[#1F1F24] rounded-xl border border-[#1F1F24] bg-black">
                {users.map((u) => (
                  <div key={u.id} class="flex items-center justify-between px-3 py-2 text-xs">
                    <div>
                      <p class="font-medium text-white">{u.name}</p>
                      <p class="text-[11px] text-[#8E8E93]">{u.email}</p>
                    </div>
                    <span class="rounded-full border border-[#1F1F24] px-2 py-0.5 text-[10px] uppercase text-[#8E8E93]">
                      {u.role}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </section>
      )}

      {/* Export & Import JSON */}
      <section class="rounded-2xl border border-[#1F1F24] bg-[#0D0D0F] p-5 space-y-4">
        <div class="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 class="text-sm font-semibold text-white">Backup & Migración JSON</h2>
            <p class="text-xs text-[#8E8E93]">
              Exportá todos tus datos o importá tareas de tu app anterior
            </p>
          </div>
          <a
            href="/api/settings/export"
            download
            class="rounded-xl border border-[#1F1F24] bg-black px-4 py-2 text-xs font-medium text-white hover:border-[#0A84FF]"
          >
            Exportar .json
          </a>
        </div>

        <div class="space-y-2 border-t border-[#1F1F24] pt-4">
          <div class="flex flex-wrap items-center justify-between gap-2">
            <label class="text-xs text-[#8E8E93]">
              Importar archivo JSON (backup completo o array de tareas)
            </label>
            <input
              type="file"
              accept=".json,application/json"
              onChange={handleFileUpload}
              class="text-xs text-[#8E8E93] file:mr-3 file:rounded-lg file:border file:border-[#1F1F24] file:bg-black file:px-3 file:py-1 file:text-xs file:text-white"
            />
          </div>
          <textarea
            rows={4}
            value={importText}
            onInput={(e) => setImportText((e.target as HTMLTextAreaElement).value)}
            placeholder='O pegá acá tu JSON: [{"title": "Leer libro", "goalCurrent": 4, "goalTarget": 10, "priority": "alta"}]'
            class="w-full rounded-xl border border-[#1F1F24] bg-black p-3 font-mono text-xs text-white placeholder-[#8E8E93]/60"
          />
          <div class="flex items-center justify-between">
            {importMsg ? (
              <p class="text-xs text-[#0A84FF]">{importMsg}</p>
            ) : (
              <span />
            )}
            <button
              type="button"
              disabled={!importText.trim()}
              onClick={() => runImport(importText)}
              class="rounded-xl bg-[#0A84FF] px-4 py-2 text-xs font-medium text-white disabled:opacity-40"
            >
              Importar JSON pegado
            </button>
          </div>
        </div>
      </section>
    </div>
  );
}
