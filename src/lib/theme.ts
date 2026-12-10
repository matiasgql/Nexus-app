export type ThemeMode = 'system' | 'dark' | 'light';

export const THEME_PRESETS: Array<{ name: string; hex: string }> = [
  { name: 'Azul', hex: '#0A84FF' },
  { name: 'Esmeralda', hex: '#10B981' },
  { name: 'Violeta', hex: '#8B5CF6' },
  { name: 'Ámbar', hex: '#F59E0B' },
  { name: 'Coral', hex: '#F43F5E' },
  { name: 'Cian', hex: '#06B6D4' },
  { name: 'Neutro Claro', hex: '#F4F4F5' },
  { name: 'Neutro Oscuro', hex: '#18181B' },
];

export function hexToRgb(hex: string): { r: number; g: number; b: number } | null {
  const clean = hex.trim().replace(/^#/, '');
  if (!/^[0-9a-fA-F]{6}$/.test(clean)) return null;
  return {
    r: parseInt(clean.slice(0, 2), 16),
    g: parseInt(clean.slice(2, 4), 16),
    b: parseInt(clean.slice(4, 6), 16),
  };
}

export function getContrastText(hex: string): string {
  const rgb = hexToRgb(hex);
  if (!rgb) return '#FFFFFF';
  const luminance = (0.299 * rgb.r + 0.587 * rgb.g + 0.114 * rgb.b) / 255;
  return luminance > 0.65 ? '#09090B' : '#FFFFFF';
}

export function resolveEffectiveTheme(mode: ThemeMode): 'dark' | 'light' {
  if (mode === 'light') return 'light';
  if (mode === 'dark') return 'dark';
  if (typeof window !== 'undefined' && window.matchMedia) {
    return window.matchMedia('(prefers-color-scheme: light)').matches ? 'light' : 'dark';
  }
  return 'dark';
}

export function applyThemeToDocument(mode: ThemeMode, accentColor: string) {
  if (typeof document === 'undefined') return;
  const root = document.documentElement;
  const effective = resolveEffectiveTheme(mode);

  root.classList.remove('dark', 'light');
  root.classList.add(effective);

  const safeHex = /^#[0-9a-fA-F]{6}$/.test(accentColor) ? accentColor : '#0A84FF';
  const rgb = hexToRgb(safeHex) ?? { r: 10, g: 132, b: 255 };

  root.style.setProperty('--accent', safeHex);
  root.style.setProperty('--accent-rgb', `${rgb.r}, ${rgb.g}, ${rgb.b}`);
  root.style.setProperty(
    '--accent-light',
    `rgb(${Math.min(255, Math.round(rgb.r + (255 - rgb.r) * 0.22))}, ${Math.min(255, Math.round(rgb.g + (255 - rgb.g) * 0.22))}, ${Math.min(255, Math.round(rgb.b + (255 - rgb.b) * 0.22))})`
  );
  root.style.setProperty(
    '--accent-deep',
    `rgb(${Math.max(0, Math.round(rgb.r * 0.78))}, ${Math.max(0, Math.round(rgb.g * 0.78))}, ${Math.max(0, Math.round(rgb.b * 0.78))})`
  );
  root.style.setProperty('--accent-soft', `rgba(${rgb.r}, ${rgb.g}, ${rgb.b}, 0.14)`);
  root.style.setProperty('--accent-border', `rgba(${rgb.r}, ${rgb.g}, ${rgb.b}, 0.32)`);
  root.style.setProperty('--accent-glow', `rgba(${rgb.r}, ${rgb.g}, ${rgb.b}, 0.35)`);
  root.style.setProperty('--accent-contrast', getContrastText(safeHex));

  try {
    localStorage.setItem('nexus_theme_mode', mode);
    localStorage.setItem('nexus_accent_color', safeHex);
  } catch {
    // ignore storage errors
  }

  const metaTheme = document.querySelector('meta[name="theme-color"]');
  if (metaTheme) {
    metaTheme.setAttribute('content', effective === 'light' ? '#FAFAFA' : '#000000');
  }
}
