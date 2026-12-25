import React, { useState } from 'react';
import { Globe, Check, ChevronDown } from 'lucide-react';
import { useAppStore } from '../../store/useAppStore';
import { MORE_LANGUAGES, PHASE1_LANGUAGES, useI18n } from '../../i18n';

export const LanguageSwitcher: React.FC = () => {
  const { language, setLanguage, useLocalDigits, setUseLocalDigits } = useAppStore();
  const { meta, t } = useI18n();
  const [open, setOpen] = useState(false);
  const [showMore, setShowMore] = useState(false);

  return (
    <div className="relative">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        className="h-11 px-3.5 rounded-full bg-white border border-black/10 hover:bg-[#F5F8F5] inline-flex items-center gap-2 text-sm font-semibold text-[#151A18] cursor-pointer soft-focus"
      >
        <Globe className="w-4 h-4 text-[#1D6B39]" />
        <span className="whitespace-nowrap">{meta.nativeName}</span>
        <ChevronDown className="w-3.5 h-3.5 text-[#65706A]" />
      </button>

      {open && (
        <>
          <div className="fixed inset-0 z-40" onClick={() => setOpen(false)} />
          <div className="absolute end-0 top-13 w-64 soft-card p-3 z-50 space-y-2 shadow-[0_18px_40px_rgba(21,26,24,0.14)]">
            <div className="space-y-1">
              {PHASE1_LANGUAGES.map((l) => (
                <button
                  key={l.id}
                  type="button"
                  onClick={() => {
                    setLanguage(l.id);
                    setOpen(false);
                  }}
                  className={`w-full px-3 py-2 rounded-xl flex items-center justify-between text-sm font-bold cursor-pointer ${
                    language === l.id ? 'bg-[#C6F432] text-[#151A18]' : 'hover:bg-[#F2F6F1] text-[#151A18]'
                  }`}
                >
                  <span>{l.nativeName}</span>
                  {language === l.id && <Check className="w-4 h-4" />}
                </button>
              ))}
            </div>

            <button
              type="button"
              onClick={() => setShowMore((m) => !m)}
              className="w-full px-3 py-1.5 text-start text-xs font-semibold text-[#5A655F] hover:text-[#151A18] cursor-pointer"
            >
              {t('common.moreLanguages')} {showMore ? '▲' : '▼'}
            </button>

            {showMore && (
              <div className="grid grid-cols-2 gap-1 pt-1">
                {MORE_LANGUAGES.map((l) => (
                  <button
                    key={l.id}
                    type="button"
                    onClick={() => {
                      setLanguage(l.id);
                      setOpen(false);
                    }}
                    className={`px-2.5 py-1.5 rounded-lg text-xs font-semibold text-start cursor-pointer ${
                      language === l.id ? 'bg-[#C6F432] text-[#151A18]' : 'bg-[#F6F9F6] hover:bg-[#E7F2EA]'
                    }`}
                  >
                    {l.nativeName}
                  </button>
                ))}
              </div>
            )}

            <div className="border-t border-black/8 pt-2">
              <label className="flex items-center justify-between px-2 py-1 text-xs font-semibold text-[#5A655F] cursor-pointer">
                <span>{t('common.localDigits')}</span>
                <input
                  type="checkbox"
                  checked={useLocalDigits}
                  onChange={(e) => setUseLocalDigits(e.target.checked)}
                />
              </label>
            </div>
          </div>
        </>
      )}
    </div>
  );
};
