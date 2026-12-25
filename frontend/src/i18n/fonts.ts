import type { LanguageId } from '../types';

const FONT_FAMILIES: Record<LanguageId, { family: string; href: string } | null> = {
  en: null,
  hi: {
    family: 'Noto Sans Devanagari',
    href: 'https://fonts.googleapis.com/css2?family=Noto+Sans+Devanagari:wght@400;500;600;700&display=swap',
  },
  mr: {
    family: 'Noto Sans Devanagari',
    href: 'https://fonts.googleapis.com/css2?family=Noto+Sans+Devanagari:wght@400;500;600;700&display=swap',
  },
  gu: {
    family: 'Noto Sans Gujarati',
    href: 'https://fonts.googleapis.com/css2?family=Noto+Sans+Gujarati:wght@400;500;600;700&display=swap',
  },
  ta: {
    family: 'Noto Sans Tamil',
    href: 'https://fonts.googleapis.com/css2?family=Noto+Sans+Tamil:wght@400;500;600;700&display=swap',
  },
  te: {
    family: 'Noto Sans Telugu',
    href: 'https://fonts.googleapis.com/css2?family=Noto+Sans+Telugu:wght@400;500;600;700&display=swap',
  },
  kn: {
    family: 'Noto Sans Kannada',
    href: 'https://fonts.googleapis.com/css2?family=Noto+Sans+Kannada:wght@400;500;600;700&display=swap',
  },
  bn: {
    family: 'Noto Sans Bengali',
    href: 'https://fonts.googleapis.com/css2?family=Noto+Sans+Bengali:wght@400;500;600;700&display=swap',
  },
  ml: {
    family: 'Noto Sans Malayalam',
    href: 'https://fonts.googleapis.com/css2?family=Noto+Sans+Malayalam:wght@400;500;600;700&display=swap',
  },
  pa: {
    family: 'Noto Sans Gurmukhi',
    href: 'https://fonts.googleapis.com/css2?family=Noto+Sans+Gurmukhi:wght@400;500;600;700&display=swap',
  },
};

const loadedFonts = new Set<string>();

export function ensureScriptFont(lang: LanguageId): void {
  const entry = FONT_FAMILIES[lang];
  if (typeof document === 'undefined') return;
  const html = document.documentElement;
  html.setAttribute('data-indic', lang === 'en' ? 'false' : 'true');
  html.setAttribute('lang', lang);

  if (!entry) return;
  if (loadedFonts.has(entry.family)) return;

  const id = `mediora-font-${entry.family.toLowerCase().replace(/\s+/g, '-')}`;
  if (!document.getElementById(id)) {
    const link = document.createElement('link');
    link.id = id;
    link.rel = 'stylesheet';
    link.href = entry.href;
    document.head.appendChild(link);
  }
  loadedFonts.add(entry.family);
}

export function getScriptFontFamily(lang: LanguageId): string {
  const entry = FONT_FAMILIES[lang];
  if (!entry) {
    return `'Plus Jakarta Sans', -apple-system, BlinkMacSystemFont, sans-serif`;
  }
  return `'${entry.family}', 'Plus Jakarta Sans', -apple-system, BlinkMacSystemFont, sans-serif`;
}
