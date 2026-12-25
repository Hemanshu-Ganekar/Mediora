import { useMemo, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import {
  CalendarDays,
  Camera,
  Check,
  Clock,
  Download,
  HeartPulse,
  Pencil,
  Phone,
  Pill,
  Plus,
  Printer,
  Share2,
  ShieldAlert,
  ShieldCheck,
  Syringe,
  Trash2,
} from 'lucide-react';
import { useAppStore } from '../../store/useAppStore';
import { transliterateDrug, useI18n } from '../../i18n';
import {
  AvatarCircle,
  QrCodeSvg,
  SegmentedProgress,
  StatusChip,
} from '../../components/ui/Primitives';
import { SegmentedGauge } from '../../components/ui/SegmentedGauge';
import { CoachMark } from '../../components/ui/CoachMark';
import {
  DosageScheduleBadge,
  ListenButton,
  TranslatedText,
} from '../../components/ui/VoiceAndDosage';
import {
  DocumentSplitViewer,
  OriginalThumbnailBadge,
} from '../../components/documents/DocumentSplitViewer';
import {
  HighlightText,
  RecordSearchBar,
} from '../../components/search/RecordSearchBar';
import { EmptyStateIcon } from '../../components/mascot/Mascot';
import { computePatientStatus } from '../../lib/patientClinical';
import {
  docToSearchableText,
  fuzzyMatchesText,
  visitIsoDate,
  visitToSearchableText,
} from '../../lib/search';
import { HealthDocument } from '../../types';
import { DocumentScanModal } from '../scanner/DocumentScanModal';
import { TrustProtectCard } from '../../components/ui/TrustCard';
import { isoOffsetDate } from '../../lib/dates';
import { formatTime12 } from '../doctor/DoctorSchedulePage';

function useActivePatient() {
  const patients = useAppStore((s) => s.patients);
  const activePatientId = useAppStore((s) => s.activePatientId);
  return patients.find((p) => p.id === activePatientId) || patients[0];
}

/* ============================================================================
   1. PATIENT HOME
============================================================================ */
export function PatientHomePage() {
  const navigate = useNavigate();
  const patient = useActivePatient();
  const {
    toggleMedicineTaken,
    skipMedicineToday,
    uploadPatientDocument,
    appointments,
    updateAppointmentStatus,
    requestAppointmentReschedule,
    pushToast,
  } = useAppStore();
  const { t, language } = useI18n();
  const [uploadOpen, setUploadOpen] = useState(false);

  const todayIso = isoOffsetDate(0);
  const nextApt = useMemo(
    () =>
      appointments
        .filter(
          (a) =>
            a.patientId === patient.id &&
            a.date >= todayIso &&
            a.status !== 'cancelled' &&
            a.status !== 'done' &&
            a.status !== 'no_show'
        )
        .sort((a, b) => `${a.date}${a.startTime}`.localeCompare(`${b.date}${b.startTime}`))[0] ||
      null,
    [appointments, patient.id, todayIso]
  );

  const activeMeds = patient.medicines.filter((m) => m.active);
  const takenCount = activeMeds.filter((m) => m.takenToday).length;
  const statusInfo = computePatientStatus(patient);

  const groups: Array<'Morning' | 'Afternoon' | 'Night'> = [
    'Morning',
    'Afternoon',
    'Night',
  ];

  const medsSpeech = activeMeds
    .map((m) => `${m.name}, ${m.dose}, ${m.forWhat}`)
    .join('. ');

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-3">
          <h1 className="text-[28px] font-bold text-[#151A18] tracking-tight">
            {patient.healthCard.name.split(' ')[0]}
          </h1>
          <CoachMark id="patient-home-meds" text={t('patient.coachMedicines')} />
        </div>
        <div className="flex items-center gap-2.5">
          <CoachMark id="patient-home-upload" text={t('patient.coachUpload')} />
          <button
            type="button"
            onClick={() => setUploadOpen(true)}
            className="pill-btn-black px-6 inline-flex items-center gap-2 text-[15px] soft-focus cursor-pointer"
          >
            <Camera className="w-5 h-5" />
            <span>{t('patient.uploadPhoto')}</span>
          </button>
        </div>
      </div>

      <div className="grid grid-cols-12 gap-6 items-start">
        <div className="col-span-12 lg:col-span-8 space-y-6">
          <section className="soft-card p-6 space-y-6">
            <div className="flex flex-wrap items-center justify-between gap-6">
              <div>
                <div className="flex items-center gap-2.5">
                  <h2 className="text-[20px] font-bold text-[#151A18]">
                    {t('patient.todaysMedicines')}
                  </h2>
                  <ListenButton text={medsSpeech} compact />
                </div>
                <div className="text-[40px] font-bold text-[#151A18] tabular-nums mt-1">
                  {takenCount} / {activeMeds.length}
                </div>
              </div>

              <SegmentedGauge
                value={takenCount}
                max={Math.max(activeMeds.length, 1)}
                label={t('patient.todaysMedicines')}
                size={200}
              />
            </div>

            <SegmentedProgress
              value={takenCount}
              max={Math.max(activeMeds.length, 1)}
            />

            {activeMeds.length === 0 ? (
              <div className="soft-subcard p-6 text-center space-y-2">
                <EmptyStateIcon size={44} />
                <div className="text-[15px] text-[#65706A]">{t('common.allClear')}</div>
              </div>
            ) : (
              <div className="space-y-4">
                {groups.map((grp) => {
                  const items = activeMeds.filter((m) => m.timing === grp);
                  if (items.length === 0) return null;
                  return (
                    <div key={grp} className="space-y-2">
                      <div className="text-[13px] font-bold text-[#65706A]">
                        {grp === 'Morning'
                          ? t('common.morning')
                          : grp === 'Afternoon'
                          ? t('common.afternoon')
                          : t('common.night')}
                      </div>
                      <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                        {items.map((m) => {
                          const translit = transliterateDrug(m.name, language);
                          return (
                            <div
                              key={m.id}
                              className={`p-4 rounded-[20px] border flex flex-col justify-between gap-3 transition-colors ${
                                m.takenToday
                                  ? 'bg-[#EEF8F0] border-[#84B89A]/50'
                                  : 'bg-[#F6F9F6] border-black/5'
                              }`}
                            >
                              <div className="space-y-1.5">
                                <div className="text-[16px] font-bold text-[#151A18] flex flex-wrap items-center gap-1.5">
                                  <span>{m.name}</span>
                                  {translit && (
                                    <span className="text-xs font-medium text-[#5A655F]">
                                      ({translit})
                                    </span>
                                  )}
                                </div>
                                <div className="text-[13px] text-[#65706A]">
                                  {m.dose} · {m.forWhat}
                                </div>
                                <DosageScheduleBadge
                                  frequency={m.frequency}
                                  durationDays={m.daysLeft}
                                />
                              </div>

                              <div className="flex items-center justify-end gap-1.5">
                                <button
                                  type="button"
                                  onClick={() => toggleMedicineTaken(patient.id, m.id)}
                                  className={`min-h-[44px] px-4 rounded-full font-bold text-[13px] inline-flex items-center gap-1.5 cursor-pointer ${
                                    m.takenToday
                                      ? 'bg-[#C6F432] text-[#151A18]'
                                      : 'bg-[#151A18] text-white'
                                  }`}
                                >
                                  <Check className="w-4 h-4" />
                                  <span>
                                    {m.takenToday ? t('patient.taken') : t('patient.markTaken')}
                                  </span>
                                </button>
                                {!m.takenToday && (
                                  <button
                                    type="button"
                                    onClick={() => skipMedicineToday(patient.id, m.id)}
                                    className="min-h-[44px] px-3 rounded-full bg-white border border-black/8 text-[12px] font-semibold text-[#65706A] hover:text-[#151A18] cursor-pointer"
                                  >
                                    {t('common.skip')}
                                  </button>
                                )}
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </section>

          <section className="soft-card p-6 space-y-3">
            <h2 className="text-[18px] font-bold text-[#151A18]">
              {t('patient.recentChanges')}
            </h2>
            {patient.changeLog.length === 0 ? (
              <div className="text-[14px] text-[#65706A]">{t('common.allClear')}</div>
            ) : (
              <div className="space-y-2">
                {patient.changeLog.slice(0, 3).map((chg) => (
                  <button
                    key={chg.id}
                    type="button"
                    onClick={() =>
                      navigate(
                        chg.linkedVisitId
                          ? `/app/patient/visits/${chg.linkedVisitId}`
                          : '/app/patient/card'
                      )
                    }
                    className="w-full p-3.5 rounded-[16px] bg-[#F6F9F6] hover:bg-[#EAF3EC] flex items-center justify-between gap-3 text-start transition-colors cursor-pointer"
                  >
                    <span className="text-[14px] font-semibold text-[#151A18]">
                      {chg.byWhom} · {chg.whatChanged}
                    </span>
                    <span className="text-[13px] text-[#65706A] shrink-0">{chg.when}</span>
                  </button>
                ))}
              </div>
            )}
          </section>
        </div>

        <div className="col-span-12 lg:col-span-4 space-y-6">
          <section className="soft-card p-6 space-y-3">
            <div className="flex items-center gap-2 text-[#65706A] text-[14px] font-semibold">
              <CalendarDays className="w-4 h-4 text-[#1D6B39]" />
              <span>{t('schedule.patientNextApt')}</span>
            </div>
            {nextApt ? (
              <div className="space-y-3">
                <div>
                  <div className="text-[22px] font-bold text-[#151A18] tabular-nums">
                    {nextApt.date} · {formatTime12(nextApt.startTime)}
                  </div>
                  <div className="text-[15px] font-semibold text-[#151A18] mt-1">
                    {nextApt.doctorName}
                  </div>
                  <div className="text-[14px] text-[#65706A]">
                    {nextApt.hospitalName}
                  </div>
                </div>
                {nextApt.rescheduleRequested ? (
                  <span className="inline-flex items-center px-3 py-1 rounded-full bg-[#FEF3C7] text-[#9A5B04] text-[12px] font-bold">
                    {t('schedule.rescheduleRequested')}
                  </span>
                ) : (
                  <div className="flex flex-wrap gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        requestAppointmentReschedule(nextApt.id);
                        pushToast(t('schedule.rescheduleRequested'), 'ok');
                      }}
                      className="min-h-[40px] px-4 rounded-full bg-[#EEF2EE] text-[#151A18] text-[13px] font-bold cursor-pointer"
                    >
                      {t('schedule.askReschedule')}
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        updateAppointmentStatus(nextApt.id, 'cancelled');
                        pushToast(t('schedule.statusCancelled'), 'warn');
                      }}
                      className="min-h-[40px] px-4 rounded-full bg-[#FEE2E2] text-[#B42318] text-[13px] font-bold cursor-pointer"
                    >
                      {t('schedule.cancel')}
                    </button>
                  </div>
                )}
              </div>
            ) : patient.healthCard.nextAppointment ? (
              <div>
                <div className="text-[22px] font-bold text-[#151A18]">
                  {patient.healthCard.nextAppointment.date}
                </div>
                <div className="text-[15px] font-semibold text-[#151A18] mt-1">
                  {patient.healthCard.nextAppointment.doctorName}
                </div>
                <div className="text-[14px] text-[#65706A]">
                  {patient.healthCard.nextAppointment.hospitalName}
                </div>
              </div>
            ) : (
              <div className="text-[15px] text-[#65706A]">—</div>
            )}
          </section>

          <section className="soft-card p-6 space-y-4">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-3">
                <AvatarCircle name={patient.healthCard.name} />
                <div>
                  <div className="text-[17px] font-bold text-[#151A18]">
                    {patient.healthCard.name}
                  </div>
                  <div className="text-[13px] text-[#65706A] tabular-nums">
                    {patient.healthCard.age} · {patient.healthCard.bloodGroup}
                  </div>
                </div>
              </div>
              <StatusChip status={statusInfo.status} />
            </div>

            <div className="soft-subcard p-3.5 text-[14px] flex items-center justify-between">
              <span className="text-[#65706A]">{t('patient.allergies')}</span>
              <span
                className={`font-bold ${
                  patient.healthCard.allergies.length > 0
                    ? 'text-[#B42318]'
                    : 'text-[#1D6B39]'
                }`}
              >
                {patient.healthCard.allergies.length > 0
                  ? patient.healthCard.allergies.join(', ')
                  : t('patient.noAllergies')}
              </span>
            </div>

            <button
              type="button"
              onClick={() => navigate('/app/patient/card')}
              className="w-full pill-btn-black text-[15px] cursor-pointer"
            >
              {t('patient.myHealthCard')}
            </button>
          </section>
        </div>
      </div>

      <DocumentScanModal
        open={uploadOpen}
        onClose={() => setUploadOpen(false)}
        patientId={patient.id}
        uploaderRole="patient"
        onPatientUpload={(meta, parsed, opts) => {
          uploadPatientDocument(patient.id, meta, parsed, opts);
          pushToast(t('common.notCheckedYet'), 'ok');
        }}
      />
    </div>
  );
}

/* ============================================================================
   2. PATIENT HEALTH CARD
============================================================================ */
export function PatientHealthCardPage() {
  const patient = useActivePatient();
  const { pushToast, role, updateOwnPatientDetails } = useAppStore();
  const { t, language } = useI18n();
  const hc = patient.healthCard;
  const activeMeds = patient.medicines.filter((m) => m.active);
  const statusInfo = computePatientStatus(patient);
  const [editingDetails, setEditingDetails] = useState(false);
  const [age, setAge] = useState(String(hc.age));
  const [sex, setSex] = useState(hc.sex);

  const cardSpeech = `${hc.name}, Blood ${hc.bloodGroup}, BP ${hc.latestVitals.bp}, Sugar ${hc.latestVitals.sugar}, Allergies ${hc.allergies.join(', ') || 'None'}`;

  const startEditingDetails = () => {
    setAge(String(hc.age));
    setSex(hc.sex);
    setEditingDetails(true);
  };

  return (
    <div className="space-y-6">
      <div className="no-print flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <h1 className="text-[28px] font-bold text-[#151A18] tracking-tight">
            {t('patient.myHealthCard')}
          </h1>
          <ListenButton text={cardSpeech} />
        </div>
        <div className="flex flex-wrap items-center gap-2.5">
          {role === 'patient' && !editingDetails && (
            <button
              type="button"
              onClick={startEditingDetails}
              className="min-h-[48px] px-5 rounded-full bg-white border border-black/10 text-[14px] font-semibold text-[#151A18] hover:bg-[#F5F8F5] inline-flex items-center gap-2 cursor-pointer"
            >
              <Pencil className="w-4 h-4" />
              <span>Edit personal details</span>
            </button>
          )}
          <button
            type="button"
            onClick={() => window.print()}
            className="min-h-[48px] px-5 rounded-full bg-white border border-black/10 text-[14px] font-semibold text-[#151A18] hover:bg-[#F5F8F5] inline-flex items-center gap-2 cursor-pointer"
          >
            <Printer className="w-4 h-4" />
            <span>{t('patient.printCard')}</span>
          </button>
          <button
            type="button"
            onClick={() => {
              navigator.clipboard?.writeText(
                `Mediora · ${hc.name} · ${patient.healthId}`
              );
              pushToast(t('common.save'), 'ok');
            }}
            className="pill-btn-black px-6 inline-flex items-center gap-2 text-[14px] cursor-pointer"
          >
            <Share2 className="w-4 h-4" />
            <span>{patient.healthId}</span>
          </button>
        </div>
      </div>

      {editingDetails && role === 'patient' && (
        <form
          onSubmit={(event) => {
            event.preventDefault();
            const ageValue = Number(age);
            if (!Number.isInteger(ageValue) || ageValue < 0 || ageValue > 120) {
              pushToast('Enter an age between 0 and 120.', 'warn');
              return;
            }
            updateOwnPatientDetails(patient.id, ageValue, sex);
            setEditingDetails(false);
            pushToast('Personal details updated.', 'ok');
          }}
          className="no-print soft-card p-5 space-y-4"
        >
          <div>
            <h2 className="text-[17px] font-bold text-[#151A18]">
              Update personal details
            </h2>
            <p className="mt-1 text-[13px] text-[#65706A]">
              You can update your age and sex. Clinical history and vitals are not changed here.
            </p>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <label className="block text-[13px] font-semibold text-[#65706A]">
              Age
              <input
                type="number"
                required
                min={0}
                max={120}
                step={1}
                value={age}
                onChange={(event) => setAge(event.target.value)}
                className="mt-1.5 w-full px-4 py-3 soft-input tabular-nums"
              />
            </label>
            <label className="block text-[13px] font-semibold text-[#65706A]">
              Sex
              <select
                value={sex}
                onChange={(event) =>
                  setSex(event.target.value as 'Male' | 'Female' | 'Other')
                }
                className="mt-1.5 w-full px-4 py-3 soft-input bg-white"
              >
                <option value="Male">Male</option>
                <option value="Female">Female</option>
                <option value="Other">Other</option>
              </select>
            </label>
          </div>
          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setEditingDetails(false)}
              className="min-h-[44px] px-5 rounded-full bg-white border border-black/10 text-[14px] font-semibold"
            >
              Cancel
            </button>
            <button
              type="submit"
              className="min-h-[44px] px-5 rounded-full bg-[#151A18] text-white text-[14px] font-bold"
            >
              Save details
            </button>
          </div>
        </form>
      )}

      <section className="soft-card p-6 flex flex-wrap items-center justify-between gap-6">
        <div className="flex items-center gap-5">
          <AvatarCircle name={hc.name} size="lg" />
          <div className="space-y-1">
            <div className="flex flex-wrap items-center gap-3">
              <h2 className="text-[26px] font-bold text-[#151A18]">{hc.name}</h2>
              <StatusChip status={statusInfo.status} size="lg" />
            </div>
            <div className="text-[15px] text-[#65706A] tabular-nums">
              {hc.age} · {hc.sex} · {hc.bloodGroup} · {hc.phone}
            </div>
            <div className="text-[14px] font-semibold text-[#151A18] flex items-center gap-2">
              <Phone className="w-4 h-4 text-[#1D6B39]" />
              <span>
                {hc.emergencyContact.name} ({hc.emergencyContact.phone})
              </span>
            </div>
          </div>
        </div>
        <QrCodeSvg code={patient.healthId} size={112} />
      </section>

      <div className="grid grid-cols-12 gap-6 items-start">
        <div className="col-span-12 xl:col-span-8 grid grid-cols-1 md:grid-cols-3 gap-4">
          <div
            className={`soft-card p-5 space-y-2 ${
              hc.allergies.length > 0 ? '!bg-[#FEF2F2] !border-[#FECACA]' : ''
            }`}
          >
            <div
              className={`text-[14px] font-bold flex items-center gap-1.5 ${
                hc.allergies.length > 0 ? 'text-[#B42318]' : 'text-[#1D6B39]'
              }`}
            >
              <ShieldAlert className="w-4 h-4" />
              <span>{t('patient.allergies')}</span>
            </div>
            <div className="text-[18px] font-bold">
              {hc.allergies.length > 0 ? hc.allergies.join(', ') : t('patient.noAllergies')}
            </div>
          </div>

          <div className="soft-card p-5 space-y-2">
            <div className="text-[14px] font-bold text-[#65706A]">{t('common.illness')}</div>
            <div className="text-[17px] font-bold text-[#151A18]">
              {hc.longTermConditions.join(', ') || '—'}
            </div>
          </div>

          <div className="soft-card p-5 space-y-2">
            <div className="text-[14px] font-bold text-[#65706A] flex items-center gap-1.5">
              <Syringe className="w-4 h-4 text-[#1D6B39]" />
              <span>Vaccines</span>
            </div>
            <div className="text-[15px] font-semibold text-[#151A18]">
              {hc.vaccines.join(', ') || '—'}
            </div>
          </div>

          <div className="soft-card p-5 space-y-3 md:col-span-3">
            <div className="text-[14px] font-bold text-[#65706A] flex items-center gap-1.5">
              <Pill className="w-4 h-4 text-[#1D6B39]" />
              <span>{t('patient.todaysMedicines')}</span>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
              {activeMeds.map((m) => {
                const tr = transliterateDrug(m.name, language);
                return (
                  <div key={m.id} className="soft-subcard p-3 space-y-1.5">
                    <div className="text-[15px] font-bold text-[#151A18]">
                      {m.name} {tr ? `(${tr})` : ''} · {m.dose}
                    </div>
                    <DosageScheduleBadge frequency={m.frequency} durationDays={m.daysLeft} />
                  </div>
                );
              })}
            </div>
          </div>

          <div className="soft-card p-5 md:col-span-3 space-y-3">
            <div className="text-[14px] font-bold text-[#65706A] flex items-center gap-1.5">
              <HeartPulse className="w-4 h-4 text-[#1D6B39]" />
              <span>{t('patient.latestVitals')}</span>
            </div>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
              {[
                { label: t('patient.bp'), value: hc.latestVitals.bp },
                { label: t('patient.sugar'), value: hc.latestVitals.sugar },
                { label: t('patient.weight'), value: hc.latestVitals.weight },
                { label: t('patient.oxygen'), value: hc.latestVitals.spo2 },
              ].map((v) => (
                <div key={v.label} className="soft-subcard p-4">
                  <div className="text-[13px] font-semibold text-[#65706A]">{v.label}</div>
                  <div className="text-[32px] font-bold text-[#151A18] tabular-nums leading-tight mt-1">
                    {v.value || '--'}
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>

        <aside className="col-span-12 xl:col-span-4 soft-card p-6 space-y-4">
          <h2 className="text-[18px] font-bold text-[#151A18]">{t('patient.recentChanges')}</h2>
          <div className="space-y-3">
            {patient.changeLog.map((c) => (
              <div key={c.id} className="soft-subcard p-4 space-y-1">
                <div className="text-[15px] font-bold text-[#151A18]">{c.whatChanged}</div>
                <div className="text-[12px] text-[#65706A]">
                  {c.byWhom} · {c.hospitalName} · {c.when}
                </div>
              </div>
            ))}
          </div>
        </aside>
      </div>
    </div>
  );
}

/* ============================================================================
   3. PATIENT VISITS (Search bar replacing ALL filter chips + Split Viewer)
============================================================================ */
export function PatientVisitsPage() {
  const { id: routeVisitId } = useParams<{ id?: string }>();
  const patient = useActivePatient();
  const { t } = useI18n();

  const [query, setQuery] = useState('');
  const [sortOrder, setSortOrder] = useState<'newest' | 'oldest'>('newest');
  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo] = useState('');
  const [selectedId, setSelectedId] = useState<string>(
    routeVisitId || patient.visits[0]?.id || ''
  );
  const [openSplitDoc, setOpenSplitDoc] = useState<HealthDocument | null>(null);

  const filteredVisits = useMemo(() => {
    const list = patient.visits.filter((v) => {
      const iso = visitIsoDate(v);
      if (dateFrom && iso < dateFrom) return false;
      if (dateTo && iso > dateTo) return false;
      return fuzzyMatchesText(query, visitToSearchableText(v, patient.documents));
    });
    return [...list].sort((a, b) => {
      const da = visitIsoDate(a);
      const db = visitIsoDate(b);
      return sortOrder === 'newest' ? db.localeCompare(da) : da.localeCompare(db);
    });
  }, [patient.visits, patient.documents, query, sortOrder, dateFrom, dateTo]);

  const activeVisit =
    filteredVisits.find((v) => v.id === selectedId) || filteredVisits[0] || null;

  const visitSpeech = activeVisit
    ? `${activeVisit.date}, ${activeVisit.hospitalName}. ${activeVisit.reason}. ${activeVisit.whatWasFound}. ${activeVisit.treatmentGiven}`
    : '';

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-[28px] font-bold text-[#151A18] tracking-tight">
          {t('nav.visits')}
        </h1>
        <CoachMark id="patient-visits-search" text={t('patient.coachSearch')} />
      </div>

      {/* Unified Smart Search (replaces ALL filter chips) */}
      <RecordSearchBar
        query={query}
        onQueryChange={setQuery}
        sortOrder={sortOrder}
        onSortOrderChange={setSortOrder}
        dateFrom={dateFrom}
        dateTo={dateTo}
        onDateFromChange={setDateFrom}
        onDateToChange={setDateTo}
        visits={patient.visits}
        docs={patient.documents}
      />

      {filteredVisits.length === 0 ? (
        <div className="soft-card p-12 text-center space-y-4">
          <EmptyStateIcon />
          <div className="text-[18px] font-bold text-[#151A18]">{t('common.noVisitsFound')}</div>
          <button
            type="button"
            onClick={() => {
              setQuery('');
              setDateFrom('');
              setDateTo('');
            }}
            className="pill-btn-black px-6 text-sm cursor-pointer"
          >
            {t('common.clear')}
          </button>
        </div>
      ) : (
        <div className="grid grid-cols-12 gap-6 items-start">
          <div className="col-span-12 lg:col-span-5 space-y-3">
            {filteredVisits.map((v) => {
              const selected = activeVisit?.id === v.id;
              return (
                <button
                  key={v.id}
                  type="button"
                  onClick={() => {
                    setSelectedId(v.id);
                    setOpenSplitDoc(null);
                  }}
                  className={`w-full p-5 rounded-[22px] border text-start transition-all cursor-pointer ${
                    selected
                      ? 'bg-[#151A18] text-white border-[#151A18] shadow-md'
                      : 'bg-white text-[#151A18] border-black/7 hover:bg-[#F7FAF7]'
                  }`}
                >
                  <div className="flex flex-wrap items-center justify-between gap-2 text-[13px]">
                    <span className={selected ? 'text-[#C6F432] font-bold' : 'text-[#1D6B39] font-bold'}>
                      <HighlightText text={v.date} query={query} />
                    </span>
                    <span className={selected ? 'text-white/80' : 'text-[#65706A]'}>
                      <HighlightText text={v.hospitalName} query={query} />
                    </span>
                  </div>
                  <div className="text-[17px] font-bold mt-1">
                    <HighlightText text={v.reason} query={query} />
                  </div>
                  <div className={`text-[14px] mt-0.5 ${selected ? 'text-white/80' : 'text-[#65706A]'}`}>
                    <HighlightText text={v.whatWasFound} query={query} />
                  </div>
                  {v.status === 'waiting_confirmation' && (
                    <span className="mt-2 inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-[#FEF3C7] text-[#9A5B04] text-[12px] font-semibold">
                      <Clock className="w-3 h-3" />
                      {t('common.notCheckedYet')}
                    </span>
                  )}
                </button>
              );
            })}
          </div>

          <div className="col-span-12 lg:col-span-7 soft-card p-6 space-y-5">
            {activeVisit && (
              <>
                <div className="flex flex-wrap items-start justify-between gap-3 pb-4 border-b border-black/6">
                  <div>
                    <div className="text-[14px] font-bold text-[#1D6B39]">
                      {activeVisit.date} · {activeVisit.hospitalName}
                    </div>
                    <h2 className="text-[22px] font-bold text-[#151A18] mt-1">
                      <TranslatedText
                        text={activeVisit.reason}
                        sourceLanguage={activeVisit.sourceLanguage}
                      />
                    </h2>
                    <div className="text-[14px] text-[#65706A]">
                      {activeVisit.doctorName} · {activeVisit.doctorSpeciality}
                    </div>
                  </div>
                  <ListenButton text={visitSpeech} />
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  <div className="soft-subcard p-4 space-y-1">
                    <div className="text-[13px] font-semibold text-[#65706A]">
                      {t('common.illness')}
                    </div>
                    <div className="text-[16px] font-bold text-[#151A18]">
                      <TranslatedText
                        text={activeVisit.whatWasFound}
                        sourceLanguage={activeVisit.sourceLanguage}
                      />
                    </div>
                  </div>
                  <div className="soft-subcard p-4 space-y-1">
                    <div className="text-[13px] font-semibold text-[#65706A]">Advice</div>
                    <div className="text-[16px] font-bold text-[#151A18]">
                      <TranslatedText
                        text={activeVisit.treatmentGiven}
                        sourceLanguage={activeVisit.sourceLanguage}
                      />
                    </div>
                  </div>
                </div>

                {activeVisit.medicinesChanged.length > 0 && (
                  <div className="space-y-2">
                    <div className="text-[14px] font-bold text-[#151A18]">
                      {t('common.medicine')}
                    </div>
                    {activeVisit.medicinesChanged.map((mc, i) => (
                      <div key={i} className="soft-subcard p-3.5 space-y-2">
                        <div className="flex items-center justify-between gap-2">
                          <div className="text-[15px] font-bold text-[#151A18]">
                            {mc.name} · {mc.dose}
                          </div>
                          <span className="px-3 py-1 rounded-full bg-white text-[11px] font-bold uppercase border border-black/8">
                            {mc.action}
                          </span>
                        </div>
                        <DosageScheduleBadge
                          frequency={mc.frequency}
                          durationDays={mc.durationDays}
                        />
                      </div>
                    ))}
                  </div>
                )}

                {/* Attached Original + System Copy Split Viewer */}
                {activeVisit.attachedDocumentIds.length > 0 && (
                  <div className="space-y-3 pt-2">
                    <div className="text-[14px] font-bold text-[#151A18]">
                      {t('common.original')} & {t('common.systemCopy')}
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      {patient.documents
                        .filter((d) => activeVisit.attachedDocumentIds.includes(d.id))
                        .map((doc) => (
                          <OriginalThumbnailBadge
                            key={doc.id}
                            doc={doc}
                            onClick={() => setOpenSplitDoc(doc)}
                          />
                        ))}
                    </div>
                  </div>
                )}
              </>
            )}
          </div>
        </div>
      )}

      {openSplitDoc && (
        <div className="fixed inset-0 z-50 bg-[#151A18]/45 backdrop-blur-xs p-4 lg:p-8 overflow-auto flex items-start justify-center">
          <div className="w-full max-w-6xl bg-[#EEF2EC] rounded-[28px] p-5 lg:p-6 shadow-2xl">
            <DocumentSplitViewer
              patientId={patient.id}
              doc={openSplitDoc}
              viewerRole="patient"
              onClose={() => setOpenSplitDoc(null)}
            />
          </div>
        </div>
      )}
    </div>
  );
}

/* ============================================================================
   4. PATIENT REPORTS (Search bar + Original thumbnails + Full Split Viewer)
============================================================================ */
export function PatientReportsPage() {
  const patient = useActivePatient();
  const { uploadPatientDocument, pushToast } = useAppStore();
  const { t } = useI18n();
  const [uploadOpen, setUploadOpen] = useState(false);
  const [previewDoc, setPreviewDoc] = useState<HealthDocument | null>(null);
  const [query, setQuery] = useState('');
  const [sortOrder, setSortOrder] = useState<'newest' | 'oldest'>('newest');
  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo] = useState('');

  const filteredDocs = useMemo(() => {
    const list = patient.documents.filter((d) => {
      const iso = visitIsoDate(d);
      if (dateFrom && iso < dateFrom) return false;
      if (dateTo && iso > dateTo) return false;
      return fuzzyMatchesText(query, docToSearchableText(d));
    });
    return [...list].sort((a, b) => {
      const da = visitIsoDate(a);
      const db = visitIsoDate(b);
      return sortOrder === 'newest' ? db.localeCompare(da) : da.localeCompare(db);
    });
  }, [patient.documents, query, sortOrder, dateFrom, dateTo]);

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <h1 className="text-[28px] font-bold text-[#151A18] tracking-tight">
          {t('nav.reports')}
        </h1>
        <button
          type="button"
          onClick={() => setUploadOpen(true)}
          className="pill-btn-black px-6 inline-flex items-center gap-2 text-[15px] cursor-pointer"
        >
          <Camera className="w-4 h-4" />
          <span>{t('patient.uploadPhoto')}</span>
        </button>
      </div>

      <RecordSearchBar
        query={query}
        onQueryChange={setQuery}
        sortOrder={sortOrder}
        onSortOrderChange={setSortOrder}
        dateFrom={dateFrom}
        dateTo={dateTo}
        onDateFromChange={setDateFrom}
        onDateToChange={setDateTo}
        visits={patient.visits}
        docs={patient.documents}
      />

      {filteredDocs.length === 0 ? (
        <div className="soft-card p-12 text-center space-y-4">
          <EmptyStateIcon />
          <div className="text-[18px] font-bold text-[#151A18]">
            {t('common.noReportsFound')}
          </div>
          {query && (
            <button
              type="button"
              onClick={() => {
                setQuery('');
                setDateFrom('');
                setDateTo('');
              }}
              className="pill-btn-black px-6 text-sm cursor-pointer"
            >
              {t('common.clear')}
            </button>
          )}
        </div>
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 xl:grid-cols-4 gap-4">
          {filteredDocs.map((doc) => (
            <OriginalThumbnailBadge
              key={doc.id}
              doc={doc}
              onClick={() => setPreviewDoc(doc)}
            />
          ))}
        </div>
      )}

      {previewDoc && (
        <div className="fixed inset-0 z-50 bg-[#151A18]/45 backdrop-blur-xs p-4 lg:p-8 overflow-auto flex items-start justify-center">
          <div className="w-full max-w-6xl bg-[#EEF2EC] rounded-[28px] p-5 lg:p-6 shadow-2xl">
            <DocumentSplitViewer
              patientId={patient.id}
              doc={previewDoc}
              viewerRole="patient"
              onClose={() => setPreviewDoc(null)}
            />
          </div>
        </div>
      )}

      <DocumentScanModal
        open={uploadOpen}
        onClose={() => setUploadOpen(false)}
        patientId={patient.id}
        uploaderRole="patient"
        onPatientUpload={(meta, parsed, opts) => {
          uploadPatientDocument(patient.id, meta, parsed, opts);
          pushToast(t('common.notCheckedYet'), 'ok');
        }}
      />
    </div>
  );
}

/* ============================================================================
   5. PATIENT ACCESS
============================================================================ */
export function PatientAccessPage() {
  const patient = useActivePatient();
  const {
    activityLogs,
    revokeAccessGrant,
    patientGrantHospitalAccess,
    toggleAnonymousResearch,
    addPatientRequest,
    pushToast,
  } = useAppStore();
  const { t } = useI18n();
  const [hospitalId, setHospitalId] = useState('');
  const [doctorName, setDoctorName] = useState('');

  const myLogs = activityLogs.filter((a) => a.patientId === patient.id);

  return (
    <div className="space-y-6">
      <h1 className="text-[28px] font-bold text-[#151A18] tracking-tight">
        {t('patient.whoCanSee')}
      </h1>

      <TrustProtectCard />

      <div className="grid grid-cols-12 gap-6 items-start">
        <div className="col-span-12 lg:col-span-7 soft-card p-6 space-y-4">
          <form
            onSubmit={async (event) => {
              event.preventDefault();
              if (!hospitalId.trim() || !doctorName.trim()) return;
              try {
                await patientGrantHospitalAccess(
                  patient.id,
                  hospitalId.trim(),
                  doctorName.trim()
                );
                setHospitalId('');
                setDoctorName('');
                pushToast('Access granted. You can remove it at any time.', 'ok');
              } catch (error) {
                pushToast(
                  error instanceof Error ? error.message : 'Could not grant clinic access.',
                  'err'
                );
              }
            }}
            className="soft-subcard p-4 space-y-3"
          >
            <h2 className="text-[15px] font-bold text-[#151A18]">Share with a clinic</h2>
            <input
              required
              value={hospitalId}
              onChange={(event) => setHospitalId(event.target.value)}
              placeholder="Clinic ID (ask your clinic)"
              className="w-full px-3 py-2.5 soft-input"
            />
            <input
              required
              value={doctorName}
              onChange={(event) => setDoctorName(event.target.value)}
              placeholder="Doctor name"
              className="w-full px-3 py-2.5 soft-input"
            />
            <div className="flex items-center justify-between gap-3">
              <span className="text-[12px] text-[#65706A]">Access expires after 30 days.</span>
              <button
                type="submit"
                className="min-h-[44px] px-4 rounded-full bg-[#151A18] text-white text-[13px] font-bold inline-flex items-center gap-2 cursor-pointer"
              >
                <Plus className="w-4 h-4" />
                Grant access
              </button>
            </div>
          </form>

          {patient.accessGrants.length === 0 ? (
            <div className="soft-subcard p-6 text-center text-[15px] text-[#65706A]">
              {t('patient.noActiveAccess')}
            </div>
          ) : (
            <div className="space-y-3">
              {patient.accessGrants.map((g) => (
                <div
                  key={g.id}
                  className="soft-subcard p-4 flex items-center justify-between gap-4"
                >
                  <div>
                    <div className="text-[16px] font-bold text-[#151A18]">
                      {g.hospitalName}
                    </div>
                    <div className="text-[13px] text-[#65706A]">
                      {g.doctorName} · {g.grantedOn}
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={async () => {
                      try {
                        await revokeAccessGrant(patient.id, g.id);
                        pushToast(t('patient.removeAccess'), 'ok');
                      } catch (error) {
                        pushToast(
                          error instanceof Error ? error.message : 'Could not revoke clinic access.',
                          'err'
                        );
                      }
                    }}
                    className="min-h-[44px] px-4 rounded-full bg-[#FEE2E2] text-[#B42318] text-[13px] font-bold inline-flex items-center gap-1.5 cursor-pointer"
                  >
                    <Trash2 className="w-4 h-4" />
                    <span>{t('patient.removeAccess')}</span>
                  </button>
                </div>
              ))}
            </div>
          )}

          <div className="pt-4 border-t border-black/6 flex items-center justify-between gap-4">
            <div className="flex items-center gap-3">
              <ShieldCheck className="w-5 h-5 text-[#1D6B39]" />
              <span className="text-[15px] font-semibold text-[#151A18]">
                {t('nav.insights')}
              </span>
            </div>
            <button
              type="button"
              role="switch"
              aria-checked={patient.shareAnonymousResearch}
              onClick={() => toggleAnonymousResearch(patient.id)}
              className={`w-14 h-8 rounded-full p-1 transition-colors cursor-pointer ${
                patient.shareAnonymousResearch ? 'bg-[#C6F432]' : 'bg-[#D7DFDA]'
              }`}
            >
              <span
                className={`block w-6 h-6 rounded-full bg-[#151A18] transition-transform ${
                  patient.shareAnonymousResearch ? 'translate-x-6' : 'translate-x-0'
                }`}
              />
            </button>
          </div>

          <div className="pt-4 border-t border-black/6 space-y-2.5">
            <div className="text-[14px] font-bold text-[#151A18]">
              {t('privacy.patientRequests')}
            </div>
            <div className="flex flex-wrap gap-2">
              {(
                [
                  { type: 'correct_data', label: t('privacy.reqCorrect') },
                  { type: 'download_data', label: t('privacy.reqDownload') },
                  { type: 'delete_data', label: t('privacy.reqDelete') },
                ] as const
              ).map((r) => (
                <button
                  key={r.type}
                  type="button"
                  onClick={() => {
                    addPatientRequest(patient.id, r.type);
                    pushToast(r.label, 'ok');
                  }}
                  className="min-h-[40px] px-4 rounded-full bg-[#EEF2EE] hover:bg-[#DFE8DF] text-[#151A18] text-[13px] font-semibold cursor-pointer"
                >
                  {r.label}
                </button>
              ))}
            </div>
          </div>
        </div>

        <div className="col-span-12 lg:col-span-5 soft-card p-6 space-y-4">
          <div className="text-[18px] font-bold text-[#151A18]">{t('nav.activity')}</div>
          <div className="space-y-2.5">
            {myLogs.slice(0, 10).map((entry) => (
              <div key={entry.id} className="soft-subcard p-3.5">
                <div className="text-[14px] font-semibold text-[#151A18]">
                  {entry.patientText ||
                    `${entry.actorName} (${entry.hospitalName}) · ${entry.action}`}
                </div>
                <div className="text-[12px] text-[#65706A] mt-0.5">{entry.timestamp}</div>
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}
