import { useEffect, useMemo, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import {
  AlertTriangle,
  ArrowDown,
  ArrowLeft,
  ArrowUp,
  Camera,
  Check,
  ChevronDown,
  Clock,
  Download,
  Flag,
  Lock,
  Plus,
  Search,
  ShieldAlert,
} from 'lucide-react';
import { useAppStore } from '../../store/useAppStore';
import { transliterateDrug, useI18n } from '../../i18n';
import {
  AvatarCircle,
  SegmentedToggle,
  StatusChip,
} from '../../components/ui/Primitives';
import { SoftModal } from '../../components/ui/ToastAndModal';
import { FastRegisterDrawer } from '../../components/patients/FastRegisterDrawer';
import { DocumentScanModal } from '../scanner/DocumentScanModal';
import {
  DocumentSplitViewer,
  OriginalThumbnailBadge,
} from '../../components/documents/DocumentSplitViewer';
import { HighlightText, RecordSearchBar } from '../../components/search/RecordSearchBar';
import { CoachMark } from '../../components/ui/CoachMark';
import { DosageScheduleBadge, TranslatedText } from '../../components/ui/VoiceAndDosage';
import {
  docToSearchableText,
  fuzzyMatchesText,
  visitIsoDate,
  visitToSearchableText,
} from '../../lib/search';
import { computePatientStatus, hasAllergyConflict } from '../../lib/patientClinical';
import { HealthDocument, Patient, PatientStatus } from '../../types';
import { PatientExportModal } from './PatientExportView';

const STATUS_RANK: Record<PatientStatus, number> = {
  urgent: 0,
  watch: 1,
  stable: 2,
};

/* ============================================================================
   1. DOCTOR PATIENTS DIRECTORY (with Export PDF/CSV dropdown)
============================================================================ */
export function DoctorPatientsPage() {
  const navigate = useNavigate();
  const {
    patients,
    activeHospitalName,
    hasHospitalAccess,
    grantHospitalAccess,
    pushToast,
  } = useAppStore();
  const { t, formatNumber } = useI18n();

  const [query, setQuery] = useState('');
  const [registerOpen, setRegisterOpen] = useState(false);
  const [consentTarget, setConsentTarget] = useState<Patient | null>(null);
  const [breakGlassMode, setBreakGlassMode] = useState(false);
  const [breakGlassReason, setBreakGlassReason] = useState('');
  const [exportMenuOpen, setExportMenuOpen] = useState(false);
  const [exportModalFmt, setExportModalFmt] = useState<'pdf' | 'csv' | null>(null);

  const sortedFiltered = useMemo(() => {
    const q = query.trim().toLowerCase();
    const list = q
      ? patients.filter(
          (p) =>
            p.healthCard.name.toLowerCase().includes(q) ||
            p.phone.toLowerCase().includes(q) ||
            p.healthId.toLowerCase().includes(q)
        )
      : patients;

    return [...list].sort((a, b) => {
      const sa = computePatientStatus(a).status;
      const sb = computePatientStatus(b).status;
      return STATUS_RANK[sa] - STATUS_RANK[sb];
    });
  }, [patients, query]);

  const openPatient = (pat: Patient) => {
    if (hasHospitalAccess(pat.id)) {
      navigate(`/app/doctor/patient/${pat.id}`);
      return;
    }
    setBreakGlassMode(false);
    setBreakGlassReason('');
    setConsentTarget(pat);
  };

  const handleBreakGlass = (e: React.FormEvent) => {
    e.preventDefault();
    if (!consentTarget || !breakGlassReason.trim()) {
      pushToast('Enter emergency reason', 'warn');
      return;
    }
    grantHospitalAccess(consentTarget.id, 'break_glass', breakGlassReason.trim());
    const id = consentTarget.id;
    setConsentTarget(null);
    pushToast('Emergency access logged', 'warn');
    navigate(`/app/doctor/patient/${id}`);
  };

  return (
    <div className="space-y-6">
      {/* Top Centered Search + 2 Big Buttons */}
      <div className="soft-card p-5 flex flex-wrap items-center justify-between gap-4">
        <div className="relative flex-1 min-w-[280px]">
          <Search className="w-5 h-5 text-[#65706A] absolute left-4 top-1/2 -translate-y-1/2" />
          <input
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder={t('doctor.globalSearch')}
            className="w-full h-12 ps-12 pe-4 rounded-full bg-[#F6F9F6] border border-black/8 text-[16px] focus:outline-none focus:border-[#151A18]"
          />
        </div>

        <div className="flex items-center gap-3 shrink-0">
          <button
            type="button"
            onClick={() => setRegisterOpen(true)}
            className="pill-btn-black px-6 inline-flex items-center gap-2 text-[15px] soft-focus"
          >
            <Plus className="w-4 h-4" />
            <span>{t('doctor.newPatient')}</span>
          </button>
          <button
            type="button"
            onClick={() => navigate('/app/doctor/scan')}
            className="min-h-[48px] px-6 rounded-full bg-[#E9F2EC] hover:bg-[#DCEBDD] text-[#1D6B39] font-bold text-[15px] inline-flex items-center gap-2 soft-focus cursor-pointer"
          >
            <Camera className="w-4 h-4" />
            <span>{t('doctor.scanDocument')}</span>
          </button>

          <div className="relative">
            <button
              type="button"
              onClick={() => setExportMenuOpen((v) => !v)}
              className="min-h-[48px] px-5 rounded-full bg-white border border-black/15 hover:bg-[#F5F8F5] text-[#151A18] font-bold text-[14px] inline-flex items-center gap-1.5 soft-focus cursor-pointer"
            >
              <Download className="w-4 h-4" />
              <span>{t('export.button')}</span>
              <ChevronDown className="w-4 h-4" />
            </button>
            {exportMenuOpen && (
              <div className="absolute end-0 top-14 w-36 bg-white rounded-[16px] border border-black/10 shadow-[0_14px_32px_rgba(21,26,24,0.14)] p-1.5 z-30 space-y-1">
                <button
                  type="button"
                  onClick={() => {
                    setExportMenuOpen(false);
                    setExportModalFmt('pdf');
                  }}
                  className="w-full px-3.5 py-2 rounded-[10px] hover:bg-[#F2F6F2] text-start text-[13px] font-bold text-[#151A18] cursor-pointer"
                >
                  {t('export.pdf')}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setExportMenuOpen(false);
                    setExportModalFmt('csv');
                  }}
                  className="w-full px-3.5 py-2 rounded-[10px] hover:bg-[#F2F6F2] text-start text-[13px] font-bold text-[#151A18] cursor-pointer"
                >
                  {t('export.csv')}
                </button>
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Today Patient Table / Grid */}
      <section className="soft-card overflow-hidden">
        <div className="px-6 py-4 border-b border-black/6 flex items-center justify-between">
          <h1 className="text-[20px] font-bold text-[#151A18]">
            {t('doctor.todaysPatients')} · {activeHospitalName}
          </h1>
          <span className="text-[14px] font-semibold text-[#65706A] tabular-nums">
            {formatNumber(sortedFiltered.length)}
          </span>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-black/6 text-[13px] font-semibold text-[#65706A] bg-[#FAFDFB]">
                <th className="py-3.5 px-6">Patient</th>
                <th className="py-3.5 px-4">Age / Sex</th>
                <th className="py-3.5 px-4">Status</th>
                <th className="py-3.5 px-4">Reason</th>
                <th className="py-3.5 px-6 text-right">Access</th>
              </tr>
            </thead>
            <tbody>
              {sortedFiltered.map((pat) => {
                const info = computePatientStatus(pat);
                const allowed = hasHospitalAccess(pat.id);
                const openFlagsCount = pat.documents.reduce(
                  (sum, d) => sum + (d.fieldFlags || []).filter((f) => !f.resolved).length,
                  0
                );
                return (
                  <tr
                    key={pat.id}
                    onClick={() => openPatient(pat)}
                    className="border-b border-black/5 hover:bg-[#F5F9F6] cursor-pointer transition-colors"
                  >
                    <td className="py-4 px-6">
                      <div className="flex items-center gap-3">
                        <AvatarCircle name={pat.healthCard.name} size="sm" />
                        <div>
                          <div className="flex items-center gap-2">
                            <span className="text-[16px] font-bold text-[#151A18]">
                              {pat.healthCard.name}
                            </span>
                            {openFlagsCount > 0 && (
                              <span className="inline-flex items-center gap-1 rounded-full bg-[#FEF3C7] text-[#9A5B04] px-2 py-0.5 text-[11px] font-bold">
                                <Flag className="w-3 h-3" />
                                {openFlagsCount}
                              </span>
                            )}
                          </div>
                          <div className="text-[13px] text-[#65706A] tabular-nums">
                            {pat.phone}
                          </div>
                        </div>
                      </div>
                    </td>
                    <td className="py-4 px-4 text-[15px] text-[#151A18] tabular-nums">
                      {formatNumber(pat.healthCard.age)} · {pat.healthCard.sex}
                    </td>
                    <td className="py-4 px-4">
                      <StatusChip status={info.status} />
                    </td>
                    <td className="py-4 px-4 text-[15px] text-[#151A18] max-w-xs truncate">
                      {info.reason}
                    </td>
                    <td className="py-4 px-6 text-end">
                      {allowed ? (
                        <span className="text-[13px] font-semibold text-[#1D6B39]">
                          {t('doctor.openFolder')}
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1.5 text-[13px] font-semibold text-[#9A5B04]">
                          <Lock className="w-3.5 h-3.5" />
                          Ask patient to allow
                        </span>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </section>

      {/* Cross-hospital Patient Consent Modal */}
      <SoftModal
        open={Boolean(consentTarget)}
        onClose={() => setConsentTarget(null)}
        title="Ask patient to allow"
        maxWidthClass="max-w-md"
      >
        {consentTarget && (
          <div className="space-y-4">
            <div className="soft-subcard p-4 flex items-center justify-between">
              <div>
                <div className="text-[17px] font-bold text-[#151A18]">
                  {consentTarget.healthCard.name}
                </div>
                <div className="text-[13px] text-[#65706A] tabular-nums">
                  {consentTarget.phone} · {consentTarget.healthId}
                </div>
              </div>
            </div>

            {!breakGlassMode ? (
              <>
                <p className="text-[13px] leading-relaxed text-[#65706A]">
                  Ask the patient to sign in and grant access from their Access page. Refresh this
                  folder after they approve it.
                </p>

                <button
                  type="button"
                  onClick={() => setBreakGlassMode(true)}
                  className="w-full text-center text-[13px] font-semibold text-[#B42318] pt-1"
                >
                  Emergency access (logged to patient)
                </button>
              </>
            ) : (
              <form onSubmit={handleBreakGlass} className="space-y-3">
                <input
                  type="text"
                  required
                  value={breakGlassReason}
                  onChange={(e) => setBreakGlassReason(e.target.value)}
                  placeholder="Emergency reason (e.g. Unconscious)"
                  className="w-full px-4 py-3 text-[15px] soft-input"
                />
                <div className="flex gap-2">
                  <button
                    type="button"
                    onClick={() => setBreakGlassMode(false)}
                    className="flex-1 min-h-[46px] rounded-full bg-[#EEF2EE] font-semibold text-[14px]"
                  >
                    Back
                  </button>
                  <button
                    type="submit"
                    className="flex-1 min-h-[46px] rounded-full bg-[#B42318] text-white font-bold text-[14px]"
                  >
                    Open Emergency
                  </button>
                </div>
              </form>
            )}
          </div>
        )}
      </SoftModal>

      <FastRegisterDrawer
        open={registerOpen}
        onClose={() => setRegisterOpen(false)}
        onCreated={(pat) => navigate(`/app/doctor/patient/${pat.id}`)}
        onOpenExisting={(pat) => openPatient(pat)}
      />

      <PatientExportModal
        open={exportModalFmt !== null}
        initialFormat={exportModalFmt || 'pdf'}
        onClose={() => setExportModalFmt(null)}
      />
    </div>
  );
}

/* ============================================================================
   2. DOCTOR PATIENT FOLDER (Sticky 3-sec Status Header + 65/35 Desktop Body)
============================================================================ */
function VitalTrendTile({
  label,
  value,
  prevValue,
}: {
  label: string;
  value: string;
  prevValue?: string;
}) {
  const numNow = parseFloat(value);
  const numPrev = prevValue ? parseFloat(prevValue) : NaN;
  const diff = !isNaN(numNow) && !isNaN(numPrev) ? numNow - numPrev : 0;

  return (
    <div className="bg-[#F6F9F6] rounded-[16px] px-4 py-2.5 border border-black/5">
      <div className="flex items-center justify-between text-[12px] font-semibold text-[#65706A]">
        <span>{label}</span>
        {diff !== 0 && (
          <span
            className={`inline-flex items-center ${
              diff > 0 ? 'text-[#B42318]' : 'text-[#1D6B39]'
            }`}
          >
            {diff > 0 ? (
              <ArrowUp className="w-3.5 h-3.5" />
            ) : (
              <ArrowDown className="w-3.5 h-3.5" />
            )}
          </span>
        )}
      </div>
      <div className="text-[24px] font-bold text-[#151A18] tabular-nums leading-tight mt-0.5">
        {value || '--'}
      </div>
    </div>
  );
}

export function PatientFolderPage() {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const {
    patients,
    activeHospitalName,
    hasHospitalAccess,
    setStatusOverride,
    addDoctorNote,
    applyConfirmedVisit,
    setChatContextPatientId,
    pushToast,
  } = useAppStore();
  const { t, language } = useI18n();

  const patient = patients.find((p) => p.id === id);

  useEffect(() => {
    if (patient?.id) {
      setChatContextPatientId(patient.id);
    }
    return () => {
      setChatContextPatientId(null);
    };
  }, [patient?.id, setChatContextPatientId]);
  const [tab, setTab] = useState<'timeline' | 'medicines' | 'reports' | 'notes'>(
    'timeline'
  );
  const [searchQuery, setSearchQuery] = useState('');
  const [sortOrder, setSortOrder] = useState<'newest' | 'oldest'>('newest');
  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo] = useState('');
  const [noteInput, setNoteInput] = useState('');
  const [scanOpen, setScanOpen] = useState(false);
  const [activeDoc, setActiveDoc] = useState<HealthDocument | null>(null);

  if (!patient) {
    return (
      <div className="soft-card p-10 text-center space-y-4">
        <div className="text-[18px] font-bold">Patient not found</div>
        <button
          type="button"
          onClick={() => navigate('/app/doctor/home')}
          className="pill-btn-black px-6 text-[15px]"
        >
          Go to patients
        </button>
      </div>
    );
  }

  if (!hasHospitalAccess(patient.id)) {
    return (
      <div className="soft-card p-10 text-center space-y-4 max-w-lg mx-auto mt-10">
        <Lock className="w-10 h-10 mx-auto text-[#9A5B04]" />
        <div className="text-[18px] font-bold text-[#151A18]">
          Patient consent is required to open this folder.
        </div>
        <button
          type="button"
          onClick={() => navigate('/app/doctor/home')}
          className="pill-btn-black px-7 text-[15px]"
        >
          Back to Today
        </button>
      </div>
    );
  }

  const hc = patient.healthCard;
  const statusInfo = computePatientStatus(patient);
  const conflict = hasAllergyConflict(patient);
  const activeMeds = patient.medicines.filter((m) => m.active);
  const stoppedMeds = patient.medicines.filter((m) => !m.active);
  const waitingDocs = patient.documents.filter(
    (d) =>
      d.status === 'waiting_confirmation' ||
      (d.fieldFlags || []).some((f) => !f.resolved)
  );
  const openFlagTotal = patient.documents.reduce(
    (sum, d) => sum + (d.fieldFlags || []).filter((f) => !f.resolved).length,
    0
  );
  const lastVisit = patient.visits[0];

  const visibleVisits = patient.visits
    .filter((v) => {
      if (!fuzzyMatchesText(searchQuery, visitToSearchableText(v, patient.documents))) {
        return false;
      }
      const iso = visitIsoDate(v);
      if (dateFrom && iso < dateFrom) return false;
      if (dateTo && iso > dateTo) return false;
      return true;
    })
    .sort((a, b) => {
      const ia = visitIsoDate(a);
      const ib = visitIsoDate(b);
      return sortOrder === 'newest' ? ib.localeCompare(ia) : ia.localeCompare(ib);
    });

  const visibleDocs = patient.documents
    .filter((d) => {
      if (!fuzzyMatchesText(searchQuery, docToSearchableText(d))) return false;
      const iso = visitIsoDate(d);
      if (dateFrom && iso < dateFrom) return false;
      if (dateTo && iso > dateTo) return false;
      return true;
    })
    .sort((a, b) => {
      const ia = visitIsoDate(a);
      const ib = visitIsoDate(b);
      return sortOrder === 'newest' ? ib.localeCompare(ia) : ia.localeCompare(ib);
    });

  const statusLabel = (st: PatientStatus) =>
    st === 'stable'
      ? t('common.stable')
      : st === 'watch'
      ? t('common.watch')
      : t('common.urgent');

  const handleStopMedicine = (medName: string, dose: string) => {
    applyConfirmedVisit(
      patient.id,
      {
        date: '16 Dec',
        hospitalName: activeHospitalName,
        doctorName: 'Dr. Ananya Rao',
        doctorSpeciality: 'General Medicine',
        reason: `Stopped ${medName}`,
        whatWasFound: 'Medicine updated',
        testsDone: [],
        treatmentGiven: `Stopped ${medName}`,
        medicinesChanged: [
          {
            name: medName,
            dose,
            frequency: '',
            durationDays: 0,
            forWhat: 'Safety / review',
            action: 'stop',
            reason: 'Stopped by doctor',
          },
        ],
        attachedDocumentIds: [],
      },
      { stopMedicineNames: [medName] }
    );
    pushToast(`Stopped ${medName}`, 'ok');
  };

  return (
    <div className="space-y-6">
      {/* STICKY FULL-WIDTH STATUS HEADER (Readable in 3 seconds without scrolling) */}
      <section className="sticky top-20 z-20 soft-card p-5 space-y-3 shadow-[0_12px_32px_rgba(21,26,24,0.08)]">
        {/* Row 1: Identity + Big Status Chip + Reason + Quick Override */}
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-3.5 min-w-0">
            <button
              type="button"
              onClick={() => navigate('/app/doctor/home')}
              className="w-10 h-10 rounded-full bg-[#EEF2EE] hover:bg-[#E2EAE3] flex items-center justify-center shrink-0 soft-focus"
              aria-label="Back"
            >
              <ArrowLeft className="w-4 h-4" />
            </button>
            <AvatarCircle name={hc.name} />
            <div>
              <div className="flex flex-wrap items-center gap-2.5">
                <h1 className="text-[22px] font-bold text-[#151A18]">
                  {hc.name}
                </h1>
                <span className="text-[15px] text-[#65706A] tabular-nums">
                  {hc.age} · {hc.sex} · Blood {hc.bloodGroup}
                </span>
                <StatusChip status={statusInfo.status} size="lg" />
                <span className="text-[14px] font-bold text-[#151A18]">
                  {statusInfo.reason}
                </span>
              </div>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <CoachMark id="doctor-folder-status" text={t('doctor.coachFolderStatus')} />
            {openFlagTotal > 0 && (
              <span className="inline-flex items-center gap-1 rounded-full bg-[#FEF3C7] text-[#9A5B04] px-3 py-1 text-[12px] font-bold">
                <Flag className="w-3.5 h-3.5" />
                {openFlagTotal} {t('common.flagged')}
              </span>
            )}
            <div className="flex items-center gap-1.5">
              {(['stable', 'watch', 'urgent'] as PatientStatus[]).map((st) => (
                <button
                  key={st}
                  type="button"
                  onClick={() => {
                    setStatusOverride(patient.id, st, `Doctor set ${st}`);
                    pushToast(`${statusLabel(st)}`, 'ok');
                  }}
                  className={`px-3 py-1 rounded-full text-[12px] font-bold transition-colors ${
                    statusInfo.status === st
                      ? 'bg-[#151A18] text-white'
                      : 'bg-[#EEF2EE] text-[#65706A] hover:text-[#151A18]'
                  }`}
                >
                  {statusLabel(st)}
                </button>
              ))}
            </div>
          </div>
        </div>

        {/* Row 2: Allergies (Red) + Long-term Illness + Current Medicines + Alert */}
        <div className="flex flex-wrap items-center gap-2">
          {hc.allergies.length > 0 ? (
            hc.allergies.map((a) => (
              <span
                key={a}
                className="px-3 py-1 rounded-full bg-[#FEE2E2] text-[#B42318] text-[13px] font-bold inline-flex items-center gap-1"
              >
                <ShieldAlert className="w-3.5 h-3.5" />
                Allergy: {a}
              </span>
            ))
          ) : (
            <span className="px-3 py-1 rounded-full bg-[#E3F5E8] text-[#1D6B39] text-[13px] font-semibold">
              No known allergies
            </span>
          )}

          {hc.longTermConditions.map((c) => (
            <span
              key={c}
              className="px-3 py-1 rounded-full bg-[#EEF2EE] text-[#151A18] text-[13px] font-semibold"
            >
              {c}
            </span>
          ))}

          {activeMeds.slice(0, 4).map((m) => (
            <span
              key={m.id}
              className="px-3 py-1 rounded-full bg-[#E9F2EC] text-[#1D6B39] text-[13px] font-semibold"
            >
              {m.name} {m.dose.split('·')[0].trim()}
            </span>
          ))}
          {activeMeds.length > 4 && (
            <span className="text-[12px] font-bold text-[#65706A]">
              +{activeMeds.length - 4} more
            </span>
          )}

          {conflict && (
            <span className="px-3 py-1 rounded-full bg-[#B42318] text-white text-[13px] font-bold inline-flex items-center gap-1.5">
              <AlertTriangle className="w-3.5 h-3.5" />
              {conflict}
            </span>
          )}
        </div>

        {/* Row 3: Last visit line + 4 Big Vitals with Up/Down arrows */}
        <div className="grid grid-cols-12 gap-3 items-center pt-1">
          <div className="col-span-12 xl:col-span-4 text-[14px] text-[#65706A] truncate">
            {lastVisit
              ? `${lastVisit.date} · ${lastVisit.hospitalName} · ${lastVisit.doctorName} · ${lastVisit.reason}`
              : 'No previous visits'}
          </div>
          <div className="col-span-12 xl:col-span-8 grid grid-cols-4 gap-2.5">
            <VitalTrendTile
              label="BP"
              value={hc.latestVitals.bp}
              prevValue={hc.previousVitals?.bp}
            />
            <VitalTrendTile
              label="Sugar"
              value={hc.latestVitals.sugar}
              prevValue={hc.previousVitals?.sugar}
            />
            <VitalTrendTile
              label="Weight (kg)"
              value={hc.latestVitals.weight}
              prevValue={hc.previousVitals?.weight}
            />
            <VitalTrendTile
              label="SpO2"
              value={hc.latestVitals.spo2}
              prevValue={hc.previousVitals?.spo2}
            />
          </div>
        </div>
      </section>

      {/* Two-column Body: Left ~65% (8 cols), Right ~35% (4 cols) */}
      <div className="grid grid-cols-12 gap-6 items-start">
        {/* LEFT COLUMN */}
        <div className="col-span-12 lg:col-span-8 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <SegmentedToggle
              value={tab}
              onChange={setTab}
              options={[
                { id: 'timeline', label: t('doctor.timeline') },
                { id: 'medicines', label: t('doctor.medicinesTab') },
                { id: 'reports', label: t('doctor.reportsTab') },
                { id: 'notes', label: t('doctor.notesTab') },
              ]}
            />
          </div>

          {(tab === 'timeline' || tab === 'reports') && (
            <RecordSearchBar
              query={searchQuery}
              onQueryChange={setSearchQuery}
              sortOrder={sortOrder}
              onSortOrderChange={setSortOrder}
              dateFrom={dateFrom}
              dateTo={dateTo}
              onDateFromChange={setDateFrom}
              onDateToChange={setDateTo}
              visits={patient.visits}
              docs={patient.documents}
            />
          )}

          {tab === 'timeline' && (
            <div className="space-y-3">
              {visibleVisits.length === 0 ? (
                <div className="soft-card p-8 text-center text-[15px] text-[#65706A]">
                  {t('common.noVisitsFound')}
                </div>
              ) : (
                visibleVisits.map((v) => {
                  const linkedDocs = patient.documents.filter((d) =>
                    v.attachedDocumentIds.includes(d.id)
                  );
                  return (
                    <div key={v.id} className="soft-card p-5 space-y-3">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="px-3 py-0.5 rounded-full bg-[#E3F5E8] text-[#1D6B39] text-[13px] font-bold">
                          <HighlightText
                            text={`${v.date} · ${v.hospitalName}`}
                            query={searchQuery}
                          />
                        </span>
                        <span className="text-[13px] font-semibold text-[#65706A]">
                          <HighlightText
                            text={`${v.doctorName} (${v.doctorSpeciality})`}
                            query={searchQuery}
                          />
                        </span>
                      </div>
                      <div className="text-[18px] font-bold text-[#151A18]">
                        <HighlightText text={v.reason} query={searchQuery} /> —{' '}
                        <HighlightText text={v.whatWasFound} query={searchQuery} />
                      </div>
                      <div className="text-[14px] text-[#65706A]">
                        <TranslatedText text={v.treatmentGiven} />
                      </div>
                      {v.medicinesChanged.length > 0 && (
                        <div className="flex flex-wrap gap-2 pt-1">
                          {v.medicinesChanged.map((mc, i) => (
                            <span
                              key={i}
                              className="px-3 py-1 rounded-full bg-[#F6F9F6] border border-black/6 text-[12px] font-bold text-[#151A18]"
                            >
                              {mc.action.toUpperCase()}:{' '}
                              <HighlightText
                                text={`${mc.name}${
                                  transliterateDrug(mc.name, language)
                                    ? ` (${transliterateDrug(mc.name, language)})`
                                    : ''
                                } ${mc.dose}`}
                                query={searchQuery}
                              />
                            </span>
                          ))}
                        </div>
                      )}
                      {linkedDocs.length > 0 && (
                        <div className="pt-2 border-t border-black/6 grid grid-cols-1 sm:grid-cols-2 gap-3">
                          {linkedDocs.map((ld) => (
                            <OriginalThumbnailBadge
                              key={ld.id}
                              doc={ld}
                              onClick={() => setActiveDoc(ld)}
                            />
                          ))}
                        </div>
                      )}
                    </div>
                  );
                })
              )}
            </div>
          )}

          {tab === 'medicines' && (
            <div className="space-y-4">
              <div className="soft-card p-5 space-y-3">
                <h2 className="text-[17px] font-bold text-[#151A18]">
                  Current medicines
                </h2>
                {activeMeds.length === 0 ? (
                  <div className="text-[14px] text-[#65706A]">None active</div>
                ) : (
                  <div className="space-y-2.5">
                    {activeMeds.map((m) => (
                      <div
                        key={m.id}
                        className="soft-subcard p-4 flex items-center justify-between gap-4"
                      >
                        <div className="space-y-1.5">
                          <div className="text-[16px] font-bold text-[#151A18]">
                            {m.name}
                            {transliterateDrug(m.name, language)
                              ? ` (${transliterateDrug(m.name, language)})`
                              : ''}{' '}
                            · {m.dose}
                          </div>
                          <div className="text-[13px] text-[#65706A]">
                            For {m.forWhat} · By {m.prescribedBy}
                          </div>
                          <DosageScheduleBadge
                            frequency={m.frequency}
                            instructions={m.timing}
                          />
                        </div>
                        <button
                          type="button"
                          onClick={() => handleStopMedicine(m.name, m.dose)}
                          className="min-h-[40px] px-4 rounded-full bg-[#FEE2E2] text-[#B42318] text-[13px] font-bold shrink-0"
                        >
                          Stop
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              {stoppedMeds.length > 0 && (
                <div className="soft-card p-5 space-y-3">
                  <h2 className="text-[16px] font-bold text-[#65706A]">
                    Stopped medicines
                  </h2>
                  <div className="space-y-2">
                    {stoppedMeds.map((m) => (
                      <div key={m.id} className="soft-subcard p-3.5 text-[14px]">
                        <span className="font-bold text-[#151A18]">
                          {m.name}
                        </span>{' '}
                        · Stopped {m.stoppedOn} ({m.stoppedReason})
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>
          )}

          {tab === 'reports' && (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {visibleDocs.length === 0 ? (
                <div className="soft-card p-8 col-span-2 text-center text-[15px] text-[#65706A]">
                  {t('common.noReportsFound')}
                </div>
              ) : (
                visibleDocs.map((doc) => {
                  const openFlags = (doc.fieldFlags || []).filter(
                    (f) => !f.resolved
                  ).length;
                  return (
                    <div key={doc.id} className="space-y-2">
                      <OriginalThumbnailBadge
                        doc={doc}
                        onClick={() => setActiveDoc(doc)}
                      />
                      {openFlags > 0 && (
                        <div className="flex items-center justify-between px-3 py-1.5 rounded-full bg-[#FEF3C7] text-[#9A5B04] text-[12px] font-bold">
                          <span className="inline-flex items-center gap-1.5">
                            <Flag className="w-3.5 h-3.5" />
                            {openFlags} {t('common.flagged')}
                          </span>
                          <button
                            type="button"
                            onClick={() => setActiveDoc(doc)}
                            className="underline"
                          >
                            {t('common.original')}
                          </button>
                        </div>
                      )}
                      {doc.status === 'waiting_confirmation' && (
                        <button
                          type="button"
                          onClick={() => navigate(`/app/doctor/confirm/${doc.id}`)}
                          className="w-full min-h-[42px] rounded-full bg-[#FEF3C7] text-[#9A5B04] text-[13px] font-bold"
                        >
                          {t('common.confirmSave')}
                        </button>
                      )}
                    </div>
                  );
                })
              )}
            </div>
          )}

          {tab === 'notes' && (
            <div className="space-y-4">
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  if (!noteInput.trim()) return;
                  addDoctorNote(patient.id, noteInput);
                  setNoteInput('');
                  pushToast('Note added', 'ok');
                }}
                className="soft-card p-4 flex gap-3"
              >
                <input
                  type="text"
                  value={noteInput}
                  onChange={(e) => setNoteInput(e.target.value)}
                  placeholder="Write doctor-only note..."
                  className="flex-1 px-4 py-3 text-[15px] soft-input"
                />
                <button type="submit" className="pill-btn-black px-6 text-[14px]">
                  Save
                </button>
              </form>

              {patient.doctorNotes.map((dn) => (
                <div key={dn.id} className="soft-card p-5 space-y-1">
                  <div className="text-[13px] font-semibold text-[#65706A]">
                    {dn.doctorName} · {dn.hospitalName} · {dn.date}
                  </div>
                  <div className="text-[15px] text-[#151A18]">
                    <TranslatedText text={dn.text} />
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* RIGHT STICKY SIDE PANEL (~35%) */}
        <aside className="col-span-12 lg:col-span-4 space-y-4 lg:sticky lg:top-60">
          <div className="soft-card p-6 space-y-3">
            <button
              type="button"
              onClick={() => navigate(`/app/doctor/visit/new?patient=${patient.id}`)}
              className="w-full pill-btn-black text-[16px] flex items-center justify-center gap-2 soft-focus"
            >
              <Plus className="w-5 h-5" />
              <span>{t('doctor.newVisit')}</span>
            </button>

            <button
              type="button"
              onClick={() => setScanOpen(true)}
              className="w-full min-h-[48px] rounded-full bg-[#E9F2EC] hover:bg-[#DCEBDD] text-[#1D6B39] font-bold text-[15px] flex items-center justify-center gap-2 soft-focus"
            >
              <Camera className="w-5 h-5" />
              <span>{t('doctor.scanDocument')}</span>
            </button>
          </div>

          <div className="soft-card p-6 space-y-3">
            <div className="flex items-center justify-between">
              <h2 className="text-[17px] font-bold text-[#151A18]">
                {t('doctor.waitingConfirmation')}
              </h2>
              <span className="text-[14px] font-bold text-[#9A5B04] tabular-nums">
                {waitingDocs.length}
              </span>
            </div>

            {waitingDocs.length === 0 ? (
              <div className="soft-subcard p-4 text-[14px] text-[#65706A] flex items-center gap-2">
                <Check className="w-4 h-4 text-[#1D6B39]" />
                <span>{t('common.allClear')}</span>
              </div>
            ) : (
              <div className="space-y-2.5">
                {waitingDocs.map((d) => {
                  const openFlags = (d.fieldFlags || []).filter(
                    (f) => !f.resolved
                  ).length;
                  return (
                    <button
                      key={d.id}
                      type="button"
                      onClick={() =>
                        openFlags > 0 && d.status !== 'waiting_confirmation'
                          ? setActiveDoc(d)
                          : navigate(`/app/doctor/confirm/${d.id}`)
                      }
                      className="w-full p-4 rounded-[18px] bg-[#FEF3C7] hover:bg-[#FDE68A] text-start space-y-1 transition-colors soft-focus"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex items-center gap-1.5 text-[14px] font-bold text-[#9A5B04] min-w-0">
                          {openFlags > 0 ? (
                            <Flag className="w-4 h-4 shrink-0" />
                          ) : (
                            <Clock className="w-4 h-4 shrink-0" />
                          )}
                          <span className="truncate">{d.title}</span>
                        </div>
                        {openFlags > 0 && (
                          <span className="px-2 py-0.5 rounded-full bg-white text-[#9A5B04] text-[11px] font-bold shrink-0">
                            {openFlags}
                          </span>
                        )}
                      </div>
                      <div className="text-[12px] text-[#9A5B04]">
                        {openFlags > 0
                          ? t('common.flagged')
                          : `Uploaded ${d.date}`}
                      </div>
                    </button>
                  );
                })}
              </div>
            )}
          </div>
        </aside>
      </div>

      <DocumentScanModal
        open={scanOpen}
        onClose={() => setScanOpen(false)}
        patientId={patient.id}
        uploaderRole="doctor"
      />

      {activeDoc && (
        <div
          className="fixed inset-0 z-50 bg-[#151A18]/50 backdrop-blur-xs flex items-center justify-center p-4"
          onClick={() => setActiveDoc(null)}
        >
          <div
            className="w-full max-w-6xl max-h-[92vh] overflow-y-auto"
            onClick={(e) => e.stopPropagation()}
          >
            <DocumentSplitViewer
              patientId={patient.id}
              doc={patient.documents.find((d) => d.id === activeDoc.id) || activeDoc}
              viewerRole="doctor"
              onClose={() => setActiveDoc(null)}
            />
          </div>
        </div>
      )}
    </div>
  );
}
