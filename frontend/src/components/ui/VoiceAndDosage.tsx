import React, { useEffect, useState } from 'react';
import { Volume2, Sun, Sunset, Moon, Languages } from 'lucide-react';
import { parseIndianDosage, useI18n } from '../../i18n';
import { apiUrl } from '../../lib/api';

/**
 * Browser speechSynthesis speaker button.
 * Hides automatically if the browser lacks a voice for the active language.
 */
export const ListenButton: React.FC<{
  text: string;
  className?: string;
  compact?: boolean;
}> = ({ text, className = '', compact = false }) => {
  const { bcp47, language, t } = useI18n();
  const [hasVoice, setHasVoice] = useState(false);
  const [speaking, setSpeaking] = useState(false);

  useEffect(() => {
    if (typeof window === 'undefined' || !('speechSynthesis' in window)) {
      setHasVoice(false);
      return;
    }
    const check = () => {
      const voices = window.speechSynthesis.getVoices();
      const matched = voices.some(
        (v) =>
          v.lang.toLowerCase().startsWith(language.toLowerCase()) ||
          v.lang.toLowerCase() === bcp47.toLowerCase()
      );
      setHasVoice(matched);
    };
    check();
    window.speechSynthesis.addEventListener?.('voiceschanged', check);
    return () => {
      window.speechSynthesis.removeEventListener?.('voiceschanged', check);
    };
  }, [bcp47, language]);

  if (!hasVoice || !text.trim()) return null;

  const speak = (e: React.MouseEvent) => {
    e.stopPropagation();
    try {
      window.speechSynthesis.cancel();
      const utt = new SpeechSynthesisUtterance(text);
      utt.lang = bcp47;
      utt.rate = 0.92;
      utt.onstart = () => setSpeaking(true);
      utt.onend = () => setSpeaking(false);
      utt.onerror = () => setSpeaking(false);
      window.speechSynthesis.speak(utt);
    } catch {
      setSpeaking(false);
    }
  };

  return (
    <button
      type="button"
      onClick={speak}
      aria-label={t('common.listen')}
      title={t('common.listen')}
      className={`inline-flex items-center gap-1.5 rounded-full border border-[#151A18]/12 bg-white px-2.5 py-1 text-xs font-semibold text-[#151A18] hover:bg-[#C6F432]/40 transition-colors cursor-pointer shrink-0 ${
        speaking ? 'ring-2 ring-[#C6F432]' : ''
      } ${className}`}
    >
      <Volume2 className="h-3.5 w-3.5" />
      {!compact && <span>{t('common.listen')}</span>}
    </button>
  );
};

/**
 * Renders Indian dosage notation (e.g. "1-0-1") visually with Sun / Noon / Moon icons
 * plus plain localized words.
 */
export const DosageScheduleBadge: React.FC<{
  frequency: string;
  durationDays?: number;
  instructions?: string;
}> = ({ frequency, durationDays, instructions }) => {
  const { t } = useI18n();
  const parsed = parseIndianDosage(frequency);
  const words: string[] = [];
  if (parsed.morning) words.push(t('common.morning'));
  if (parsed.afternoon) words.push(t('common.afternoon'));
  if (parsed.night) words.push(t('common.night'));

  const lowerInst = (instructions || '').toLowerCase();
  const foodLabel = lowerInst.includes('before')
    ? t('common.beforeFood')
    : lowerInst.includes('after')
    ? t('common.afterFood')
    : '';

  return (
    <div className="inline-flex flex-wrap items-center gap-2 text-xs text-[#151A18]">
      <div className="inline-flex items-center gap-1 rounded-full bg-[#F2F6F1] px-2 py-1 border border-[#151A18]/8">
        <span
          className={`inline-flex items-center justify-center w-5 h-5 rounded-full ${
            parsed.morning ? 'bg-[#C6F432] text-[#151A18]' : 'text-[#A0AAA4]'
          }`}
          title={t('common.morning')}
        >
          <Sun className="h-3 w-3" />
        </span>
        <span
          className={`inline-flex items-center justify-center w-5 h-5 rounded-full ${
            parsed.afternoon ? 'bg-[#C6F432] text-[#151A18]' : 'text-[#A0AAA4]'
          }`}
          title={t('common.afternoon')}
        >
          <Sunset className="h-3 w-3" />
        </span>
        <span
          className={`inline-flex items-center justify-center w-5 h-5 rounded-full ${
            parsed.night ? 'bg-[#151A18] text-white' : 'text-[#A0AAA4]'
          }`}
          title={t('common.night')}
        >
          <Moon className="h-3 w-3" />
        </span>
      </div>
      <span className="font-medium text-[#4A554F]">
        {words.join(' · ')}
        {foodLabel ? `, ${foodLabel}` : ''}
        {durationDays && durationDays > 0 ? `, ${t('common.days', { count: durationDays })}` : ''}
      </span>
    </div>
  );
};

const translationCache = new Map<string, string>();

/**
 * Auto-translates doctor free-text via POST /api/translate (server-side Gemini)
 * when viewer language differs from sourceLanguage.
 * Never translates drug names, doses, or lab numbers.
 */
export const TranslatedText: React.FC<{
  text: string;
  sourceLanguage?: string;
  preserveTerms?: string[];
  className?: string;
}> = ({ text, sourceLanguage = 'en', preserveTerms = [], className = '' }) => {
  const { language, t } = useI18n();
  const [translated, setTranslated] = useState<string | null>(null);
  const [showOriginal, setShowOriginal] = useState(false);

  useEffect(() => {
    setShowOriginal(false);
    if (!text?.trim() || language === sourceLanguage || language === 'en') {
      setTranslated(null);
      return;
    }
    const cacheKey = `${language}:${text}`;
    const hit = translationCache.get(cacheKey);
    if (hit) {
      setTranslated(hit);
      return;
    }

    let cancelled = false;
    fetch(apiUrl('/translate'), {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      credentials: 'include',
      body: JSON.stringify({
        texts: { main: text },
        targetLang: language,
        preserveTerms,
      }),
    })
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (cancelled) return;
        const val = data?.translations?.main;
        if (typeof val === 'string' && val.trim()) {
          translationCache.set(cacheKey, val);
          setTranslated(val);
        }
      })
      .catch(() => {
        // Silent fallback to original text if offline or key missing
      });

    return () => {
      cancelled = true;
    };
  }, [text, language, sourceLanguage]);

  if (!translated) {
    return <span className={className}>{text}</span>;
  }

  return (
    <span className={`inline-flex flex-wrap items-center gap-1.5 ${className}`}>
      <span>{showOriginal ? text : translated}</span>
      <span className="inline-flex items-center gap-1 rounded-full bg-[#EEF4EA] px-2 py-0.5 text-[11px] font-semibold text-[#3C5642] border border-[#151A18]/8">
        <Languages className="h-3 w-3" />
        {t('common.translated')}
      </span>
      <button
        type="button"
        onClick={(e) => {
          e.stopPropagation();
          setShowOriginal((v) => !v);
        }}
        className="text-[11px] font-semibold underline text-[#5A655F] hover:text-[#151A18] cursor-pointer"
      >
        {showOriginal ? t('common.seeTranslated') : t('common.seeOriginal')}
      </button>
    </span>
  );
};
