import { useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import {
  AlertTriangle,
  Camera,
  Check,
  Download,
  FileText,
  Loader2,
  Pencil,
  Plus,
  RotateCcw,
  RotateCw,
  Trash2,
  Upload,
  ZoomIn,
  ZoomOut,
  RefreshCw,
} from 'lucide-react';
import { SoftModal } from '../../components/ui/ToastAndModal';
import { CoachMark } from '../../components/ui/CoachMark';
import { DosageScheduleBadge } from '../../components/ui/VoiceAndDosage';
import { useAppStore } from '../../store/useAppStore';
import { FastRegisterDrawer } from '../../components/patients/FastRegisterDrawer';
import { apiUrl } from '../../lib/api';
import {
  ACCEPTED_DOC_EXTENSIONS,
  fileToBase64,
  formatBytes,
  isHeicOrTiff,
  resolveFileDisplayUrl,
  storeOriginalFile,
  triggerOriginalDownload,
} from '../../lib/fileStorage';
import { useI18n } from '../../i18n';
import {
  BoundingBox,
  DocumentType,
  FileMeta,
  ParsedDocumentFields,
  Patient,
  RoleId,
} from '../../types';

interface QueuedFile {
  id: string;
  name: string;
  meta: FileMeta;
  displayUrl: string;
  status: 'parsing' | 'ready' | 'error';
  parsed?: ParsedDocumentFields;
  errorMsg?: string;
  editedFields: string[];
}

function emptyParsedStub(fileName: string): ParsedDocumentFields {
  return {
    documentType: 'other',
    confidence: 0,
    qualityNote: 'Not read yet',
    patient: { name: '', age: '', sex: '', phone: '', id: '' },
    hospital: '',
    doctor: { name: '', speciality: '' },
    date: '16 Dec',
    reason: fileName,
    diagnoses: [],
    allergies: [],
    medicines: [],
    labs: [],
    vitals: { bp: '', sugar: '', weight: '', spo2: '' },
    followUpDate: '',
    notes: '',
    fieldConfidence: {},
    fieldBoxes: {},
  };
}

async function parseFileViaApi(
  meta: FileMeta,
  fileObj: File | null,
  preferredLanguage: string
): Promise<ParsedDocumentFields> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 25000);
  try {
    const body: Record<string, unknown> = {
      mimeType: meta.mimeType,
      preferredLanguage,
    };
    if (meta.storage === 'server') {
      body.fileId = meta.id;
    } else if (fileObj) {
      body.base64Data = await fileToBase64(fileObj);
    }

    const res = await fetch(apiUrl('/parse-document'), {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
      credentials: 'include',
      signal: controller.signal,
    });
    const payload = await res.json();
    if (!res.ok) {
      const detail =
        typeof payload?.detail === 'string'
          ? payload.detail
          : typeof payload?.error === 'string'
            ? payload.error
            : '';
      throw new Error(
        detail.includes('GEMINI_API_KEY')
          ? 'GEMINI_API_KEY is not configured in backend/.env.'
          : detail || 'Could not read document.'
      );
    }
    return payload.data as ParsedDocumentFields;
  } finally {
    clearTimeout(timer);
  }
}

interface DocumentScanWorkspaceProps {
  patientId?: string;
  docIdToConfirm?: string;
  uploaderRole: RoleId;
  onDone?: () => void;
  onPatientUpload?: (
    originalMeta: FileMeta,
    parsed: ParsedDocumentFields,
    options?: { additionalFiles?: FileMeta[]; failedRead?: boolean }
  ) => void;
  onAutofillRegistration?: (parsed: ParsedDocumentFields) => void;
  onSwitchPatient?: (pat: Patient) => void;
  onCreateNewFromScan?: (parsed: ParsedDocumentFields) => void;
}

export function DocumentScanWorkspace({
  patientId,
  docIdToConfirm,
  uploaderRole,
  onDone,
  onPatientUpload,
  onAutofillRegistration,
  onSwitchPatient,
  onCreateNewFromScan,
}: DocumentScanWorkspaceProps) {
  const navigate = useNavigate();
  const { t, language } = useI18n();
  const {
    patients,
    activeHospitalName,
    activeUserName,
    applyConfirmedVisit,
    confirmDocument,
    pushToast,
  } = useAppStore();

  const fileInputRef = useRef<HTMLInputElement>(null);
  const videoRef = useRef<HTMLVideoElement>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const rawFilesRef = useRef<Map<string, File>>(new Map());

  const [queue, setQueue] = useState<QueuedFile[]>([]);
  const [activeQueueId, setActiveQueueId] = useState<string>('');
  const [cameraOpen, setCameraOpen] = useState(false);
  const [cameraError, setCameraError] = useState('');
  const [zoom, setZoom] = useState(1);
  const [rotation, setRotation] = useState(0);
  const [activeFieldPath, setActiveFieldPath] = useState<string | null>(null);

  const [includePatient, setIncludePatient] = useState(true);
  const [includeFindings, setIncludeFindings] = useState(true);
  const [includeMeds, setIncludeMeds] = useState(true);
  const [includeLabs, setIncludeLabs] = useState(true);

  const [targetPatientId, setTargetPatientId] = useState(patientId || '');

  useEffect(() => {
    if (!docIdToConfirm) return;
    for (const p of patients) {
      const found = p.documents.find((d) => d.id === docIdToConfirm);
      if (found) {
        setTargetPatientId(p.id);
        resolveFileDisplayUrl(found.originalMeta).then((url) => {
          setQueue([
            {
              id: found.id,
              name: found.originalMeta.fileName || found.title,
              meta: found.originalMeta,
              displayUrl: url,
              status: found.status === 'not_read' ? 'error' : 'ready',
              parsed: structuredClone(found.parsedFields),
              editedFields: found.editedFields || [],
            },
          ]);
          setActiveQueueId(found.id);
        });
        break;
      }
    }
  }, [docIdToConfirm, patients]);

  useEffect(() => {
    return () => {
      streamRef.current?.getTracks().forEach((tr) => tr.stop());
    };
  }, []);

  const activeItem = queue.find((q) => q.id === activeQueueId) || queue[0] || null;
  const activeParsed = activeItem?.parsed;
  const activeBox: BoundingBox | null =
    activeFieldPath && activeParsed?.fieldBoxes
      ? activeParsed.fieldBoxes[activeFieldPath] || null
      : null;

  const updateActiveParsed = (next: ParsedDocumentFields, editedFieldPath?: string) => {
    if (!activeItem) return;
    setQueue((prev) =>
      prev.map((q) =>
        q.id === activeItem.id
          ? {
              ...q,
              parsed: next,
              editedFields:
                editedFieldPath && !q.editedFields.includes(editedFieldPath)
                  ? [...q.editedFields, editedFieldPath]
                  : q.editedFields,
            }
          : q
      )
    );
  };

  const processFiles = async (files: FileList | File[]) => {
    const arr = Array.from(files);
    if (arr.length === 0) return;

    const newEntries: Array<{ entry: QueuedFile; file: File }> = [];
    for (const file of arr) {
      let meta: FileMeta;
      try {
        meta = await storeOriginalFile(
          file,
          activeUserName || uploaderRole,
          undefined,
          targetPatientId || undefined
        );
      } catch (error: unknown) {
        pushToast(
          error instanceof Error ? `Upload failed: ${error.message}` : 'Upload failed.',
          'err'
        );
        continue;
      }
      const displayUrl = await resolveFileDisplayUrl(meta);
      const qId = `q-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
      rawFilesRef.current.set(qId, file);
      newEntries.push({
        file,
        entry: {
          id: qId,
          name: meta.fileName,
          meta,
          displayUrl,
          status: uploaderRole === 'staff' ? 'ready' : 'parsing',
          parsed: uploaderRole === 'staff' ? emptyParsedStub(meta.fileName) : undefined,
          editedFields: [],
        },
      });
    }

    setQueue((prev) => [...prev, ...newEntries.map((x) => x.entry)]);
    setActiveQueueId(newEntries[0].entry.id);

    // Staff uploads originals only (no clinical parsing shown to staff)
    if (uploaderRole === 'staff') {
      pushToast(t('scan.originalKept'), 'ok');
      return;
    }

    for (const { entry, file } of newEntries) {
      try {
        const parsed = await parseFileViaApi(entry.meta, file, language);
        setQueue((prev) =>
          prev.map((q) =>
            q.id === entry.id ? { ...q, status: 'ready', parsed } : q
          )
        );
      } catch (err: unknown) {
        const msg = err instanceof Error ? err.message : t('errors.parseFailed');
        setQueue((prev) =>
          prev.map((q) =>
            q.id === entry.id ? { ...q, status: 'error', errorMsg: msg } : q
          )
        );
      }
    }
  };

  const retryActiveParse = async () => {
    if (!activeItem) return;
    setQueue((prev) =>
      prev.map((q) => (q.id === activeItem.id ? { ...q, status: 'parsing', errorMsg: undefined } : q))
    );
    try {
      const file = rawFilesRef.current.get(activeItem.id) || null;
      const parsed = await parseFileViaApi(activeItem.meta, file, language);
      setQueue((prev) =>
        prev.map((q) => (q.id === activeItem.id ? { ...q, status: 'ready', parsed } : q))
      );
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : t('errors.parseFailed');
      setQueue((prev) =>
        prev.map((q) => (q.id === activeItem.id ? { ...q, status: 'error', errorMsg: msg } : q))
      );
    }
  };

  const startCamera = async () => {
    setCameraError('');
    setCameraOpen(true);
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: 'environment' },
      });
      streamRef.current = stream;
      if (videoRef.current) {
        videoRef.current.srcObject = stream;
      }
    } catch {
      setCameraError('Camera not available. Please choose a file.');
    }
  };

  const stopCamera = () => {
    streamRef.current?.getTracks().forEach((tr) => tr.stop());
    streamRef.current = null;
    setCameraOpen(false);
  };

  const captureCameraFrame = async () => {
    if (!videoRef.current) return;
    const canvas = document.createElement('canvas');
    canvas.width = videoRef.current.videoWidth || 1280;
    canvas.height = videoRef.current.videoHeight || 960;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.drawImage(videoRef.current, 0, 0, canvas.width, canvas.height);
    stopCamera();

    const blob = await new Promise<Blob | null>((resolve) =>
      canvas.toBlob(resolve, 'image/jpeg', 0.92)
    );
    if (!blob) return;
    const file = new File([blob], `camera-scan-${Date.now()}.jpg`, { type: 'image/jpeg' });
    await processFiles([file]);
  };

  const matchedPatient = useMemo(() => {
    if (!activeParsed) return null;
    const docPhone = activeParsed.patient.phone.replace(/\D/g, '').slice(-10);
    const docName = activeParsed.patient.name.trim().toLowerCase();
    return (
      patients.find(
        (p) =>
          (docPhone.length >= 8 &&
            p.phone.replace(/\D/g, '').slice(-10) === docPhone) ||
          (docName && p.healthCard.name.toLowerCase() === docName)
      ) || null
    );
  }, [activeParsed, patients]);

  const currentOpenPatient = patients.find((p) => p.id === targetPatientId) || null;
  const mismatchPatient =
    matchedPatient && currentOpenPatient && matchedPatient.id !== currentOpenPatient.id
      ? matchedPatient
      : null;

  const isLowConf = (path: string) => {
    const score = activeParsed?.fieldConfidence?.[path];
    return typeof score === 'number' && score < 0.75;
  };

  const handleSaveOriginalOnly = () => {
    if (!activeItem) return;
    const extraMetas = queue.filter((q) => q.id !== activeItem.id).map((q) => q.meta);
    const stub = emptyParsedStub(activeItem.meta.fileName);

    if (uploaderRole === 'patient' && onPatientUpload) {
      onPatientUpload(activeItem.meta, stub, { additionalFiles: extraMetas, failedRead: true });
      if (onDone) onDone();
      return;
    }

    const finalPatId = targetPatientId || patients[0]?.id;
    if (!finalPatId) {
      pushToast('Select a patient first', 'warn');
      return;
    }

    useAppStore.getState().uploadPatientDocument(finalPatId, activeItem.meta, stub, {
      additionalFiles: extraMetas,
      failedRead: true,
    });
    pushToast(t('scan.originalKept'), 'ok');
    if (onDone) onDone();
    else if (uploaderRole === 'staff') navigate('/app/staff/home');
    else navigate(`/app/doctor/patient/${finalPatId}`);
  };

  const handleConfirmSave = () => {
    if (!activeItem || !activeParsed) return;
    const extraMetas = queue.filter((q) => q.id !== activeItem.id).map((q) => q.meta);

    if (uploaderRole === 'staff') {
      handleSaveOriginalOnly();
      return;
    }

    if (onAutofillRegistration) {
      onAutofillRegistration(activeParsed);
      return;
    }

    if (uploaderRole === 'patient' && onPatientUpload) {
      onPatientUpload(activeItem.meta, activeParsed, { additionalFiles: extraMetas });
      if (onDone) onDone();
      return;
    }

    const finalPatId = targetPatientId || matchedPatient?.id || patients[0]?.id;
    if (!finalPatId) {
      pushToast('Select or create a patient first', 'warn');
      return;
    }

    const sanitized: ParsedDocumentFields = {
      ...activeParsed,
      diagnoses: includeFindings ? activeParsed.diagnoses : [],
      medicines: includeMeds ? activeParsed.medicines : [],
      labs: includeLabs ? activeParsed.labs : [],
    };

    if (docIdToConfirm) {
      confirmDocument(finalPatId, docIdToConfirm, sanitized, activeItem.editedFields);
      pushToast(t('common.save'), 'ok');
    } else {
      applyConfirmedVisit(
        finalPatId,
        {
          date: sanitized.date || '16 Dec',
          hospitalName: sanitized.hospital || activeHospitalName,
          doctorName: sanitized.doctor.name || activeUserName || 'Doctor',
          doctorSpeciality: sanitized.doctor.speciality || 'General Medicine',
          reason: sanitized.reason || 'Scanned document',
          whatWasFound: sanitized.diagnoses.join(', ') || 'Document added',
          testsDone: sanitized.labs,
          treatmentGiven: sanitized.notes || 'Saved from scan',
          medicinesChanged: sanitized.medicines.map((m) => ({
            name: m.name,
            dose: m.dose,
            frequency: m.frequency,
            durationDays: m.durationDays || 7,
            forWhat: m.forWhat || sanitized.diagnoses[0] || 'Treatment',
            action: m.action || 'new',
          })),
          followUpDate: sanitized.followUpDate || undefined,
          attachedDocumentIds: [],
          vitalsRecorded: sanitized.vitals,
        },
        {
          originalMeta: activeItem.meta,
          additionalFiles: extraMetas,
          parsedFields: sanitized,
          newAllergies: includePatient ? sanitized.allergies : [],
          editedFields: activeItem.editedFields,
        }
      );
      pushToast(t('common.save'), 'ok');
    }

    if (onDone) onDone();
    else navigate(`/app/doctor/patient/${finalPatId}`);
  };

  const isPdf = activeItem?.meta.mimeType === 'application/pdf';
  const unviewable = activeItem
    ? isHeicOrTiff(activeItem.meta.mimeType, activeItem.meta.fileName)
    : false;

  return (
    <div className="space-y-5">
      <input
        ref={fileInputRef}
        type="file"
        accept={ACCEPTED_DOC_EXTENSIONS}
        multiple
        onChange={(e) => {
          if (e.target.files) void processFiles(e.target.files);
          e.target.value = '';
        }}
        className="hidden"
      />

      {queue.length === 0 && !cameraOpen && (
        <div
          onDragOver={(e) => e.preventDefault()}
          onDrop={(e) => {
            e.preventDefault();
            if (e.dataTransfer.files) void processFiles(e.dataTransfer.files);
          }}
          className="soft-card p-12 border-2 border-dashed border-black/15 text-center space-y-5"
        >
          <div className="w-16 h-16 mx-auto rounded-full bg-[#E3F5E8] text-[#1D6B39] flex items-center justify-center">
            <Upload className="w-8 h-8" />
          </div>
          <div>
            <div className="text-[20px] font-bold text-[#151A18]">
              {t('scan.dropPrompt')}
            </div>
            <div className="text-[13px] text-[#65706A] mt-1">
              {t('scan.supportedFormats')} · {t('scan.originalKept')}
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-center gap-3">
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              className="pill-btn-black px-6 inline-flex items-center gap-2 text-[15px] soft-focus cursor-pointer"
            >
              <Upload className="w-4 h-4" />
              <span>{t('patient.uploadPhoto')}</span>
            </button>

            <button
              type="button"
              onClick={startCamera}
              className="min-h-[48px] px-6 rounded-full bg-[#E9F2EC] hover:bg-[#DCEBDD] text-[#1D6B39] font-bold text-[15px] inline-flex items-center gap-2 soft-focus cursor-pointer"
            >
              <Camera className="w-4 h-4" />
              <span>Camera</span>
            </button>
          </div>
        </div>
      )}

      {cameraOpen && (
        <div className="soft-card p-6 space-y-4 text-center">
          {cameraError ? (
            <div className="p-4 rounded-[16px] bg-[#FEE2E2] text-[#B42318] font-semibold">
              {cameraError}
            </div>
          ) : (
            <video
              ref={videoRef}
              autoPlay
              playsInline
              className="w-full max-h-[420px] rounded-[18px] bg-black object-contain mx-auto"
            />
          )}
          <div className="flex items-center justify-center gap-3">
            <button
              type="button"
              onClick={stopCamera}
              className="min-h-[48px] px-6 rounded-full bg-[#EEF2EE] font-semibold text-[14px] cursor-pointer"
            >
              {t('common.cancel')}
            </button>
            {!cameraError && (
              <button
                type="button"
                onClick={captureCameraFrame}
                className="pill-btn-black px-7 text-[15px] cursor-pointer"
              >
                Capture
              </button>
            )}
          </div>
        </div>
      )}

      {activeItem && (
        <div className="space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <span className="rounded-full bg-[#151A18] text-white px-3 py-1 text-xs font-bold">
                {t('common.original')}
              </span>
              {uploaderRole !== 'staff' && (
                <span className="rounded-full bg-[#C6F432] text-[#151A18] px-3 py-1 text-xs font-bold">
                  {t('common.systemCopy')}
                </span>
              )}
              <span className="text-xs text-[#65706A] tabular-nums">
                {formatBytes(activeItem.meta.size)} · SHA {activeItem.meta.sha256.slice(0, 8)}…
              </span>
            </div>
            <CoachMark id="scan-confirm" text={t('doctor.coachScanConfirm')} />
          </div>

          <div className={`grid grid-cols-12 gap-6 items-start`}>
            {/* LEFT: UNTOUCHED ORIGINAL */}
            <div
              className={`col-span-12 ${
                uploaderRole === 'staff' ? '' : 'lg:col-span-5'
              } soft-card p-5 space-y-4`}
            >
              {queue.length > 1 && (
                <div className="flex flex-wrap gap-2">
                  {queue.map((q) => (
                    <button
                      key={q.id}
                      type="button"
                      onClick={() => setActiveQueueId(q.id)}
                      className={`px-3 py-1.5 rounded-full text-[12px] font-bold truncate max-w-[160px] cursor-pointer ${
                        q.id === activeItem.id
                          ? 'bg-[#151A18] text-white'
                          : 'bg-[#EEF2EE] text-[#65706A]'
                      }`}
                    >
                      {q.name}
                    </button>
                  ))}
                </div>
              )}

              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => setZoom((z) => Math.min(2.4, +(z + 0.2).toFixed(1)))}
                    className="w-9 h-9 rounded-full bg-[#F3F6F3] flex items-center justify-center cursor-pointer"
                    aria-label={t('common.zoomIn')}
                  >
                    <ZoomIn className="w-4 h-4" />
                  </button>
                  <button
                    type="button"
                    onClick={() => setZoom((z) => Math.max(0.6, +(z - 0.2).toFixed(1)))}
                    className="w-9 h-9 rounded-full bg-[#F3F6F3] flex items-center justify-center cursor-pointer"
                    aria-label={t('common.zoomOut')}
                  >
                    <ZoomOut className="w-4 h-4" />
                  </button>
                  <button
                    type="button"
                    onClick={() => setRotation((r) => (r + 90) % 360)}
                    className="w-9 h-9 rounded-full bg-[#F3F6F3] flex items-center justify-center cursor-pointer"
                    aria-label={t('common.rotate')}
                  >
                    <RotateCw className="w-4 h-4" />
                  </button>
                  <button
                    type="button"
                    onClick={() => triggerOriginalDownload(activeItem.meta)}
                    className="w-9 h-9 rounded-full bg-[#151A18] text-white flex items-center justify-center cursor-pointer"
                    aria-label={t('common.download')}
                  >
                    <Download className="w-4 h-4" />
                  </button>
                </div>
                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  className="text-[13px] font-bold text-[#1D6B39] cursor-pointer"
                >
                  + {t('scan.addMoreFiles')}
                </button>
              </div>

              <div className="h-[440px] rounded-[18px] bg-[#F6F9F6] border border-black/8 overflow-auto flex items-center justify-center p-3">
                {isPdf && activeItem.displayUrl ? (
                  <iframe
                    src={activeItem.displayUrl}
                    title={activeItem.name}
                    className="w-full h-full border-0 rounded-[14px]"
                  />
                ) : unviewable ? (
                  <div className="text-center space-y-2 p-6">
                    <FileText className="w-12 h-12 mx-auto text-[#151A18]" />
                    <div className="text-[14px] font-bold">{activeItem.name}</div>
                    <div className="text-xs text-[#65706A]">{t('scan.originalKept')}</div>
                  </div>
                ) : activeItem.displayUrl ? (
                  <div
                    className="relative inline-block transition-transform duration-150"
                    style={{ transform: `scale(${zoom}) rotate(${rotation}deg)` }}
                  >
                    <img
                      src={activeItem.displayUrl}
                      alt={activeItem.name}
                      className="max-w-full max-h-[400px] object-contain rounded-lg"
                    />
                    {activeBox && (
                      <div
                        className="absolute pointer-events-none border-2 border-[#151A18] bg-[#C6F432]/30 rounded"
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
                  <FileText className="w-12 h-12 text-[#65706A]" />
                )}
              </div>

              {uploaderRole === 'staff' && (
                <div className="flex items-center justify-between pt-2">
                  <span className="text-xs font-semibold text-[#5A655F]">
                    {t('doctor.staffOnlyOriginal')}
                  </span>
                  <button
                    type="button"
                    onClick={handleSaveOriginalOnly}
                    className="pill-btn-black px-6 text-sm cursor-pointer"
                  >
                    {t('scan.saveOriginalOnly')}
                  </button>
                </div>
              )}
            </div>

            {/* RIGHT: SYSTEM COPY (Hidden for staff) */}
            {uploaderRole !== 'staff' && (
              <div className="col-span-12 lg:col-span-7 soft-card p-6 space-y-5">
                {activeItem.status === 'parsing' && (
                  <div className="py-16 text-center space-y-4">
                    <Loader2 className="w-10 h-10 mx-auto text-[#1D6B39] animate-spin" />
                    <div className="text-[18px] font-bold text-[#151A18]">
                      {t('scan.reading')}
                    </div>
                    <div className="max-w-sm mx-auto space-y-2.5 pt-2">
                      <div className="h-4 rounded-full bg-[#EEF2EE] animate-pulse" />
                      <div className="h-4 rounded-full bg-[#EEF2EE] animate-pulse w-3/4 mx-auto" />
                    </div>
                  </div>
                )}

                {activeItem.status === 'error' && (
                  <div className="space-y-4 py-6">
                    <div className="p-4 rounded-[18px] bg-amber-50 border border-amber-200 text-amber-900 flex items-start gap-3">
                      <AlertTriangle className="w-5 h-5 shrink-0 mt-0.5" />
                      <div className="text-[14px] font-semibold">
                        {activeItem.errorMsg || t('errors.parseFailed')}
                      </div>
                    </div>
                    <div className="flex flex-wrap gap-3">
                      <button
                        type="button"
                        onClick={retryActiveParse}
                        className="min-h-[48px] px-5 rounded-full bg-[#EEF2EE] font-semibold text-[14px] inline-flex items-center gap-2 cursor-pointer"
                      >
                        <RefreshCw className="w-4 h-4" />
                        <span>{t('common.readAgain')}</span>
                      </button>
                      <button
                        type="button"
                        onClick={handleSaveOriginalOnly}
                        className="pill-btn-black px-6 text-[14px] cursor-pointer"
                      >
                        {t('scan.saveOriginalOnly')}
                      </button>
                    </div>
                  </div>
                )}

                {activeItem.status === 'ready' && activeParsed && (
                  <div className="space-y-4">
                    <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-black/6">
                      <div className="text-[19px] font-bold text-[#151A18]">
                        {activeParsed.documentType.replace('_', ' ')} ·{' '}
                        {activeParsed.doctor.name || activeParsed.hospital || t('common.systemCopy')} ·{' '}
                        {activeParsed.date || '16 Dec'}
                      </div>
                      {activeParsed.detectedLanguage && (
                        <span className="px-2.5 py-0.5 rounded-full bg-[#EEF4EA] text-[#151A18] text-xs font-bold uppercase">
                          {activeParsed.detectedLanguage}
                        </span>
                      )}
                    </div>

                    {uploaderRole !== 'patient' && !onAutofillRegistration && (
                      <div className="soft-subcard p-3.5 flex flex-wrap items-center justify-between gap-3">
                        {mismatchPatient ? (
                          <>
                            <span className="text-[13px] font-bold text-[#9A5B04]">
                              Matches {mismatchPatient.healthCard.name}. Switch?
                            </span>
                            <button
                              type="button"
                              onClick={() => {
                                setTargetPatientId(mismatchPatient.id);
                                onSwitchPatient?.(mismatchPatient);
                              }}
                              className="px-3.5 py-1.5 rounded-full bg-[#151A18] text-white text-[12px] font-bold cursor-pointer"
                            >
                              Switch
                            </button>
                          </>
                        ) : matchedPatient ? (
                          <span className="text-[13px] font-bold text-[#1D6B39]">
                            {matchedPatient.healthCard.name}
                          </span>
                        ) : (
                          <>
                            <span className="text-[13px] font-semibold text-[#65706A]">
                              New patient
                            </span>
                            {onCreateNewFromScan && (
                              <button
                                type="button"
                                onClick={() => onCreateNewFromScan(activeParsed)}
                                className="px-3.5 py-1.5 rounded-full bg-[#151A18] text-white text-[12px] font-bold cursor-pointer"
                              >
                                {t('doctor.newPatient')}
                              </button>
                            )}
                          </>
                        )}
                      </div>
                    )}

                    <div className="flex flex-wrap gap-1.5">
                      {(
                        [
                          'prescription',
                          'lab_report',
                          'consult_slip',
                          'discharge_summary',
                          'id_card',
                          'other',
                        ] as DocumentType[]
                      ).map((dt) => (
                        <button
                          key={dt}
                          type="button"
                          onClick={() =>
                            updateActiveParsed(
                              { ...activeParsed, documentType: dt },
                              'documentType'
                            )
                          }
                          className={`px-3 py-1 rounded-full text-[12px] font-semibold cursor-pointer ${
                            activeParsed.documentType === dt
                              ? 'bg-[#151A18] text-white'
                              : 'bg-[#EEF2EE] text-[#65706A]'
                          }`}
                        >
                          {dt.replace('_', ' ')}
                        </button>
                      ))}
                    </div>

                    <div className="p-3.5 rounded-[18px] bg-[#F6F9F6] space-y-2.5">
                      <div className="flex items-center justify-between">
                        <span className="text-[13px] font-bold text-[#151A18]">
                          {t('common.patient')} & {t('common.hospital')}
                        </span>
                        <label className="inline-flex items-center gap-1.5 text-[12px] font-semibold">
                          <input
                            type="checkbox"
                            checked={includePatient}
                            onChange={(e) => setIncludePatient(e.target.checked)}
                          />
                          Include
                        </label>
                      </div>
                      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                        <input
                          type="text"
                          value={activeParsed.patient.name}
                          onFocus={() => setActiveFieldPath('patient.name')}
                          onChange={(e) =>
                            updateActiveParsed(
                              {
                                ...activeParsed,
                                patient: { ...activeParsed.patient, name: e.target.value },
                              },
                              'patient.name'
                            )
                          }
                          placeholder={t('common.patient')}
                          className={`px-3 py-2 text-[13px] rounded-[12px] border ${
                            isLowConf('patient.name')
                              ? 'bg-[#FEF3C7] border-[#F59E0B]'
                              : 'bg-white border-black/10'
                          }`}
                        />
                        <input
                          type="text"
                          value={activeParsed.patient.phone}
                          onFocus={() => setActiveFieldPath('patient.phone')}
                          onChange={(e) =>
                            updateActiveParsed(
                              {
                                ...activeParsed,
                                patient: { ...activeParsed.patient, phone: e.target.value },
                              },
                              'patient.phone'
                            )
                          }
                          placeholder="Phone"
                          className="px-3 py-2 text-[13px] rounded-[12px] bg-white border border-black/10"
                        />
                        <input
                          type="text"
                          value={activeParsed.hospital}
                          onFocus={() => setActiveFieldPath('hospital')}
                          onChange={(e) =>
                            updateActiveParsed(
                              { ...activeParsed, hospital: e.target.value },
                              'hospital'
                            )
                          }
                          placeholder={t('common.hospital')}
                          className="px-3 py-2 text-[13px] rounded-[12px] bg-white border border-black/10"
                        />
                        <input
                          type="text"
                          value={activeParsed.doctor.name}
                          onFocus={() => setActiveFieldPath('doctor.name')}
                          onChange={(e) =>
                            updateActiveParsed(
                              {
                                ...activeParsed,
                                doctor: { ...activeParsed.doctor, name: e.target.value },
                              },
                              'doctor.name'
                            )
                          }
                          placeholder={t('common.doctor')}
                          className="px-3 py-2 text-[13px] rounded-[12px] bg-white border border-black/10"
                        />
                      </div>
                    </div>

                    <div className="p-3.5 rounded-[18px] bg-[#F6F9F6] space-y-2.5">
                      <div className="flex items-center justify-between">
                        <span className="text-[13px] font-bold text-[#151A18]">
                          {t('common.illness')}
                        </span>
                        <label className="inline-flex items-center gap-1.5 text-[12px] font-semibold">
                          <input
                            type="checkbox"
                            checked={includeFindings}
                            onChange={(e) => setIncludeFindings(e.target.checked)}
                          />
                          Include
                        </label>
                      </div>
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                        <input
                          type="text"
                          value={activeParsed.reason}
                          onFocus={() => setActiveFieldPath('reason')}
                          onChange={(e) =>
                            updateActiveParsed(
                              { ...activeParsed, reason: e.target.value },
                              'reason'
                            )
                          }
                          placeholder="Why came"
                          className="px-3 py-2 text-[13px] rounded-[12px] bg-white border border-black/10"
                        />
                        <input
                          type="text"
                          value={activeParsed.diagnoses.join(', ')}
                          onChange={(e) =>
                            updateActiveParsed(
                              {
                                ...activeParsed,
                                diagnoses: e.target.value
                                  .split(',')
                                  .map((s) => s.trim())
                                  .filter(Boolean),
                              },
                              'diagnoses'
                            )
                          }
                          placeholder="What was found"
                          className="px-3 py-2 text-[13px] rounded-[12px] bg-white border border-black/10"
                        />
                      </div>
                    </div>

                    <div className="p-3.5 rounded-[18px] bg-[#F6F9F6] space-y-2">
                      <div className="flex items-center justify-between">
                        <span className="text-[13px] font-bold text-[#151A18]">
                          {t('common.medicine')} ({activeParsed.medicines.length})
                        </span>
                        <div className="flex items-center gap-3">
                          <button
                            type="button"
                            onClick={() =>
                              updateActiveParsed({
                                ...activeParsed,
                                medicines: [
                                  ...activeParsed.medicines,
                                  {
                                    name: '',
                                    dose: '500 mg',
                                    frequency: '1-0-1',
                                    durationDays: 5,
                                    instructions: 'After food',
                                    forWhat: '',
                                    action: 'new',
                                  },
                                ],
                              })
                            }
                            className="text-[12px] font-bold text-[#1D6B39] inline-flex items-center gap-1 cursor-pointer"
                          >
                            <Plus className="w-3.5 h-3.5" /> Add
                          </button>
                          <label className="inline-flex items-center gap-1.5 text-[12px] font-semibold">
                            <input
                              type="checkbox"
                              checked={includeMeds}
                              onChange={(e) => setIncludeMeds(e.target.checked)}
                            />
                            Include
                          </label>
                        </div>
                      </div>

                      {activeParsed.medicines.map((med, i) => (
                        <div
                          key={i}
                          onClick={() => setActiveFieldPath(`medicines.${i}`)}
                          className={`space-y-1.5 p-2.5 rounded-[12px] border ${
                            isLowConf(`medicines.${i}`)
                              ? 'bg-[#FEF3C7] border-[#F59E0B]'
                              : 'bg-white border-black/8'
                          }`}
                        >
                          <div className="grid grid-cols-12 gap-1.5 items-center">
                            <div className="col-span-4 flex items-center gap-1">
                              {(isLowConf(`medicines.${i}`) ||
                                activeItem.editedFields.includes(`medicines.${i}`)) && (
                                <Pencil className="w-3 h-3 text-[#9A5B04] shrink-0" />
                              )}
                              <input
                                type="text"
                                value={med.name}
                                onChange={(e) => {
                                  const next = [...activeParsed.medicines];
                                  next[i] = { ...med, name: e.target.value };
                                  updateActiveParsed(
                                    { ...activeParsed, medicines: next },
                                    `medicines.${i}`
                                  );
                                }}
                                placeholder="Name"
                                className="w-full text-[13px] font-semibold focus:outline-none"
                              />
                            </div>
                            <input
                              type="text"
                              value={med.dose}
                              onChange={(e) => {
                                const next = [...activeParsed.medicines];
                                next[i] = { ...med, dose: e.target.value };
                                updateActiveParsed(
                                  { ...activeParsed, medicines: next },
                                  `medicines.${i}`
                                );
                              }}
                              placeholder="Dose"
                              className="col-span-3 text-[13px] focus:outline-none"
                            />
                            <input
                              type="text"
                              value={med.frequency}
                              onChange={(e) => {
                                const next = [...activeParsed.medicines];
                                next[i] = { ...med, frequency: e.target.value };
                                updateActiveParsed(
                                  { ...activeParsed, medicines: next },
                                  `medicines.${i}`
                                );
                              }}
                              placeholder="1-0-1"
                              className="col-span-2 text-[13px] focus:outline-none"
                            />
                            <select
                              value={med.action}
                              onChange={(e) => {
                                const next = [...activeParsed.medicines];
                                next[i] = {
                                  ...med,
                                  action: e.target.value as 'new' | 'continue' | 'stop' | 'change',
                                };
                                updateActiveParsed(
                                  { ...activeParsed, medicines: next },
                                  `medicines.${i}`
                                );
                              }}
                              className="col-span-2 text-[11px] font-bold bg-transparent"
                            >
                              <option value="new">new</option>
                              <option value="continue">keep</option>
                              <option value="stop">stop</option>
                              <option value="change">edit</option>
                            </select>
                            <button
                              type="button"
                              onClick={() =>
                                updateActiveParsed({
                                  ...activeParsed,
                                  medicines: activeParsed.medicines.filter((_, idx) => idx !== i),
                                })
                              }
                              className="col-span-1 flex items-center justify-center text-[#B42318] cursor-pointer"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </div>
                          <DosageScheduleBadge
                            frequency={med.frequency}
                            durationDays={med.durationDays}
                            instructions={med.instructions}
                          />
                        </div>
                      ))}
                    </div>

                    {activeParsed.labs.length > 0 && (
                      <div className="p-3.5 rounded-[18px] bg-[#F6F9F6] space-y-2">
                        <div className="flex items-center justify-between">
                          <span className="text-[13px] font-bold text-[#151A18]">
                            {t('nav.reports')}
                          </span>
                          <label className="inline-flex items-center gap-1.5 text-[12px] font-semibold">
                            <input
                              type="checkbox"
                              checked={includeLabs}
                              onChange={(e) => setIncludeLabs(e.target.checked)}
                            />
                            Include
                          </label>
                        </div>
                        <div className="flex flex-wrap gap-2">
                          {activeParsed.labs.map((l, idx) => (
                            <button
                              type="button"
                              key={idx}
                              onClick={() => setActiveFieldPath(`labs.${idx}`)}
                              className={`px-3 py-1 rounded-full text-[12px] font-bold cursor-pointer ${
                                l.flag === 'normal'
                                  ? 'bg-[#E3F5E8] text-[#1D6B39]'
                                  : 'bg-[#FEE2E2] text-[#B42318]'
                              }`}
                            >
                              {l.name}: {l.value} {l.unit}
                            </button>
                          ))}
                        </div>
                      </div>
                    )}

                    <div className="pt-3 border-t border-black/6 flex items-center justify-end gap-3">
                      <button
                        type="button"
                        onClick={() => {
                          setQueue([]);
                          setZoom(1);
                          setRotation(0);
                          setActiveFieldPath(null);
                        }}
                        className="min-h-[48px] px-6 rounded-full bg-[#EEF2EE] hover:bg-[#E2EAE3] text-[14px] font-semibold text-[#151A18] inline-flex items-center gap-2 soft-focus cursor-pointer"
                      >
                        <RotateCcw className="w-4 h-4" />
                        <span>{t('scan.retake')}</span>
                      </button>
                      <button
                        type="button"
                        onClick={handleConfirmSave}
                        className="pill-btn-black px-7 inline-flex items-center gap-2 text-[15px] soft-focus cursor-pointer"
                      >
                        <Check className="w-4 h-4" />
                        <span>{t('common.confirmSave')}</span>
                      </button>
                    </div>
                  </div>
                )}
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}

export function DocumentScanModal({
  open,
  onClose,
  patientId,
  uploaderRole,
  onPatientUpload,
  onAutofillRegistration,
}: {
  open: boolean;
  onClose: () => void;
  patientId?: string;
  uploaderRole: RoleId;
  onPatientUpload?: (
    originalMeta: FileMeta,
    parsed: ParsedDocumentFields,
    options?: { additionalFiles?: FileMeta[]; failedRead?: boolean }
  ) => void;
  onAutofillRegistration?: (parsed: ParsedDocumentFields) => void;
}) {
  const { t } = useI18n();
  return (
    <SoftModal
      open={open}
      onClose={onClose}
      title={t('scan.title')}
      maxWidthClass="max-w-5xl"
    >
      <DocumentScanWorkspace
        patientId={patientId}
        uploaderRole={uploaderRole}
        onDone={onClose}
        onPatientUpload={onPatientUpload}
        onAutofillRegistration={onAutofillRegistration}
      />
    </SoftModal>
  );
}

export function StandaloneScanPage({ uploaderRole }: { uploaderRole: RoleId }) {
  const { docId } = useParams<{ docId?: string }>();
  const navigate = useNavigate();
  const { t } = useI18n();
  const { pushToast } = useAppStore();
  const [registerOpen, setRegisterOpen] = useState(false);
  const [prefill, setPrefill] = useState<{
    name?: string;
    phone?: string;
    age?: string;
    sex?: 'Male' | 'Female' | 'Other';
  }>();

  return (
    <div className="space-y-5">
      <h1 className="text-[28px] font-bold text-[#151A18] tracking-tight">
        {docId ? t('doctor.waitingConfirmation') : t('scan.title')}
      </h1>
      <DocumentScanWorkspace
        docIdToConfirm={docId}
        uploaderRole={uploaderRole}
        onCreateNewFromScan={(parsed) => {
          setPrefill({
            name: parsed.patient.name,
            phone: parsed.patient.phone,
            age: parsed.patient.age,
            sex:
              parsed.patient.sex === 'Male' ||
              parsed.patient.sex === 'Female' ||
              parsed.patient.sex === 'Other'
                ? parsed.patient.sex
                : undefined,
          });
          setRegisterOpen(true);
        }}
        onDone={() =>
          navigate(uploaderRole === 'staff' ? '/app/staff/home' : '/app/doctor/home')
        }
      />

      <FastRegisterDrawer
        open={registerOpen}
        onClose={() => setRegisterOpen(false)}
        prefill={prefill}
        onCreated={(pat) => {
          pushToast(t('doctor.newPatient'), 'ok');
          if (uploaderRole === 'doctor') {
            navigate(`/app/doctor/patient/${pat.id}`);
          } else {
            navigate('/app/staff/home');
          }
        }}
        onOpenExisting={(pat) => {
          if (uploaderRole === 'doctor') {
            navigate(`/app/doctor/patient/${pat.id}`);
          }
        }}
      />
    </div>
  );
}
