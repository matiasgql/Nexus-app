import type { APIRoute } from 'astro';
import { z } from 'zod';
import { extractRecipeFromHtml } from '../../../../lib/food';
import { errorJson, json, parseBody } from '../../../../lib/http';

const importSchema = z.object({
  url: z.string().trim().url(),
});

export const POST: APIRoute = async ({ request, locals }) => {
  if (!locals.user) return errorJson('Unauthorized', 401);
  const parsed = await parseBody(request, importSchema);
  if (!parsed.ok) return parsed.response;

  const target = parsed.data.url;
  if (!/^https?:\/\//i.test(target)) {
    return errorJson('La URL debe empezar con http:// o https://', 400);
  }

  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 10_000);
    const res = await fetch(target, {
      signal: controller.signal,
      headers: {
        'User-Agent':
          'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36',
        Accept: 'text/html,application/xhtml+xml',
      },
    });
    clearTimeout(timer);

    if (!res.ok) {
      return errorJson(`No se pudo abrir la URL (HTTP ${res.status})`, 422);
    }

    const html = await res.text();
    const draft = extractRecipeFromHtml(html, target);
    if (!draft) {
      return errorJson(
        'No se encontró formato estructurado de receta (Schema.org JSON-LD) en esa página. Podés cargarla manualmente.',
        422
      );
    }

    return json({ recipe: draft });
  } catch (err) {
    return errorJson(
      err instanceof Error ? `Error al leer la URL: ${err.message}` : 'Error al importar URL',
      422
    );
  }
};
