import type { BrandFontId, UiFontEnId, UiFontFaId } from '../types/gamenet';

const BRAND_FONT_QUERIES: Record<BrandFontId, string | null> = {
  orbitron: null, // Loaded eagerly in index.html
  bebas: 'Bebas+Neue',
  'black-ops': 'Black+Ops+One',
  audiowide: 'Audiowide',
  cinzel: 'Cinzel:wght@700;800;900',
};

const UI_FONT_FA_QUERIES: Record<UiFontFaId, string | null> = {
  vazirmatn: null, // Loaded eagerly in index.html
  rubik: 'Rubik:wght@500;600;700;800',
  readex: 'Readex+Pro:wght@500;600;700',
  baloo: 'Baloo+Bhaijaan+2:wght@500;600;700;800',
  lalezar: 'Lalezar',
  'el-messiri': 'El+Messiri:wght@600;700',
  cairo: 'Cairo:wght@500;600;700;800',
  'ibm-plex-ar': 'IBM+Plex+Sans+Arabic:wght@500;600;700',
  markazi: 'Markazi+Text:wght@500;600;700',
  'noto-kufi': 'Noto+Kufi+Arabic:wght@500;600;700;800',
};

const UI_FONT_EN_QUERIES: Record<UiFontEnId, string | null> = {
  orbitron: null, // Loaded eagerly in index.html
  oxanium: 'Oxanium:wght@600;700;800',
  exo2: 'Exo+2:wght@600;700;800',
  chakra: 'Chakra+Petch:wght@600;700',
  teko: 'Teko:wght@600;700',
  russo: 'Russo+One',
  rajdhani: 'Rajdhani:wght@600;700',
  saira: 'Saira+Condensed:wght@600;700;800',
  jetbrains: 'JetBrains+Mono:wght@500;600;700;800',
  'space-mono': 'Space+Mono:wght@400;700',
};

const loadedQueries = new Set<string>();
let allPreviewsLoaded = false;

function injectGoogleFontLink(queries: string[], linkId?: string): void {
  if (typeof document === 'undefined') return;
  const fresh = queries.filter((q) => q && !loadedQueries.has(q));
  if (fresh.length === 0) return;

  fresh.forEach((q) => loadedQueries.add(q));

  if (linkId && document.getElementById(linkId)) return;

  const link = document.createElement('link');
  link.rel = 'stylesheet';
  if (linkId) link.id = linkId;
  link.href = `https://fonts.googleapis.com/css2?${fresh
    .map((q) => `family=${q}`)
    .join('&')}&display=swap`;
  document.head.appendChild(link);
}

export function loadActiveFonts(
  brandFont?: BrandFontId,
  uiFontFa?: UiFontFaId,
  uiFontEn?: UiFontEnId,
): void {
  const needed: string[] = [];
  if (brandFont) {
    const q = BRAND_FONT_QUERIES[brandFont];
    if (q) needed.push(q);
  }
  if (uiFontFa) {
    const q = UI_FONT_FA_QUERIES[uiFontFa];
    if (q) needed.push(q);
  }
  if (uiFontEn) {
    const q = UI_FONT_EN_QUERIES[uiFontEn];
    if (q) needed.push(q);
  }
  if (needed.length > 0) {
    injectGoogleFontLink(needed);
  }
}

export function loadAllFontPreviews(): void {
  if (allPreviewsLoaded) return;
  allPreviewsLoaded = true;
  const all = [
    ...Object.values(BRAND_FONT_QUERIES),
    ...Object.values(UI_FONT_FA_QUERIES),
    ...Object.values(UI_FONT_EN_QUERIES),
  ].filter((q): q is string => Boolean(q));
  injectGoogleFontLink(all, 'mrfifa-font-previews');
}
