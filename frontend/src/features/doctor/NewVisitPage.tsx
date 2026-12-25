import { useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { AlertTriangle, ArrowLeft, Mic, MicOff, Plus, Trash2 } from 'lucide-react';
import { useAppStore } from '../../store/useAppStore';
import { useI18n } from '../../i18n';
import { DosageScheduleBadge } from '../../components/ui/VoiceAndDosage';
import { MedicineChange } from '../../types';

const REASON_KEYS = ['fever', 'cough', 'headache', 'bpCheck', 'sugarCheck', 'stomachPain'];
const DIAGNOSIS_KEYS = ['fever', 'highBp', 'diabetes', 'cold', 'bodyAche', 'lowIron'];
const MED_PRESETS = [
  { name: 'Paracetamol', dose: '500 mg', forWhat: 'Fever' },
  { name: 'Telma 40', dose: '40 mg', forWhat: 'High BP' },
  { name: 'Metformin 500', dose: '500 mg', forWhat: 'Sugar' },
  { name: 'Amoxicillin 500', dose: '500 mg', forWhat: 'Infection' },
  { name: 'Pan-D', dose: '1 cap', forWhat: 'Acidity' },
];
const FREQ_CHIPS = ['1-0-0', '1-0-1', '1-1-1', '0-0-1'];
const DAY_CHIPS = [3, 5, 7, 30];
const FOLLOWUP_CHIPS = [
  { label: '3d', value: '19 Dec' },
  { label: '1w', value: '23 Dec' },
  { label: '1m', value: '16 Jan' },
  { label: '—', value: '' },
];

type SpeechRecCtor = new () => {
  lang: string;
  interimResults: boolean;
  onresult: ((e: { results: ArrayLike<{ 0: { transcript: string } }> }) => void) | null;
  onerror: (() => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
};

export function NewVisitPage() {
  const [params] = useSearchParams();
  const navigate = useNavigate();
  const { bcp47, t } = useI18n();
  const {
    patients,
    activeUserName,
    activeHospitalName,
    applyConfirmedVisit,
    pendingVisitDraft,
    setPendingVisitDraft,
    activeAppointmentId,
    setActiveAppointmentId,
    updateAppointmentStatus,
    pushToast,
  } = useAppStore();

  const patientId = params.get('patient') || patients[0]?.id;
  const aptParam = params.get('apt') || activeAppointmentId;
  const patient = patients.find((p) => p.id === patientId);

  const [reason, setReason] = useState('Fever');
  const [whatWasFound, setWhatWasFound] = useState('');
  const [treatmentGiven, setTreatmentGiven] = useState('Rest and fluids');
  const [bp, setBp] = useState(patient?.healthCard.latestVitals.bp || '');
  const [sugar, setSugar] = useState(patient?.healthCard.latestVitals.sugar || '');
  const [weight, setWeight] = useState(patient?.healthCard.latestVitals.weight || '');
  const [spo2, setSpo2] = useState(patient?.healthCard.latestVitals.spo2 || '');
  const [followUpDate, setFollowUpDate] = useState('19 Dec');

  useEffect(() => {
    if (!pendingVisitDraft) return;
    if (pendingVisitDraft.reason) setReason(pendingVisitDraft.reason);
    if (pendingVisitDraft.whatWasFound) setWhatWasFound(pendingVisitDraft.whatWasFound);
    if (pendingVisitDraft.treatmentGiven) setTreatmentGiven(pendingVisitDraft.treatmentGiven);
    setPendingVisitDraft(null);
    pushToast(t('assistant.draftLabel'), 'ok');
  }, [pendingVisitDraft, setPendingVisitDraft, pushToast, t]);

  const [medList, setMedList] = useState<MedicineChange[]>([]);
  const [stopNames, setStopNames] = useState<string[]>([]);
  const [overrideReason, setOverrideReason] = useState('');
  const [allowConflict, setAllowConflict] = useState(false);

  const [medName, setMedName] = useState('Paracetamol');
  const [medDose, setMedDose] = useState('500 mg');
  const [medFreq, setMedFreq] = useState('1-0-1');
  const [medDays, setMedDays] = useState(5);
  const [medForWhat, setMedForWhat] = useState('Fever');

  const [dictatingField, setDictatingField] = useState<'reason' | 'found' | 'advice' | null>(null);
  const recRef = useRef<InstanceType<SpeechRecCtor> | null>(null);

  const speechSupported =
    typeof window !== 'undefined' &&
    Boolean(
      (window as unknown as Record<string, unknown>).SpeechRecognition ||
        (window as unknown as Record<string, unknown>).webkitSpeechRecognition
    );

  const toggleDictation = (field: 'reason' | 'found' | 'advice') => {
    if (!speechSupported) {
      pushToast(t('errors.micUnsupported'), 'warn');
      return;
    }
    if (dictatingField === field) {
      recRef.current?.stop();
      setDictatingField(null);
      return;
    }
    const Ctor = (
      (window as unknown as Record<string, SpeechRecCtor>).SpeechRecognition ||
      (window as unknown as Record<string, SpeechRecCtor>).webkitSpeechRecognition
    );
    const rec = new Ctor();
    rec.lang = bcp47;
    rec.interimResults = false;
    rec.onresult = (event) => {
      const transcript = event.results?.[0]?.[0]?.transcript || '';
      if (!transcript) return;
      if (field === 'reason') setReason(transcript);
      else if (field === 'found') setWhatWasFound(transcript);
      else setTreatmentGiven(transcript);
    };
    rec.onerror = () => {
      setDictatingField(null);
      pushToast(t('errors.micUnsupported'), 'warn');
    };
    rec.onend = () => setDictatingField(null);
    recRef.current = rec;
    setDictatingField(field);
    rec.start();
  };

  const allergyConflict = useMemo(() => {
    if (!patient) return null;
    const allergies = patient.healthCard.allergies.map((a) => a.toLowerCase());
    for (const m of medList) {
      const lower = m.name.toLowerCase();
      for (const a of allergies) {
        if (
          lower.includes(a) ||
          (a.includes('penicillin') &&
            (lower.includes('amox') || lower.includes('ampicillin')))
        ) {
          return `${m.name} conflicts with ${a} allergy`;
        }
      }
    }
    return null;
  }, [medList, patient]);

  if (!patient) {
    return (
      <div className="soft-card p-8 text-center">
        <button
          type="button"
          onClick={() => navigate('/app/doctor/home')}
          className="pill-btn-black px-6 cursor-pointer"
        >
          {t('common.back')}
        </button>
      </div>
    );
  }

  const handleAddMed = () => {
    if (!medName.trim()) return;
    setMedList([
      ...medList,
      {
        name: medName.trim(),
        dose: medDose.trim() || '1 tab',
        frequency: medFreq,
        durationDays: medDays,
        forWhat: medForWhat || whatWasFound || reason,
        action: 'new',
      },
    ]);
  };

  const handleSave = (e: React.FormEvent) => {
    e.preventDefault();
    if (!reason.trim() || !whatWasFound.trim()) {
      pushToast('Enter reason and finding', 'warn');
      return;
    }
    if (allergyConflict && (!allowConflict || !overrideReason.trim())) {
      pushToast('Resolve allergy conflict first', 'err');
      return;
    }

    applyConfirmedVisit(
      patient.id,
      {
        date: '16 Dec',
        hospitalName: activeHospitalName,
        doctorName: activeUserName || 'Dr. Ananya Rao',
        doctorSpeciality: 'General Medicine',
        reason: reason.trim(),
        whatWasFound: whatWasFound.trim(),
        testsDone: [],
        treatmentGiven: treatmentGiven.trim() || 'Follow instructions',
        medicinesChanged: medList,
        followUpDate: followUpDate || undefined,
        attachedDocumentIds: [],
        vitalsRecorded: { bp, sugar, weight, spo2 },
      },
      { stopMedicineNames: stopNames }
    );

    if (aptParam) {
      updateAppointmentStatus(aptParam, 'done');
      setActiveAppointmentId(null);
    }

    pushToast(t('common.save'), 'ok');
    navigate(`/app/doctor/patient/${patient.id}`);
  };

  return (
    <div className="max-w-[1040px] mx-auto space-y-5">
      <div className="flex items-center gap-3">
        <button
          type="button"
          onClick={() => navigate(`/app/doctor/patient/${patient.id}`)}
          className="w-10 h-10 rounded-full bg-white border border-black/8 flex items-center justify-center cursor-pointer"
          aria-label={t('common.back')}
        >
          <ArrowLeft className="w-4 h-4" />
        </button>
        <h1 className="text-[24px] font-bold text-[#151A18]">
          {t('doctor.newVisit')} · {patient.healthCard.name}
        </h1>
      </div>

      <form onSubmit={handleSave} className="grid grid-cols-12 gap-6 items-start">
        <div className="col-span-12 lg:col-span-8 space-y-5">
          {/* 1. Reason (with keyed glossary chips + mic dictation) */}
          <section className="soft-card p-6 space-y-3">
            <div className="flex items-center justify-between">
              <h2 className="text-[18px] font-bold text-[#151A18]">1. {t('common.illness')}</h2>
              {speechSupported && (
                <button
                  type="button"
                  onClick={() => toggleDictation('reason')}
                  className={`h-9 px-3 rounded-full text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer ${
                    dictatingField === 'reason'
                      ? 'bg-red-100 text-red-900'
                      : 'bg-[#EEF4EA] text-[#151A18]'
                  }`}
                >
                  {dictatingField === 'reason' ? (
                    <MicOff className="w-3.5 h-3.5" />
                  ) : (
                    <Mic className="w-3.5 h-3.5" />
                  )}
                  <span>
                    {dictatingField === 'reason' ? t('common.listening') : t('common.dictate')}
                  </span>
                </button>
              )}
            </div>
            <div className="flex flex-wrap gap-2">
              {REASON_KEYS.map((key) => {
                const label = t(`glossary.${key}`);
                return (
                  <button
                    key={key}
                    type="button"
                    onClick={() => setReason(label)}
                    className={`min-h-[40px] px-4 rounded-full text-[14px] font-semibold cursor-pointer ${
                      reason === label
                        ? 'bg-[#151A18] text-white'
                        : 'bg-[#EEF2EE] text-[#65706A] hover:text-[#151A18]'
                    }`}
                  >
                    {label}
                  </button>
                );
              })}
            </div>
            <input
              type="text"
              required
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              placeholder={t('common.illness')}
              className="w-full px-4 py-3 text-[16px] soft-input"
            />
          </section>

          {/* 2. Finding + Vitals */}
          <section className="soft-card p-6 space-y-4">
            <div className="flex items-center justify-between">
              <h2 className="text-[18px] font-bold text-[#151A18]">2. Finding</h2>
              {speechSupported && (
                <button
                  type="button"
                  onClick={() => toggleDictation('found')}
                  className={`h-9 px-3 rounded-full text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer ${
                    dictatingField === 'found'
                      ? 'bg-red-100 text-red-900'
                      : 'bg-[#EEF4EA] text-[#151A18]'
                  }`}
                >
                  <Mic className="w-3.5 h-3.5" />
                  <span>{t('common.dictate')}</span>
                </button>
              )}
            </div>
            <div className="flex flex-wrap gap-2">
              {DIAGNOSIS_KEYS.map((key) => {
                const label = t(`glossary.${key}`);
                return (
                  <button
                    key={key}
                    type="button"
                    onClick={() => setWhatWasFound(label)}
                    className={`px-3.5 py-1.5 rounded-full text-[13px] font-semibold cursor-pointer ${
                      whatWasFound === label
                        ? 'bg-[#151A18] text-white'
                        : 'bg-[#EEF2EE] text-[#65706A]'
                    }`}
                  >
                    {label}
                  </button>
                );
              })}
            </div>
            <input
              type="text"
              required
              value={whatWasFound}
              onChange={(e) => setWhatWasFound(e.target.value)}
              className="w-full px-4 py-3 text-[16px] soft-input"
            />

            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
              {[
                { label: t('patient.bp'), val: bp, set: setBp, ph: '120/80' },
                { label: t('patient.sugar'), val: sugar, set: setSugar, ph: '110' },
                { label: t('patient.weight'), val: weight, set: setWeight, ph: '70' },
                { label: t('patient.oxygen'), val: spo2, set: setSpo2, ph: '98%' },
              ].map((v) => (
                <div key={v.label}>
                  <label className="block text-[12px] font-semibold text-[#65706A] mb-1">
                    {v.label}
                  </label>
                  <input
                    type="text"
                    value={v.val}
                    onChange={(e) => v.set(e.target.value)}
                    placeholder={v.ph}
                    className="w-full px-3 py-2.5 text-[15px] soft-input tabular-nums"
                  />
                </div>
              ))}
            </div>
          </section>

          {/* 3. Medicines */}
          <section className="soft-card p-6 space-y-4">
            <h2 className="text-[18px] font-bold text-[#151A18]">3. {t('common.medicine')}</h2>

            {allergyConflict && (
              <div className="p-4 rounded-[18px] bg-[#FEE2E2] border border-[#FCA5A5] space-y-3">
                <div className="flex items-center gap-2 text-[#B42318] font-bold text-[15px]">
                  <AlertTriangle className="w-5 h-5 shrink-0" />
                  <span>{allergyConflict}</span>
                </div>
                <div className="flex gap-2">
                  <button
                    type="button"
                    onClick={() =>
                      setMedList(
                        medList.filter((m) => !m.name.toLowerCase().includes('amox'))
                      )
                    }
                    className="px-4 py-2 rounded-full bg-[#151A18] text-white text-[13px] font-bold cursor-pointer"
                  >
                    Remove
                  </button>
                  <button
                    type="button"
                    onClick={() => setAllowConflict(true)}
                    className="px-4 py-2 rounded-full bg-white text-[#B42318] border border-[#FCA5A5] text-[13px] font-bold cursor-pointer"
                  >
                    Override
                  </button>
                </div>
                {allowConflict && (
                  <input
                    type="text"
                    value={overrideReason}
                    onChange={(e) => setOverrideReason(e.target.value)}
                    placeholder="Reason..."
                    className="w-full px-3 py-2 text-[14px] bg-white rounded-[12px] border border-[#FCA5A5]"
                  />
                )}
              </div>
            )}

            <div className="flex flex-wrap gap-1.5">
              {MED_PRESETS.map((mp) => (
                <button
                  key={mp.name}
                  type="button"
                  onClick={() => {
                    setMedName(mp.name);
                    setMedDose(mp.dose);
                    setMedForWhat(mp.forWhat);
                  }}
                  className={`px-3 py-1.5 rounded-full text-[13px] font-semibold cursor-pointer ${
                    medName === mp.name
                      ? 'bg-[#151A18] text-white'
                      : 'bg-[#EEF2EE] text-[#151A18]'
                  }`}
                >
                  {mp.name}
                </button>
              ))}
            </div>

            <div className="soft-subcard p-4 space-y-3">
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                <input
                  type="text"
                  value={medName}
                  onChange={(e) => setMedName(e.target.value)}
                  className="px-3 py-2.5 text-[14px] bg-white rounded-[12px] border border-black/10"
                />
                <input
                  type="text"
                  value={medDose}
                  onChange={(e) => setMedDose(e.target.value)}
                  className="px-3 py-2.5 text-[14px] bg-white rounded-[12px] border border-black/10"
                />
                <input
                  type="text"
                  value={medForWhat}
                  onChange={(e) => setMedForWhat(e.target.value)}
                  className="px-3 py-2.5 text-[14px] bg-white rounded-[12px] border border-black/10"
                />
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex flex-wrap gap-1.5">
                  {FREQ_CHIPS.map((f) => (
                    <button
                      key={f}
                      type="button"
                      onClick={() => setMedFreq(f)}
                      className={`px-3 py-1 rounded-full text-[12px] font-semibold cursor-pointer ${
                        medFreq === f
                          ? 'bg-[#151A18] text-white'
                          : 'bg-white text-[#65706A] border border-black/8'
                      }`}
                    >
                      {f}
                    </button>
                  ))}
                  {DAY_CHIPS.map((d) => (
                    <button
                      key={d}
                      type="button"
                      onClick={() => setMedDays(d)}
                      className={`px-3 py-1 rounded-full text-[12px] font-semibold cursor-pointer ${
                        medDays === d
                          ? 'bg-[#C6F432] text-[#151A18]'
                          : 'bg-white text-[#65706A] border border-black/8'
                      }`}
                    >
                      {d}d
                    </button>
                  ))}
                </div>
                <button
                  type="button"
                  onClick={handleAddMed}
                  className="min-h-[40px] px-4 rounded-full bg-[#151A18] text-white text-[13px] font-bold inline-flex items-center gap-1 cursor-pointer"
                >
                  <Plus className="w-4 h-4" /> Add
                </button>
              </div>
              <DosageScheduleBadge frequency={medFreq} durationDays={medDays} />
            </div>

            {medList.map((m, idx) => (
              <div
                key={idx}
                className="p-3 rounded-[14px] bg-[#E9F2EC] flex items-center justify-between"
              >
                <div className="text-[14px] font-bold text-[#151A18]">
                  {m.action.toUpperCase()}: {m.name} {m.dose} · {m.frequency}
                </div>
                <button
                  type="button"
                  onClick={() => setMedList(medList.filter((_, i) => i !== idx))}
                  className="text-[#B42318] cursor-pointer"
                >
                  <Trash2 className="w-4 h-4" />
                </button>
              </div>
            ))}

            {patient.medicines.some((m) => m.active) && (
              <div className="flex flex-wrap gap-1.5 pt-2">
                {patient.medicines
                  .filter((m) => m.active)
                  .map((m) => (
                    <button
                      key={m.id}
                      type="button"
                      onClick={() => {
                        if (stopNames.includes(m.name)) {
                          setStopNames(stopNames.filter((n) => n !== m.name));
                          setMedList(medList.filter((x) => x.name !== m.name));
                        } else {
                          setStopNames([...stopNames, m.name]);
                          setMedList([
                            ...medList,
                            {
                              name: m.name,
                              dose: m.dose,
                              frequency: '',
                              durationDays: 0,
                              forWhat: 'Stopped',
                              action: 'stop',
                            },
                          ]);
                        }
                      }}
                      className={`px-3 py-1 rounded-full text-[12px] font-semibold cursor-pointer ${
                        stopNames.includes(m.name)
                          ? 'bg-[#FEE2E2] text-[#B42318]'
                          : 'bg-[#EEF2EE] text-[#65706A]'
                      }`}
                    >
                      Stop {m.name}
                    </button>
                  ))}
              </div>
            )}
          </section>

          {/* 4. Advice & Follow-up */}
          <section className="soft-card p-6 space-y-3">
            <div className="flex items-center justify-between">
              <h2 className="text-[18px] font-bold text-[#151A18]">4. Advice</h2>
              {speechSupported && (
                <button
                  type="button"
                  onClick={() => toggleDictation('advice')}
                  className="h-9 px-3 rounded-full bg-[#EEF4EA] text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
                >
                  <Mic className="w-3.5 h-3.5" />
                  <span>{t('common.dictate')}</span>
                </button>
              )}
            </div>
            <input
              type="text"
              value={treatmentGiven}
              onChange={(e) => setTreatmentGiven(e.target.value)}
              className="w-full px-4 py-3 text-[15px] soft-input"
            />
            <div className="flex flex-wrap gap-2">
              {FOLLOWUP_CHIPS.map((fc) => (
                <button
                  key={fc.label}
                  type="button"
                  onClick={() => setFollowUpDate(fc.value)}
                  className={`min-h-[42px] px-4 rounded-full text-[14px] font-semibold cursor-pointer ${
                    followUpDate === fc.value
                      ? 'bg-[#151A18] text-white'
                      : 'bg-[#EEF2EE] text-[#65706A]'
                  }`}
                >
                  {fc.label}
                </button>
              ))}
            </div>
          </section>

          <button
            type="submit"
            className="w-full pill-btn-black min-h-[54px] text-[16px] cursor-pointer"
          >
            {t('common.save')}
          </button>
        </div>

        <aside className="col-span-12 lg:col-span-4 soft-card p-6 space-y-4 lg:sticky lg:top-24">
          <div className="text-[14px] font-bold text-[#65706A]">{t('common.patient')}</div>
          <div className="soft-subcard p-4 space-y-2.5 text-[14px]">
            <div className="font-bold text-[#151A18]">{reason || '--'}</div>
            <div className="font-semibold text-[#1D6B39]">{whatWasFound || '--'}</div>
            <div className="text-xs text-[#65706A]">
              {medList.map((m) => `${m.action}: ${m.name}`).join(', ') || '—'}
            </div>
          </div>
        </aside>
      </form>
    </div>
  );
}
