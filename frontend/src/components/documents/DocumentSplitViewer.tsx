import React, { useEffect, useMemo, useState } from 'react';
import {
  ZoomIn,
  ZoomOut,
  RotateCw,
  Maximize2,
  Minimize2,
  Download,
  Flag,
  Pencil,
  Eye,
  FileText,
  RefreshCw,
  CheckCircle2,
  AlertTriangle,
  ShieldAlert,
  Check,
  X,
  Crosshair,
} from 'lucide-react';
import type { BoundingBox, FileMeta, HealthDocument, RoleId } from '../../types';
import {
  formatBytes,
  isHeicOrTiff,
  resolveFileDisplayUrl,
  triggerOriginalDownload,
} from '../../lib/fileStorage';
import { useAppStore } from '../../store/useAppStore';
import { apiUrl } from '../../lib/api';
import { transliterateDrug, useI18n } from '../../i18n';
import { DosageScheduleBadge, ListenButton, TranslatedText } from '../ui/VoiceAndDosage';
import { CoachMark } from '../ui/CoachMark';

interface DocumentSplitViewerProps {
  patientId: string;
  doc: HealthDocument;
  viewerRole: RoleId;
  onClose?: () => void;
  compact?: boolean;
}

export const OriginalThumbnailBadge: React.FC<{
  doc: HealthDocument;
  onClick?: () => void;
}> = ({ doc, onClick }) => {
  const { t } = useI18n();
  const [thumbUrl, setThumbUrl] = useState('');

  useEffect(() => {
    let alive = true;
    resolveFileDisplayUrl(doc.originalMeta).then((u) => {
      if (alive) setThumbUrl(u);
    });
    return () => {
      alive = false;
    };
  }, [doc.originalMeta]);

  const isPdf = doc.originalMeta.mimeType === 'application/pdf';
  const unviewable = isHeicOrTiff(doc.originalMeta.mimeType, doc.originalMeta.fileName);
  const notRead = doc.status === 'not_read';
  const openFlags = (doc.fieldFlags || []).filter((f) => !f.resolved).length;

  return (
    <button
      type="button"
      onClick={onClick}
      className="soft-card p-3 text-start hover:border-[#151A18]/25 transition-all cursor-pointer flex flex-col gap-3 w-full"
    >
      <div className="relative w-full h-36 rounded-2xl overflow-hidden bg-[#F2F6F1] border border-[#151A18]/6 flex items-center justify-center">
        {thumbUrl && !isPdf && !unviewable ? (
          <img
            src={thumbUrl}
            alt={doc.title}
            className="w-full h-full object-cover"
            loading="lazy"
          />
        ) : (
          <div className="flex flex-col items-center gap-1.5 text-[#5A655F]">
            <FileText className="h-9 w-9" />
            <span className="text-[11px] font-semibold uppercase">
              {isPdf ? `PDF · ${doc.originalMeta.pageCount}p` : doc.originalMeta.mimeType.split('/')[1] || 'FILE'}
            </span>
          </div>
        )}
        <span className="absolute top-2 start-2 rounded-full bg-white/95 px-2.5 py-0.5 text-[10px] font-bold text-[#151A18] border border-[#151A18]/10">
          {t('common.original')}
        </span>
        {openFlags > 0 && (
          <span className="absolute top-2 end-2 rounded-full bg-amber-400 px-2 py-0.5 text-[10px] font-bold text-[#151A18]">
            {openFlags}
          </span>
        )}
      </div>

      <div className="space-y-1">
        <div className="text-sm font-bold text-[#151A18] leading-snug">{doc.title}</div>
        <div className="text-xs text-[#65706A]">
          {doc.hospitalName} · {doc.date}
        </div>
        <div className="flex flex-wrap items-center gap-1.5 pt-1">
          {notRead ? (
            <span className="rounded-full bg-amber-100 text-amber-900 px-2.5 py-0.5 text-[11px] font-semibold">
              {t('common.notReadYet')}
            </span>
          ) : (
            <span className="rounded-full bg-[#E9F8B8] text-[#151A18] px-2.5 py-0.5 text-[11px] font-semibold">
              {t('common.systemCopyReady')}
            </span>
          )}
          {doc.status === 'waiting_confirmation' && (
            <span className="rounded-full bg-amber-100 text-amber-900 px-2.5 py-0.5 text-[11px] font-semibold">
              {t('common.notCheckedYet')}
            </span>
          )}
        </div>
      </div>
    </button>
  );
};

export const DocumentSplitViewer: React.FC<DocumentSplitViewerProps> = ({
  patientId,
  doc,
  viewerRole,
  onClose,
  compact = false,
}) => {
  const { t, language } = useI18n();
  const logOriginalView = useAppStore((s) => s.logOriginalView);
  const flagDocumentMismatch = useAppStore((s) => s.flagDocumentMismatch);
  const resolveDocumentFlag = useAppStore((s) => s.resolveDocumentFlag);
  const editSystemCopyField = useAppStore((s) => s.editSystemCopyField);
  const updateDocumentParsed = useAppStore((s) => s.updateDocumentParsed);
  const pushToast = useAppStore((s) => s.pushToast);

  const allFiles: FileMeta[] = useMemo(
    () => [doc.originalMeta, ...(doc.additionalFiles || [])],
    [doc.originalMeta, doc.additionalFiles]
  );

  const [activeFileIdx, setActiveFileIdx] = useState(0);
  const [activePage, setActivePage] = useState(1);
  const [displayUrl, setDisplayUrl] = useState('');
  const [zoom, setZoom] = useState(1);
  const [rotation, setRotation] = useState(0);
  const [fullscreen, setFullscreen] = useState(false);
  const [activeFieldPath, setActiveFieldPath] = useState<string | null>(null);
  const [retrying, setRetrying] = useState(false);
  const [editingPath, setEditingPath] = useState<string | null>(null);
  const [editValue, setEditValue] = useState('');

  const activeFile = allFiles[activeFileIdx] || doc.originalMeta;

  useEffect(() => {
    logOriginalView(patientId, doc.id, doc.title);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [doc.id, patientId]);

  useEffect(() => {
    let alive = true;
    resolveFileDisplayUrl(activeFile).then((u) => {
      if (alive) setDisplayUrl(u);
    });
    return () => {
      alive = false;
    };
  }, [activeFile]);

  // Hospital administrators are blocked from viewing clinical documents.
  if (viewerRole === 'hospital_admin') {
    return (
      <div className="soft-card p-8 flex flex-col items-center justify-center text-center gap-3">
        <ShieldAlert className="h-10 w-10 text-amber-600" />
        <p className="text-base font-bold text-[#151A18]">{t('doctor.adminNoDocs')}</p>
      </div>
    );
  }

  const isStaffOnly = viewerRole === 'staff';
  const isDoctor = viewerRole === 'doctor';
  const isPdf = activeFile.mimeType === 'application/pdf';
  const isUnsupportedPreview = isHeicOrTiff(activeFile.mimeType, activeFile.fileName);

  const activeBox: BoundingBox | null = activeFieldPath
    ? doc.parsedFields.fieldBoxes?.[activeFieldPath] || null
    : null;

  const focusField = (fieldPath: string) => {
    setActiveFieldPath(fieldPath);
    const box = doc.parsedFields.fieldBoxes?.[fieldPath];
    if (box && box.page >= 1) {
      setActivePage(box.page);
    }
  };

  const handleFlag = (fieldPath: string, fieldLabel: string) => {
    flagDocumentMismatch(patientId, doc.id, fieldPath, fieldLabel);
    pushToast(t('scan.flagMismatchSent'), 'warn');
  };

  const startEdit = (fieldPath: string, currentVal: string) => {
    setEditingPath(fieldPath);
    setEditValue(currentVal);
  };

  const commitEdit = (fieldPath: string, oldVal: string) => {
    if (!editValue.trim() || editValue === oldVal) {
      setEditingPath(null);
      return;
    }
    const nextVal = editValue.trim();
    editSystemCopyField(patientId, doc.id, fieldPath, oldVal, nextVal, (parsed) => {
      const next = structuredClone(parsed);
      if (fieldPath === 'hospital') next.hospital = nextVal;
      else if (fieldPath === 'date') next.date = nextVal;
      else if (fieldPath === 'doctor.name') next.doctor.name = nextVal;
      else if (fieldPath === 'reason') next.reason = nextVal;
      else if (fieldPath === 'vitals.bp') next.vitals.bp = nextVal;
      else if (fieldPath.startsWith('labs.')) {
        const idx = Number(fieldPath.split('.')[1]);
        if (next.labs[idx]) next.labs[idx].value = nextVal;
      }
      return next;
    });
    setEditingPath(null);
    pushToast(t('common.save'), 'ok');
  };

  const handleReadAgain = async () => {
    setRetrying(true);
    try {
      const res = await fetch(apiUrl('/parse-document'), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify({
          fileId: activeFile.storage === 'server' ? activeFile.id : undefined,
          mimeType: activeFile.mimeType,
          preferredLanguage: language,
        }),
      });
      const json = await res.json();
      if (!res.ok) {
        const detail =
          typeof json.detail === 'string'
            ? json.detail
            : typeof json.error === 'string'
              ? json.error
              : '';
        pushToast(
          detail.includes('GEMINI_API_KEY') ? t('errors.noApiKey') : t('errors.parseFailed'),
          'err'
        );
        return;
      }
      updateDocumentParsed(patientId, doc.id, json.data, 'waiting_confirmation');
      pushToast(t('common.systemCopyReady'), 'ok');
    } catch {
      pushToast(t('errors.parseFailed'), 'err');
    } finally {
      setRetrying(false);
    }
  };

  const isEdited = (path: string) => Boolean(doc.editedFields?.includes(path));
  const fieldFlag = (path: string) => (doc.fieldFlags || []).find((f) => f.fieldPath === path && !f.resolved);

  const summarySpeech = [
    doc.title,
    doc.parsedFields.hospital,
    doc.parsedFields.doctor.name,
    ...doc.parsedFields.labs.map((l) => `${l.name} ${l.value} ${l.unit}`),
    ...doc.parsedFields.medicines.map((m) => `${m.name} ${m.dose}`),
  ]
    .filter(Boolean)
    .join('. ');

  const wrapperClass = fullscreen
    ? 'fixed inset-0 z-50 bg-[#EEF2EC] p-4 lg:p-6 overflow-auto'
    : 'w-full';

  return (
    <div className={wrapperClass}>
      {/* Top status bar */}
      <div className="flex flex-wrap items-center justify-between gap-3 mb-3">
        <div className="flex flex-wrap items-center gap-2">
          <span className="rounded-full bg-[#151A18] text-white px-3 py-1 text-xs font-bold">
            {t('common.original')}
          </span>
          {!isStaffOnly && (
            <span className="rounded-full bg-[#C6F432] text-[#151A18] px-3 py-1 text-xs font-bold">
              {t('common.systemCopy')}
            </span>
          )}
          {doc.checkedBy ? (
            <span className="inline-flex items-center gap-1 rounded-full bg-[#E9F5EB] text-[#1D5430] px-3 py-1 text-xs font-semibold">
              <CheckCircle2 className="h-3.5 w-3.5" />
              {t('common.checkedBy', { name: doc.checkedBy, date: doc.checkedAt || doc.date })}
            </span>
          ) : (
            <span className="inline-flex items-center gap-1 rounded-full bg-amber-100 text-amber-900 px-3 py-1 text-xs font-semibold">
              <AlertTriangle className="h-3.5 w-3.5" />
              {doc.status === 'not_read' ? t('common.notReadYet') : t('common.notCheckedYet')}
            </span>
          )}
          {!isStaffOnly && doc.systemCopyVersion && (
            <span className="rounded-full bg-white border border-[#151A18]/10 px-2.5 py-1 text-xs font-semibold text-[#5A655F]">
              {t('common.version', { ver: doc.systemCopyVersion })}
            </span>
          )}
        </div>

        <div className="flex items-center gap-2">
          {!isStaffOnly && <ListenButton text={summarySpeech} />}
          <CoachMark id="split-compare" text={t('doctor.coachSplitCompare')} />
          {onClose && (
            <button
              type="button"
              onClick={onClose}
              aria-label={t('common.close')}
              className="inline-flex items-center justify-center w-9 h-9 rounded-full bg-white border border-[#151A18]/12 hover:bg-[#151A18] hover:text-white transition-colors cursor-pointer"
            >
              <X className="h-4 w-4" />
            </button>
          )}
        </div>
      </div>

      {/* Side-by-side Split Grid */}
      <div className={`grid grid-cols-1 ${isStaffOnly ? '' : 'lg:grid-cols-12'} gap-4`}>
        {/* LEFT: UNTOUCHED ORIGINAL */}
        <div
          className={`${isStaffOnly ? '' : 'lg:col-span-6'} soft-card p-4 flex flex-col gap-3`}
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <div className="text-xs font-bold uppercase tracking-wide text-[#5A655F]">
                {t('common.original')} · {activeFile.fileName}
              </div>
              <div className="text-[11px] text-[#65706A] tabular-nums">
                {formatBytes(activeFile.size)} · SHA {activeFile.sha256.slice(0, 10)}…
                {activeFile.pageCount > 1 ? ` · ${t('common.pages', { count: activeFile.pageCount })}` : ''}
              </div>
            </div>

            <div className="flex items-center gap-1">
              <button
                type="button"
                onClick={() => setZoom((z) => Math.max(0.6, +(z - 0.2).toFixed(1)))}
                title={t('common.zoomOut')}
                className="w-8 h-8 rounded-full bg-[#F2F6F1] hover:bg-[#E2EBE0] flex items-center justify-center cursor-pointer"
              >
                <ZoomOut className="h-4 w-4" />
              </button>
              <button
                type="button"
                onClick={() => setZoom((z) => Math.min(2.6, +(z + 0.2).toFixed(1)))}
                title={t('common.zoomIn')}
                className="w-8 h-8 rounded-full bg-[#F2F6F1] hover:bg-[#E2EBE0] flex items-center justify-center cursor-pointer"
              >
                <ZoomIn className="h-4 w-4" />
              </button>
              <button
                type="button"
                onClick={() => setRotation((r) => (r + 90) % 360)}
                title={t('common.rotate')}
                className="w-8 h-8 rounded-full bg-[#F2F6F1] hover:bg-[#E2EBE0] flex items-center justify-center cursor-pointer"
              >
                <RotateCw className="h-4 w-4" />
              </button>
              <button
                type="button"
                onClick={() => setFullscreen((f) => !f)}
                title={t('common.fullscreen')}
                className="w-8 h-8 rounded-full bg-[#F2F6F1] hover:bg-[#E2EBE0] flex items-center justify-center cursor-pointer"
              >
                {fullscreen ? <Minimize2 className="h-4 w-4" /> : <Maximize2 className="h-4 w-4" />}
              </button>
              <button
                type="button"
                onClick={() => triggerOriginalDownload(activeFile)}
                title={t('common.download')}
                className="w-8 h-8 rounded-full bg-[#151A18] text-white hover:opacity-85 flex items-center justify-center cursor-pointer"
              >
                <Download className="h-4 w-4" />
              </button>
            </div>
          </div>

          <div
            className={`relative rounded-2xl bg-[#F4F7F3] border border-[#151A18]/8 overflow-auto flex items-center justify-center ${
              compact ? 'min-h-[280px] max-h-[380px]' : 'min-h-[380px] max-h-[580px]'
            }`}
          >
            {isPdf && displayUrl ? (
              <iframe
                src={`${displayUrl}#page=${activePage}`}
                title={activeFile.fileName}
                className="w-full h-[500px] border-0 rounded-2xl"
              />
            ) : isUnsupportedPreview ? (
              <div className="p-8 text-center space-y-3">
                <FileText className="h-12 w-12 mx-auto text-[#5A655F]" />
                <p className="text-sm font-semibold text-[#151A18]">{activeFile.fileName}</p>
                <button
                  type="button"
                  onClick={() => triggerOriginalDownload(activeFile)}
                  className="pill-btn-black px-5 text-sm cursor-pointer inline-flex items-center gap-2"
                >
                  <Download className="h-4 w-4" />
                  {t('common.download')}
                </button>
              </div>
            ) : displayUrl ? (
              <div
                className="relative inline-block transition-transform duration-150 origin-center"
                style={{ transform: `scale(${zoom}) rotate(${rotation}deg)` }}
              >
                <img
                  src={displayUrl}
                  alt={doc.title}
                  className="max-w-full h-auto block rounded-xl"
                />
                {activeBox && activeBox.page === activePage && (
                  <div
                    className="absolute pointer-events-none rounded-lg border-2 border-[#151A18] bg-[#C6F432]/30 transition-all"
                    style={{
                      left: `${activeBox.x / 10}%`,
                      top: `${activeBox.y / 10}%`,
                      width: `${activeBox.w / 10}%`,
                      height: `${activeBox.h / 10}%`,
                    }}
                  />
                )}
              </div>
            ) : (
              <div className="text-xs text-[#65706A] p-8">{t('common.original')}</div>
            )}
          </div>

          {/* Multi-file or multi-page thumbnail strip */}
          {(allFiles.length > 1 || activeFile.pageCount > 1) && (
            <div className="flex flex-wrap items-center gap-2 pt-1">
              {allFiles.map((f, idx) => (
                <button
                  key={f.id}
                  type="button"
                  onClick={() => {
                    setActiveFileIdx(idx);
                    setActivePage(1);
                  }}
                  className={`px-3 py-1.5 rounded-full text-xs font-semibold cursor-pointer border ${
                    idx === activeFileIdx
                      ? 'bg-[#151A18] text-white border-[#151A18]'
                      : 'bg-white text-[#151A18] border-[#151A18]/12'
                  }`}
                >
                  {f.fileName.slice(0, 20)}
                </button>
              ))}
              {activeFile.pageCount > 1 &&
                Array.from({ length: activeFile.pageCount }, (_, i) => i + 1).map((pg) => (
                  <button
                    key={pg}
                    type="button"
                    onClick={() => setActivePage(pg)}
                    className={`w-8 h-8 rounded-full text-xs font-bold cursor-pointer border ${
                      pg === activePage
                        ? 'bg-[#C6F432] text-[#151A18] border-[#151A18]/20'
                        : 'bg-white text-[#5A655F] border-[#151A18]/12'
                    }`}
                  >
                    {pg}
                  </button>
                ))}
            </div>
          )}

          {isStaffOnly && (
            <div className="rounded-xl bg-[#F6F9F6] border border-[#151A18]/8 px-3 py-2 text-xs font-semibold text-[#5A655F] flex items-center gap-2">
              <Eye className="h-4 w-4" />
              {t('doctor.staffOnlyOriginal')}
            </div>
          )}
        </div>

        {/* RIGHT: SYSTEM COPY (Hidden for Staff) */}
        {!isStaffOnly && (
          <div className="lg:col-span-6 soft-card p-4 flex flex-col gap-3">
            <div className="flex items-center justify-between gap-2">
              <div className="text-xs font-bold uppercase tracking-wide text-[#5A655F]">
                {t('common.systemCopy')}
              </div>
              {doc.status === 'not_read' && (
                <button
                  type="button"
                  onClick={handleReadAgain}
                  disabled={retrying}
                  className="pill-btn-black px-4 text-xs min-h-[36px] inline-flex items-center gap-1.5 cursor-pointer"
                >
                  <RefreshCw className={`h-3.5 w-3.5 ${retrying ? 'animate-spin' : ''}`} />
                  {t('common.readAgain')}
                </button>
              )}
            </div>

            {doc.status === 'not_read' ? (
              <div className="rounded-2xl bg-amber-50 border border-amber-200 p-6 text-center space-y-3 my-auto">
                <AlertTriangle className="h-8 w-8 text-amber-600 mx-auto" />
                <p className="text-sm font-bold text-amber-900">{t('common.notReadYet')}</p>
                <button
                  type="button"
                  onClick={handleReadAgain}
                  disabled={retrying}
                  className="pill-btn-black px-5 text-sm inline-flex items-center gap-2 cursor-pointer"
                >
                  <RefreshCw className={`h-4 w-4 ${retrying ? 'animate-spin' : ''}`} />
                  {t('common.readAgain')}
                </button>
              </div>
            ) : (
              <div className="space-y-3 overflow-auto max-h-[580px] pe-1">
                {/* Key metadata fields */}
                {[
                  { path: 'hospital', label: t('common.hospital'), value: doc.parsedFields.hospital || doc.hospitalName },
                  { path: 'doctor.name', label: t('common.doctor'), value: doc.parsedFields.doctor.name || doc.doctorName },
                  { path: 'date', label: t('nav.visits'), value: doc.parsedFields.date || doc.date },
                  { path: 'vitals.bp', label: t('patient.bp'), value: doc.parsedFields.vitals.bp },
                ]
                  .filter((f) => Boolean(f.value))
                  .map((field) => {
                    const hasBox = Boolean(doc.parsedFields.fieldBoxes?.[field.path]);
                    const flag = fieldFlag(field.path);
                    const isSelected = activeFieldPath === field.path;
                    const isEditing = editingPath === field.path;

                    return (
                      <div
                        key={field.path}
                        onClick={() => !isEditing && focusField(field.path)}
                        className={`rounded-2xl border p-3 transition-all cursor-pointer ${
                          flag
                            ? 'bg-amber-50 border-amber-300'
                            : isSelected
                            ? 'bg-[#F0FCD0] border-[#151A18]'
                            : 'bg-[#F6F9F6] border-[#151A18]/6 hover:border-[#151A18]/20'
                        }`}
                      >
                        <div className="flex items-start justify-between gap-2">
                          <div className="space-y-0.5 flex-1 min-w-0">
                            <div className="flex items-center gap-1.5 text-[11px] font-bold uppercase text-[#65706A]">
                              <span>{field.label}</span>
                              {isEdited(field.path) && (
                                <span
                                  className="inline-flex items-center gap-0.5 text-[#151A18]"
                                  title={t('common.edited')}
                                >
                                  <Pencil className="h-3 w-3" />
                                </span>
                              )}
                              {hasBox && <Crosshair className="h-3 w-3 text-[#4F7D5B]" />}
                            </div>
                            {isEditing ? (
                              <div className="flex items-center gap-2 pt-1">
                                <input
                                  value={editValue}
                                  onChange={(e) => setEditValue(e.target.value)}
                                  onClick={(e) => e.stopPropagation()}
                                  className="soft-input px-2.5 py-1 text-sm flex-1"
                                  autoFocus
                                />
                                <button
                                  type="button"
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    commitEdit(field.path, field.value);
                                  }}
                                  className="w-7 h-7 rounded-full bg-[#151A18] text-white flex items-center justify-center cursor-pointer"
                                >
                                  <Check className="h-3.5 w-3.5" />
                                </button>
                              </div>
                            ) : (
                              <div className="text-sm font-bold text-[#151A18] break-words">
                                {field.value}
                              </div>
                            )}
                          </div>

                          <div className="flex items-center gap-1 shrink-0">
                            {isDoctor && !isEditing && (
                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  startEdit(field.path, field.value);
                                }}
                                title={t('common.edited')}
                                className="w-7 h-7 rounded-full bg-white border border-[#151A18]/10 flex items-center justify-center hover:bg-[#151A18] hover:text-white cursor-pointer"
                              >
                                <Pencil className="h-3 w-3" />
                              </button>
                            )}
                            {flag ? (
                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  if (isDoctor) resolveDocumentFlag(patientId, doc.id, flag.id);
                                }}
                                className="rounded-full bg-amber-400 text-[#151A18] px-2.5 py-1 text-[10px] font-bold cursor-pointer"
                              >
                                {t('common.flagged')}
                              </button>
                            ) : (
                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  handleFlag(field.path, field.label);
                                }}
                                className="inline-flex items-center gap-1 rounded-full bg-white border border-[#151A18]/12 px-2 py-1 text-[10px] font-semibold text-[#5A655F] hover:text-amber-800 hover:border-amber-400 cursor-pointer"
                              >
                                <Flag className="h-3 w-3" />
                                {t('common.looksWrong')}
                              </button>
                            )}
                          </div>
                        </div>
                      </div>
                    );
                  })}

                {/* Reason / Finding */}
                {doc.parsedFields.reason && (
                  <div
                    onClick={() => focusField('reason')}
                    className="rounded-2xl bg-[#F6F9F6] border border-[#151A18]/6 p-3 cursor-pointer"
                  >
                    <div className="text-[11px] font-bold uppercase text-[#65706A]">
                      {t('common.illness')}
                    </div>
                    <div className="text-sm font-semibold text-[#151A18] pt-0.5">
                      <TranslatedText
                        text={doc.parsedFields.reason}
                        sourceLanguage={doc.parsedFields.detectedLanguage || 'en'}
                      />
                    </div>
                  </div>
                )}

                {/* Lab Values with "view on original" icon */}
                {doc.parsedFields.labs.length > 0 && (
                  <div className="space-y-2">
                    <div className="text-[11px] font-bold uppercase text-[#65706A] px-1">
                      {t('nav.reports')}
                    </div>
                    {doc.parsedFields.labs.map((lab, idx) => {
                      const path = `labs.${idx}`;
                      const flag = fieldFlag(path);
                      const active = activeFieldPath === path;
                      return (
                        <div
                          key={`${lab.name}-${idx}`}
                          onClick={() => focusField(path)}
                          className={`rounded-2xl border p-3 flex items-center justify-between gap-2 cursor-pointer transition-all ${
                            flag
                              ? 'bg-amber-50 border-amber-300'
                              : active
                              ? 'bg-[#F0FCD0] border-[#151A18]'
                              : 'bg-[#F6F9F6] border-[#151A18]/6 hover:border-[#151A18]/20'
                          }`}
                        >
                          <div>
                            <div className="text-sm font-bold text-[#151A18] flex items-center gap-1.5">
                              {lab.name}
                              {isEdited(path) && <Pencil className="h-3 w-3" />}
                            </div>
                            <div className="text-xs text-[#65706A] tabular-nums">
                              Ref {lab.refRange}
                            </div>
                          </div>

                          <div className="flex items-center gap-2">
                            <span
                              className={`rounded-full px-2.5 py-1 text-xs font-bold tabular-nums ${
                                lab.flag === 'high'
                                  ? 'bg-amber-100 text-amber-900'
                                  : lab.flag === 'low'
                                  ? 'bg-red-100 text-red-900'
                                  : 'bg-[#E9F8B8] text-[#151A18]'
                              }`}
                            >
                              {lab.value} {lab.unit}
                            </span>
                            <button
                              type="button"
                              title={t('common.viewOnOriginal')}
                              onClick={(e) => {
                                e.stopPropagation();
                                focusField(path);
                              }}
                              className="w-7 h-7 rounded-full bg-white border border-[#151A18]/12 flex items-center justify-center hover:bg-[#C6F432] cursor-pointer"
                            >
                              <Eye className="h-3.5 w-3.5" />
                            </button>
                            <button
                              type="button"
                              title={t('common.looksWrong')}
                              onClick={(e) => {
                                e.stopPropagation();
                                handleFlag(path, lab.name);
                              }}
                              className="w-7 h-7 rounded-full bg-white border border-[#151A18]/12 flex items-center justify-center hover:border-amber-400 hover:text-amber-800 cursor-pointer"
                            >
                              <Flag className="h-3 w-3" />
                            </button>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}

                {/* Medicines */}
                {doc.parsedFields.medicines.length > 0 && (
                  <div className="space-y-2">
                    <div className="text-[11px] font-bold uppercase text-[#65706A] px-1">
                      {t('common.medicine')}
                    </div>
                    {doc.parsedFields.medicines.map((med, idx) => {
                      const path = `medicines.${idx}`;
                      const translit = transliterateDrug(med.name, language);
                      const active = activeFieldPath === path;
                      const flag = fieldFlag(path);
                      return (
                        <div
                          key={`${med.name}-${idx}`}
                          onClick={() => focusField(path)}
                          className={`rounded-2xl border p-3 space-y-2 cursor-pointer transition-all ${
                            flag
                              ? 'bg-amber-50 border-amber-300'
                              : active
                              ? 'bg-[#F0FCD0] border-[#151A18]'
                              : 'bg-[#F6F9F6] border-[#151A18]/6 hover:border-[#151A18]/20'
                          }`}
                        >
                          <div className="flex items-start justify-between gap-2">
                            <div>
                              <div className="text-sm font-bold text-[#151A18] flex flex-wrap items-center gap-1.5">
                                <span>{med.name}</span>
                                {translit && (
                                  <span className="text-xs font-medium text-[#5A655F]">
                                    ({translit})
                                  </span>
                                )}
                                <span className="text-xs font-semibold text-[#5A655F] tabular-nums">
                                  · {med.dose}
                                </span>
                                {isEdited(path) && <Pencil className="h-3 w-3" />}
                              </div>
                            </div>
                            <div className="flex items-center gap-1.5">
                              <span
                                className={`rounded-full px-2 py-0.5 text-[10px] font-bold uppercase ${
                                  med.action === 'stop'
                                    ? 'bg-red-100 text-red-900'
                                    : med.action === 'new'
                                    ? 'bg-[#E9F8B8] text-[#151A18]'
                                    : 'bg-white text-[#5A655F] border border-[#151A18]/10'
                                }`}
                              >
                                {med.action}
                              </span>
                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  handleFlag(path, med.name);
                                }}
                                title={t('common.looksWrong')}
                                className="w-6 h-6 rounded-full bg-white border border-[#151A18]/10 flex items-center justify-center hover:border-amber-400 cursor-pointer"
                              >
                                <Flag className="h-3 w-3" />
                              </button>
                            </div>
                          </div>
                          <DosageScheduleBadge
                            frequency={med.frequency}
                            durationDays={med.durationDays}
                            instructions={med.instructions}
                          />
                        </div>
                      );
                    })}
                  </div>
                )}

                {/* System copy edit history */}
                {doc.systemVersionHistory && doc.systemVersionHistory.length > 0 && (
                  <div className="rounded-2xl bg-white border border-[#151A18]/8 p-3 space-y-1.5">
                    <div className="text-[11px] font-bold uppercase text-[#65706A]">
                      {t('patient.recentChanges')}
                    </div>
                    {doc.systemVersionHistory.slice(0, 3).map((h) => (
                      <div key={h.version} className="text-xs text-[#4A554F]">
                        <span className="font-semibold">{t('common.version', { ver: h.version })}</span>{' '}
                        · {h.editedBy} · {h.oldValue} → <span className="font-semibold">{h.newValue}</span>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
};
