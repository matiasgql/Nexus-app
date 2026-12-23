import type { APIRoute } from 'astro';
import { and, desc, eq, like } from 'drizzle-orm';
import { foodPlates } from '../../../db/schema';
import { todayIsoDate } from '../../../lib/dates';
import { errorJson, json } from '../../../lib/http';
import type { MealType } from '../../../lib/types';

export const GET: APIRoute = async ({ url, locals }) => {
  if (!locals.user) return errorJson('Unauthorized', 401);
  const period = url.searchParams.get('period') === 'year' ? 'year' : 'month';
  const rawVal = url.searchParams.get('value');
  const today = todayIsoDate();
  const value =
    period === 'year'
      ? rawVal && /^\d{4}$/.test(rawVal)
        ? rawVal
        : today.slice(0, 4)
      : rawVal && /^\d{4}-\d{2}$/.test(rawVal)
        ? rawVal
        : today.slice(0, 7);

  const rows = await locals.db
    .select()
    .from(foodPlates)
    .where(and(eq(foodPlates.userId, locals.user.id), like(foodPlates.date, `${value}-%`)))
    .orderBy(desc(foodPlates.date), desc(foodPlates.eatenAt));

  const platesByDate: Record<
    string,
    { id: string; title: string; photoUrl: string | null; mealType: MealType }[]
  > = {};
  const contextBreakdown = { casa: 0, afuera: 0, cafe: 0, delivery: 0 };
  const titleCounts = new Map<string, { title: string; count: number; photoUrl: string | null }>();
  const mealMinutes = new Map<MealType, number[]>();

  for (const r of rows) {
    const photoUrl = r.photoId ? `/api/media/${r.photoId}` : null;
    if (!platesByDate[r.date]) platesByDate[r.date] = [];
    platesByDate[r.date].push({ id: r.id, title: r.title, photoUrl, mealType: r.mealType });

    if (r.context in contextBreakdown) {
      contextBreakdown[r.context as keyof typeof contextBreakdown]++;
    }

    const norm = r.title.trim().toLowerCase();
    const cur = titleCounts.get(norm);
    if (cur) {
      cur.count++;
      if (!cur.photoUrl && photoUrl) cur.photoUrl = photoUrl;
    } else {
      titleCounts.set(norm, { title: r.title.trim(), count: 1, photoUrl });
    }

    const parsed = new Date(r.eatenAt);
    if (!Number.isNaN(parsed.getTime())) {
      const mins = parsed.getHours() * 60 + parsed.getMinutes();
      const arr = mealMinutes.get(r.mealType) ?? [];
      arr.push(mins);
      mealMinutes.set(r.mealType, arr);
    }
  }

  const topPlates = Array.from(titleCounts.values())
    .sort((a, b) => b.count - a.count)
    .slice(0, 5);

  const avgTimesByMeal: Partial<Record<MealType, string>> = {};
  for (const [meal, arr] of mealMinutes.entries()) {
    if (arr.length === 0) continue;
    const avg = Math.round(arr.reduce((a, b) => a + b, 0) / arr.length);
    const hh = String(Math.floor(avg / 60)).padStart(2, '0');
    const mm = String(avg % 60).padStart(2, '0');
    avgTimesByMeal[meal] = `${hh}:${mm}`;
  }

  const favorites = rows
    .filter((r) => r.isFavorite)
    .slice(0, 12)
    .map((r) => ({ ...r, photoUrl: r.photoId ? `/api/media/${r.photoId}` : null }));

  return json({
    period,
    value,
    totalPlates: rows.length,
    platesByDate,
    contextBreakdown,
    topPlates,
    avgTimesByMeal,
    favorites,
  });
};
