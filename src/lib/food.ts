import type { GroceryAisle, RecipeCategory, RecipeIngredientDTO } from './types';

export const GROCERY_AISLES: { id: GroceryAisle; label: string; emoji: string }[] = [
  { id: 'verduleria', label: 'Verdulería', emoji: '🥬' },
  { id: 'carniceria', label: 'Carnicería', emoji: '🥩' },
  { id: 'lacteos', label: 'Lácteos', emoji: '🧀' },
  { id: 'almacen', label: 'Almacén', emoji: '🫙' },
  { id: 'panaderia', label: 'Panadería', emoji: '🥖' },
  { id: 'congelados', label: 'Congelados', emoji: '🧊' },
  { id: 'bebidas', label: 'Bebidas', emoji: '🥤' },
  { id: 'limpieza', label: 'Limpieza', emoji: '🧼' },
  { id: 'otros', label: 'Otros', emoji: '🛒' },
];

export const AISLE_MAP = new Map(GROCERY_AISLES.map((a) => [a.id, a]));

const AISLE_KEYWORDS: [GroceryAisle, string[]][] = [
  [
    'verduleria',
    [
      'tomate', 'cebolla', 'ajo', 'papa', 'zanahoria', 'lechuga', 'espinaca', 'rucula',
      'morron', 'pimiento', 'zapallo', 'calabaza', 'berenjena', 'zucchini', 'pepino',
      'brocoli', 'coliflor', 'repollo', 'apio', 'puerro', 'verdeo', 'perejil', 'albahaca',
      'cilantro', 'palta', 'limon', 'naranja', 'manzana', 'banana', 'frutilla', 'fruta',
      'verdura', 'champi', 'hongos', 'choclo', 'batata', 'remolacha', 'jengibre', 'tomato',
      'onion', 'garlic', 'potato', 'carrot', 'lettuce', 'spinach', 'pepper', 'avocado',
      'lemon', 'lime', 'apple', 'banana', 'berry', 'mushroom', 'broccoli', 'cucumber',
      'parsley', 'basil', 'cilantro', 'ginger',
    ],
  ],
  [
    'carniceria',
    [
      'carne', 'pollo', 'pechuga', 'muslo', 'vacio', 'bife', 'asado', 'milanesa', 'cerdo',
      'bondiola', 'lomo', 'nalga', 'peceto', 'picada', 'jamon', 'salame', 'bacon', 'panceta',
      'chorizo', 'salchicha', 'pescado', 'salmon', 'merluza', 'atun', 'camaron', 'langostino',
      'marisco', 'chicken', 'beef', 'pork', 'steak', 'bacon', 'ham', 'salmon', 'fish', 'shrimp',
      'turkey', 'sausage', 'tuna',
    ],
  ],
  [
    'lacteos',
    [
      'leche', 'queso', 'crema', 'manteca', 'yogur', 'yogurt', 'ricota', 'muzzarella',
      'mozzarella', 'parmesano', 'cheddar', 'roque', 'huevo', 'huevos', 'milk', 'cheese',
      'butter', 'cream', 'egg', 'eggs', 'parmesan', 'feta', 'dulce de leche',
    ],
  ],
  [
    'panaderia',
    [
      'pan', 'baguette', 'tostada', 'facturas', 'medialuna', 'tortilla', 'wrap', 'masa',
      'tapa', 'empanada', 'tarta', 'galletita', 'budin', 'pizza', 'bread', 'bagel', 'bun',
      'pastry', 'croissant', 'pita',
    ],
  ],
  [
    'congelados',
    ['congelado', 'congelada', 'helado', 'frozen', 'ice cream', 'hielo', 'nuggets'],
  ],
  [
    'bebidas',
    [
      'agua', 'gaseosa', 'jugo', 'vino', 'cerveza', 'cafe', 'te ', 'mate', 'yerba', 'soda',
      'leche vegetal', 'almendra', 'water', 'juice', 'wine', 'beer', 'coffee', 'tea',
    ],
  ],
  [
    'limpieza',
    [
      'detergente', 'lavandina', 'jabon', 'shampoo', 'papel higienico', 'servilleta',
      'rollo de cocina', 'esponja', 'suavizante', 'desodorante', 'soap', 'paper towel',
    ],
  ],
  [
    'almacen',
    [
      'arroz', 'fideo', 'pasta', 'harina', 'azucar', 'sal', 'pimienta', 'aceite', 'oliva',
      'vinagre', 'aceto', 'soja', 'mostaza', 'mayonesa', 'ketchup', 'salsa', 'pure',
      'lenteja', 'garbanzo', 'poroto', 'avena', 'nuez', 'almendra', 'mani', 'semilla',
      'caldo', 'levadura', 'polvo de hornear', 'cacao', 'chocolate', 'miel', 'mermelada',
      'especia', 'oregano', 'comino', 'pimenton', 'nuez moscada', 'canela', 'vainilla',
      'rice', 'flour', 'sugar', 'salt', 'oil', 'olive', 'vinegar', 'soy', 'sauce', 'bean',
      'lentil', 'oat', 'honey', 'cinnamon', 'vanilla', 'baking', 'yeast', 'cocoa', 'broth',
      'stock', 'spice', 'nut', 'seed', 'peanut',
    ],
  ],
];

function stripAccents(s: string): string {
  return s
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '');
}

export function classifyAisle(name: string): GroceryAisle {
  const clean = ` ${stripAccents(name)} `;
  for (const [aisle, words] of AISLE_KEYWORDS) {
    for (const w of words) {
      if (clean.includes(w)) return aisle;
    }
  }
  return 'otros';
}

const KNOWN_UNITS = new Set([
  'g', 'gr', 'grs', 'gramo', 'gramos', 'kg', 'kilo', 'kilos',
  'ml', 'cc', 'l', 'lt', 'litro', 'litros',
  'cda', 'cdas', 'cucharada', 'cucharadas', 'cdita', 'cditas', 'cucharadita', 'cucharaditas',
  'taza', 'tazas', 'cup', 'cups', 'tbsp', 'tsp', 'oz', 'lb',
  'diente', 'dientes', 'unidad', 'unidades', 'pizca', 'atado', 'paquete', 'lata', 'ramita', 'hoja', 'hojas',
]);

export function parseIngredientLine(raw: string): RecipeIngredientDTO {
  const cleaned = raw.trim().replace(/^[-•*\u2022]\s*/, '');
  if (!cleaned) return { name: '', aisle: 'otros' };

  const match = cleaned.match(/^(\d+(?:\s+\d+\/\d+|\/\d+|[.,]\d+)?)\s*(.*)$/);
  if (!match) {
    return { name: cleaned, aisle: classifyAisle(cleaned) };
  }

  const amount = match[1].trim();
  const rest = match[2].trim();
  const parts = rest.split(/\s+/);
  let unit: string | undefined;
  let name = rest;

  if (parts.length >= 2) {
    const first = stripAccents(parts[0]).replace(/\.$/, '');
    if (KNOWN_UNITS.has(first)) {
      unit = parts[0];
      name = parts.slice(1).join(' ').replace(/^de\s+/i, '').trim();
    }
  }
  if (!name) name = cleaned;

  return {
    name,
    amount,
    unit,
    aisle: classifyAisle(name),
  };
}

function parseAmountValue(raw: string): number | null {
  const s = raw.trim().replace(',', '.');
  const mixed = s.match(/^(\d+)\s+(\d+)\/(\d+)$/);
  if (mixed) {
    const denom = parseFloat(mixed[3]);
    return denom > 0 ? parseFloat(mixed[1]) + parseFloat(mixed[2]) / denom : null;
  }
  const frac = s.match(/^(\d+)\/(\d+)$/);
  if (frac) {
    const denom = parseFloat(frac[2]);
    return denom > 0 ? parseFloat(frac[1]) / denom : null;
  }
  const n = parseFloat(s);
  return Number.isFinite(n) ? n : null;
}

export function scaleAmount(amount: string | undefined, ratio: number): string {
  if (!amount) return '';
  if (!Number.isFinite(ratio) || Math.abs(ratio - 1) < 0.001) return amount;
  const val = parseAmountValue(amount);
  if (val === null) return amount;
  const scaled = val * ratio;
  if (Math.abs(scaled - Math.round(scaled)) < 0.05) return String(Math.round(scaled));
  return scaled.toFixed(1).replace(/\.0$/, '');
}

function parseIsoDurationMinutes(iso: unknown): number | null {
  if (typeof iso !== 'string') return null;
  const m = iso.match(/P(?:(\d+)D)?(?:T(?:(\d+)H)?(?:(\d+)M)?)?/i);
  if (!m) return null;
  const days = parseInt(m[1] || '0', 10);
  const hours = parseInt(m[2] || '0', 10);
  const mins = parseInt(m[3] || '0', 10);
  const total = days * 1440 + hours * 60 + mins;
  return total > 0 ? total : null;
}

function parseServings(raw: unknown): number {
  if (typeof raw === 'number' && Number.isFinite(raw) && raw > 0) return Math.round(raw);
  if (Array.isArray(raw) && raw.length > 0) return parseServings(raw[0]);
  if (typeof raw === 'string') {
    const m = raw.match(/\d+/);
    if (m) return Math.max(1, parseInt(m[0], 10));
  }
  return 2;
}

function extractInstructions(raw: unknown): string[] {
  if (!raw) return [];
  if (typeof raw === 'string') {
    return raw
      .split(/\r?\n+/)
      .map((s) => s.trim())
      .filter(Boolean);
  }
  if (!Array.isArray(raw)) return [];
  const out: string[] = [];
  for (const item of raw) {
    if (typeof item === 'string') {
      const t = item.trim();
      if (t) out.push(t);
    } else if (item && typeof item === 'object') {
      const obj = item as Record<string, unknown>;
      if (Array.isArray(obj.itemListElement)) {
        out.push(...extractInstructions(obj.itemListElement));
      } else if (typeof obj.text === 'string' && obj.text.trim()) {
        out.push(obj.text.trim());
      } else if (typeof obj.name === 'string' && obj.name.trim()) {
        out.push(obj.name.trim());
      }
    }
  }
  return out;
}

function findRecipeNode(node: unknown): Record<string, unknown> | null {
  if (!node) return null;
  if (Array.isArray(node)) {
    for (const item of node) {
      const found = findRecipeNode(item);
      if (found) return found;
    }
    return null;
  }
  if (typeof node === 'object') {
    const obj = node as Record<string, unknown>;
    const t = obj['@type'];
    const isRecipe =
      t === 'Recipe' ||
      (Array.isArray(t) && t.some((x) => typeof x === 'string' && x.toLowerCase() === 'recipe')) ||
      (typeof t === 'string' && t.toLowerCase() === 'recipe');
    if (isRecipe) return obj;
    if (obj['@graph']) return findRecipeNode(obj['@graph']);
  }
  return null;
}

function decodeHtmlEntities(s: string): string {
  return s
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&nbsp;/g, ' ');
}

export interface ImportedRecipeDraft {
  title: string;
  description: string | null;
  category: RecipeCategory;
  prepMinutes: number | null;
  cookMinutes: number | null;
  servings: number;
  ingredients: RecipeIngredientDTO[];
  steps: string[];
  sourceUrl: string;
}

export function extractRecipeFromHtml(
  html: string,
  sourceUrl: string
): ImportedRecipeDraft | null {
  const regex = /<script[^>]*type=["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script>/gi;
  let match: RegExpExecArray | null;
  while ((match = regex.exec(html)) !== null) {
    const rawJson = match[1].trim();
    if (!rawJson) continue;
    try {
      const parsed = JSON.parse(rawJson);
      const node = findRecipeNode(parsed);
      if (node) {
        const title = decodeHtmlEntities(String(node.name || '')).trim();
        if (!title) continue;
        const description =
          typeof node.description === 'string'
            ? decodeHtmlEntities(node.description).trim().slice(0, 1000)
            : null;
        const rawIngredients = Array.isArray(node.recipeIngredient)
          ? node.recipeIngredient.map((x) => decodeHtmlEntities(String(x)))
          : [];
        const ingredients = rawIngredients
          .map(parseIngredientLine)
          .filter((i) => i.name.length > 0);
        const steps = extractInstructions(node.recipeInstructions).map(decodeHtmlEntities);

        return {
          title,
          description: description || null,
          category: 'almuerzo',
          prepMinutes: parseIsoDurationMinutes(node.prepTime),
          cookMinutes: parseIsoDurationMinutes(node.cookTime),
          servings: parseServings(node.recipeYield),
          ingredients,
          steps,
          sourceUrl,
        };
      }
    } catch {
      // keep scanning other script tags
    }
  }
  return null;
}

export function safeJsonParse<T>(raw: string | null | undefined, fallback: T): T {
  if (!raw) return fallback;
  try {
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}
