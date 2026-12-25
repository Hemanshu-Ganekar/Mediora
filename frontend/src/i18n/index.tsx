import React, { createContext, useContext, useEffect, useMemo } from 'react';
import type { LanguageId } from '../types';
import { useAppStore } from '../store/useAppStore';
import { ensureScriptFont, getScriptFontFamily } from './fonts';
import en from './locales/en.json';
import hi from './locales/hi.json';
import mr from './locales/mr.json';
import gu from './locales/gu.json';
import ta from './locales/ta.json';
import te from './locales/te.json';
import kn from './locales/kn.json';
import bn from './locales/bn.json';
import ml from './locales/ml.json';
import pa from './locales/pa.json';

type Dict = Record<string, unknown>;

export interface LanguageMeta {
  id: LanguageId;
  nativeName: string;
  bcp47: string;
  complete: boolean;
}

export const PHASE1_LANGUAGES: LanguageMeta[] = [
  { id: 'en', nativeName: 'English', bcp47: 'en-IN', complete: true },
  { id: 'hi', nativeName: 'हिन्दी', bcp47: 'hi-IN', complete: true },
  { id: 'mr', nativeName: 'मराठी', bcp47: 'mr-IN', complete: true },
];

export const MORE_LANGUAGES: LanguageMeta[] = [
  { id: 'gu', nativeName: 'ગુજરાતી', bcp47: 'gu-IN', complete: false },
  { id: 'ta', nativeName: 'தமிழ்', bcp47: 'ta-IN', complete: false },
  { id: 'te', nativeName: 'తెలుగు', bcp47: 'te-IN', complete: false },
  { id: 'kn', nativeName: 'ಕನ್ನಡ', bcp47: 'kn-IN', complete: false },
  { id: 'bn', nativeName: 'বাংলা', bcp47: 'bn-IN', complete: false },
  { id: 'ml', nativeName: 'മലയാളം', bcp47: 'ml-IN', complete: false },
  { id: 'pa', nativeName: 'ਪੰਜਾਬੀ', bcp47: 'pa-IN', complete: false },
];

export const ALL_LANGUAGES: LanguageMeta[] = [...PHASE1_LANGUAGES, ...MORE_LANGUAGES];

const LOCALES: Record<LanguageId, Dict> = {
  en: en as Dict,
  hi: hi as Dict,
  mr: mr as Dict,
  gu: gu as Dict,
  ta: ta as Dict,
  te: te as Dict,
  kn: kn as Dict,
  bn: bn as Dict,
  ml: ml as Dict,
  pa: pa as Dict,
};

const DRUG_TRANSLITERATIONS: Record<string, { hi: string; mr: string }> = {
  telma: { hi: 'टेल्मा', mr: 'टेल्मा' },
  metformin: { hi: 'मेटफॉर्मिन', mr: 'मेटफॉर्मिन' },
  atorva: { hi: 'एटोर्वा', mr: 'अ‍ॅटोर्वा' },
  aspirin: { hi: 'एस्पिरिन', mr: 'अ‍ॅस्पिरिन' },
  paracetamol: { hi: 'पैरासिटामोल', mr: 'पॅरासिटामॉल' },
  amoxicillin: { hi: 'एमोक्सिसिलिन', mr: 'अ‍ॅमोक्सिसिलिन' },
  amlo: { hi: 'एम्लो', mr: 'अ‍ॅम्लो' },
  orofer: { hi: 'ओरोफर', mr: 'ओरोफर' },
  thyronorm: { hi: 'थायरोनॉर्म', mr: 'थायरोनॉर्म' },
  'pan-d': { hi: 'पैन-डी', mr: 'पॅन-डी' },
  'vitamin c': { hi: 'विटामिन सी', mr: 'व्हिटॅमिन सी' },
};

export function transliterateDrug(name: string, lang: LanguageId): string | null {
  if (lang !== 'hi' && lang !== 'mr') return null;
  const lower = (name || '').toLowerCase();
  for (const [key, map] of Object.entries(DRUG_TRANSLITERATIONS)) {
    if (lower.includes(key)) {
      return map[lang];
    }
  }
  return null;
}

function getByPath(obj: Dict, path: string): string | undefined {
  const parts = path.split('.');
  let cur: unknown = obj;
  for (const part of parts) {
    if (!cur || typeof cur !== 'object') return undefined;
    cur = (cur as Dict)[part];
  }
  return typeof cur === 'string' ? cur : undefined;
}

function pseudoExpand(text: string): string {
  const padLen = Math.max(2, Math.ceil(text.length * 0.4));
  const extra = '·'.repeat(Math.min(10, padLen));
  return `[${text} ${extra}]`;
}

const warnedMissingKeys = new Set<string>();

interface I18nContextValue {
  language: LanguageId;
  bcp47: string;
  meta: LanguageMeta;
  t: (key: string, vars?: Record<string, string | number>) => string;
  formatNumber: (n: number | string) => string;
  formatDateLabel: (isoOrText: string) => string;
}

const I18nContext = createContext<I18nContextValue | null>(null);

export const I18nProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const language = useAppStore((s) => s.language);
  const easyMode = useAppStore((s) => s.easyMode);
  const useLocalDigits = useAppStore((s) => s.useLocalDigits);
  const pseudoLocale = useAppStore((s) => s.pseudoLocale);

  useEffect(() => {
    ensureScriptFont(language);
    document.documentElement.style.fontFamily = getScriptFontFamily(language);
  }, [language]);

  useEffect(() => {
    document.documentElement.setAttribute('data-easy', easyMode ? 'true' : 'false');
  }, [easyMode]);

  const value = useMemo<I18nContextValue>(() => {
    const meta = ALL_LANGUAGES.find((l) => l.id === language) || PHASE1_LANGUAGES[0];
    const activeDict = LOCALES[language] || LOCALES.en;
    const enDict = LOCALES.en;

    const t = (key: string, vars?: Record<string, string | number>): string => {
      let val = getByPath(activeDict, key);
      if (val === undefined) {
        if (import.meta.env.DEV && language !== 'en' && !warnedMissingKeys.has(`${language}:${key}`)) {
          warnedMissingKeys.add(`${language}:${key}`);
          console.warn(`[i18n] Missing key "${key}" for "${language}", falling back to English.`);
        }
        val = getByPath(enDict, key);
      }
      if (val === undefined) {
        return key;
      }
      let out = val;
      if (vars) {
        for (const [k, v] of Object.entries(vars)) {
          out = out.replace(new RegExp(`\\{${k}\\}`, 'g'), String(v));
        }
      }
      if (pseudoLocale && import.meta.env.DEV) {
        out = pseudoExpand(out);
      }
      return out;
    };

    const numberingLocale = useLocalDigits ? `${meta.bcp47}-u-nu-deva` : 'en-IN';
    const formatNumber = (n: number | string): string => {
      const num = typeof n === 'number' ? n : Number(String(n).replace(/[^0-9.-]/g, ''));
      if (Number.isNaN(num)) return String(n);
      if (!useLocalDigits) return String(n);
      try {
        return new Intl.NumberFormat(
          language === 'hi' || language === 'mr' ? numberingLocale : meta.bcp47
        ).format(num);
      } catch {
        return String(n);
      }
    };

    const formatDateLabel = (isoOrText: string): string => {
      if (!isoOrText) return '';
      const d = /^\d{4}-\d{2}-\d{2}/.test(isoOrText)
        ? new Date(isoOrText)
        : new Date(`${isoOrText} 2026`);
      if (Number.isNaN(d.getTime())) return isoOrText;
      try {
        const loc = useLocalDigits && (language === 'hi' || language === 'mr')
          ? `${meta.bcp47}-u-nu-deva`
          : meta.bcp47;
        return new Intl.DateTimeFormat(loc, { day: '2-digit', month: 'short' }).format(d);
      } catch {
        return isoOrText;
      }
    };

    return {
      language,
      bcp47: meta.bcp47,
      meta,
      t,
      formatNumber,
      formatDateLabel,
    };
  }, [language, useLocalDigits, pseudoLocale]);

  return <I18nContext.Provider value={value}>{children}</I18nContext.Provider>;
};

export function useI18n(): I18nContextValue {
  const ctx = useContext(I18nContext);
  if (!ctx) {
    return {
      language: 'en',
      bcp47: 'en-IN',
      meta: PHASE1_LANGUAGES[0],
      t: (key) => getByPath(LOCALES.en, key) ?? key,
      formatNumber: (n) => String(n),
      formatDateLabel: (s) => s,
    };
  }
  return ctx;
}

export interface ParsedDosage {
  morning: boolean;
  afternoon: boolean;
  night: boolean;
  isNotation: boolean;
}

export function parseIndianDosage(freq: string): ParsedDosage {
  const f = (freq || '').trim().toLowerCase();
  const match = f.match(/^([01])\s*[-–]\s*([01])\s*[-–]\s*([01])$/);
  if (match) {
    return {
      morning: match[1] === '1',
      afternoon: match[2] === '1',
      night: match[3] === '1',
      isNotation: true,
    };
  }
  if (f.includes('twice') || f.includes('bd')) {
    return { morning: true, afternoon: false, night: true, isNotation: true };
  }
  if (f.includes('thrice') || f.includes('tds')) {
    return { morning: true, afternoon: true, night: true, isNotation: true };
  }
  if (f.includes('night') || f.includes('hs')) {
    return { morning: false, afternoon: false, night: true, isNotation: true };
  }
  if (f.includes('afternoon')) {
    return { morning: false, afternoon: true, night: false, isNotation: true };
  }
  return { morning: true, afternoon: false, night: false, isNotation: false };
}
