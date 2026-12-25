import React, { useMemo, useRef, useState } from 'react';
import {
  Search,
  X,
  Building2,
  Stethoscope,
  Activity,
  Pill,
  ArrowDownUp,
  Calendar,
} from 'lucide-react';
import type { HealthDocument, Visit } from '../../types';
import { buildGroupedSuggestions, splitHighlightParts } from '../../lib/search';
import { useI18n } from '../../i18n';

export const HighlightText: React.FC<{ text: string; query: string }> = ({ text, query }) => {
  const parts = useMemo(() => splitHighlightParts(text, query), [text, query]);
  return (
    <>
      {parts.map((p, idx) =>
        p.match ? (
          <mark
            key={idx}
            className="bg-[#C6F432]/75 text-[#151A18] rounded px-0.5 font-semibold"
          >
            {p.text}
          </mark>
        ) : (
          <React.Fragment key={idx}>{p.text}</React.Fragment>
        )
      )}
    </>
  );
};

interface RecordSearchBarProps {
  query: string;
  onQueryChange: (q: string) => void;
  sortOrder: 'newest' | 'oldest';
  onSortOrderChange: (order: 'newest' | 'oldest') => void;
  dateFrom: string;
  dateTo: string;
  onDateFromChange: (val: string) => void;
  onDateToChange: (val: string) => void;
  visits: Visit[];
  docs: HealthDocument[];
}

export const RecordSearchBar: React.FC<RecordSearchBarProps> = ({
  query,
  onQueryChange,
  sortOrder,
  onSortOrderChange,
  dateFrom,
  dateTo,
  onDateFromChange,
  onDateToChange,
  visits,
  docs,
}) => {
  const { t } = useI18n();
  const [open, setOpen] = useState(false);
  const [dateOpen, setDateOpen] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);

  const grouped = useMemo(
    () => buildGroupedSuggestions(query, visits, docs),
    [query, visits, docs]
  );

  const hasSuggestions =
    grouped.hospital.length > 0 ||
    grouped.doctor.length > 0 ||
    grouped.illness.length > 0 ||
    grouped.medicine.length > 0;

  const groups: Array<{
    key: 'hospital' | 'doctor' | 'illness' | 'medicine';
    label: string;
    icon: React.ReactNode;
  }> = [
    { key: 'hospital', label: t('common.hospital'), icon: <Building2 className="h-3.5 w-3.5" /> },
    { key: 'doctor', label: t('common.doctor'), icon: <Stethoscope className="h-3.5 w-3.5" /> },
    { key: 'illness', label: t('common.illness'), icon: <Activity className="h-3.5 w-3.5" /> },
    { key: 'medicine', label: t('common.medicine'), icon: <Pill className="h-3.5 w-3.5" /> },
  ];

  return (
    <div className="space-y-2.5">
      <div className="flex flex-wrap items-center gap-3">
        {/* Large Search Input */}
        <div className="relative flex-1 min-w-[260px]">
          <Search className="h-5 w-5 text-[#65706A] absolute start-4 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            ref={inputRef}
            type="text"
            value={query}
            onFocus={() => setOpen(true)}
            onBlur={() => setTimeout(() => setOpen(false), 180)}
            onChange={(e) => {
              onQueryChange(e.target.value);
              setOpen(true);
            }}
            placeholder={t('common.searchPlaceholder')}
            className="w-full min-h-[52px] rounded-full bg-white border border-[#151A18]/12 ps-12 pe-10 text-[15px] text-[#151A18] placeholder:text-[#65706A] shadow-sm focus:outline-none focus:border-[#151A18] focus:ring-2 focus:ring-[#C6F432]"
          />
          {query && (
            <button
              type="button"
              onClick={() => {
                onQueryChange('');
                inputRef.current?.focus();
              }}
              aria-label={t('common.clear')}
              className="absolute end-3 top-1/2 -translate-y-1/2 w-7 h-7 rounded-full bg-[#EEF2EE] hover:bg-[#151A18] hover:text-white flex items-center justify-center cursor-pointer"
            >
              <X className="h-4 w-4" />
            </button>
          )}

          {/* Grouped Type-Ahead Dropdown */}
          {open && hasSuggestions && (
            <div className="absolute start-0 end-0 top-[calc(100%+8px)] z-30 soft-card p-3 space-y-2.5 max-h-[380px] overflow-auto">
              {groups.map((g) => {
                const items = grouped[g.key];
                if (!items || items.length === 0) return null;
                return (
                  <div key={g.key} className="space-y-1">
                    <div className="flex items-center gap-1.5 px-2 text-[11px] font-bold uppercase tracking-wide text-[#65706A]">
                      {g.icon}
                      <span>{g.label}</span>
                    </div>
                    {items.map((item) => (
                      <button
                        key={`${g.key}-${item.value}`}
                        type="button"
                        onMouseDown={(e) => {
                          e.preventDefault();
                          onQueryChange(item.value);
                          setOpen(false);
                        }}
                        className="w-full text-start px-3 py-2 rounded-xl hover:bg-[#F0FCD0] transition-colors flex items-center justify-between gap-2 cursor-pointer"
                      >
                        <span className="text-sm font-semibold text-[#151A18]">
                          <HighlightText text={item.label} query={query} />
                        </span>
                        {item.sublabel && (
                          <span className="text-xs text-[#65706A]">{item.sublabel}</span>
                        )}
                      </button>
                    ))}
                  </div>
                );
              })}
            </div>
          )}
        </div>

        {/* Control 1: Newest / Oldest toggle */}
        <button
          type="button"
          onClick={() => onSortOrderChange(sortOrder === 'newest' ? 'oldest' : 'newest')}
          className="min-h-[48px] px-4 rounded-full bg-white border border-[#151A18]/12 text-sm font-semibold text-[#151A18] hover:bg-[#F2F6F1] inline-flex items-center gap-2 cursor-pointer shrink-0"
        >
          <ArrowDownUp className="h-4 w-4 text-[#5A655F]" />
          <span>{sortOrder === 'newest' ? t('common.newestFirst') : t('common.oldestFirst')}</span>
        </button>

        {/* Control 2: Date range picker toggle */}
        <button
          type="button"
          onClick={() => setDateOpen((v) => !v)}
          className={`min-h-[48px] px-4 rounded-full border text-sm font-semibold inline-flex items-center gap-2 cursor-pointer shrink-0 ${
            dateFrom || dateTo || dateOpen
              ? 'bg-[#151A18] text-white border-[#151A18]'
              : 'bg-white text-[#151A18] border-[#151A18]/12 hover:bg-[#F2F6F1]'
          }`}
        >
          <Calendar className="h-4 w-4" />
          <span>
            {t('common.from')} – {t('common.to')}
          </span>
        </button>
      </div>

      {dateOpen && (
        <div className="soft-subcard p-3 flex flex-wrap items-center gap-3">
          <label className="flex items-center gap-2 text-xs font-semibold text-[#5A655F]">
            <span>{t('common.from')}</span>
            <input
              type="date"
              value={dateFrom}
              onChange={(e) => onDateFromChange(e.target.value)}
              className="soft-input px-3 py-1.5 text-sm bg-white"
            />
          </label>
          <label className="flex items-center gap-2 text-xs font-semibold text-[#5A655F]">
            <span>{t('common.to')}</span>
            <input
              type="date"
              value={dateTo}
              onChange={(e) => onDateToChange(e.target.value)}
              className="soft-input px-3 py-1.5 text-sm bg-white"
            />
          </label>
          {(dateFrom || dateTo) && (
            <button
              type="button"
              onClick={() => {
                onDateFromChange('');
                onDateToChange('');
              }}
              className="text-xs font-bold underline text-[#151A18] cursor-pointer"
            >
              {t('common.clear')}
            </button>
          )}
        </div>
      )}
    </div>
  );
};
