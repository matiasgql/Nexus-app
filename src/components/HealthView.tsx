import { useCallback, useEffect, useLayoutEffect, useMemo, useState } from 'preact/hooks';
import { formatMinutesAsHours, todayIsoDate } from '../lib/dates';
import { isAndroidNative, runNativeHealthSyncNow } from '../lib/native-health';
import { getCached, invalidateCachePrefix, setCached } from '../lib/swr-cache';
import type { GoalDTO, HealthSummaryDTO, HealthWorkoutDTO, MoodLogDTO } from '../lib/types';
import { IconPlus, IconSync } from './Icons';

interface HealthPayload {
  days: number;
  startDate: string;
  today: string;
  lastSyncedAt: string | null;
  summaries: HealthSummaryDTO[];
  workouts: HealthWorkoutDTO[];
  moods: MoodLogDTO[];
}

export function HealthView() {
  const [range, setRange] = useState<7 | 30 | 90>(30);
  const [data, setData] = useState<HealthPayload | null>(null);
  const [loading, setLoading] = useState(true);

  useLayoutEffect(() => {
    const cached = getCached<HealthPayload>(`health:summary:${range}`);
    if (cached) {
      setData(cached);
      setLoading(false);
    }
  }, [range]);
  const [nativeAndroid, setNativeAndroid] = useState(false);
  const [syncing, setSyncing] = useState(false);
  const [manualOpen, setManualOpen] = useState(false);

  // Interactive SVG tooltip states
  const [hoveredSleep, setHoveredSleep] = useState<HealthSummaryDTO | null>(null);
  const [hoveredSteps, setHoveredSteps] = useState<HealthSummaryDTO | null>(null);
  const [hoveredHr, setHoveredHr] = useState<HealthSummaryDTO | null>(null);
  const [hoveredCorr, setHoveredCorr] = useState<{
    date: string;
    sleepHours: number;
    energy: number;
    mood: number;
  } | null>(null);

  // Manual form
  const [mDate, setMDate] = useState(() => todayIsoDate(new Date().getTimezoneOffset()));
  const [mSteps, setMSteps] = useState('');
  const [mSleepHours, setMSleepHours] = useState('');
  const [mHrAvg, setMHrAvg] = useState('');
  const [mHrRest, setMHrRest] = useState('');
  const [mCal, setMCal] = useState('');
  const [mSpo2, setMSpo2] = useState('');
  const [mWeightKg, setMWeightKg] = useState('');
  const [healthGoals, setHealthGoals] = useState<GoalDTO[]>([]);

  const load = useCallback(async () => {
    const key = `health:summary:${range}`;
    const cached = getCached<HealthPayload>(key);
    if (cached) {
      setData(cached);
      setLoading(false);
    } else {
      setLoading(true);
    }
    const tzOffset = new Date().getTimezoneOffset();
    try {
      const [res, gRes] = await Promise.all([
        fetch(`/api/health/summary?days=${range}&tzOffset=${tzOffset}`),
        fetch('/api/goals'),
      ]);
      if (res.ok) {
        const json = (await res.json()) as HealthPayload;
        setCached(key, json);
        setData(json);
      }
      if (gRes.ok) {
        const gd = (await gRes.json()) as { goals?: GoalDTO[] };
        setHealthGoals(
          (gd.goals ?? []).filter(
            (g) =>
              g.status === 'active' &&
              (g.category === 'health' ||
                g.keyResults.some((kr) => kr.metricType.startsWith('health_')))
          )
        );
      }
    } finally {
      setLoading(false);
    }
  }, [range]);

  useEffect(() => {
    setNativeAndroid(isAndroidNative());
    load();
  }, [load]);

  const handleSyncNow = async () => {
    if (syncing) return;
    setSyncing(true);
    try {
      await runNativeHealthSyncNow(range);
      await load();
    } finally {
      setSyncing(false);
    }
  };

  const submitManual = async (e: Event) => {
    e.preventDefault();
    const sleepMins = mSleepHours ? Math.round(parseFloat(mSleepHours) * 60) : undefined;
    const res = await fetch('/api/health/ingest', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        summaries: [
          {
            date: mDate,
            steps: mSteps ? parseInt(mSteps, 10) : undefined,
            sleepTotalMinutes: sleepMins,
            hrAvg: mHrAvg ? parseFloat(mHrAvg) : undefined,
            hrResting: mHrRest ? parseInt(mHrRest, 10) : undefined,
            activeCalories: mCal ? parseFloat(mCal) : undefined,
            spo2Avg: mSpo2 ? parseFloat(mSpo2) : undefined,
            weightKg: mWeightKg ? parseFloat(mWeightKg) : undefined,
          },
        ],
        workouts: [],
      }),
    });
    if (res.ok) {
      setManualOpen(false);
      setMWeightKg('');
      invalidateCachePrefix('goals');
      invalidateCachePrefix('dashboard');
      await load();
    }
  };

  const summaries = data?.summaries ?? [];
  const latest = summaries.length > 0 ? summaries[summaries.length - 1] : null;
  const weightSummaries = useMemo(
    () => summaries.filter((s) => s.weightKg != null && s.weightKg > 0),
    [summaries]
  );
  const latestWeight =
    weightSummaries.length > 0 ? weightSummaries[weightSummaries.length - 1].weightKg! : null;
  const weightDelta =
    weightSummaries.length >= 2
      ? Math.round(
          (weightSummaries[weightSummaries.length - 1].weightKg! - weightSummaries[0].weightKg!) *
            10
        ) / 10
      : null;

  const avgSteps = useMemo(() => {
    const valid = summaries.filter((s) => s.steps != null);
    if (!valid.length) return 0;
    return Math.round(valid.reduce((acc, s) => acc + (s.steps ?? 0), 0) / valid.length);
  }, [summaries]);

  const avgSleep = useMemo(() => {
    const valid = summaries.filter((s) => s.sleepTotalMinutes != null && s.sleepTotalMinutes > 0);
    if (!valid.length) return 0;
    return Math.round(
      valid.reduce((acc, s) => acc + (s.sleepTotalMinutes ?? 0), 0) / valid.length
    );
  }, [summaries]);

  const recordsAndDeltas = useMemo(() => {
    const maxSteps = summaries.reduce((m, s) => Math.max(m, s.steps ?? 0), 0);
    const maxSleep = summaries.reduce(
      (m, s) => Math.max(m, s.sleepTotalMinutes ?? 0),
      0
    );

    const last7 = summaries.slice(-7);
    const prev7 = summaries.slice(-14, -7);

    const avgOf = (arr: HealthSummaryDTO[], fn: (s: HealthSummaryDTO) => number | null) => {
      const vals = arr.map(fn).filter((v): v is number => v != null && v > 0);
      if (!vals.length) return null;
      return vals.reduce((a, b) => a + b, 0) / vals.length;
    };

    const sLast = avgOf(last7, (s) => s.steps);
    const sPrev = avgOf(prev7, (s) => s.steps);
    const stepsDeltaPct =
      sLast != null && sPrev != null && sPrev > 0
        ? Math.round(((sLast - sPrev) / sPrev) * 100)
        : null;

    const slLast = avgOf(last7, (s) => s.sleepTotalMinutes);
    const slPrev = avgOf(prev7, (s) => s.sleepTotalMinutes);
    const sleepDeltaPct =
      slLast != null && slPrev != null && slPrev > 0
        ? Math.round(((slLast - slPrev) / slPrev) * 100)
        : null;

    return { maxSteps, maxSleep, stepsDeltaPct, sleepDeltaPct };
  }, [summaries]);

  const moodSleepPairs = useMemo(() => {
    if (!data) return [];
    const moodByDate = new Map<string, MoodLogDTO>();
    for (const m of data.moods) {
      const d = m.timestamp.slice(0, 10);
      if (!moodByDate.has(d)) moodByDate.set(d, m);
    }
    return summaries
      .filter((s) => s.sleepTotalMinutes && moodByDate.has(s.date))
      .map((s) => {
        const m = moodByDate.get(s.date)!;
        return {
          date: s.date,
          sleepHours: +(s.sleepTotalMinutes! / 60).toFixed(1),
          energy: m.energyLevel,
          mood: m.moodLevel,
        };
      });
  }, [data, summaries]);

  return (
    <div class="space-y-6">
      {/* Header */}
      <div class="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 class="text-2xl font-semibold tracking-tight text-white">Salud & Biometría</h1>
          <p class="text-xs text-[#8E8E93]">
            {data?.lastSyncedAt
              ? `Última sincronización: ${new Date(data.lastSyncedAt).toLocaleString('es-AR')}`
              : 'Sincronizá desde Health Connect o cargá datos manuales'}
          </p>
        </div>

        <div class="flex flex-wrap items-center gap-2">
          <div class="flex rounded-xl border border-[#1F1F24] bg-[#0D0D0F] p-1">
            {([7, 30, 90] as const).map((r) => (
              <button
                key={r}
                type="button"
                onClick={() => setRange(r)}
                class={`rounded-lg px-3 py-1 text-xs font-medium transition ${
                  range === r
                    ? 'bg-[#0A84FF] text-white'
                    : 'text-[#8E8E93] hover:text-white'
                }`}
              >
                {r}d
              </button>
            ))}
          </div>

          <button
            type="button"
            onClick={() => setManualOpen(true)}
            class="inline-flex items-center gap-1 rounded-xl border border-[#1F1F24] bg-[#0D0D0F] px-3 py-1.5 text-xs text-[#F4F4F5] hover:border-[#0A84FF]"
          >
            <IconPlus className="h-3.5 w-3.5" />
            <span>Carga manual</span>
          </button>

          {nativeAndroid && (
            <button
              type="button"
              onClick={handleSyncNow}
              disabled={syncing}
              class="inline-flex items-center gap-1.5 rounded-xl bg-[#0A84FF] px-3.5 py-1.5 text-xs font-medium text-white"
            >
              <IconSync className={`h-3.5 w-3.5 ${syncing ? 'animate-spin' : ''}`} />
              <span>{syncing ? 'Sincronizando...' : 'Sincronizar'}</span>
            </button>
          )}
        </div>
      </div>

      {/* KPI & Records Row */}
      <div class="grid grid-cols-2 lg:grid-cols-5 gap-3">
        <div class="rounded-2xl border border-[#1F1F24] bg-[#0D0D0F] p-4 transition-all duration-150 hover:border-[#2E2E36]">
          <div class="flex items-center justify-between gap-1">
            <p class="text-xs text-[#8E8E93]">Promedio pasos ({range}d)</p>
            {recordsAndDeltas.stepsDeltaPct !== null && (
              <span
                class={`rounded-full px-1.5 py-0.5 text-[10px] font-medium tabular-nums ${
                  recordsAndDeltas.stepsDeltaPct >= 0
                    ? 'bg-emerald-500/15 text-emerald-400'
                    : 'bg-red-500/15 text-red-400'
                }`}
              >
                {recordsAndDeltas.stepsDeltaPct >= 0 ? '+' : ''}
                {recordsAndDeltas.stepsDeltaPct}% vs sem. pas.
              </span>
            )}
          </div>
          <p class="mt-1 text-2xl font-semibold tabular-nums text-white">
            {avgSteps.toLocaleString('es-AR')}
          </p>
          <p class="mt-1 text-[11px] tabular-nums text-[#8E8E93]">
            Récord: {recordsAndDeltas.maxSteps.toLocaleString('es-AR')} · Hoy:{' '}
            {latest?.distanceMeters
              ? `${(latest.distanceMeters / 1000).toFixed(2)} km`
              : '—'}
          </p>
        </div>
        <div class="rounded-2xl border border-[#1F1F24] bg-[#0D0D0F] p-4 transition-all duration-150 hover:border-[#2E2E36]">
          <div class="flex items-center justify-between gap-1">
            <p class="text-xs text-[#8E8E93]">Promedio sueño ({range}d)</p>
            {recordsAndDeltas.sleepDeltaPct !== null && (
              <span
                class={`rounded-full px-1.5 py-0.5 text-[10px] font-medium tabular-nums ${
                  recordsAndDeltas.sleepDeltaPct >= 0
                    ? 'bg-emerald-500/15 text-emerald-400'
                    : 'bg-red-500/15 text-red-400'
                }`}
              >
                {recordsAndDeltas.sleepDeltaPct >= 0 ? '+' : ''}
                {recordsAndDeltas.sleepDeltaPct}% vs sem. pas.
              </span>
            )}
          </div>
          <p class="mt-1 text-2xl font-semibold tabular-nums text-white">
            {avgSleep ? formatMinutesAsHours(avgSleep) : '—'}
          </p>
          <p class="mt-1 text-[11px] tabular-nums text-[#8E8E93]">
            Récord:{' '}
            {recordsAndDeltas.maxSleep
              ? formatMinutesAsHours(recordsAndDeltas.maxSleep)
              : '—'}{' '}
            · Últ:{' '}
            {latest?.sleepTotalMinutes
              ? formatMinutesAsHours(latest.sleepTotalMinutes)
              : '—'}
          </p>
        </div>
        <div class="rounded-2xl border border-[#1F1F24] bg-[#0D0D0F] p-4 transition-all duration-150 hover:border-[#2E2E36]">
          <p class="text-xs text-[#8E8E93]">FC Promedio / Reposo</p>
          <p class="mt-1 text-2xl font-semibold tabular-nums text-white">
            {latest?.hrAvg ? `${Math.round(latest.hrAvg)} bpm` : '—'}
          </p>
          <p class="mt-1 text-[11px] tabular-nums text-[#8E8E93]">
            Mín {latest?.hrMin ?? '—'} · Máx {latest?.hrMax ?? '—'} · Rep {latest?.hrResting ?? '—'}
          </p>
        </div>
        <div class="rounded-2xl border border-[#1F1F24] bg-[#0D0D0F] p-4 transition-all duration-150 hover:border-[#2E2E36]">
          <p class="text-xs text-[#8E8E93]">SpO2 / Calorías</p>
          <p class="mt-1 text-2xl font-semibold tabular-nums text-white">
            {latest?.spo2Avg ? `${latest.spo2Avg.toFixed(1)}%` : '—'}
          </p>
          <p class="mt-1 text-[11px] tabular-nums text-[#8E8E93]">
            Activas: {latest?.activeCalories ? `${Math.round(latest.activeCalories)} kcal` : '—'}
          </p>
        </div>
        <div class="rounded-2xl border border-[#1F1F24] bg-[#0D0D0F] p-4 transition-all duration-150 hover:border-[#2E2E36]">
          <div class="flex items-center justify-between gap-1">
            <p class="text-xs text-[#8E8E93]">Peso (Health)</p>
            {weightDelta !== null && (
              <span class="rounded-full bg-[#0A84FF]/15 px-1.5 py-0.5 text-[10px] font-medium tabular-nums text-[#0A84FF]">
                {weightDelta > 0 ? '+' : ''}
                {weightDelta} kg
              </span>
            )}
          </div>
          <p class="mt-1 text-2xl font-semibold tabular-nums text-white">
            {latestWeight !== null ? `${latestWeight.toFixed(1)} kg` : '—'}
          </p>
          <p class="mt-1 text-[11px] text-[#8E8E93]">
            {latestWeight !== null ? 'Health Connect / Manual' : 'Cargalo en + Carga manual'}
          </p>
        </div>
      </div>

      {/* Linked Health Goals */}
      {healthGoals.length > 0 && (
        <div class="rounded-2xl border border-[#1F1F24] bg-[#0D0D0F] p-4 space-y-2.5">
          <div class="flex items-center justify-between">
            <h2 class="text-xs font-semibold uppercase tracking-wider text-[#8E8E93]">
              Metas de Salud vinculadas
            </h2>
            <a href="/metas" class="text-xs text-[#0A84FF] hover:underline">
              Gestionar en Metas →
            </a>
          </div>
          <div class="grid gap-2.5 sm:grid-cols-2 lg:grid-cols-3">
            {healthGoals.map((g) => (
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
        </div>
      )}

      {loading ? (
        <div key="health-loading" class="h-64 rounded-2xl border border-[#1F1F24] bg-[#0D0D0F]" />
      ) : (
        <div key="health-charts" class="grid grid-cols-1 lg:grid-cols-2 gap-4">
          {/* Sleep Phases Stacked Bar SVG */}
          <div class="rounded-2xl border border-[#1F1F24] bg-[#0D0D0F] p-4">
            <div class="mb-3 flex flex-wrap items-center justify-between gap-2">
              <div>
                <h2 class="text-sm font-medium text-white">Sueño & Fases</h2>
                <p class="text-[11px] tabular-nums text-[#0A84FF] min-h-[16px]">
                  {hoveredSleep
                    ? `${hoveredSleep.date}: ${formatMinutesAsHours(hoveredSleep.sleepTotalMinutes)} (Prof ${hoveredSleep.sleepDeepMinutes ?? 0}m · REM ${hoveredSleep.sleepRemMinutes ?? 0}m)`
                    : 'Pasá el mouse o tocá una barra'}
                </p>
              </div>
              <div class="flex items-center gap-2.5 text-[10px] text-[#8E8E93]">
                <span class="flex items-center gap-1"><span class="h-2 w-2 rounded-xs bg-[#0A84FF]" />Prof</span>
                <span class="flex items-center gap-1"><span class="h-2 w-2 rounded-xs bg-[#38BDF8]" />Lig</span>
                <span class="flex items-center gap-1"><span class="h-2 w-2 rounded-xs bg-[#A855F7]" />REM</span>
                <span class="flex items-center gap-1"><span class="h-2 w-2 rounded-xs bg-[#F59E0B]" />Desp</span>
              </div>
            </div>
            {summaries.length === 0 ? (
              <div class="flex flex-col items-center py-8 text-center">
                <p class="text-xs text-[#8E8E93]">Sin registros de sueño en este rango.</p>
                <button
                  type="button"
                  onClick={() => setManualOpen(true)}
                  class="mt-2 rounded-lg bg-[#0A84FF] px-3 py-1 text-xs font-medium text-white"
                >
                  Cargar sueño
                </button>
              </div>
            ) : (
              <svg viewBox="0 0 420 160" class="w-full h-44" onMouseLeave={() => setHoveredSleep(null)}>
                <line x1="0" y1="140" x2="420" y2="140" stroke="#1F1F24" />
                {summaries.map((s, idx) => {
                  const total = s.sleepTotalMinutes ?? 0;
                  const maxMins = 600; // 10h scale
                  const colW = Math.max(4, Math.floor(400 / Math.max(1, summaries.length)) - 2);
                  const stepX = 410 / Math.max(1, summaries.length);
                  const x = 5 + idx * stepX;

                  const deep = s.sleepDeepMinutes ?? 0;
                  const rem = s.sleepRemMinutes ?? 0;
                  const awake = s.sleepAwakeMinutes ?? 0;
                  const light =
                    s.sleepLightMinutes ?? Math.max(0, total - deep - rem - awake);

                  const scale = (m: number) => Math.min(130, (m / maxMins) * 130);
                  const hDeep = scale(deep);
                  const hLight = scale(light);
                  const hRem = scale(rem);
                  const hAwake = scale(awake);

                  let yCursor = 140;
                  const isActive = hoveredSleep?.date === s.date;
                  return (
                    <g
                      key={s.date}
                      class="cursor-pointer"
                      opacity={hoveredSleep && !isActive ? 0.55 : 1}
                      onMouseEnter={() => setHoveredSleep(s)}
                      onClick={() => setHoveredSleep(s)}
                    >
                      <rect x={x} y={10} width={colW} height={130} fill="transparent" />
                      {hDeep > 0 && (
                        <rect
                          x={x}
                          y={(yCursor -= hDeep)}
                          width={colW}
                          height={hDeep}
                          fill="var(--accent)"
                          rx={1}
                        />
                      )}
                      {hLight > 0 && (
                        <rect
                          x={x}
                          y={(yCursor -= hLight)}
                          width={colW}
                          height={hLight}
                          fill="#38BDF8"
                          rx={1}
                        />
                      )}
                      {hRem > 0 && (
                        <rect
                          x={x}
                          y={(yCursor -= hRem)}
                          width={colW}
                          height={hRem}
                          fill="#A855F7"
                          rx={1}
                        />
                      )}
                      {hAwake > 0 && (
                        <rect
                          x={x}
                          y={(yCursor -= hAwake)}
                          width={colW}
                          height={hAwake}
                          fill="#F59E0B"
                          rx={1}
                        />
                      )}
                    </g>
                  );
                })}
              </svg>
            )}
          </div>

          {/* Steps Bar Chart SVG */}
          <div class="overflow-hidden rounded-2xl border border-[#1F1F24] bg-[#0D0D0F] p-4">
            <div class="mb-3 flex items-center justify-between gap-2">
              <div>
                <h2 class="text-sm font-medium text-white">Pasos diarios</h2>
                <p class="text-[11px] tabular-nums text-[#0A84FF] min-h-[16px]">
                  {hoveredSteps
                    ? `${hoveredSteps.date}: ${(hoveredSteps.steps ?? 0).toLocaleString('es-AR')} pasos`
                    : 'Meta diaria: 10,000'}
                </p>
              </div>
              <span class="text-[11px] tabular-nums text-[#8E8E93]">10k</span>
            </div>
            {summaries.length === 0 ? (
              <div class="flex flex-col items-center py-8 text-center">
                <p class="text-xs text-[#8E8E93]">Sin registros de pasos.</p>
                <button
                  type="button"
                  onClick={() => setManualOpen(true)}
                  class="mt-2 rounded-lg bg-[#0A84FF] px-3 py-1 text-xs font-medium text-white"
                >
                  Cargar pasos
                </button>
              </div>
            ) : (
              <svg viewBox="0 0 420 160" class="w-full h-44" onMouseLeave={() => setHoveredSteps(null)}>
                <line x1="0" y1="140" x2="420" y2="140" stroke="#1F1F24" />
                {(() => {
                  const maxSteps = Math.max(
                    10000,
                    ...summaries.map((s) => s.steps ?? 0)
                  );
                  const targetY = 140 - (10000 / maxSteps) * 130;
                  return (
                    <>
                      <line
                        x1="0"
                        y1={targetY}
                        x2="420"
                        y2={targetY}
                        stroke="var(--accent)"
                        stroke-opacity="0.35"
                        stroke-dasharray="4 4"
                      />
                      {summaries.map((s, idx) => {
                        const steps = s.steps ?? 0;
                        const h = (steps / maxSteps) * 130;
                        const colW = Math.max(
                          4,
                          Math.floor(400 / Math.max(1, summaries.length)) - 2
                        );
                        const stepX = 410 / Math.max(1, summaries.length);
                        const x = 5 + idx * stepX;
                        const isActive = hoveredSteps?.date === s.date;
                        return (
                          <g
                            key={s.date}
                            class="cursor-pointer"
                            opacity={hoveredSteps && !isActive ? 0.5 : 1}
                            onMouseEnter={() => setHoveredSteps(s)}
                            onClick={() => setHoveredSteps(s)}
                          >
                            <rect x={x} y={10} width={colW} height={130} fill="transparent" />
                            <rect
                              x={x}
                              y={140 - h}
                              width={colW}
                              height={Math.max(1, h)}
                              rx={1.5}
                              fill={steps >= 10000 ? '#10B981' : 'var(--accent)'}
                            />
                          </g>
                        );
                      })}
                    </>
                  );
                })()}
              </svg>
            )}
          </div>

          {/* Heart Rate Trend SVG */}
          <div class="rounded-2xl border border-[#1F1F24] bg-[#0D0D0F] p-4">
            <div class="mb-3 flex items-center justify-between gap-2">
              <div>
                <h2 class="text-sm font-medium text-white">Ritmo Cardíaco (Prom / Reposo)</h2>
                <p class="text-[11px] tabular-nums text-[#0A84FF] min-h-[16px]">
                  {hoveredHr
                    ? `${hoveredHr.date}: Prom ${hoveredHr.hrAvg ? Math.round(hoveredHr.hrAvg) : '—'} · Rep ${hoveredHr.hrResting ?? '—'} bpm`
                    : 'Tocá o pasá sobre los puntos'}
                </p>
              </div>
              <span class="text-[11px] text-[#8E8E93]">bpm</span>
            </div>
            {summaries.filter((s) => s.hrAvg != null || s.hrResting != null).length === 0 ? (
              <p class="py-12 text-center text-xs text-[#8E8E93]">Sin datos cardíacos.</p>
            ) : (
              <svg viewBox="0 0 420 160" class="w-full h-44" onMouseLeave={() => setHoveredHr(null)}>
                <line x1="0" y1="140" x2="420" y2="140" stroke="#1F1F24" />
                {(() => {
                  const hrPoints = summaries.filter(
                    (s) => s.hrAvg != null || s.hrResting != null
                  );
                  const toY = (bpm: number) => 140 - Math.max(0, Math.min(130, ((bpm - 40) / 110) * 130));
                  const stepX = hrPoints.length > 1 ? 400 / (hrPoints.length - 1) : 0;

                  const avgPath = hrPoints
                    .filter((s) => s.hrAvg != null)
                    .map((s, i) => `${i === 0 ? 'M' : 'L'} ${10 + i * stepX} ${toY(s.hrAvg!)}`)
                    .join(' ');
                  const restPath = hrPoints
                    .filter((s) => s.hrResting != null)
                    .map((s, i) => `${i === 0 ? 'M' : 'L'} ${10 + i * stepX} ${toY(s.hrResting!)}`)
                    .join(' ');

                  return (
                    <>
                      {avgPath && (
                        <path d={avgPath} fill="none" stroke="#EF4444" stroke-width="2" />
                      )}
                      {restPath && (
                        <path
                          d={restPath}
                          fill="none"
                          stroke="var(--accent)"
                          stroke-width="2"
                          stroke-dasharray="3 3"
                        />
                      )}
                      {hrPoints.map((s, i) => {
                        const cx = 10 + i * stepX;
                        const cy = toY(s.hrAvg ?? s.hrResting ?? 70);
                        return (
                          <circle
                            key={s.date}
                            cx={cx}
                            cy={cy}
                            r={hoveredHr?.date === s.date ? 5 : 3.5}
                            fill="#EF4444"
                            class="cursor-pointer"
                            onMouseEnter={() => setHoveredHr(s)}
                            onClick={() => setHoveredHr(s)}
                          />
                        );
                      })}
                    </>
                  );
                })()}
              </svg>
            )}
          </div>

          {/* Mood / Energy vs Sleep Correlation */}
          <div class="rounded-2xl border border-[#1F1F24] bg-[#0D0D0F] p-4">
            <div class="mb-3 flex items-center justify-between gap-2">
              <div>
                <h2 class="text-sm font-medium text-white">Correlación Sueño vs Energía</h2>
                <p class="text-[11px] tabular-nums text-[#0A84FF] min-h-[16px]">
                  {hoveredCorr
                    ? `${hoveredCorr.date}: ${hoveredCorr.sleepHours}h sueño · Energía ${hoveredCorr.energy}/5 · Ánimo ${hoveredCorr.mood}/5`
                    : 'Horas vs 1–5'}
                </p>
              </div>
            </div>
            {moodSleepPairs.length === 0 ? (
              <p class="py-12 text-center text-xs text-[#8E8E93]">
                Registrá tu Energía/Ánimo en Hoy para ver la correlación con el sueño.
              </p>
            ) : (
              <svg viewBox="0 0 420 160" class="w-full h-44" onMouseLeave={() => setHoveredCorr(null)}>
                <line x1="25" y1="140" x2="410" y2="140" stroke="#1F1F24" />
                <line x1="25" y1="15" x2="25" y2="140" stroke="#1F1F24" />
                {moodSleepPairs.map((p) => {
                  const cx = 30 + Math.min(10, Math.max(3, p.sleepHours)) * 36;
                  const cy = 140 - ((p.energy - 1) / 4) * 115;
                  return (
                    <circle
                      key={p.date}
                      cx={cx}
                      cy={cy}
                      r={hoveredCorr?.date === p.date ? 7 : 5}
                      fill="var(--accent)"
                      fill-opacity="0.85"
                      class="cursor-pointer"
                      onMouseEnter={() => setHoveredCorr(p)}
                      onClick={() => setHoveredCorr(p)}
                    />
                  );
                })}
              </svg>
            )}
          </div>
        </div>
      )}

      {/* Workouts List */}
      <div class="rounded-2xl border border-[#1F1F24] bg-[#0D0D0F] p-4">
        <h2 class="mb-3 text-sm font-medium text-white">
          Entrenamientos ({data?.workouts.length ?? 0})
        </h2>
        {!data?.workouts.length ? (
          <p class="text-xs text-[#8E8E93]">
            No hay sesiones registradas en este rango.
          </p>
        ) : (
          <div class="divide-y divide-[#1F1F24]">
            {data.workouts.map((w) => (
              <div key={w.id} class="flex flex-wrap items-center justify-between gap-2 py-2.5 text-xs">
                <div>
                  <p class="font-medium text-white">{w.type}</p>
                  <p class="text-[#8E8E93]">
                    {new Date(w.startTime).toLocaleString('es-AR')}
                  </p>
                </div>
                <div class="flex items-center gap-4 text-[#8E8E93]">
                  <span class="text-white font-medium">{w.durationMinutes} min</span>
                  {w.calories != null && <span>{Math.round(w.calories)} kcal</span>}
                  {w.distanceMeters != null && w.distanceMeters > 0 && (
                    <span>{(w.distanceMeters / 1000).toFixed(2)} km</span>
                  )}
                  {w.avgHr != null && <span>{w.avgHr} bpm</span>}
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Manual Entry Modal */}
      {manualOpen && (
        <div
          class="fixed inset-0 z-50 flex items-center justify-center bg-black/80 px-4"
          onClick={(e) => {
            if (e.target === e.currentTarget) setManualOpen(false);
          }}
        >
          <div class="w-full max-w-md rounded-2xl border border-[#1F1F24] bg-[#0D0D0F] p-5">
            <h2 class="mb-4 text-base font-semibold text-white">Carga manual de salud</h2>
            <form onSubmit={submitManual} class="space-y-3 text-xs">
              <div>
                <label class="mb-1 block text-[#8E8E93]">Fecha</label>
                <input
                  type="date"
                  required
                  value={mDate}
                  onInput={(e) => setMDate((e.target as HTMLInputElement).value)}
                  class="w-full rounded-xl border border-[#1F1F24] bg-black px-3 py-2 text-white"
                />
              </div>
              <div class="grid grid-cols-2 gap-3">
                <div>
                  <label class="mb-1 block text-[#8E8E93]">Pasos</label>
                  <input
                    type="number"
                    min={0}
                    value={mSteps}
                    onInput={(e) => setMSteps((e.target as HTMLInputElement).value)}
                    placeholder="8500"
                    class="w-full rounded-xl border border-[#1F1F24] bg-black px-3 py-2 text-white"
                  />
                </div>
                <div>
                  <label class="mb-1 block text-[#8E8E93]">Sueño (horas)</label>
                  <input
                    type="number"
                    step="0.1"
                    min={0}
                    value={mSleepHours}
                    onInput={(e) => setMSleepHours((e.target as HTMLInputElement).value)}
                    placeholder="7.5"
                    class="w-full rounded-xl border border-[#1F1F24] bg-black px-3 py-2 text-white"
                  />
                </div>
                <div>
                  <label class="mb-1 block text-[#8E8E93]">FC Promedio</label>
                  <input
                    type="number"
                    min={30}
                    value={mHrAvg}
                    onInput={(e) => setMHrAvg((e.target as HTMLInputElement).value)}
                    placeholder="68"
                    class="w-full rounded-xl border border-[#1F1F24] bg-black px-3 py-2 text-white"
                  />
                </div>
                <div>
                  <label class="mb-1 block text-[#8E8E93]">FC Reposo</label>
                  <input
                    type="number"
                    min={30}
                    value={mHrRest}
                    onInput={(e) => setMHrRest((e.target as HTMLInputElement).value)}
                    placeholder="56"
                    class="w-full rounded-xl border border-[#1F1F24] bg-black px-3 py-2 text-white"
                  />
                </div>
                <div>
                  <label class="mb-1 block text-[#8E8E93]">Calorías activas</label>
                  <input
                    type="number"
                    min={0}
                    value={mCal}
                    onInput={(e) => setMCal((e.target as HTMLInputElement).value)}
                    placeholder="420"
                    class="w-full rounded-xl border border-[#1F1F24] bg-black px-3 py-2 text-white"
                  />
                </div>
                <div>
                  <label class="mb-1 block text-[#8E8E93]">SpO2 (%)</label>
                  <input
                    type="number"
                    step="0.1"
                    min={70}
                    max={100}
                    value={mSpo2}
                    onInput={(e) => setMSpo2((e.target as HTMLInputElement).value)}
                    placeholder="98"
                    class="w-full rounded-xl border border-[#1F1F24] bg-black px-3 py-2 text-white"
                  />
                </div>
                <div class="col-span-2">
                  <label class="mb-1 block text-[#8E8E93]">Peso corporal (kg)</label>
                  <input
                    type="number"
                    step="0.1"
                    min={20}
                    max={400}
                    value={mWeightKg}
                    onInput={(e) => setMWeightKg((e.target as HTMLInputElement).value)}
                    placeholder="ej. 78.5"
                    class="w-full rounded-xl border border-[#1F1F24] bg-black px-3 py-2 text-white"
                  />
                </div>
              </div>
              <div class="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setManualOpen(false)}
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
    </div>
  );
}
