import { useEffect, useState } from 'preact/hooks';

interface Props {
  initialMode: 'login' | 'register';
  initialInvite?: string;
}

export function AuthForm({ initialMode, initialInvite = '' }: Props) {
  const [mode, setMode] = useState<'login' | 'register'>(initialMode);
  const [needsBootstrap, setNeedsBootstrap] = useState(false);
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [inviteCode, setInviteCode] = useState(initialInvite);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    fetch('/api/auth/bootstrap-status')
      .then((r) => r.json() as Promise<{ needsBootstrap?: boolean }>)
      .then((d) => {
        if (d.needsBootstrap) {
          setNeedsBootstrap(true);
          if (!initialInvite) setMode('register');
        }
      })
      .catch(() => {});
  }, [initialInvite]);

  const submit = async (e: Event) => {
    e.preventDefault();
    setError('');
    setLoading(true);
    try {
      if (mode === 'login') {
        const res = await fetch('/api/auth/sign-in/email', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            email: email.trim().toLowerCase(),
            password,
            rememberMe: true,
          }),
        });
        if (!res.ok) {
          const d = (await res.json().catch(() => ({}))) as { message?: string; error?: string };
          throw new Error(d.message || d.error || 'Credenciales inválidas');
        }
        window.location.href = '/';
      } else {
        const res = await fetch('/api/auth/register', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            name: name.trim(),
            email: email.trim().toLowerCase(),
            password,
            inviteCode: inviteCode.trim() || undefined,
          }),
        });
        if (!res.ok) {
          const d = (await res.json().catch(() => ({}))) as { message?: string; error?: string };
          throw new Error(d.message || d.error || 'No se pudo completar el registro');
        }
        window.location.href = '/';
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Error de autenticación');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div class="flex min-h-screen items-center justify-center px-4 py-10">
      <div class="w-full max-w-sm rounded-2xl border border-[#1F1F24] bg-[#0D0D0F] p-6">
        <div class="mb-6 flex items-center gap-3">
          <div class="flex h-9 w-9 items-center justify-center rounded-xl bg-[#0A84FF] text-sm font-bold text-white">
            N
          </div>
          <div>
            <h1 class="text-lg font-semibold tracking-tight text-[#F4F4F5]">Nexus OS</h1>
            <p class="text-xs text-[#8E8E93]">
              {needsBootstrap
                ? 'Activación inicial del Administrador'
                : mode === 'login'
                ? 'Centro de comando privado'
                : 'Registro por invitación'}
            </p>
          </div>
        </div>

        <div class="mb-5 grid grid-cols-2 gap-1 rounded-xl border border-[#1F1F24] bg-black p-1">
          <button
            type="button"
            onClick={() => {
              setMode('login');
              setError('');
            }}
            class={`rounded-lg py-1.5 text-xs font-medium transition ${
              mode === 'login'
                ? 'bg-[#121215] text-white'
                : 'text-[#8E8E93] hover:text-white'
            }`}
          >
            Iniciar sesión
          </button>
          <button
            type="button"
            onClick={() => {
              setMode('register');
              setError('');
            }}
            class={`rounded-lg py-1.5 text-xs font-medium transition ${
              mode === 'register'
                ? 'bg-[#121215] text-white'
                : 'text-[#8E8E93] hover:text-white'
            }`}
          >
            {needsBootstrap ? 'Crear Admin' : 'Con invitación'}
          </button>
        </div>

        <form onSubmit={submit} class="space-y-3.5">
          {mode === 'register' && (
            <div>
              <label class="mb-1 block text-xs text-[#8E8E93]">Nombre</label>
              <input
                type="text"
                required
                value={name}
                onInput={(e) => setName((e.target as HTMLInputElement).value)}
                placeholder="Matías"
                class="w-full rounded-xl border border-[#1F1F24] bg-black px-3.5 py-2.5 text-sm text-[#F4F4F5] placeholder-[#8E8E93]/50 focus:border-[#0A84FF] focus:outline-none"
              />
            </div>
          )}

          <div>
            <label class="mb-1 block text-xs text-[#8E8E93]">Email</label>
            <input
              type="email"
              required
              value={email}
              onInput={(e) => setEmail((e.target as HTMLInputElement).value)}
              placeholder="vos@ejemplo.com"
              class="w-full rounded-xl border border-[#1F1F24] bg-black px-3.5 py-2.5 text-sm text-[#F4F4F5] placeholder-[#8E8E93]/50 focus:border-[#0A84FF] focus:outline-none"
            />
          </div>

          <div>
            <label class="mb-1 block text-xs text-[#8E8E93]">Contraseña</label>
            <input
              type="password"
              required
              minLength={8}
              value={password}
              onInput={(e) => setPassword((e.target as HTMLInputElement).value)}
              placeholder="Mínimo 8 caracteres"
              class="w-full rounded-xl border border-[#1F1F24] bg-black px-3.5 py-2.5 text-sm text-[#F4F4F5] placeholder-[#8E8E93]/50 focus:border-[#0A84FF] focus:outline-none"
            />
          </div>

          {mode === 'register' && !needsBootstrap && (
            <div>
              <label class="mb-1 block text-xs text-[#8E8E93]">
                Código de invitación
              </label>
              <input
                type="text"
                required
                value={inviteCode}
                onInput={(e) => setInviteCode((e.target as HTMLInputElement).value)}
                placeholder="NXS-XXXX-XXXX"
                class="w-full rounded-xl border border-[#1F1F24] bg-black px-3.5 py-2.5 text-sm uppercase tracking-wider text-[#F4F4F5] placeholder-[#8E8E93]/50 focus:border-[#0A84FF] focus:outline-none"
              />
            </div>
          )}

          {error && (
            <div class="rounded-xl border border-red-500/20 bg-red-500/10 px-3 py-2 text-xs text-red-400">
              {error}
            </div>
          )}

          <button
            type="submit"
            disabled={loading}
            class="w-full rounded-xl bg-[#0A84FF] py-2.5 text-sm font-medium text-white transition hover:bg-[#0070E0] disabled:opacity-50"
          >
            {loading
              ? 'Procesando...'
              : mode === 'login'
              ? 'Entrar a Nexus'
              : needsBootstrap
              ? 'Activar cuenta Admin'
              : 'Crear cuenta'}
          </button>
        </form>
      </div>
    </div>
  );
}
