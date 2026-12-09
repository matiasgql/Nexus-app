export function todayIsoDate(tzOffsetMinutes?: number): string {
  const now = new Date();
  if (typeof tzOffsetMinutes === 'number') {
    const shifted = new Date(now.getTime() - tzOffsetMinutes * 60_000);
    return shifted.toISOString().slice(0, 10);
  }
  return now.toISOString().slice(0, 10);
}

export function addDaysIso(dateStr: string, delta: number): string {
  const [y, m, d] = dateStr.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d + delta));
  return dt.toISOString().slice(0, 10);
}

export function formatMinutesAsHours(mins: number | null | undefined): string {
  if (!mins || mins <= 0) return '0h 0m';
  const h = Math.floor(mins / 60);
  const m = Math.round(mins % 60);
  return `${h}h ${m}m`;
}

export function computeHabitStreaks(
  completedDates: Set<string>,
  today: string
): { currentStreak: number; bestStreak: number } {
  if (completedDates.size === 0) return { currentStreak: 0, bestStreak: 0 };

  // Current streak: consecutive days ending today or yesterday
  let currentStreak = 0;
  let cursor = completedDates.has(today) ? today : addDaysIso(today, -1);
  while (completedDates.has(cursor)) {
    currentStreak++;
    cursor = addDaysIso(cursor, -1);
  }

  // Best streak across sorted dates
  const sorted = Array.from(completedDates).sort();
  let bestStreak = 0;
  let run = 0;
  let prev: string | null = null;
  for (const d of sorted) {
    if (prev && addDaysIso(prev, 1) === d) {
      run++;
    } else {
      run = 1;
    }
    if (run > bestStreak) bestStreak = run;
    prev = d;
  }

  return { currentStreak, bestStreak };
}
