import { useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import {
  AlertTriangle,
  ArrowLeft,
  Download,
  ExternalLink,
  Search,
  X,
} from 'lucide-react';
import { useAppStore } from '../../store/useAppStore';
import { useI18n } from '../../i18n';
import { computePatientStatus } from '../../lib/patientClinical';
import { fuzzyMatchesText } from '../../lib/search';
import {
  exportPatientsCsv,
  exportPatientsPdf,
  maskPhoneLast4,
} from '../../lib/exportPatients';
import { StatusChip } from '../../components/ui/Primitives';
import { ExportJob } from '../../types';

interface PatientExportContentProps {
  format: 'pdf' | 'csv';
  onFormatChange?: (fmt: 'pdf' | 'csv') => void;
  onClose?: () => void;
  isModal?: boolean;
}

export function PatientExportContent({
  format,
  onFormatChange,
  onClose,
  isModal = false,
}: PatientExportContentProps) {
  const { t, formatNumber } = useI18n();
  const {
    patients,
    activeHospitalName,
    activeUserName,
    logExportJob,
    pushToast,
  } = useAppStore();

  const [query, setQuery] = useState('');
  const [selectedIds, setSelectedIds] = useState<Set<string>>(() => new Set());
  const [showSelectedOnly, setShowSelectedOnly] = useState(false);
  const [sections, setSections] = useState<ExportJob['sections']>({
    healthCard: true,
    medicines: true,
    visits: true,
    reports: true,
  });
  const [exportingPct, setExportingPct] = useState<number | null>(null);
  const lastClickedIdxRef = useRef<number | null>(null);
  const headerCheckRef = useRef<HTMLInputElement>(null);

  const visiblePatients = useMemo(() => {
    return patients.filter((p) => {
      if (showSelectedOnly && !selectedIds.has(p.id)) return false;
      if (!query.trim()) return true;
      const hay = `${p.healthCard.name} ${p.phone} ${p.healthId}`;
      return fuzzyMatchesText(query, hay);
    });
  }, [patients, query, showSelectedOnly, selectedIds]);

  const selectedInVisible = useMemo(
    () => visiblePatients.filter((p) => selectedIds.has(p.id)).length,
    [visiblePatients, selectedIds]
  );

  const allVisibleSelected =
    visiblePatients.length > 0 && selectedInVisible === visiblePatients.length;
  const someVisibleSelected =
    selectedInVisible > 0 && selectedInVisible < visiblePatients.length;

  useEffect(() => {
    if (headerCheckRef.current) {
      headerCheckRef.current.indeterminate = someVisibleSelected;
    }
  }, [someVisibleSelected]);

  const toggleOne = (id: string, rowIndex: number, shiftKey: boolean) => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (shiftKey && lastClickedIdxRef.current !== null) {
        const start = Math.min(lastClickedIdxRef.current, rowIndex);
        const end = Math.max(lastClickedIdxRef.current, rowIndex);
        const shouldSelect = !prev.has(id);
        for (let i = start; i <= end; i++) {
          const targetId = visiblePatients[i]?.id;
          if (!targetId) continue;
          if (shouldSelect) next.add(targetId);
          else next.delete(targetId);
        }
      } else {
        if (next.has(id)) next.delete(id);
        else next.add(id);
      }
      lastClickedIdxRef.current = rowIndex;
      return next;
    });
  };

  const toggleAllVisible = () => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (allVisibleSelected) {
        visiblePatients.forEach((p) => next.delete(p.id));
      } else {
        visiblePatients.forEach((p) => next.add(p.id));
      }
      return next;
    });
  };

  const selectedPatients = useMemo(
    () => patients.filter((p) => selectedIds.has(p.id)),
    [patients, selectedIds]
  );

  const handleExport = async () => {
    if (selectedPatients.length === 0 || exportingPct !== null) return;
    setExportingPct(0);
    try {
      if (format === 'csv') {
        exportPatientsCsv(selectedPatients, sections, activeHospitalName);
        setExportingPct(100);
      } else {
        await exportPatientsPdf(selectedPatients, sections, {
          hospitalName: activeHospitalName,
          doctorName: activeUserName || 'Dr. Ananya Rao',
          confidentialLabel: t('export.confidential'),
          onProgress: (pct) => setExportingPct(pct),
        });
      }
      logExportJob(
        format,
        selectedPatients.map((p) => p.id),
        sections
      );
      pushToast(t('export.exportedToast', { count: selectedPatients.length }), 'ok');
      onClose?.();
    } finally {
      setExportingPct(null);
    }
  };

  const shownChips = selectedPatients.slice(0, 5);
  const extraChipCount = Math.max(0, selectedPatients.length - 5);

  return (
    <div className="flex flex-col h-full bg-white">
      {/* Header */}
      <div className="px-6 py-4 border-b border-black/8 flex flex-wrap items-center justify-between gap-3 shrink-0">
        <div className="flex items-center gap-3">
          <h2 className="text-[20px] font-bold text-[#151A18]">
            {format === 'pdf' ? t('export.titlePdf') : t('export.titleCsv')}
          </h2>
          {onFormatChange && (
            <div className="inline-flex rounded-full bg-[#EEF2EE] p-1">
              {(['pdf', 'csv'] as const).map((fmt) => (
                <button
                  key={fmt}
                  type="button"
                  onClick={() => onFormatChange(fmt)}
                  className={`px-3 py-1 rounded-full text-[12px] font-bold uppercase cursor-pointer ${
                    format === fmt ? 'bg-[#151A18] text-white' : 'text-[#65706A]'
                  }`}
                >
                  {fmt}
                </button>
              ))}
            </div>
          )}
        </div>

        <div className="flex items-center gap-2">
          {isModal && (
            <a
              href={`/app/doctor/patients/export?format=${format}`}
              target="_blank"
              rel="noopener noreferrer"
              title={t('export.openNewTab')}
              aria-label={t('export.openNewTab')}
              className="w-9 h-9 rounded-full bg-[#EEF2EE] hover:bg-[#DFE8DF] flex items-center justify-center text-[#151A18]"
            >
              <ExternalLink className="w-4 h-4" />
            </a>
          )}
          {onClose && (
            <button
              type="button"
              onClick={onClose}
              aria-label={t('common.close')}
              className="w-9 h-9 rounded-full bg-[#EEF2EE] hover:bg-[#DFE8DF] flex items-center justify-center text-[#151A18] cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          )}
        </div>
      </div>

      {/* Search + Selection Controls */}
      <div className="px-6 py-4 space-y-3 border-b border-black/6 shrink-0 bg-[#FAFDFB]">
        <div className="flex flex-wrap items-center gap-2.5">
          <div className="relative flex-1 min-w-[220px]">
            <Search className="w-4 h-4 text-[#65706A] absolute start-4 top-1/2 -translate-y-1/2" />
            <input
              type="search"
              autoFocus
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder={t('export.searchPlaceholder')}
              className="w-full h-11 ps-10 pe-4 rounded-full bg-white border border-black/10 text-[14px] focus:outline-none focus:border-[#151A18]"
            />
          </div>

          <button
            type="button"
            onClick={toggleAllVisible}
            className="h-10 px-4 rounded-full bg-[#EEF2EE] hover:bg-[#DFE8DF] text-[12px] font-bold text-[#151A18] cursor-pointer"
          >
            {query.trim()
              ? t('export.selectAllResults', { count: visiblePatients.length })
              : t('export.selectAll')}
          </button>

          <button
            type="button"
            onClick={() => setSelectedIds(new Set())}
            disabled={selectedIds.size === 0}
            className="h-10 px-4 rounded-full bg-white border border-black/10 text-[12px] font-bold text-[#65706A] disabled:opacity-40 cursor-pointer"
          >
            {t('export.clearAll')}
          </button>

          <label className="inline-flex items-center gap-1.5 text-[12px] font-semibold text-[#151A18] cursor-pointer ms-auto">
            <input
              type="checkbox"
              checked={showSelectedOnly}
              onChange={(e) => setShowSelectedOnly(e.target.checked)}
            />
            <span>{t('export.showSelectedOnly')}</span>
          </label>
        </div>

        {/* Removable selection chips */}
        {selectedPatients.length > 0 && (
          <div className="flex flex-wrap items-center gap-1.5">
            {shownChips.map((p) => (
              <span
                key={p.id}
                className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-[#C6F432]/60 text-[#151A18] text-[12px] font-bold"
              >
                <span>{p.healthCard.name}</span>
                <button
                  type="button"
                  onClick={() =>
                    setSelectedIds((prev) => {
                      const next = new Set(prev);
                      next.delete(p.id);
                      return next;
                    })
                  }
                  className="hover:bg-black/10 rounded-full p-0.5 cursor-pointer"
                  aria-label={`Remove ${p.healthCard.name}`}
                >
                  <X className="w-3 h-3" />
                </button>
              </span>
            ))}
            {extraChipCount > 0 && (
              <span className="px-2.5 py-1 rounded-full bg-[#EEF2EE] text-[#65706A] text-[12px] font-bold">
                {t('export.moreCount', { count: extraChipCount })}
              </span>
            )}
          </div>
        )}
      </div>

      {/* Patient Checkbox Table */}
      <div className="flex-1 overflow-y-auto min-h-0">
        {visiblePatients.length === 0 ? (
          <div className="p-10 text-center text-[14px] text-[#65706A]">
            {t('export.noPatientsMatch')}
          </div>
        ) : (
          <table className="w-full text-start border-collapse">
            <thead className="sticky top-0 bg-white border-b border-black/8 z-10">
              <tr className="text-[12px] font-bold text-[#65706A]">
                <th className="py-3 px-6 w-12">
                  <input
                    ref={headerCheckRef}
                    type="checkbox"
                    checked={allVisibleSelected}
                    onChange={toggleAllVisible}
                    aria-label={t('export.selectAll')}
                  />
                </th>
                <th className="py-3 px-2 text-start">Patient</th>
                <th className="py-3 px-3 text-start">Phone</th>
                <th className="py-3 px-3 text-start">Status</th>
                <th className="py-3 px-6 text-end">ID</th>
              </tr>
            </thead>
            <tbody>
              {visiblePatients.map((p, idx) => {
                const checked = selectedIds.has(p.id);
                const st = computePatientStatus(p);
                return (
                  <tr
                    key={p.id}
                    onClick={(e) => toggleOne(p.id, idx, e.shiftKey)}
                    className={`border-b border-black/5 cursor-pointer transition-colors ${
                      checked ? 'bg-[#F2FCD2]/50' : 'hover:bg-[#F6F9F6]'
                    }`}
                  >
                    <td className="py-3 px-6" onClick={(e) => e.stopPropagation()}>
                      <input
                        type="checkbox"
                        checked={checked}
                        onChange={(e) =>
                          toggleOne(p.id, idx, (e.nativeEvent as MouseEvent).shiftKey)
                        }
                        aria-label={p.healthCard.name}
                      />
                    </td>
                    <td className="py-3 px-2 text-[14px] font-bold text-[#151A18]">
                      {p.healthCard.name}
                      <span className="ms-2 text-[12px] font-normal text-[#65706A]">
                        {formatNumber(p.healthCard.age)} · {p.healthCard.sex}
                      </span>
                    </td>
                    <td className="py-3 px-3 text-[13px] text-[#65706A] tabular-nums">
                      {maskPhoneLast4(p.phone)}
                    </td>
                    <td className="py-3 px-3">
                      <StatusChip status={st.status} />
                    </td>
                    <td className="py-3 px-6 text-end text-[12px] font-semibold text-[#65706A] tabular-nums">
                      {p.healthId}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        )}
      </div>

      {/* Include Checkboxes */}
      <div className="px-6 py-3 border-t border-black/6 bg-[#FAFDFB] flex flex-wrap items-center gap-x-5 gap-y-2 shrink-0">
        {(
          [
            { key: 'healthCard', label: t('export.includeHealthCard') },
            { key: 'medicines', label: t('export.includeMedicines') },
            { key: 'visits', label: t('export.includeVisits') },
            { key: 'reports', label: t('export.includeReports') },
          ] as const
        ).map((opt) => (
          <label
            key={opt.key}
            className="inline-flex items-center gap-2 text-[13px] font-semibold text-[#151A18] cursor-pointer"
          >
            <input
              type="checkbox"
              checked={sections[opt.key]}
              onChange={(e) =>
                setSections((prev) => ({ ...prev, [opt.key]: e.target.checked }))
              }
            />
            <span>{opt.label}</span>
          </label>
        ))}
      </div>

      {/* Sticky Footer */}
      <div className="px-6 py-4 border-t border-black/8 bg-white flex flex-wrap items-center justify-between gap-3 shrink-0">
        <div className="flex items-center gap-2 text-[12px] font-semibold text-[#9A5B04]">
          <AlertTriangle className="w-4 h-4 shrink-0" />
          <span>{t('export.personalDataNote')}</span>
        </div>

        <div className="flex items-center gap-2.5">
          {exportingPct !== null && (
            <span className="text-[12px] font-bold text-[#1D6B39] tabular-nums">
              {t('export.exporting', { pct: exportingPct })}
            </span>
          )}
          {onClose && (
            <button
              type="button"
              onClick={onClose}
              className="min-h-[44px] px-5 rounded-full bg-[#EEF2EE] text-[13px] font-bold text-[#151A18] cursor-pointer"
            >
              {t('schedule.cancel')}
            </button>
          )}
          <button
            type="button"
            disabled={selectedIds.size === 0 || exportingPct !== null}
            onClick={handleExport}
            className="pill-btn-black min-h-[44px] px-6 text-[14px] inline-flex items-center gap-2 disabled:opacity-40 cursor-pointer"
          >
            <Download className="w-4 h-4" />
            <span>{t('export.exportBtn', { count: selectedIds.size })}</span>
          </button>
        </div>
      </div>
    </div>
  );
}

export function PatientExportModal({
  open,
  initialFormat,
  onClose,
}: {
  open: boolean;
  initialFormat: 'pdf' | 'csv';
  onClose: () => void;
}) {
  const [fmt, setFmt] = useState<'pdf' | 'csv'>(initialFormat);
  useEffect(() => {
    setFmt(initialFormat);
  }, [initialFormat, open]);

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 bg-[#151A18]/50 backdrop-blur-xs flex items-center justify-center p-4"
      onClick={onClose}
    >
      <div
        className="w-full max-w-[880px] h-[640px] max-h-[90vh] rounded-[24px] overflow-hidden shadow-[0_24px_64px_rgba(21,26,24,0.24)] border border-black/10"
        onClick={(e) => e.stopPropagation()}
      >
        <PatientExportContent
          format={fmt}
          onFormatChange={setFmt}
          onClose={onClose}
          isModal
        />
      </div>
    </div>
  );
}

export function PatientExportPage() {
  const navigate = useNavigate();
  const [params, setParams] = useSearchParams();
  const rawFmt = params.get('format');
  const format: 'pdf' | 'csv' = rawFmt === 'csv' ? 'csv' : 'pdf';
  const { t } = useI18n();

  return (
    <div className="space-y-4">
      <div className="flex items-center gap-3">
        <button
          type="button"
          onClick={() => navigate('/app/doctor/patients')}
          className="w-10 h-10 rounded-full bg-white border border-black/10 flex items-center justify-center cursor-pointer"
          aria-label={t('common.back')}
        >
          <ArrowLeft className="w-4 h-4" />
        </button>
        <h1 className="text-[24px] font-bold text-[#151A18]">
          {format === 'pdf' ? t('export.titlePdf') : t('export.titleCsv')}
        </h1>
      </div>

      <div className="soft-card overflow-hidden h-[calc(100vh-190px)] min-h-[560px]">
        <PatientExportContent
          format={format}
          onFormatChange={(next) => setParams({ format: next })}
          onClose={() => navigate('/app/doctor/patients')}
        />
      </div>
    </div>
  );
}
