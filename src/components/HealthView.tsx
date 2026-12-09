import { useCallback, useEffect, useMemo, useState } from 'preact/hooks';
import { formatMinutesAsHours, todayIsoDate } from '../lib/dates';
import { isAndroidNative, runNativeHealthSyncNow } from '../lib/native-health';
import type { HealthSummaryDTO, HealthWorkoutDTO, MoodLogDTO } from '../lib/types';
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
  const [nativeAndroid, setNativeAndroid] = useState(false);
  const [syncing, setSyncing] = useState(false);
  const [manualOpen, setManualOpen] = useState(false);

  // Manual form
  const [mDate, setMDate] = useState(() => todayIsoDate(new Date().getTimezoneOffset()));
  const [mSteps, setMSteps] = useState('');
  const [mSleepHours, setMSleepHours] = useState('');
  const [mHrAvg, setMHrAvg] = useState('');
  const [mHrRest, setMHrRest] = useState('');
  const [mCal, setMCal] = useState('');
  const [mSpo2, setMSpo2] = useState('');

  const load = useCallback(async () => {
    setLoading(true);
    const tzOffset = new Date().getTimezoneOffset();
    try {
      const res = await fetch(`/api/health/summary?days=${range}&tzOffset=${tzOffset}`);
      if (res.ok) {
        setData((await res.json()) as HealthPayload);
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
          },
        ],
        workouts: [],
      }),
    });
    if (res.ok) {
      setManualOpen(false);
      await load();
    }
  };

  const summaries = data?.summaries ?? [];
  const latest = summaries.length > 0 ? summaries[summaries.length - 1] : null;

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

      {/* KPI Row */}
      <div class="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <div class="rounded-2xl border border-[#1F1F24] bg-[#0D0D0F] p-4">
          <p class="text-xs text-[#8E8E93]">Promedio pasos ({range}d)</p>
          <p class="mt-1 text-2xl font-semibold text-white">
            {avgSteps.toLocaleString('es-AR')}
          </p>
          <p class="mt-1 text-[11px] text-[#8E8E93]">
            Distancia hoy:{' '}
            {latest?.distanceMeters
              ? `${(latest.distanceMeters / 1000).toFixed(2)} km`
              : '—'}
          </p>
        </div>
        <div class="rounded-2xl border border-[#1F1F24] bg-[#0D0D0F] p-4">
          <p class="text-xs text-[#8E8E93]">Promedio sueño ({range}d)</p>
          <p class="mt-1 text-2xl font-semibold text-white">
            {avgSleep ? formatMinutesAsHours(avgSleep) : '—'}
          </p>
          <p class="mt-1 text-[11px] text-[#8E8E93]">
            Último: {latest?.sleepTotalMinutes ? formatMinutesAsHours(latest.sleepTotalMinutes) : '—'}
          </p>
        </div>
        <div class="rounded-2xl border border-[#1F1F24] bg-[#0D0D0F] p-4">
          <p class="text-xs text-[#8E8E93]">FC Promedio / Reposo</p>
          <p class="mt-1 text-2xl font-semibold text-white">
            {latest?.hrAvg ? `${Math.round(latest.hrAvg)} bpm` : '—'}
          </p>
          <p class="mt-1 text-[11px] text-[#8E8E93]">
            Mín {latest?.hrMin ?? '—'} · Máx {latest?.hrMax ?? '—'} · Rep {latest?.hrResting ?? '—'}
          </p>
        </div>
        <div class="rounded-2xl border border-[#1F1F24] bg-[#0D0D0F] p-4">
          <p class="text-xs text-[#8E8E93]">SpO2 / Calorías</p>
          <p class="mt-1 text-2xl font-semibold text-white">
            {latest?.spo2Avg ? `${latest.spo2Avg.toFixed(1)}%` : '—'}
          </p>
          <p class="mt-1 text-[11px] text-[#8E8E93]">
            Activas: {latest?.activeCalories ? `${Math.round(latest.activeCalories)} kcal` : '—'}
          </p>
        </div>
      </div>

      {loading ? (
        <div class="h-64 animate-pulse rounded-2xl border border-[#1F1F24] bg-[#0D0D0F]" />
      ) : (
        <div class="grid grid-cols-1 lg:grid-cols-2 gap-4">
          {/* Sleep Phases Stacked Bar SVG */}
          <div class="rounded-2xl border border-[#1F1F24] bg-[#0D0D0F] p-4">
            <div class="mb-3 flex items-center justify-between">
              <h2 class="text-sm font-medium text-white">Sueño & Fases</h2>
              <div class="flex items-center gap-2.5 text-[10px] text-[#8E8E93]">
                <span class="flex items-center gap-1"><span class="h-2 w-2 rounded-xs bg-[#0A84FF]" />Prof</span>
                <span class="flex items-center gap-1"><span class="h-2 w-2 rounded-xs bg-[#38BDF8]" />Lig</span>
                <span class="flex items-center gap-1"><span class="h-2 w-2 rounded-xs bg-[#A855F7]" />REM</span>
                <span class="flex items-center gap-1"><span class="h-2 w-2 rounded-xs bg-[#F59E0B]" />Desp</span>
              </div>
            </div>
            {summaries.length === 0 ? (
              <p class="py-12 text-center text-xs text-[#8E8E93]">Sin registros de sueño.</p>
            ) : (
              <svg viewBox="0 0 420 160" class="w-full h-44">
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
                  return (
                    <g key={s.date}>
                      {hDeep > 0 && (
                        <rect
                          x={x}
                          y={(yCursor -= hDeep)}
                          width={colW}
                          height={hDeep}
                          fill="#0A84FF"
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
                      <title>{`${s.date}: ${formatMinutesAsHours(total)}`}</title>
                    </g>
                  );
                })}
              </svg>
            )}
          </div>

          {/* Steps Bar Chart SVG */}
          <div class="rounded-2xl border border-[#1F1F24] bg-[#0D0D0F] p-4">
            <div class="mb-3 flex items-center justify-between">
              <h2 class="text-sm font-medium text-white">Pasos diarios</h2>
              <span class="text-[11px] text-[#8E8E93]">Meta: 10,000</span>
            </div>
            {summaries.length === 0 ? (
              <p class="py-12 text-center text-xs text-[#8E8E93]">Sin registros de pasos.</p>
            ) : (
              <svg viewBox="0 0 420 160" class="w-full h-44">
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
                        stroke="#0A84FF"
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
                        return (
                          <rect
                            key={s.date}
                            x={x}
                            y={140 - h}
                            width={colW}
                            height={Math.max(1, h)}
                            rx={1.5}
                            fill={steps >= 10000 ? '#10B981' : '#0A84FF'}
                          >
                            <title>{`${s.date}: ${steps.toLocaleString('es-AR')} pasos`}</title>
                          </rect>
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
            <div class="mb-3 flex items-center justify-between">
              <h2 class="text-sm font-medium text-white">Ritmo Cardíaco (Prom / Reposo)</h2>
              <span class="text-[11px] text-[#8E8E93]">bpm</span>
            </div>
            {summaries.filter((s) => s.hrAvg != null || s.hrResting != null).length === 0 ? (
              <p class="py-12 text-center text-xs text-[#8E8E93]">Sin datos cardíacos.</p>
            ) : (
              <svg viewBox="0 0 420 160" class="w-full h-44">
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
                          stroke="#0A84FF"
                          stroke-width="2"
                          stroke-dasharray="3 3"
                        />
                      )}
                    </>
                  );
                })()}
              </svg>
            )}
          </div>

          {/* Mood / Energy vs Sleep Correlation */}
          <div class="rounded-2xl border border-[#1F1F24] bg-[#0D0D0F] p-4">
            <div class="mb-3 flex items-center justify-between">
              <h2 class="text-sm font-medium text-white">Correlación Sueño vs Energía</h2>
              <span class="text-[11px] text-[#8E8E93]">Horas vs 1–5</span>
            </div>
            {moodSleepPairs.length === 0 ? (
              <p class="py-12 text-center text-xs text-[#8E8E93]">
                Registrá tu Energía/Ánimo en Hoy para ver la correlación con el sueño.
              </p>
            ) : (
              <svg viewBox="0 0 420 160" class="w-full h-44">
                <line x1="25" y1="140" x2="410" y2="140" stroke="#1F1F24" />
                <line x1="25" y1="15" x2="25" y2="140" stroke="#1F1F24" />
                {moodSleepPairs.map((p) => {
                  const cx = 30 + Math.min(10, Math.max(3, p.sleepHours)) * 36;
                  const cy = 140 - ((p.energy - 1) / 4) * 115;
                  return (
                    <circle key={p.date} cx={cx} cy={cy} r="5" fill="#0A84FF" fill-opacity="0.8">
                      <title>{`${p.date}: ${p.sleepHours}h sueño · Energía ${p.energy}/5 · Ánimo ${p.mood}/5`}</title>
                    </circle>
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
