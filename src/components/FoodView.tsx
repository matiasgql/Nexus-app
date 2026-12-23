import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'preact/hooks';
import { todayIsoDate } from '../lib/dates';
import {
  AISLE_MAP,
  GROCERY_AISLES,
  parseIngredientLine,
  scaleAmount,
} from '../lib/food';
import { uploadCompressedPhoto } from '../lib/image-compress';
import { getCached, invalidateCachePrefix, setCached } from '../lib/swr-cache';
import type {
  FinanceAccountDTO,
  FinanceCategoryDTO,
  FoodPlateDTO,
  FoodSummaryDTO,
  GroceryAisle,
  GroceryListDTO,
  MealMenuDTO,
  MealSlot,
  MealType,
  PlateContext,
  RecipeCategory,
  RecipeDTO,
  RecipeIngredientDTO,
} from '../lib/types';
import { IconPlus, IconTrash } from './Icons';

type FoodTab = 'platos' | 'recetas' | 'menus' | 'resumenes';

const MEAL_LABELS: Record<MealType, string> = {
  desayuno: 'Desayuno',
  almuerzo: 'Almuerzo',
  merienda: 'Merienda',
  cena: 'Cena',
  snack: 'Snack',
};

const CONTEXT_LABELS: Record<PlateContext, string> = {
  casa: 'Casa',
  afuera: 'Afuera',
  cafe: 'Café',
  delivery: 'Delivery',
};

const RECIPE_CAT_LABELS: Record<RecipeCategory, string> = {
  desayuno: 'Desayuno',
  almuerzo: 'Almuerzo',
  cena: 'Cena',
  snack: 'Snack',
  postre: 'Postre',
  bebida: 'Bebida',
  otro: 'Otro',
};

const SLOT_LABELS: Record<MealSlot, string> = {
  desayuno: 'Desayuno',
  almuerzo: 'Almuerzo',
  merienda: 'Merienda',
  cena: 'Cena',
  otro: 'Otro',
};

const DAY_NAMES = ['Lun', 'Mar', 'Mié', 'Jue', 'Vie', 'Sáb', 'Dom'];
const MONTH_NAMES = [
  'Enero', 'Febrero', 'Marzo', 'Abril', 'Mayo', 'Junio',
  'Julio', 'Agosto', 'Septiembre', 'Octubre', 'Noviembre', 'Diciembre',
];

function shiftMonth(month: string, delta: number): string {
  const [y, m] = month.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1 + delta, 1));
  return dt.toISOString().slice(0, 7);
}

function formatMonthLabel(month: string): string {
  const [y, m] = month.split('-').map(Number);
  return `${MONTH_NAMES[(m - 1) % 12]} ${y}`;
}

function formatTimeShort(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  return d.toLocaleTimeString('es-AR', { hour: '2-digit', minute: '2-digit', hour12: false });
}

function formatDayHeading(isoDate: string, today: string): string {
  if (isoDate === today) return 'Hoy';
  const [y, m, d] = isoDate.split('-').map(Number);
  const dt = new Date(y, m - 1, d);
  return dt.toLocaleDateString('es-AR', { weekday: 'long', day: 'numeric', month: 'long' });
}

export function FoodView() {
  const today = useMemo(() => todayIsoDate(new Date().getTimezoneOffset()), []);
  const currentMonth = today.slice(0, 7);

  const [tab, setTab] = useState<FoodTab>('platos');
  const [platesMode, setPlatesMode] = useState<'feed' | 'calendario'>('feed');
  const [loading, setLoading] = useState(true);
  const [toast, setToast] = useState('');

  // Core data
  const [plates, setPlates] = useState<FoodPlateDTO[]>([]);
  const [recipes, setRecipes] = useState<RecipeDTO[]>([]);
  const [menus, setMenus] = useState<MealMenuDTO[]>([]);
  const [groceryLists, setGroceryLists] = useState<GroceryListDTO[]>([]);
  const [summary, setSummary] = useState<FoodSummaryDTO | null>(null);

  // Filters & Period
  const [plateMonth, setPlateMonth] = useState(currentMonth);
  const [selectedDay, setSelectedDay] = useState<string | null>(null);
  const [recipeQuery, setRecipeQuery] = useState('');
  const [recipeCat, setRecipeCat] = useState<'all' | RecipeCategory>('all');
  const [recipeFavOnly, setRecipeFavOnly] = useState(false);

  const [summaryPeriod, setSummaryPeriod] = useState<'month' | 'year'>('month');
  const [summaryValue, setSummaryValue] = useState(currentMonth);

  // Plate modal
  const [plateModalOpen, setPlateModalOpen] = useState(false);
  const [pTitle, setPTitle] = useState('');
  const [pRecipeId, setPRecipeId] = useState('');
  const [pMealType, setPMealType] = useState<MealType>('almuerzo');
  const [pContext, setPContext] = useState<PlateContext>('casa');
  const [pDate, setPDate] = useState(today);
  const [pTime, setPTime] = useState(() => {
    const n = new Date();
    return `${String(n.getHours()).padStart(2, '0')}:${String(n.getMinutes()).padStart(2, '0')}`;
  });
  const [pNotes, setPNotes] = useState('');
  const [pPhotoId, setPPhotoId] = useState<string | null>(null);
  const [pPhotoPreview, setPPhotoPreview] = useState<string | null>(null);
  const [uploadingPhoto, setUploadingPhoto] = useState(false);
  const plateGalleryRef = useRef<HTMLInputElement>(null);
  const plateCameraRef = useRef<HTMLInputElement>(null);

  // Recipe modal / drawer
  const [recipeModalOpen, setRecipeModalOpen] = useState(false);
  const [editingRecipeId, setEditingRecipeId] = useState<string | null>(null);
  const [rTitle, setRTitle] = useState('');
  const [rDesc, setRDesc] = useState('');
  const [rCategory, setRCategory] = useState<RecipeCategory>('almuerzo');
  const [rPrep, setRPrep] = useState('');
  const [rCook, setRCook] = useState('');
  const [rServings, setRServings] = useState('2');
  const [rIngText, setRIngText] = useState('');
  const [rStepsText, setRStepsText] = useState('');
  const [rSourceUrl, setRSourceUrl] = useState('');
  const [rPhotoId, setRPhotoId] = useState<string | null>(null);
  const [rPhotoPreview, setRPhotoPreview] = useState<string | null>(null);
  const recipeFileRef = useRef<HTMLInputElement>(null);

  const [importModalOpen, setImportModalOpen] = useState(false);
  const [importUrl, setImportUrl] = useState('');
  const [importing, setImporting] = useState(false);
  const [importError, setImportError] = useState('');

  const [detailRecipeId, setDetailRecipeId] = useState<string | null>(null);
  const [detailServings, setDetailServings] = useState(2);
  const [checkedIngs, setCheckedIngs] = useState<Record<number, boolean>>({});
  const [checkedSteps, setCheckedSteps] = useState<Record<number, boolean>>({});

  // Menus & Groceries
  const [selectedMenuId, setSelectedMenuId] = useState('');
  const [newMenuName, setNewMenuName] = useState('');
  const [newMenuType, setNewMenuType] = useState<'weekly' | 'event'>('weekly');
  const [menuItemTitle, setMenuItemTitle] = useState('');
  const [menuItemRecipeId, setMenuItemRecipeId] = useState('');
  const [menuItemDay, setMenuItemDay] = useState<number>(0);
  const [menuItemSlot, setMenuItemSlot] = useState<MealSlot>('almuerzo');

  const [selectedListId, setSelectedListId] = useState('');
  const [newListName, setNewListName] = useState('');
  const [gName, setGName] = useState('');
  const [gQty, setGQty] = useState('');
  const [gAisle, setGAisle] = useState<GroceryAisle>('otros');

  // Finance quick expense from groceries
  const [finModalOpen, setFinModalOpen] = useState(false);
  const [finAmount, setFinAmount] = useState('');
  const [finTitle, setFinTitle] = useState('Compra supermercado');
  const [finAccounts, setFinAccounts] = useState<FinanceAccountDTO[]>([]);
  const [finCategories, setFinCategories] = useState<FinanceCategoryDTO[]>([]);
  const [finAccountId, setFinAccountId] = useState('');
  const [finCategoryId, setFinCategoryId] = useState('');

  // Quick "Add to menu" picker from Plate or Recipe
  const [addToMenuTarget, setAddToMenuTarget] = useState<{ title: string; recipeId: string | null } | null>(null);

  const showToast = (msg: string) => {
    setToast(msg);
    setTimeout(() => setToast(''), 2500);
  };

  useLayoutEffect(() => {
    const cPlates = getCached<{ plates?: FoodPlateDTO[] }>(`food:plates:${plateMonth}`);
    const cRecipes = getCached<{ recipes?: RecipeDTO[] }>('food:recipes');
    const cMenus = getCached<{ menus?: MealMenuDTO[] }>('food:menus');
    const cGroceries = getCached<{ lists?: GroceryListDTO[] }>('food:groceries');
    if (cPlates || cRecipes || cMenus || cGroceries) {
      if (cPlates?.plates) setPlates(cPlates.plates);
      if (cRecipes?.recipes) setRecipes(cRecipes.recipes);
      if (cMenus?.menus) {
        setMenus(cMenus.menus);
        if (!selectedMenuId && cMenus.menus[0]) setSelectedMenuId(cMenus.menus[0].id);
      }
      if (cGroceries?.lists) {
        setGroceryLists(cGroceries.lists);
        if (!selectedListId && cGroceries.lists[0]) setSelectedListId(cGroceries.lists[0].id);
      }
      setLoading(false);
    }
  }, []);

  const loadAll = useCallback(async () => {
    try {
      const [pRes, rRes, mRes, gRes, sRes] = await Promise.all([
        fetch(`/api/food/plates?month=${plateMonth}`),
        fetch('/api/food/recipes'),
        fetch('/api/food/menus'),
        fetch('/api/food/groceries'),
        fetch(`/api/food/summary?period=${summaryPeriod}&value=${summaryValue}`),
      ]);
      if (pRes.ok) {
        const pd = (await pRes.json()) as { plates?: FoodPlateDTO[] };
        setCached(`food:plates:${plateMonth}`, pd);
        setPlates(pd.plates ?? []);
      }
      if (rRes.ok) {
        const rd = (await rRes.json()) as { recipes?: RecipeDTO[] };
        setCached('food:recipes', rd);
        setRecipes(rd.recipes ?? []);
      }
      if (mRes.ok) {
        const md = (await mRes.json()) as { menus?: MealMenuDTO[] };
        setCached('food:menus', md);
        const list = md.menus ?? [];
        setMenus(list);
        setSelectedMenuId((prev) => (prev && list.some((x) => x.id === prev) ? prev : list[0]?.id ?? ''));
      }
      if (gRes.ok) {
        const gd = (await gRes.json()) as { lists?: GroceryListDTO[] };
        setCached('food:groceries', gd);
        const list = gd.lists ?? [];
        setGroceryLists(list);
        setSelectedListId((prev) => (prev && list.some((x) => x.id === prev) ? prev : list[0]?.id ?? ''));
      }
      if (sRes.ok) {
        const sd = (await sRes.json()) as FoodSummaryDTO;
        setSummary(sd);
      }
    } finally {
      setLoading(false);
    }
  }, [plateMonth, summaryPeriod, summaryValue]);

  useEffect(() => {
    loadAll();
    const handler = () => loadAll();
    window.addEventListener('nexus:data-changed', handler);
    return () => window.removeEventListener('nexus:data-changed', handler);
  }, [loadAll]);

  const handlePhotoUpload = async (file: File | undefined, target: 'plate' | 'recipe') => {
    if (!file) return;
    setUploadingPhoto(true);
    try {
      const res = await uploadCompressedPhoto(file);
      if (target === 'plate') {
        setPPhotoId(res.id);
        setPPhotoPreview(res.url);
      } else {
        setRPhotoId(res.id);
        setRPhotoPreview(res.url);
      }
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Error subiendo foto');
    } finally {
      setUploadingPhoto(false);
    }
  };

  // --- Plates ---
  const openNewPlate = (recipe?: RecipeDTO) => {
    setPTitle(recipe ? recipe.title : '');
    setPRecipeId(recipe ? recipe.id : '');
    setPMealType('almuerzo');
    setPContext('casa');
    setPDate(today);
    const n = new Date();
    setPTime(`${String(n.getHours()).padStart(2, '0')}:${String(n.getMinutes()).padStart(2, '0')}`);
    setPNotes('');
    setPPhotoId(recipe?.photoId ?? null);
    setPPhotoPreview(recipe?.photoUrl ?? null);
    setPlateModalOpen(true);
  };

  const submitPlate = async (e: Event) => {
    e.preventDefault();
    if (!pTitle.trim()) return;
    const eatenAt = new Date(`${pDate}T${pTime || '12:00'}:00`).toISOString();
    const res = await fetch('/api/food/plates', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        title: pTitle.trim(),
        recipeId: pRecipeId || null,
        photoId: pPhotoId,
        mealType: pMealType,
        context: pContext,
        date: pDate,
        eatenAt,
        notes: pNotes.trim() || null,
      }),
    });
    if (res.ok) {
      setPlateModalOpen(false);
      invalidateCachePrefix('food:plates');
      showToast('Plato registrado');
      await loadAll();
    }
  };

  const repeatPlate = async (plate: FoodPlateDTO) => {
    const res = await fetch(`/api/food/plates/${plate.id}/repeat`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ tzOffset: new Date().getTimezoneOffset() }),
    });
    if (res.ok) {
      invalidateCachePrefix('food:plates');
      showToast(`Repetiste «${plate.title}» hoy`);
      await loadAll();
    }
  };

  const togglePlateFav = async (plate: FoodPlateDTO) => {
    setPlates((prev) => prev.map((x) => (x.id === plate.id ? { ...x, isFavorite: !x.isFavorite } : x)));
    await fetch(`/api/food/plates/${plate.id}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ isFavorite: !plate.isFavorite }),
    });
    invalidateCachePrefix('food:plates');
  };

  const deletePlate = async (id: string) => {
    setPlates((prev) => prev.filter((x) => x.id !== id));
    await fetch(`/api/food/plates/${id}`, { method: 'DELETE' });
    invalidateCachePrefix('food:plates');
    loadAll();
  };

  // --- Recipes ---
  const openNewRecipe = () => {
    setEditingRecipeId(null);
    setRTitle('');
    setRDesc('');
    setRCategory('almuerzo');
    setRPrep('');
    setRCook('');
    setRServings('2');
    setRIngText('');
    setRStepsText('');
    setRSourceUrl('');
    setRPhotoId(null);
    setRPhotoPreview(null);
    setRecipeModalOpen(true);
  };

  const openEditRecipe = (r: RecipeDTO) => {
    setEditingRecipeId(r.id);
    setRTitle(r.title);
    setRDesc(r.description ?? '');
    setRCategory(r.category);
    setRPrep(r.prepMinutes != null ? String(r.prepMinutes) : '');
    setRCook(r.cookMinutes != null ? String(r.cookMinutes) : '');
    setRServings(String(r.servings || 2));
    setRIngText(
      r.ingredients
        .map((i) => [i.amount, i.unit, i.name].filter(Boolean).join(' '))
        .join('\n')
    );
    setRStepsText(r.steps.join('\n'));
    setRSourceUrl(r.sourceUrl ?? '');
    setRPhotoId(r.photoId);
    setRPhotoPreview(r.photoUrl);
    setRecipeModalOpen(true);
  };

  const submitRecipe = async (e: Event) => {
    e.preventDefault();
    if (!rTitle.trim()) return;
    const ingredients: RecipeIngredientDTO[] = rIngText
      .split(/\r?\n/)
      .map(parseIngredientLine)
      .filter((i) => i.name.length > 0);
    const steps = rStepsText
      .split(/\r?\n/)
      .map((s) => s.trim())
      .filter(Boolean);

    const payload = {
      title: rTitle.trim(),
      description: rDesc.trim() || null,
      photoId: rPhotoId,
      category: rCategory,
      prepMinutes: rPrep ? parseInt(rPrep, 10) : null,
      cookMinutes: rCook ? parseInt(rCook, 10) : null,
      servings: Math.max(1, parseInt(rServings, 10) || 2),
      ingredients,
      steps,
      sourceUrl: rSourceUrl.trim() || null,
    };

    const url = editingRecipeId ? `/api/food/recipes/${editingRecipeId}` : '/api/food/recipes';
    const method = editingRecipeId ? 'PATCH' : 'POST';
    const res = await fetch(url, {
      method,
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
    if (res.ok) {
      setRecipeModalOpen(false);
      invalidateCachePrefix('food:recipes');
      showToast(editingRecipeId ? 'Receta actualizada' : 'Receta creada');
      await loadAll();
    }
  };

  const submitImportUrl = async (e: Event) => {
    e.preventDefault();
    if (!importUrl.trim()) return;
    setImporting(true);
    setImportError('');
    try {
      const res = await fetch('/api/food/recipes/import-url', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ url: importUrl.trim() }),
      });
      const d = (await res.json()) as { recipe?: Partial<RecipeDTO>; error?: string };
      if (!res.ok || !d.recipe) {
        setImportError(d.error || 'No se pudo importar la receta');
        return;
      }
      const rec = d.recipe;
      setImportModalOpen(false);
      setImportUrl('');
      setEditingRecipeId(null);
      setRTitle(rec.title ?? '');
      setRDesc(rec.description ?? '');
      setRCategory(rec.category ?? 'almuerzo');
      setRPrep(rec.prepMinutes != null ? String(rec.prepMinutes) : '');
      setRCook(rec.cookMinutes != null ? String(rec.cookMinutes) : '');
      setRServings(String(rec.servings ?? 2));
      setRIngText(
        (rec.ingredients ?? [])
          .map((i) => [i.amount, i.unit, i.name].filter(Boolean).join(' '))
          .join('\n')
      );
      setRStepsText((rec.steps ?? []).join('\n'));
      setRSourceUrl(rec.sourceUrl ?? importUrl.trim());
      setRPhotoId(null);
      setRPhotoPreview(null);
      setRecipeModalOpen(true);
      showToast('Receta importada — revisá y guardá');
    } finally {
      setImporting(false);
    }
  };

  const sendRecipeToGroceries = async (recipe: RecipeDTO, servings: number) => {
    const res = await fetch(`/api/food/recipes/${recipe.id}/to-groceries`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ listId: selectedListId || undefined, servings }),
    });
    if (res.ok) {
      const d = (await res.json()) as { added?: number };
      invalidateCachePrefix('food:groceries');
      showToast(`${d.added ?? 0} ingredientes enviados a Compras`);
      await loadAll();
    }
  };

  const toggleRecipeFav = async (r: RecipeDTO) => {
    setRecipes((prev) => prev.map((x) => (x.id === r.id ? { ...x, isFavorite: !x.isFavorite } : x)));
    await fetch(`/api/food/recipes/${r.id}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ isFavorite: !r.isFavorite }),
    });
    invalidateCachePrefix('food:recipes');
  };

  const deleteRecipe = async (id: string) => {
    await fetch(`/api/food/recipes/${id}`, { method: 'DELETE' });
    if (detailRecipeId === id) setDetailRecipeId(null);
    invalidateCachePrefix('food:recipes');
    await loadAll();
  };

  // --- Menus ---
  const createMenu = async (e: Event) => {
    e.preventDefault();
    if (!newMenuName.trim()) return;
    const res = await fetch('/api/food/menus', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name: newMenuName.trim(), type: newMenuType }),
    });
    if (res.ok) {
      const d = (await res.json()) as { menu?: MealMenuDTO };
      setNewMenuName('');
      if (d.menu) setSelectedMenuId(d.menu.id);
      invalidateCachePrefix('food:menus');
      await loadAll();
    }
  };

  const addMenuItem = async (
    menuId: string,
    title: string,
    recipeId: string | null,
    dayOfWeek: number | null,
    mealSlot: MealSlot
  ) => {
    if (!menuId || !title.trim()) return;
    const res = await fetch('/api/food/menus/items', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        menuId,
        customTitle: title.trim(),
        recipeId,
        dayOfWeek,
        mealSlot,
        servings: 2,
      }),
    });
    if (res.ok) {
      setMenuItemTitle('');
      setMenuItemRecipeId('');
      setAddToMenuTarget(null);
      invalidateCachePrefix('food:menus');
      showToast('Agregado al menú');
      await loadAll();
    }
  };

  const toggleMenuItemDone = async (itemId: string, curDone: boolean) => {
    setMenus((prev) =>
      prev.map((m) => ({
        ...m,
        items: m.items.map((it) => (it.id === itemId ? { ...it, done: !curDone } : it)),
      }))
    );
    await fetch(`/api/food/menus/items/${itemId}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ done: !curDone }),
    });
    invalidateCachePrefix('food:menus');
  };

  const deleteMenuItem = async (itemId: string) => {
    setMenus((prev) => prev.map((m) => ({ ...m, items: m.items.filter((it) => it.id !== itemId) })));
    await fetch(`/api/food/menus/items/${itemId}`, { method: 'DELETE' });
    invalidateCachePrefix('food:menus');
  };

  const sendMenuToGroceries = async (menuId: string) => {
    const res = await fetch(`/api/food/menus/${menuId}/to-groceries`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ listId: selectedListId || undefined }),
    });
    if (res.ok) {
      const d = (await res.json()) as { added?: number };
      invalidateCachePrefix('food:groceries');
      showToast(`${d.added ?? 0} ingredientes enviados a la lista`);
      await loadAll();
    }
  };

  // --- Groceries ---
  const createGroceryList = async (e: Event) => {
    e.preventDefault();
    if (!newListName.trim()) return;
    const res = await fetch('/api/food/groceries', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action: 'create_list', name: newListName.trim() }),
    });
    if (res.ok) {
      const d = (await res.json()) as { list?: GroceryListDTO };
      setNewListName('');
      if (d.list) setSelectedListId(d.list.id);
      invalidateCachePrefix('food:groceries');
      await loadAll();
    }
  };

  const addGroceryItem = async (e: Event) => {
    e.preventDefault();
    if (!gName.trim()) return;
    const res = await fetch('/api/food/groceries', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        action: 'add_item',
        listId: selectedListId || undefined,
        name: gName.trim(),
        quantity: gQty.trim() || null,
        aisle: gAisle !== 'otros' ? gAisle : undefined,
      }),
    });
    if (res.ok) {
      setGName('');
      setGQty('');
      invalidateCachePrefix('food:groceries');
      await loadAll();
    }
  };

  const toggleGroceryItem = async (itemId: string, checked: boolean) => {
    setGroceryLists((prev) =>
      prev.map((l) => ({
        ...l,
        items: l.items.map((it) => (it.id === itemId ? { ...it, checked: !checked } : it)),
      }))
    );
    await fetch(`/api/food/groceries/items/${itemId}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ checked: !checked }),
    });
    invalidateCachePrefix('food:groceries');
  };

  const deleteGroceryItem = async (itemId: string) => {
    setGroceryLists((prev) =>
      prev.map((l) => ({ ...l, items: l.items.filter((it) => it.id !== itemId) }))
    );
    await fetch(`/api/food/groceries/items/${itemId}`, { method: 'DELETE' });
    invalidateCachePrefix('food:groceries');
  };

  const clearCheckedGroceries = async () => {
    if (!selectedListId) return;
    await fetch('/api/food/groceries', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action: 'clear_checked', listId: selectedListId }),
    });
    invalidateCachePrefix('food:groceries');
    await loadAll();
  };

  const openFinanceModal = async () => {
    setFinModalOpen(true);
    setFinTitle(`Compra ${activeList?.name ?? 'supermercado'}`);
    setFinAmount('');
    const [aRes, cRes] = await Promise.all([
      fetch('/api/finance/accounts'),
      fetch('/api/finance/categories'),
    ]);
    if (aRes.ok) {
      const ad = (await aRes.json()) as { accounts?: FinanceAccountDTO[] };
      const accs = (ad.accounts ?? []).filter((a) => !a.archived);
      setFinAccounts(accs);
      if (accs[0]) setFinAccountId(accs[0].id);
    }
    if (cRes.ok) {
      const cd = (await cRes.json()) as { categories?: FinanceCategoryDTO[] };
      const cats = cd.categories ?? [];
      setFinCategories(cats);
      const comida = cats.find((c) => c.name.toLowerCase().includes('comida'));
      if (comida) setFinCategoryId(comida.id);
    }
  };

  const submitFinanceExpense = async (e: Event) => {
    e.preventDefault();
    const amount = parseFloat(finAmount);
    if (!Number.isFinite(amount) || amount <= 0) return;
    const res = await fetch('/api/finance/transactions', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        type: 'expense',
        amount,
        title: finTitle.trim() || 'Compra supermercado',
        accountId: finAccountId || undefined,
        categoryId: finCategoryId || null,
        paymentMethod: 'debit',
        date: today,
      }),
    });
    if (res.ok) {
      setFinModalOpen(false);
      showToast('Gasto registrado en Finanzas');
    }
  };

  // --- Computed views ---
  const platesGrouped = useMemo(() => {
    const map = new Map<string, FoodPlateDTO[]>();
    for (const p of plates) {
      const arr = map.get(p.date) ?? [];
      arr.push(p);
      map.set(p.date, arr);
    }
    return Array.from(map.entries()).sort((a, b) => b[0].localeCompare(a[0]));
  }, [plates]);

  const calendarCells = useMemo(() => {
    const [y, m] = plateMonth.split('-').map(Number);
    const first = new Date(Date.UTC(y, m - 1, 1));
    const offset = (first.getUTCDay() + 6) % 7; // Monday = 0
    const daysInMonth = new Date(Date.UTC(y, m, 0)).getUTCDate();
    const cells: { date: string | null; day: number | null; items: FoodPlateDTO[] }[] = [];
    for (let i = 0; i < offset; i++) cells.push({ date: null, day: null, items: [] });
    for (let d = 1; d <= daysInMonth; d++) {
      const ds = `${plateMonth}-${String(d).padStart(2, '0')}`;
      cells.push({ date: ds, day: d, items: plates.filter((p) => p.date === ds) });
    }
    return cells;
  }, [plateMonth, plates]);

  const filteredRecipes = useMemo(() => {
    const q = recipeQuery.trim().toLowerCase();
    return recipes.filter((r) => {
      if (recipeCat !== 'all' && r.category !== recipeCat) return false;
      if (recipeFavOnly && !r.isFavorite) return false;
      if (q && !r.title.toLowerCase().includes(q) && !(r.description ?? '').toLowerCase().includes(q))
        return false;
      return true;
    });
  }, [recipes, recipeCat, recipeFavOnly, recipeQuery]);

  const detailRecipe = useMemo(
    () => recipes.find((r) => r.id === detailRecipeId) ?? null,
    [recipes, detailRecipeId]
  );

  const activeMenu = useMemo(
    () => menus.find((m) => m.id === selectedMenuId) ?? menus[0] ?? null,
    [menus, selectedMenuId]
  );

  const activeList = useMemo(
    () => groceryLists.find((l) => l.id === selectedListId) ?? groceryLists[0] ?? null,
    [groceryLists, selectedListId]
  );

  const groceriesByAisle = useMemo(() => {
    const items = activeList?.items ?? [];
    const map = new Map<GroceryAisle, typeof items>();
    for (const it of items) {
      const arr = map.get(it.aisle) ?? [];
      arr.push(it);
      map.set(it.aisle, arr);
    }
    return GROCERY_AISLES.filter((a) => (map.get(a.id)?.length ?? 0) > 0).map((a) => ({
      ...a,
      items: map.get(a.id) ?? [],
    }));
  }, [activeList]);

  return (
    <div key="food-root" class="space-y-5">
      {/* Header */}
      <div class="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 class="text-2xl font-semibold tracking-tight text-white">Comidas</h1>
          <p class="text-xs text-[#8E8E93]">Diario visual, recetario personal, menús y supermercado</p>
        </div>

        <div class="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => openNewPlate()}
            class="inline-flex items-center gap-1.5 rounded-full bg-[#0A84FF] px-4 py-2 text-xs font-semibold text-white"
          >
            <IconPlus className="h-4 w-4" />
            <span>Nuevo plato</span>
          </button>
        </div>
      </div>

      {toast && (
        <div class="rounded-xl border border-[#0A84FF]/30 bg-[#0A84FF]/15 px-3.5 py-2 text-xs font-medium text-[#F4F4F5]">
          {toast}
        </div>
      )}

      {/* Tabs */}
      <div class="flex flex-wrap items-center gap-1.5 border-b border-[#1F1F24] pb-3">
        {(
          [
            ['platos', 'Platos'],
            ['recetas', 'Recetas'],
            ['menus', 'Menús & Super'],
            ['resumenes', 'Resúmenes'],
          ] as [FoodTab, string][]
        ).map(([id, label]) => (
          <button
            key={id}
            type="button"
            onClick={() => setTab(id)}
            class={`rounded-full px-4 py-1.5 text-xs font-medium transition ${
              tab === id
                ? 'bg-[#0A84FF] text-white'
                : 'border border-[#1F1F24] text-[#8E8E93] hover:text-white'
            }`}
          >
            {label}
          </button>
        ))}
      </div>

      {loading ? (
        <div key="food-loading" class="h-56 rounded-2xl border border-[#1F1F24] bg-[#0D0D0F]" />
      ) : tab === 'platos' ? (
        /* TAB 1: PLATOS (DIARIO VISUAL) */
        <div key="food-tab-platos" class="space-y-4">
          <div class="flex flex-wrap items-center justify-between gap-2">
            <div class="flex items-center gap-2 rounded-full border border-[#1F1F24] bg-[#0D0D0F] px-2 py-1 text-xs">
              <button
                type="button"
                onClick={() => setPlateMonth((m) => shiftMonth(m, -1))}
                class="px-2 text-[#8E8E93] hover:text-white"
              >
                ‹
              </button>
              <span class="min-w-[110px] text-center font-medium text-white">
                {formatMonthLabel(plateMonth)}
              </span>
              <button
                type="button"
                onClick={() => setPlateMonth((m) => shiftMonth(m, 1))}
                class="px-2 text-[#8E8E93] hover:text-white"
              >
                ›
              </button>
            </div>

            <div class="flex items-center gap-1 rounded-full border border-[#1F1F24] bg-[#0D0D0F] p-1 text-xs">
              <button
                type="button"
                onClick={() => setPlatesMode('feed')}
                class={`rounded-full px-3 py-1 ${
                  platesMode === 'feed' ? 'bg-[#0A84FF] text-white font-medium' : 'text-[#8E8E93]'
                }`}
              >
                Feed
              </button>
              <button
                type="button"
                onClick={() => setPlatesMode('calendario')}
                class={`rounded-full px-3 py-1 ${
                  platesMode === 'calendario' ? 'bg-[#0A84FF] text-white font-medium' : 'text-[#8E8E93]'
                }`}
              >
                Calendario
              </button>
            </div>
          </div>

          {platesMode === 'feed' ? (
            platesGrouped.length === 0 ? (
              <div class="rounded-2xl border border-dashed border-[#1F1F24] bg-[#0D0D0F] p-10 text-center">
                <p class="text-sm font-medium text-white">Todavía no registraste platos este mes</p>
                <p class="mt-1 text-xs text-[#8E8E93]">
                  Sacale una foto a lo que comiste o elegí una receta para armar tu diario visual.
                </p>
                <button
                  type="button"
                  onClick={() => openNewPlate()}
                  class="mt-4 inline-flex items-center gap-1.5 rounded-full bg-[#0A84FF] px-4 py-2 text-xs font-semibold text-white"
                >
                  <IconPlus className="h-3.5 w-3.5" />
                  <span>Registrar primer plato</span>
                </button>
              </div>
            ) : (
              <div class="space-y-6">
                {platesGrouped.map(([day, items]) => (
                  <section key={day} class="space-y-3">
                    <h2 class="text-xs font-semibold uppercase tracking-wider text-[#8E8E93] capitalize">
                      {formatDayHeading(day, today)} · {items.length}
                    </h2>
                    <div class="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
                      {items.map((p) => (
                        <article
                          key={p.id}
                          class="overflow-hidden rounded-2xl border border-[#1F1F24] bg-[#0D0D0F] flex flex-col"
                        >
                          {p.photoUrl ? (
                            <img
                              src={p.photoUrl}
                              alt={p.title}
                              loading="lazy"
                              class="aspect-[4/3] w-full object-cover"
                            />
                          ) : (
                            <div class="aspect-[4/3] w-full bg-[#121215] flex items-center justify-center text-3xl">
                              🍽️
                            </div>
                          )}
                          <div class="flex flex-1 flex-col p-3.5 gap-2">
                            <div class="flex items-start justify-between gap-2">
                              <div class="min-w-0">
                                <h3 class="truncate text-sm font-semibold text-white">{p.title}</h3>
                                <p class="text-[11px] tabular-nums text-[#8E8E93]">
                                  {MEAL_LABELS[p.mealType]} · {formatTimeShort(p.eatenAt)}
                                </p>
                              </div>
                              <span class="shrink-0 rounded-full border border-[#1F1F24] px-2 py-0.5 text-[10px] text-[#8E8E93]">
                                {CONTEXT_LABELS[p.context]}
                              </span>
                            </div>
                            {p.notes && <p class="text-xs text-[#8E8E93] line-clamp-2">{p.notes}</p>}
                            <div class="mt-auto flex flex-wrap items-center justify-between gap-1.5 pt-2 border-t border-[#1F1F24]">
                              <div class="flex items-center gap-1.5">
                                <button
                                  type="button"
                                  onClick={() => repeatPlate(p)}
                                  class="rounded-full border border-[#1F1F24] px-2.5 py-1 text-[10px] text-[#F4F4F5] hover:border-[#0A84FF]"
                                >
                                  ↻ Comer hoy
                                </button>
                                <button
                                  type="button"
                                  onClick={() =>
                                    setAddToMenuTarget({ title: p.title, recipeId: p.recipeId })
                                  }
                                  class="rounded-full border border-[#1F1F24] px-2.5 py-1 text-[10px] text-[#8E8E93] hover:text-white"
                                >
                                  + Menú
                                </button>
                              </div>
                              <div class="flex items-center gap-1">
                                <button
                                  type="button"
                                  onClick={() => togglePlateFav(p)}
                                  class={`rounded-full px-1.5 py-0.5 text-xs ${
                                    p.isFavorite ? 'text-amber-400' : 'text-[#8E8E93]'
                                  }`}
                                >
                                  {p.isFavorite ? '★' : '☆'}
                                </button>
                                <button
                                  type="button"
                                  onClick={() => deletePlate(p.id)}
                                  class="p-1 text-[#8E8E93] hover:text-red-400"
                                >
                                  <IconTrash className="h-3.5 w-3.5" />
                                </button>
                              </div>
                            </div>
                          </div>
                        </article>
                      ))}
                    </div>
                  </section>
                ))}
              </div>
            )
          ) : (
            /* Calendar View */
            <div class="rounded-2xl border border-[#1F1F24] bg-[#0D0D0F] p-4 space-y-3">
              <div class="grid grid-cols-7 gap-1 text-center text-[10px] font-medium uppercase text-[#8E8E93]">
                {DAY_NAMES.map((d) => (
                  <div key={d}>{d}</div>
                ))}
              </div>
              <div class="grid grid-cols-7 gap-1.5">
                {calendarCells.map((cell, idx) =>
                  !cell.date ? (
                    <div key={`empty-${idx}`} class="aspect-square" />
                  ) : (
                    <button
                      key={cell.date}
                      type="button"
                      onClick={() => setSelectedDay(cell.date)}
                      class={`aspect-square rounded-xl border p-1 text-left flex flex-col overflow-hidden transition ${
                        cell.date === today
                          ? 'border-[#0A84FF]'
                          : 'border-[#1F1F24] hover:border-[#2E2E36]'
                      } bg-black`}
                    >
                      <span class="text-[10px] tabular-nums text-[#8E8E93]">{cell.day}</span>
                      <div class="mt-auto grid grid-cols-2 gap-0.5">
                        {cell.items.slice(0, 4).map((it) =>
                          it.photoUrl ? (
                            <img
                              key={it.id}
                              src={it.photoUrl}
                              alt={it.title}
                              class="aspect-square w-full rounded-sm object-cover"
                            />
                          ) : (
                            <div
                              key={it.id}
                              class="aspect-square w-full rounded-sm bg-[#0A84FF]/25"
                            />
                          )
                        )}
                      </div>
                    </button>
                  )
                )}
              </div>
            </div>
          )}
        </div>
      ) : tab === 'recetas' ? (
        /* TAB 2: RECETAS */
        <div key="food-tab-recetas" class="space-y-4">
          <div class="flex flex-wrap items-center justify-between gap-2">
            <div class="flex flex-wrap items-center gap-2 flex-1 min-w-[200px]">
              <input
                type="search"
                value={recipeQuery}
                onInput={(e) => setRecipeQuery((e.target as HTMLInputElement).value)}
                placeholder="Buscar receta..."
                class="w-full sm:w-64 rounded-full border border-[#1F1F24] bg-[#0D0D0F] px-3.5 py-1.5 text-xs text-white"
              />
              <select
                value={recipeCat}
                onChange={(e) =>
                  setRecipeCat((e.target as HTMLSelectElement).value as 'all' | RecipeCategory)
                }
                class="rounded-full border border-[#1F1F24] bg-[#0D0D0F] px-3 py-1.5 text-xs text-white"
              >
                <option value="all">Todas las categorías</option>
                {(Object.keys(RECIPE_CAT_LABELS) as RecipeCategory[]).map((c) => (
                  <option key={c} value={c}>
                    {RECIPE_CAT_LABELS[c]}
                  </option>
                ))}
              </select>
              <button
                type="button"
                onClick={() => setRecipeFavOnly((v) => !v)}
                class={`rounded-full border px-3 py-1.5 text-xs ${
                  recipeFavOnly
                    ? 'border-amber-500/40 bg-amber-500/15 text-amber-400'
                    : 'border-[#1F1F24] text-[#8E8E93]'
                }`}
              >
                ★ Favoritas
              </button>
            </div>
            <div class="flex items-center gap-2">
              <button
                type="button"
                onClick={() => {
                  setImportError('');
                  setImportModalOpen(true);
                }}
                class="rounded-full border border-[#1F1F24] px-3.5 py-1.5 text-xs font-medium text-white hover:border-[#0A84FF]"
              >
                Importar URL
              </button>
              <button
                type="button"
                onClick={openNewRecipe}
                class="inline-flex items-center gap-1 rounded-full bg-[#0A84FF] px-3.5 py-1.5 text-xs font-semibold text-white"
              >
                <IconPlus className="h-3.5 w-3.5" />
                <span>Nueva receta</span>
              </button>
            </div>
          </div>

          {filteredRecipes.length === 0 ? (
            <div class="rounded-2xl border border-dashed border-[#1F1F24] bg-[#0D0D0F] p-10 text-center">
              <p class="text-sm font-medium text-white">No hay recetas guardadas</p>
              <p class="mt-1 text-xs text-[#8E8E93]">
                Creá tu recetario manual o pegá el link de una web para importarla en segundos.
              </p>
            </div>
          ) : (
            <div class="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
              {filteredRecipes.map((r) => {
                const totalMin = (r.prepMinutes ?? 0) + (r.cookMinutes ?? 0);
                return (
                  <article
                    key={r.id}
                    class="overflow-hidden rounded-2xl border border-[#1F1F24] bg-[#0D0D0F] flex flex-col"
                  >
                    <button
                      type="button"
                      onClick={() => {
                        setDetailRecipeId(r.id);
                        setDetailServings(r.servings || 2);
                        setCheckedIngs({});
                        setCheckedSteps({});
                      }}
                      class="block w-full text-left"
                    >
                      {r.photoUrl ? (
                        <img
                          src={r.photoUrl}
                          alt={r.title}
                          loading="lazy"
                          class="aspect-[4/3] w-full object-cover"
                        />
                      ) : (
                        <div class="aspect-[4/3] w-full bg-[#121215] flex items-center justify-center text-3xl">
                          📖
                        </div>
                      )}
                    </button>
                    <div class="flex flex-1 flex-col p-3.5 gap-2">
                      <div class="flex items-start justify-between gap-2">
                        <button
                          type="button"
                          onClick={() => {
                            setDetailRecipeId(r.id);
                            setDetailServings(r.servings || 2);
                            setCheckedIngs({});
                            setCheckedSteps({});
                          }}
                          class="text-left text-sm font-semibold text-white hover:text-[#0A84FF]"
                        >
                          {r.title}
                        </button>
                        <button
                          type="button"
                          onClick={() => toggleRecipeFav(r)}
                          class={`text-xs ${r.isFavorite ? 'text-amber-400' : 'text-[#8E8E93]'}`}
                        >
                          {r.isFavorite ? '★' : '☆'}
                        </button>
                      </div>
                      <p class="text-[11px] tabular-nums text-[#8E8E93]">
                        {RECIPE_CAT_LABELS[r.category]}
                        {totalMin > 0 ? ` · ${totalMin} min` : ''} · {r.servings} porc. ·{' '}
                        {r.ingredients.length} ingr.
                      </p>
                      <div class="mt-auto flex flex-wrap gap-1.5 pt-2 border-t border-[#1F1F24]">
                        <button
                          type="button"
                          onClick={() => openNewPlate(r)}
                          class="rounded-full border border-[#1F1F24] px-2.5 py-1 text-[10px] text-white hover:border-[#0A84FF]"
                        >
                          + Registrar hoy
                        </button>
                        <button
                          type="button"
                          onClick={() => sendRecipeToGroceries(r, r.servings || 2)}
                          class="rounded-full border border-[#1F1F24] px-2.5 py-1 text-[10px] text-[#8E8E93] hover:text-white"
                        >
                          A compras
                        </button>
                      </div>
                    </div>
                  </article>
                );
              })}
            </div>
          )}
        </div>
      ) : tab === 'menus' ? (
        /* TAB 3: MENÚS & SUPERMERCADO */
        <div key="food-tab-menus" class="grid gap-5 lg:grid-cols-12">
          {/* Menus Panel */}
          <section class="lg:col-span-7 rounded-2xl border border-[#1F1F24] bg-[#0D0D0F] p-4 space-y-4">
            <div class="flex flex-wrap items-center justify-between gap-2">
              <h2 class="text-sm font-semibold text-white">Planificador de Menús</h2>
              {activeMenu && (
                <button
                  type="button"
                  onClick={() => sendMenuToGroceries(activeMenu.id)}
                  class="rounded-full bg-[#0A84FF] px-3 py-1.5 text-[11px] font-semibold text-white"
                >
                  Enviar todo a Compras
                </button>
              )}
            </div>

            <div class="flex flex-wrap items-center gap-1.5">
              {menus.map((m) => (
                <button
                  key={m.id}
                  type="button"
                  onClick={() => setSelectedMenuId(m.id)}
                  class={`rounded-full border px-3 py-1 text-xs ${
                    activeMenu?.id === m.id
                      ? 'border-[#0A84FF] bg-[#0A84FF]/15 text-[#0A84FF] font-medium'
                      : 'border-[#1F1F24] text-[#8E8E93]'
                  }`}
                >
                  {m.name}
                </button>
              ))}
            </div>

            <form onSubmit={createMenu} class="flex flex-wrap gap-2">
              <input
                type="text"
                value={newMenuName}
                onInput={(e) => setNewMenuName((e.target as HTMLInputElement).value)}
                placeholder="Nuevo menú (ej. Cena sábado)"
                class="flex-1 min-w-[140px] rounded-xl border border-[#1F1F24] bg-black px-3 py-1.5 text-xs text-white"
              />
              <select
                value={newMenuType}
                onChange={(e) =>
                  setNewMenuType((e.target as HTMLSelectElement).value as 'weekly' | 'event')
                }
                class="rounded-xl border border-[#1F1F24] bg-black px-2.5 py-1.5 text-xs text-white"
              >
                <option value="weekly">Semanal</option>
                <option value="event">Evento</option>
              </select>
              <button
                type="submit"
                class="rounded-full border border-[#1F1F24] px-3 py-1.5 text-xs text-white hover:border-[#0A84FF]"
              >
                + Menú
              </button>
            </form>

            {activeMenu && (
              <>
                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    const rec = recipes.find((r) => r.id === menuItemRecipeId);
                    const finalTitle = menuItemTitle.trim() || rec?.title || '';
                    if (!finalTitle) return;
                    addMenuItem(
                      activeMenu.id,
                      finalTitle,
                      rec?.id ?? null,
                      activeMenu.type === 'weekly' ? menuItemDay : null,
                      menuItemSlot
                    );
                  }}
                  class="grid grid-cols-2 sm:grid-cols-5 gap-2 rounded-xl border border-[#1F1F24] bg-black p-2.5"
                >
                  <select
                    value={menuItemRecipeId}
                    onChange={(e) => {
                      const val = (e.target as HTMLSelectElement).value;
                      setMenuItemRecipeId(val);
                      const rec = recipes.find((r) => r.id === val);
                      if (rec && !menuItemTitle) setMenuItemTitle(rec.title);
                    }}
                    class="col-span-2 sm:col-span-2 rounded-lg border border-[#1F1F24] bg-[#0D0D0F] px-2 py-1.5 text-[11px] text-white"
                  >
                    <option value="">Plato libre o elegir receta...</option>
                    {recipes.map((r) => (
                      <option key={r.id} value={r.id}>
                        {r.title}
                      </option>
                    ))}
                  </select>
                  <input
                    type="text"
                    value={menuItemTitle}
                    onInput={(e) => setMenuItemTitle((e.target as HTMLInputElement).value)}
                    placeholder="Nombre del plato"
                    class="col-span-2 sm:col-span-1 rounded-lg border border-[#1F1F24] bg-[#0D0D0F] px-2 py-1.5 text-[11px] text-white"
                  />
                  {activeMenu.type === 'weekly' && (
                    <select
                      value={menuItemDay}
                      onChange={(e) =>
                        setMenuItemDay(parseInt((e.target as HTMLSelectElement).value, 10))
                      }
                      class="rounded-lg border border-[#1F1F24] bg-[#0D0D0F] px-2 py-1.5 text-[11px] text-white"
                    >
                      {DAY_NAMES.map((d, idx) => (
                        <option key={d} value={idx}>
                          {d}
                        </option>
                      ))}
                    </select>
                  )}
                  <button
                    type="submit"
                    class="rounded-lg bg-[#0A84FF] px-3 py-1.5 text-[11px] font-semibold text-white"
                  >
                    Sumar
                  </button>
                </form>

                {activeMenu.type === 'weekly' ? (
                  <div class="grid gap-2 sm:grid-cols-2">
                    {DAY_NAMES.map((dayName, dayIdx) => {
                      const dayItems = activeMenu.items.filter((it) => it.dayOfWeek === dayIdx);
                      return (
                        <div
                          key={dayName}
                          class="rounded-xl border border-[#1F1F24] bg-black p-2.5 space-y-1.5"
                        >
                          <p class="text-[11px] font-semibold uppercase text-[#8E8E93]">
                            {dayName}
                          </p>
                          {dayItems.length === 0 ? (
                            <p class="text-[11px] text-[#8E8E93]/60">Sin planificar</p>
                          ) : (
                            dayItems.map((it) => (
                              <div
                                key={it.id}
                                class="flex items-center justify-between gap-2 text-xs"
                              >
                                <label class="flex items-center gap-2 cursor-pointer min-w-0">
                                  <input
                                    type="checkbox"
                                    checked={it.done}
                                    onChange={() => toggleMenuItemDone(it.id, it.done)}
                                    class="accent-[#0A84FF]"
                                  />
                                  <span
                                    class={`truncate ${
                                      it.done ? 'line-through text-[#8E8E93]' : 'text-white'
                                    }`}
                                  >
                                    {it.customTitle}
                                  </span>
                                </label>
                                <button
                                  type="button"
                                  onClick={() => deleteMenuItem(it.id)}
                                  class="text-[#8E8E93] hover:text-red-400"
                                >
                                  ×
                                </button>
                              </div>
                            ))
                          )}
                        </div>
                      );
                    })}
                  </div>
                ) : (
                  <div class="space-y-1.5">
                    {activeMenu.items.length === 0 ? (
                      <p class="text-xs text-[#8E8E93]">Sin platos en este menú todavía.</p>
                    ) : (
                      activeMenu.items.map((it) => (
                        <div
                          key={it.id}
                          class="flex items-center justify-between rounded-xl border border-[#1F1F24] bg-black px-3 py-2 text-xs"
                        >
                          <label class="flex items-center gap-2 cursor-pointer">
                            <input
                              type="checkbox"
                              checked={it.done}
                              onChange={() => toggleMenuItemDone(it.id, it.done)}
                              class="accent-[#0A84FF]"
                            />
                            <span class={it.done ? 'line-through text-[#8E8E93]' : 'text-white'}>
                              {it.customTitle}
                            </span>
                            <span class="text-[10px] text-[#8E8E93]">
                              {SLOT_LABELS[it.mealSlot]}
                            </span>
                          </label>
                          <button
                            type="button"
                            onClick={() => deleteMenuItem(it.id)}
                            class="text-[#8E8E93] hover:text-red-400"
                          >
                            ×
                          </button>
                        </div>
                      ))
                    )}
                  </div>
                )}
              </>
            )}
          </section>

          {/* Grocery Lists Panel */}
          <section class="lg:col-span-5 rounded-2xl border border-[#1F1F24] bg-[#0D0D0F] p-4 space-y-4">
            <div class="flex flex-wrap items-center justify-between gap-2">
              <h2 class="text-sm font-semibold text-white">Listas de Compras</h2>
              <button
                type="button"
                onClick={openFinanceModal}
                class="rounded-full border border-[#0A84FF]/40 bg-[#0A84FF]/15 px-3 py-1 text-[11px] font-medium text-[#0A84FF]"
              >
                Registrar en Finanzas
              </button>
            </div>

            <div class="flex flex-wrap items-center gap-1.5">
              {groceryLists.map((l) => (
                <button
                  key={l.id}
                  type="button"
                  onClick={() => setSelectedListId(l.id)}
                  class={`rounded-full border px-3 py-1 text-xs ${
                    activeList?.id === l.id
                      ? 'border-[#0A84FF] bg-[#0A84FF]/15 text-[#0A84FF] font-medium'
                      : 'border-[#1F1F24] text-[#8E8E93]'
                  }`}
                >
                  {l.name} ({l.items.filter((i) => !i.checked).length})
                </button>
              ))}
            </div>

            <form onSubmit={createGroceryList} class="flex gap-2">
              <input
                type="text"
                value={newListName}
                onInput={(e) => setNewListName((e.target as HTMLInputElement).value)}
                placeholder="Nueva lista (ej. Verdulería)"
                class="flex-1 rounded-xl border border-[#1F1F24] bg-black px-3 py-1.5 text-xs text-white"
              />
              <button
                type="submit"
                class="rounded-full border border-[#1F1F24] px-3 py-1.5 text-xs text-white"
              >
                + Lista
              </button>
            </form>

            <form onSubmit={addGroceryItem} class="flex flex-wrap gap-2">
              <input
                type="text"
                value={gName}
                onInput={(e) => setGName((e.target as HTMLInputElement).value)}
                placeholder="Agregar producto..."
                class="flex-1 min-w-[120px] rounded-xl border border-[#1F1F24] bg-black px-3 py-1.5 text-xs text-white"
              />
              <input
                type="text"
                value={gQty}
                onInput={(e) => setGQty((e.target as HTMLInputElement).value)}
                placeholder="Cant."
                class="w-16 rounded-xl border border-[#1F1F24] bg-black px-2 py-1.5 text-xs text-white"
              />
              <select
                value={gAisle}
                onChange={(e) =>
                  setGAisle((e.target as HTMLSelectElement).value as GroceryAisle)
                }
                class="rounded-xl border border-[#1F1F24] bg-black px-2 py-1.5 text-[11px] text-white"
              >
                {GROCERY_AISLES.map((a) => (
                  <option key={a.id} value={a.id}>
                    {a.emoji} {a.label}
                  </option>
                ))}
              </select>
              <button
                type="submit"
                class="rounded-xl bg-[#0A84FF] px-3 py-1.5 text-xs font-semibold text-white"
              >
                +
              </button>
            </form>

            {groceriesByAisle.length === 0 ? (
              <p class="py-4 text-center text-xs text-[#8E8E93]">Tu lista está vacía.</p>
            ) : (
              <div class="space-y-3">
                {groceriesByAisle.map((group) => (
                  <div key={group.id} class="space-y-1.5">
                    <p class="text-[11px] font-semibold uppercase tracking-wider text-[#8E8E93]">
                      {group.emoji} {group.label}
                    </p>
                    {group.items.map((it) => (
                      <div
                        key={it.id}
                        class="flex items-center justify-between gap-2 rounded-xl border border-[#1F1F24] bg-black px-3 py-2 text-xs"
                      >
                        <label class="flex items-center gap-2 cursor-pointer flex-1 min-w-0">
                          <input
                            type="checkbox"
                            checked={it.checked}
                            onChange={() => toggleGroceryItem(it.id, it.checked)}
                            class="accent-[#0A84FF]"
                          />
                          <span
                            class={`truncate ${
                              it.checked ? 'line-through text-[#8E8E93]' : 'text-white'
                            }`}
                          >
                            {it.name}
                          </span>
                          {it.quantity && (
                            <span class="shrink-0 text-[10px] text-[#8E8E93]">{it.quantity}</span>
                          )}
                        </label>
                        <button
                          type="button"
                          onClick={() => deleteGroceryItem(it.id)}
                          class="text-[#8E8E93] hover:text-red-400"
                        >
                          ×
                        </button>
                      </div>
                    ))}
                  </div>
                ))}
                {(activeList?.items.some((i) => i.checked) ?? false) && (
                  <button
                    type="button"
                    onClick={clearCheckedGroceries}
                    class="w-full rounded-xl border border-[#1F1F24] py-1.5 text-xs text-[#8E8E93] hover:text-white"
                  >
                    Limpiar productos marcados
                  </button>
                )}
              </div>
            )}
          </section>
        </div>
      ) : (
        /* TAB 4: RESÚMENES */
        <div key="food-tab-resumenes" class="space-y-4">
          <div class="flex flex-wrap items-center justify-between gap-2">
            <div class="flex items-center gap-1 rounded-full border border-[#1F1F24] bg-[#0D0D0F] p-1 text-xs">
              <button
                type="button"
                onClick={() => {
                  setSummaryPeriod('month');
                  setSummaryValue(currentMonth);
                }}
                class={`rounded-full px-3 py-1 ${
                  summaryPeriod === 'month' ? 'bg-[#0A84FF] text-white' : 'text-[#8E8E93]'
                }`}
              >
                Mes
              </button>
              <button
                type="button"
                onClick={() => {
                  setSummaryPeriod('year');
                  setSummaryValue(today.slice(0, 4));
                }}
                class={`rounded-full px-3 py-1 ${
                  summaryPeriod === 'year' ? 'bg-[#0A84FF] text-white' : 'text-[#8E8E93]'
                }`}
              >
                Año
              </button>
            </div>

            <div class="flex items-center gap-2 rounded-full border border-[#1F1F24] bg-[#0D0D0F] px-2 py-1 text-xs">
              <button
                type="button"
                onClick={() =>
                  setSummaryValue((v) =>
                    summaryPeriod === 'month' ? shiftMonth(v, -1) : String(parseInt(v, 10) - 1)
                  )
                }
                class="px-2 text-[#8E8E93] hover:text-white"
              >
                ‹
              </button>
              <span class="min-w-[110px] text-center font-medium text-white">
                {summaryPeriod === 'month' ? formatMonthLabel(summaryValue) : summaryValue}
              </span>
              <button
                type="button"
                onClick={() =>
                  setSummaryValue((v) =>
                    summaryPeriod === 'month' ? shiftMonth(v, 1) : String(parseInt(v, 10) + 1)
                  )
                }
                class="px-2 text-[#8E8E93] hover:text-white"
              >
                ›
              </button>
            </div>
          </div>

          {summary && (
            <div class="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
              <div class="rounded-2xl border border-[#1F1F24] bg-[#0D0D0F] p-4 space-y-2">
                <p class="text-xs text-[#8E8E93]">Total de platos registrados</p>
                <p class="text-3xl font-semibold tabular-nums text-white">{summary.totalPlates}</p>
                <p class="text-[11px] tabular-nums text-[#8E8E93]">
                  Casa:{' '}
                  {summary.totalPlates > 0
                    ? Math.round((summary.contextBreakdown.casa / summary.totalPlates) * 100)
                    : 0}
                  % · Afuera/Café/Delivery:{' '}
                  {summary.totalPlates > 0
                    ? Math.round(
                        ((summary.contextBreakdown.afuera +
                          summary.contextBreakdown.cafe +
                          summary.contextBreakdown.delivery) /
                          summary.totalPlates) *
                          100
                      )
                    : 0}
                  %
                </p>
              </div>

              <div class="rounded-2xl border border-[#1F1F24] bg-[#0D0D0F] p-4 space-y-2.5">
                <p class="text-xs font-medium text-white">Casa vs Afuera</p>
                {(
                  [
                    ['casa', 'Casa', 'var(--accent)'],
                    ['afuera', 'Afuera', '#F59E0B'],
                    ['cafe', 'Café', '#A855F7'],
                    ['delivery', 'Delivery', '#F43F5E'],
                  ] as [PlateContext, string, string][]
                ).map(([k, label, color]) => {
                  const count = summary.contextBreakdown[k];
                  const pct =
                    summary.totalPlates > 0 ? Math.round((count / summary.totalPlates) * 100) : 0;
                  return (
                    <div key={k} class="space-y-1 text-xs">
                      <div class="flex justify-between tabular-nums">
                        <span class="text-[#F4F4F5]">{label}</span>
                        <span class="text-[#8E8E93]">
                          {count} ({pct}%)
                        </span>
                      </div>
                      <div class="h-1.5 rounded-full bg-[#1F1F24] overflow-hidden">
                        <div
                          class="h-full rounded-full"
                          style={{ width: `${pct}%`, backgroundColor: color }}
                        />
                      </div>
                    </div>
                  );
                })}
              </div>

              <div class="rounded-2xl border border-[#1F1F24] bg-[#0D0D0F] p-4 space-y-2">
                <p class="text-xs font-medium text-white">Horarios promedio</p>
                {Object.keys(summary.avgTimesByMeal).length === 0 ? (
                  <p class="text-xs text-[#8E8E93]">Sin datos horarios todavía.</p>
                ) : (
                  <div class="space-y-1.5 text-xs">
                    {(Object.entries(summary.avgTimesByMeal) as [MealType, string][]).map(
                      ([meal, time]) => (
                        <div
                          key={meal}
                          class="flex items-center justify-between rounded-lg bg-black px-3 py-1.5 border border-[#1F1F24]"
                        >
                          <span class="text-[#F4F4F5]">{MEAL_LABELS[meal]}</span>
                          <span class="font-semibold tabular-nums text-[#0A84FF]">{time}</span>
                        </div>
                      )
                    )}
                  </div>
                )}
              </div>

              <div class="rounded-2xl border border-[#1F1F24] bg-[#0D0D0F] p-4 space-y-2.5 md:col-span-2 lg:col-span-3">
                <p class="text-xs font-medium text-white">Top 5 platos más repetidos</p>
                {summary.topPlates.length === 0 ? (
                  <p class="text-xs text-[#8E8E93]">Sin platos en este período.</p>
                ) : (
                  <div class="grid gap-2.5 sm:grid-cols-2 lg:grid-cols-5">
                    {summary.topPlates.map((tp) => (
                      <div
                        key={tp.title}
                        class="overflow-hidden rounded-xl border border-[#1F1F24] bg-black"
                      >
                        {tp.photoUrl ? (
                          <img
                            src={tp.photoUrl}
                            alt={tp.title}
                            class="aspect-[4/3] w-full object-cover"
                          />
                        ) : (
                          <div class="aspect-[4/3] w-full bg-[#121215] flex items-center justify-center text-2xl">
                            🍽️
                          </div>
                        )}
                        <div class="p-2.5">
                          <p class="truncate text-xs font-medium text-white">{tp.title}</p>
                          <p class="text-[10px] tabular-nums text-[#0A84FF]">{tp.count}x</p>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          )}
        </div>
      )}

      {/* Day Detail Modal (Calendar click) */}
      {selectedDay && (
        <div
          class="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4 backdrop-blur-sm"
          onClick={(e) => {
            if (e.target === e.currentTarget) setSelectedDay(null);
          }}
        >
          <div class="w-full max-w-md rounded-2xl border border-[#1F1F24] bg-[#0D0D0F] p-5 space-y-3">
            <div class="flex items-center justify-between">
              <h3 class="text-sm font-semibold text-white capitalize">
                {formatDayHeading(selectedDay, today)}
              </h3>
              <button
                type="button"
                onClick={() => setSelectedDay(null)}
                class="text-xs text-[#8E8E93]"
              >
                Cerrar
              </button>
            </div>
            {plates.filter((p) => p.date === selectedDay).length === 0 ? (
              <p class="text-xs text-[#8E8E93]">Sin platos registrados este día.</p>
            ) : (
              <div class="space-y-2 max-h-80 overflow-y-auto">
                {plates
                  .filter((p) => p.date === selectedDay)
                  .map((p) => (
                    <div
                      key={p.id}
                      class="flex items-center gap-3 rounded-xl border border-[#1F1F24] bg-black p-2"
                    >
                      {p.photoUrl ? (
                        <img
                          src={p.photoUrl}
                          alt={p.title}
                          class="h-12 w-12 rounded-lg object-cover"
                        />
                      ) : (
                        <div class="h-12 w-12 rounded-lg bg-[#121215] flex items-center justify-center">
                          🍽️
                        </div>
                      )}
                      <div class="min-w-0 flex-1">
                        <p class="truncate text-xs font-medium text-white">{p.title}</p>
                        <p class="text-[10px] text-[#8E8E93]">
                          {MEAL_LABELS[p.mealType]} · {formatTimeShort(p.eatenAt)} ·{' '}
                          {CONTEXT_LABELS[p.context]}
                        </p>
                      </div>
                    </div>
                  ))}
              </div>
            )}
          </div>
        </div>
      )}

      {/* New Plate Modal */}
      {plateModalOpen && (
        <div
          class="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4 backdrop-blur-sm"
          onClick={(e) => {
            if (e.target === e.currentTarget) setPlateModalOpen(false);
          }}
        >
          <form
            onSubmit={submitPlate}
            class="w-full max-w-md max-h-[90vh] overflow-y-auto rounded-2xl border border-[#1F1F24] bg-[#0D0D0F] p-5 space-y-3 text-xs"
          >
            <h2 class="text-base font-semibold text-white">Registrar plato</h2>

            {pPhotoPreview && (
              <img
                src={pPhotoPreview}
                alt="Preview"
                class="aspect-[4/3] w-full rounded-xl object-cover"
              />
            )}
            <div class="flex flex-wrap gap-2">
              <input
                ref={plateGalleryRef}
                type="file"
                accept="image/*"
                class="hidden"
                onChange={(e) =>
                  handlePhotoUpload((e.target as HTMLInputElement).files?.[0], 'plate')
                }
              />
              <input
                ref={plateCameraRef}
                type="file"
                accept="image/*"
                capture="environment"
                class="hidden"
                onChange={(e) =>
                  handlePhotoUpload((e.target as HTMLInputElement).files?.[0], 'plate')
                }
              />
              <button
                type="button"
                disabled={uploadingPhoto}
                onClick={() => plateGalleryRef.current?.click()}
                class="rounded-full border border-[#1F1F24] px-3 py-1.5 text-xs text-white"
              >
                {uploadingPhoto ? 'Comprimiendo...' : '🖼️ Galería'}
              </button>
              <button
                type="button"
                disabled={uploadingPhoto}
                onClick={() => plateCameraRef.current?.click()}
                class="rounded-full border border-[#1F1F24] px-3 py-1.5 text-xs text-white"
              >
                📷 Sacar foto
              </button>
            </div>

            {recipes.length > 0 && (
              <select
                value={pRecipeId}
                onChange={(e) => {
                  const id = (e.target as HTMLSelectElement).value;
                  setPRecipeId(id);
                  const r = recipes.find((x) => x.id === id);
                  if (r) {
                    setPTitle(r.title);
                    if (r.photoId && !pPhotoId) {
                      setPPhotoId(r.photoId);
                      setPPhotoPreview(r.photoUrl);
                    }
                  }
                }}
                class="w-full rounded-xl border border-[#1F1F24] bg-black px-3 py-2 text-white"
              >
                <option value="">Elegir de mi recetario (opcional)</option>
                {recipes.map((r) => (
                  <option key={r.id} value={r.id}>
                    {r.title}
                  </option>
                ))}
              </select>
            )}

            <input
              type="text"
              required
              value={pTitle}
              onInput={(e) => setPTitle((e.target as HTMLInputElement).value)}
              placeholder="¿Qué comiste?"
              class="w-full rounded-xl border border-[#1F1F24] bg-black px-3 py-2 text-sm text-white"
            />

            <div class="grid grid-cols-2 gap-2">
              <select
                value={pMealType}
                onChange={(e) => setPMealType((e.target as HTMLSelectElement).value as MealType)}
                class="rounded-xl border border-[#1F1F24] bg-black px-3 py-2 text-white"
              >
                {(Object.keys(MEAL_LABELS) as MealType[]).map((m) => (
                  <option key={m} value={m}>
                    {MEAL_LABELS[m]}
                  </option>
                ))}
              </select>
              <select
                value={pContext}
                onChange={(e) => setPContext((e.target as HTMLSelectElement).value as PlateContext)}
                class="rounded-xl border border-[#1F1F24] bg-black px-3 py-2 text-white"
              >
                {(Object.keys(CONTEXT_LABELS) as PlateContext[]).map((c) => (
                  <option key={c} value={c}>
                    {CONTEXT_LABELS[c]}
                  </option>
                ))}
              </select>
              <input
                type="date"
                value={pDate}
                onChange={(e) => setPDate((e.target as HTMLInputElement).value)}
                class="rounded-xl border border-[#1F1F24] bg-black px-3 py-2 text-white"
              />
              <input
                type="time"
                value={pTime}
                onChange={(e) => setPTime((e.target as HTMLInputElement).value)}
                class="rounded-xl border border-[#1F1F24] bg-black px-3 py-2 text-white"
              />
            </div>

            <textarea
              rows={2}
              value={pNotes}
              onInput={(e) => setPNotes((e.target as HTMLTextAreaElement).value)}
              placeholder="Nota opcional..."
              class="w-full rounded-xl border border-[#1F1F24] bg-black px-3 py-2 text-white"
            />

            <div class="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setPlateModalOpen(false)}
                class="rounded-full border border-[#1F1F24] px-4 py-1.5 text-[#8E8E93]"
              >
                Cancelar
              </button>
              <button
                type="submit"
                class="rounded-full bg-[#0A84FF] px-4 py-1.5 font-semibold text-white"
              >
                Guardar plato
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Recipe Create/Edit Modal */}
      {recipeModalOpen && (
        <div
          class="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4 backdrop-blur-sm"
          onClick={(e) => {
            if (e.target === e.currentTarget) setRecipeModalOpen(false);
          }}
        >
          <form
            onSubmit={submitRecipe}
            class="w-full max-w-lg max-h-[90vh] overflow-y-auto rounded-2xl border border-[#1F1F24] bg-[#0D0D0F] p-5 space-y-3 text-xs"
          >
            <h2 class="text-base font-semibold text-white">
              {editingRecipeId ? 'Editar receta' : 'Nueva receta'}
            </h2>
            {rPhotoPreview && (
              <img src={rPhotoPreview} alt="Preview" class="aspect-[16/9] w-full rounded-xl object-cover" />
            )}
            <div>
              <input
                ref={recipeFileRef}
                type="file"
                accept="image/*"
                class="hidden"
                onChange={(e) =>
                  handlePhotoUpload((e.target as HTMLInputElement).files?.[0], 'recipe')
                }
              />
              <button
                type="button"
                disabled={uploadingPhoto}
                onClick={() => recipeFileRef.current?.click()}
                class="rounded-full border border-[#1F1F24] px-3 py-1.5 text-xs text-white"
              >
                {uploadingPhoto ? 'Subiendo...' : '🖼️ Subir foto'}
              </button>
            </div>
            <input
              type="text"
              required
              value={rTitle}
              onInput={(e) => setRTitle((e.target as HTMLInputElement).value)}
              placeholder="Título de la receta"
              class="w-full rounded-xl border border-[#1F1F24] bg-black px-3 py-2 text-sm text-white"
            />
            <textarea
              rows={2}
              value={rDesc}
              onInput={(e) => setRDesc((e.target as HTMLTextAreaElement).value)}
              placeholder="Descripción corta (opcional)"
              class="w-full rounded-xl border border-[#1F1F24] bg-black px-3 py-2 text-white"
            />
            <div class="grid grid-cols-4 gap-2">
              <select
                value={rCategory}
                onChange={(e) => setRCategory((e.target as HTMLSelectElement).value as RecipeCategory)}
                class="col-span-2 rounded-xl border border-[#1F1F24] bg-black px-2 py-2 text-white"
              >
                {(Object.keys(RECIPE_CAT_LABELS) as RecipeCategory[]).map((c) => (
                  <option key={c} value={c}>
                    {RECIPE_CAT_LABELS[c]}
                  </option>
                ))}
              </select>
              <input
                type="number"
                min="1"
                value={rServings}
                onInput={(e) => setRServings((e.target as HTMLInputElement).value)}
                placeholder="Porc."
                class="rounded-xl border border-[#1F1F24] bg-black px-2 py-2 text-white"
              />
              <input
                type="number"
                min="0"
                value={rPrep}
                onInput={(e) => setRPrep((e.target as HTMLInputElement).value)}
                placeholder="Prep m"
                class="rounded-xl border border-[#1F1F24] bg-black px-2 py-2 text-white"
              />
            </div>
            <div>
              <label class="mb-1 block text-[#8E8E93]">Ingredientes (uno por línea)</label>
              <textarea
                rows={4}
                value={rIngText}
                onInput={(e) => setRIngText((e.target as HTMLTextAreaElement).value)}
                placeholder={'200 g pollo\n1 cebolla\n2 tomates'}
                class="w-full rounded-xl border border-[#1F1F24] bg-black px-3 py-2 text-white"
              />
            </div>
            <div>
              <label class="mb-1 block text-[#8E8E93]">Pasos (uno por línea)</label>
              <textarea
                rows={4}
                value={rStepsText}
                onInput={(e) => setRStepsText((e.target as HTMLTextAreaElement).value)}
                placeholder={'Cortar la cebolla\nDorar el pollo 5 minutos'}
                class="w-full rounded-xl border border-[#1F1F24] bg-black px-3 py-2 text-white"
              />
            </div>
            <div class="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setRecipeModalOpen(false)}
                class="rounded-full border border-[#1F1F24] px-4 py-1.5 text-[#8E8E93]"
              >
                Cancelar
              </button>
              <button
                type="submit"
                class="rounded-full bg-[#0A84FF] px-4 py-1.5 font-semibold text-white"
              >
                Guardar receta
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Import Recipe URL Modal */}
      {importModalOpen && (
        <div
          class="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4 backdrop-blur-sm"
          onClick={(e) => {
            if (e.target === e.currentTarget) setImportModalOpen(false);
          }}
        >
          <form
            onSubmit={submitImportUrl}
            class="w-full max-w-md rounded-2xl border border-[#1F1F24] bg-[#0D0D0F] p-5 space-y-3 text-xs"
          >
            <h2 class="text-base font-semibold text-white">Importar receta desde URL</h2>
            <p class="text-[#8E8E93]">
              Pegá el link de cualquier página de cocina con datos Schema.org Recipe.
            </p>
            <input
              type="url"
              required
              value={importUrl}
              onInput={(e) => setImportUrl((e.target as HTMLInputElement).value)}
              placeholder="https://..."
              class="w-full rounded-xl border border-[#1F1F24] bg-black px-3 py-2 text-white"
            />
            {importError && <p class="text-red-400">{importError}</p>}
            <div class="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setImportModalOpen(false)}
                class="rounded-full border border-[#1F1F24] px-4 py-1.5 text-[#8E8E93]"
              >
                Cancelar
              </button>
              <button
                type="submit"
                disabled={importing}
                class="rounded-full bg-[#0A84FF] px-4 py-1.5 font-semibold text-white"
              >
                {importing ? 'Importando...' : 'Importar'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Recipe Detail Drawer */}
      {detailRecipe && (
        <div
          class="fixed inset-0 z-50 flex justify-end bg-black/60 backdrop-blur-sm"
          onClick={(e) => {
            if (e.target === e.currentTarget) setDetailRecipeId(null);
          }}
        >
          <div class="h-full w-full max-w-lg overflow-y-auto border-l border-[#1F1F24] bg-[#0D0D0F] p-5 space-y-4">
            <div class="flex items-start justify-between gap-2">
              <div>
                <p class="text-[11px] uppercase text-[#8E8E93]">
                  {RECIPE_CAT_LABELS[detailRecipe.category]}
                </p>
                <h2 class="text-xl font-semibold text-white">{detailRecipe.title}</h2>
              </div>
              <button
                type="button"
                onClick={() => setDetailRecipeId(null)}
                class="rounded-full border border-[#1F1F24] px-3 py-1 text-xs text-[#8E8E93]"
              >
                Cerrar
              </button>
            </div>
            {detailRecipe.photoUrl && (
              <img
                src={detailRecipe.photoUrl}
                alt={detailRecipe.title}
                class="aspect-[16/10] w-full rounded-2xl object-cover"
              />
            )}
            {detailRecipe.description && (
              <p class="text-xs text-[#8E8E93]">{detailRecipe.description}</p>
            )}

            <div class="flex flex-wrap items-center gap-2">
              <div class="flex items-center gap-2 rounded-full border border-[#1F1F24] bg-black px-3 py-1 text-xs">
                <button
                  type="button"
                  onClick={() => setDetailServings((s) => Math.max(1, s - 1))}
                  class="text-[#8E8E93] hover:text-white"
                >
                  −
                </button>
                <span class="tabular-nums font-medium text-white">{detailServings} porc.</span>
                <button
                  type="button"
                  onClick={() => setDetailServings((s) => Math.min(50, s + 1))}
                  class="text-[#8E8E93] hover:text-white"
                >
                  +
                </button>
              </div>
              <button
                type="button"
                onClick={() => sendRecipeToGroceries(detailRecipe, detailServings)}
                class="rounded-full bg-[#0A84FF] px-3 py-1.5 text-[11px] font-semibold text-white"
              >
                Mandar a Compras
              </button>
              <button
                type="button"
                onClick={() => {
                  const r = detailRecipe;
                  setDetailRecipeId(null);
                  openNewPlate(r);
                }}
                class="rounded-full border border-[#1F1F24] px-3 py-1.5 text-[11px] text-white"
              >
                Registrar hoy
              </button>
              <button
                type="button"
                onClick={() =>
                  setAddToMenuTarget({ title: detailRecipe.title, recipeId: detailRecipe.id })
                }
                class="rounded-full border border-[#1F1F24] px-3 py-1.5 text-[11px] text-white"
              >
                + Menú
              </button>
            </div>

            <div class="space-y-2 border-t border-[#1F1F24] pt-3">
              <h3 class="text-xs font-semibold uppercase tracking-wider text-[#8E8E93]">
                Ingredientes
              </h3>
              {detailRecipe.ingredients.map((ing, idx) => {
                const ratio =
                  detailRecipe.servings > 0 ? detailServings / detailRecipe.servings : 1;
                const scaled = scaleAmount(ing.amount, ratio);
                const aisle = AISLE_MAP.get(ing.aisle);
                return (
                  <label
                    key={idx}
                    class="flex items-center gap-2.5 rounded-xl border border-[#1F1F24] bg-black px-3 py-2 text-xs cursor-pointer"
                  >
                    <input
                      type="checkbox"
                      checked={Boolean(checkedIngs[idx])}
                      onChange={() =>
                        setCheckedIngs((prev) => ({ ...prev, [idx]: !prev[idx] }))
                      }
                      class="accent-[#0A84FF]"
                    />
                    <span class={checkedIngs[idx] ? 'line-through text-[#8E8E93]' : 'text-white'}>
                      {[scaled, ing.unit, ing.name].filter(Boolean).join(' ')}
                    </span>
                    {aisle && (
                      <span class="ml-auto text-[10px] text-[#8E8E93]">{aisle.emoji}</span>
                    )}
                  </label>
                );
              })}
            </div>

            {detailRecipe.steps.length > 0 && (
              <div class="space-y-2 border-t border-[#1F1F24] pt-3">
                <h3 class="text-xs font-semibold uppercase tracking-wider text-[#8E8E93]">
                  Preparación
                </h3>
                {detailRecipe.steps.map((st, idx) => (
                  <label
                    key={idx}
                    class="flex items-start gap-2.5 rounded-xl border border-[#1F1F24] bg-black px-3 py-2 text-xs cursor-pointer"
                  >
                    <input
                      type="checkbox"
                      checked={Boolean(checkedSteps[idx])}
                      onChange={() =>
                        setCheckedSteps((prev) => ({ ...prev, [idx]: !prev[idx] }))
                      }
                      class="mt-0.5 accent-[#0A84FF]"
                    />
                    <span class={checkedSteps[idx] ? 'line-through text-[#8E8E93]' : 'text-white'}>
                      <strong class="text-[#0A84FF]">{idx + 1}.</strong> {st}
                    </span>
                  </label>
                ))}
              </div>
            )}

            <div class="flex justify-between pt-3 border-t border-[#1F1F24]">
              <button
                type="button"
                onClick={() => {
                  const r = detailRecipe;
                  setDetailRecipeId(null);
                  openEditRecipe(r);
                }}
                class="rounded-full border border-[#1F1F24] px-3 py-1.5 text-xs text-white"
              >
                Editar receta
              </button>
              <button
                type="button"
                onClick={() => deleteRecipe(detailRecipe.id)}
                class="rounded-full border border-red-500/30 px-3 py-1.5 text-xs text-red-400"
              >
                Eliminar
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Add to Menu Modal */}
      {addToMenuTarget && (
        <div
          class="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4 backdrop-blur-sm"
          onClick={(e) => {
            if (e.target === e.currentTarget) setAddToMenuTarget(null);
          }}
        >
          <div class="w-full max-w-sm rounded-2xl border border-[#1F1F24] bg-[#0D0D0F] p-5 space-y-3 text-xs">
            <h3 class="text-sm font-semibold text-white">Sumar «{addToMenuTarget.title}» a menú</h3>
            <select
              value={selectedMenuId}
              onChange={(e) => setSelectedMenuId((e.target as HTMLSelectElement).value)}
              class="w-full rounded-xl border border-[#1F1F24] bg-black px-3 py-2 text-white"
            >
              {menus.map((m) => (
                <option key={m.id} value={m.id}>
                  {m.name}
                </option>
              ))}
            </select>
            <div class="grid grid-cols-2 gap-2">
              <select
                value={menuItemDay}
                onChange={(e) => setMenuItemDay(parseInt((e.target as HTMLSelectElement).value, 10))}
                class="rounded-xl border border-[#1F1F24] bg-black px-3 py-2 text-white"
              >
                {DAY_NAMES.map((d, i) => (
                  <option key={d} value={i}>
                    {d}
                  </option>
                ))}
              </select>
              <select
                value={menuItemSlot}
                onChange={(e) => setMenuItemSlot((e.target as HTMLSelectElement).value as MealSlot)}
                class="rounded-xl border border-[#1F1F24] bg-black px-3 py-2 text-white"
              >
                {(Object.keys(SLOT_LABELS) as MealSlot[]).map((s) => (
                  <option key={s} value={s}>
                    {SLOT_LABELS[s]}
                  </option>
                ))}
              </select>
            </div>
            <div class="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setAddToMenuTarget(null)}
                class="rounded-full border border-[#1F1F24] px-3 py-1.5 text-[#8E8E93]"
              >
                Cancelar
              </button>
              <button
                type="button"
                onClick={() =>
                  addMenuItem(
                    selectedMenuId || menus[0]?.id,
                    addToMenuTarget.title,
                    addToMenuTarget.recipeId,
                    menuItemDay,
                    menuItemSlot
                  )
                }
                class="rounded-full bg-[#0A84FF] px-4 py-1.5 font-semibold text-white"
              >
                Sumar
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Register Grocery Purchase in Finance Modal */}
      {finModalOpen && (
        <div
          class="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4 backdrop-blur-sm"
          onClick={(e) => {
            if (e.target === e.currentTarget) setFinModalOpen(false);
          }}
        >
          <form
            onSubmit={submitFinanceExpense}
            class="w-full max-w-sm rounded-2xl border border-[#1F1F24] bg-[#0D0D0F] p-5 space-y-3 text-xs"
          >
            <h3 class="text-sm font-semibold text-white">Registrar compra en Finanzas</h3>
            <input
              type="text"
              value={finTitle}
              onInput={(e) => setFinTitle((e.target as HTMLInputElement).value)}
              class="w-full rounded-xl border border-[#1F1F24] bg-black px-3 py-2 text-white"
            />
            <input
              type="number"
              step="0.01"
              required
              value={finAmount}
              onInput={(e) => setFinAmount((e.target as HTMLInputElement).value)}
              placeholder="Monto gastado"
              class="w-full rounded-xl border border-[#1F1F24] bg-black px-3 py-2 text-white"
            />
            <select
              value={finAccountId}
              onChange={(e) => setFinAccountId((e.target as HTMLSelectElement).value)}
              class="w-full rounded-xl border border-[#1F1F24] bg-black px-3 py-2 text-white"
            >
              {finAccounts.map((a) => (
                <option key={a.id} value={a.id}>
                  {a.name} ({a.currency})
                </option>
              ))}
            </select>
            <select
              value={finCategoryId}
              onChange={(e) => setFinCategoryId((e.target as HTMLSelectElement).value)}
              class="w-full rounded-xl border border-[#1F1F24] bg-black px-3 py-2 text-white"
            >
              <option value="">Categoría...</option>
              {finCategories.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </select>
            <div class="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setFinModalOpen(false)}
                class="rounded-full border border-[#1F1F24] px-3 py-1.5 text-[#8E8E93]"
              >
                Cancelar
              </button>
              <button
                type="submit"
                class="rounded-full bg-[#0A84FF] px-4 py-1.5 font-semibold text-white"
              >
                Registrar gasto
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
