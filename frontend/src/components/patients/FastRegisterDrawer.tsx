import { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  Camera,
  ChevronDown,
  ChevronUp,
} from 'lucide-react';
import { RightDrawer } from '../ui/ToastAndModal';
import { useAppStore } from '../../store/useAppStore';
import { ParsedDocumentFields, Patient } from '../../types';
import { DocumentScanModal } from '../../features/scanner/DocumentScanModal';
import { lookupPatientByUsername } from '../../lib/api';

interface FastRegisterDrawerProps {
  open: boolean;
  onClose: () => void;
  prefill?: {
    name?: string;
    phone?: string;
    age?: string;
    sex?: 'Male' | 'Female' | 'Other';
  };
  onCreated: (patient: Patient) => void;
  onOpenExisting: (patient: Patient) => void;
}

export function FastRegisterDrawer({
  open,
  onClose,
  prefill,
  onCreated,
  onOpenExisting,
}: FastRegisterDrawerProps) {
  const {
    patients,
    addPatient,
    addPatientFromLookup,
    pushToast,
    role,
  } = useAppStore();

  const [username, setUsername] = useState('');
  const [matchedPatient, setMatchedPatient] = useState<Patient | null>(null);
  const [lookupPending, setLookupPending] = useState(false);
  const [name, setName] = useState(prefill?.name || '');
  const [phone, setPhone] = useState(prefill?.phone || '');
  const [age, setAge] = useState(prefill?.age || '');
  const [sex, setSex] = useState<'Male' | 'Female' | 'Other'>(
    prefill?.sex || 'Female'
  );
  const [patientConsentConfirmed, setPatientConsentConfirmed] = useState(false);
  const [patientNotPresent, setPatientNotPresent] = useState(false);

  const [showMore, setShowMore] = useState(false);
  const [bloodGroup, setBloodGroup] = useState('');
  const [allergiesText, setAllergiesText] = useState('');
  const [conditionsText, setConditionsText] = useState('');
  const [emergencyName, setEmergencyName] = useState('');
  const [emergencyPhone, setEmergencyPhone] = useState('');
  const [abhaNumber, setAbhaNumber] = useState('');

  const [scanOpen, setScanOpen] = useState(false);

  useEffect(() => {
    if (prefill && role !== 'doctor') {
      if (prefill.name) setName(prefill.name);
      if (prefill.phone) setPhone(prefill.phone);
      if (prefill.age) setAge(prefill.age);
      if (prefill.sex) setSex(prefill.sex);
    }
  }, [prefill, role]);

  const phoneDigits = phone.replace(/\D/g, '').slice(-10);
  const existingMatch = useMemo(() => {
    if (phoneDigits.length < 10) return null;
    return (
      patients.find(
        (p) => p.phone.replace(/\D/g, '').slice(-10) === phoneDigits
      ) || null
    );
  }, [patients, phoneDigits]);

  const reset = () => {
    setUsername('');
    setMatchedPatient(null);
    setLookupPending(false);
    setName('');
    setPhone('');
    setAge('');
    setSex('Female');
    setPatientConsentConfirmed(false);
    setPatientNotPresent(false);
    setShowMore(false);
    setBloodGroup('');
    setAllergiesText('');
    setConditionsText('');
    setEmergencyName('');
    setEmergencyPhone('');
    setAbhaNumber('');
  };

  const handleClose = () => {
    reset();
    onClose();
  };

  const handleScanAutofill = (parsed: ParsedDocumentFields) => {
    if (parsed.patient.name) setName(parsed.patient.name);
    if (parsed.patient.phone) setPhone(parsed.patient.phone);
    if (parsed.patient.age) setAge(parsed.patient.age.replace(/\D/g, ''));
    if (
      parsed.patient.sex === 'Male' ||
      parsed.patient.sex === 'Female' ||
      parsed.patient.sex === 'Other'
    ) {
      setSex(parsed.patient.sex);
    }
    setScanOpen(false);
    pushToast('Fields filled from scan', 'ok');
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (role === 'doctor') {
      if (!username.trim()) {
        pushToast('Enter the patient username', 'warn');
        return;
      }
      setLookupPending(true);
      setMatchedPatient(null);
      try {
        const patient = await lookupPatientByUsername(username.trim());
        setMatchedPatient(patient);
      } catch (error) {
        pushToast(
          error instanceof Error ? error.message : 'Could not find an accessible patient.',
          'err'
        );
      } finally {
        setLookupPending(false);
      }
      return;
    }

    if (!name.trim() || !phone.trim() || !age.trim()) {
      pushToast('Enter name, phone, and age', 'warn');
      return;
    }
    if (existingMatch) {
      onOpenExisting(existingMatch);
      handleClose();
      return;
    }
    if (!patientNotPresent && !patientConsentConfirmed) {
      pushToast('Confirm the patient is present and has consented', 'warn');
      return;
    }

    const allergies = allergiesText
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean);
    const conditions = conditionsText
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean);

    const created = addPatient({
      name: name.trim(),
      phone: phone.trim(),
      age: Number(age) || 30,
      sex,
      bloodGroup: bloodGroup || undefined,
      allergies,
      conditions,
      emergencyName: emergencyName || undefined,
      emergencyPhone: emergencyPhone || undefined,
      provisional: patientNotPresent,
    });

    pushToast(
      patientNotPresent ? 'Provisional card created' : 'Patient card created',
      'ok'
    );
    handleClose();
    onCreated(created);
  };

  const handleAddExisting = () => {
    if (!matchedPatient) return;
    addPatientFromLookup(matchedPatient);
    onOpenExisting(matchedPatient);
    handleClose();
  };

  return (
    <>
      <RightDrawer open={open} onClose={handleClose} title="New patient">
        <form onSubmit={handleSubmit} className="space-y-4">
          {role === 'doctor' ? (
            <>
              <p className="text-[13px] leading-5 text-[#65706A]">
                Find and link an existing patient account. No new patient account or
                medical record will be created.
              </p>
              <div>
                <label className="block text-[13px] font-semibold text-[#65706A] mb-1">
                  Patient username *
                </label>
                <input
                  type="text"
                  required
                  autoFocus
                  autoComplete="username"
                  value={username}
                  onChange={(event) => {
                    setUsername(event.target.value);
                    setMatchedPatient(null);
                  }}
                  placeholder="Enter the patient's Mediora username"
                  className="w-full px-4 py-3 text-[16px] soft-input"
                />
              </div>
              <button
                type="submit"
                disabled={lookupPending}
                className="w-full pill-btn-black text-[16px] soft-focus disabled:opacity-60"
              >
                {lookupPending ? 'Searching...' : 'Find patient'}
              </button>
              {matchedPatient && (
                <div className="soft-subcard p-4 space-y-3">
                  <div>
                    <div className="text-[15px] font-bold text-[#151A18]">
                      {matchedPatient.healthCard.name}
                    </div>
                    <div className="text-[12px] text-[#65706A]">
                      {matchedPatient.healthId}
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={handleAddExisting}
                    className="w-full min-h-[44px] rounded-full bg-[#151A18] text-white text-[14px] font-bold"
                  >
                    Add and open patient record
                  </button>
                </div>
              )}
              <p className="text-[12px] leading-5 text-[#65706A]">
                Patients at another hospital must first grant this hospital access
                from their patient account.
              </p>
            </>
          ) : (
            <>
          <button
            type="button"
            onClick={() => setScanOpen(true)}
            className="w-full min-h-[48px] px-4 rounded-[18px] bg-[#E9F2EC] hover:bg-[#DCEBDD] text-[#1D6B39] font-bold text-[14px] flex items-center justify-center gap-2 transition-colors soft-focus"
          >
            <Camera className="w-4 h-4" />
            <span>Scan ID / old slip</span>
          </button>

          <div>
            <label className="block text-[13px] font-semibold text-[#65706A] mb-1">
              Name *
            </label>
            <input
              type="text"
              required
              autoFocus
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="e.g. Sunita Patil"
              className="w-full px-4 py-3 text-[16px] soft-input"
            />
          </div>

          <div>
            <label className="block text-[13px] font-semibold text-[#65706A] mb-1">
              Phone *
            </label>
            <input
              type="tel"
              required
              value={phone}
              onChange={(e) => setPhone(e.target.value)}
              placeholder="+91 98220 12345"
              className="w-full px-4 py-3 text-[16px] soft-input tabular-nums"
            />
          </div>

          {existingMatch && (
            <div className="p-3.5 rounded-[16px] bg-[#FEF3C7] border border-[#F59E0B] flex items-center justify-between gap-3">
              <div className="flex items-center gap-2 text-[13px] font-bold text-[#9A5B04]">
                <AlertTriangle className="w-4 h-4 shrink-0" />
                <span>
                  Found: {existingMatch.healthCard.name}, {existingMatch.healthCard.age}
                </span>
              </div>
              <button
                type="button"
                onClick={() => {
                  handleClose();
                  onOpenExisting(existingMatch);
                }}
                className="px-3.5 py-1.5 rounded-full bg-[#151A18] text-white text-[12px] font-bold"
              >
                Open folder?
              </button>
            </div>
          )}

          <div className="grid grid-cols-12 gap-3">
            <div className="col-span-4">
              <label className="block text-[13px] font-semibold text-[#65706A] mb-1">
                Age *
              </label>
              <input
                type="number"
                min={0}
                max={120}
                required
                value={age}
                onChange={(e) => setAge(e.target.value)}
                placeholder="45"
                className="w-full px-4 py-3 text-[16px] soft-input tabular-nums"
              />
            </div>

            <div className="col-span-8">
              <label className="block text-[13px] font-semibold text-[#65706A] mb-1">
                Sex *
              </label>
              <div className="grid grid-cols-3 gap-2">
                {(['Male', 'Female', 'Other'] as const).map((s) => (
                  <button
                    key={s}
                    type="button"
                    onClick={() => setSex(s)}
                    className={`min-h-[48px] rounded-[14px] text-[14px] font-bold transition-colors soft-focus ${
                      sex === s
                        ? 'bg-[#151A18] text-white'
                        : 'bg-[#F6F9F6] text-[#65706A] border border-black/8 hover:text-[#151A18]'
                    }`}
                  >
                    {s}
                  </button>
                ))}
              </div>
            </div>
          </div>

          {/* Record patient presence before creating a non-provisional card. */}
          <div className="soft-subcard p-4 space-y-3">
            <div className="flex items-center justify-between">
              <span className="text-[13px] font-bold text-[#151A18]">
                Patient consent
              </span>
              <label className="inline-flex items-center gap-2 text-[12px] font-semibold text-[#65706A] cursor-pointer">
                <input
                  type="checkbox"
                  checked={patientNotPresent}
                  onChange={(e) => setPatientNotPresent(e.target.checked)}
                />
                <span>Patient not present</span>
              </label>
            </div>

            {!patientNotPresent ? (
              <label className="flex items-start gap-2 text-[12px] text-[#65706A]">
                <input
                  type="checkbox"
                  checked={patientConsentConfirmed}
                  onChange={(event) => setPatientConsentConfirmed(event.target.checked)}
                />
                <span>I confirm the patient is present and has agreed to create this record.</span>
              </label>
            ) : (
              <div className="text-[12px] text-[#9A5B04] font-semibold">
                Creates a provisional card. Do not treat this as verified patient consent.
              </div>
            )}
          </div>

          {/* Optional Details */}
          <button
            type="button"
            onClick={() => setShowMore((v) => !v)}
            className="w-full py-1 text-[13px] font-semibold text-[#65706A] hover:text-[#151A18] flex items-center justify-between"
          >
            <span>Add more later</span>
            {showMore ? (
              <ChevronUp className="w-4 h-4" />
            ) : (
              <ChevronDown className="w-4 h-4" />
            )}
          </button>

          {showMore && (
            <div className="soft-subcard p-4 space-y-3">
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-[12px] font-semibold text-[#65706A] mb-1">
                    Blood group
                  </label>
                  <select
                    value={bloodGroup}
                    onChange={(e) => setBloodGroup(e.target.value)}
                    className="w-full px-3 py-2.5 text-[14px] soft-input bg-white"
                  >
                    <option value="">Select</option>
                    {['O+', 'O-', 'A+', 'A-', 'B+', 'B-', 'AB+', 'AB-'].map(
                      (bg) => (
                        <option key={bg} value={bg}>
                          {bg}
                        </option>
                      )
                    )}
                  </select>
                </div>
                <div>
                  <label className="block text-[12px] font-semibold text-[#65706A] mb-1">
                    Allergies
                  </label>
                  <input
                    type="text"
                    value={allergiesText}
                    onChange={(e) => setAllergiesText(e.target.value)}
                    placeholder="Penicillin, Sulfa"
                    className="w-full px-3 py-2.5 text-[14px] soft-input bg-white"
                  />
                </div>
              </div>

              <div>
                <label className="block text-[12px] font-semibold text-[#65706A] mb-1">
                  Long-term illness
                </label>
                <input
                  type="text"
                  value={conditionsText}
                  onChange={(e) => setConditionsText(e.target.value)}
                  placeholder="High BP, Diabetes"
                  className="w-full px-3 py-2.5 text-[14px] soft-input bg-white"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <input
                  type="text"
                  value={emergencyName}
                  onChange={(e) => setEmergencyName(e.target.value)}
                  placeholder="Emergency name"
                  className="w-full px-3 py-2.5 text-[14px] soft-input bg-white"
                />
                <input
                  type="tel"
                  value={emergencyPhone}
                  onChange={(e) => setEmergencyPhone(e.target.value)}
                  placeholder="Emergency phone"
                  className="w-full px-3 py-2.5 text-[14px] soft-input bg-white"
                />
              </div>

              <div>
                <label className="block text-[12px] font-semibold text-[#65706A] mb-1">
                  ABHA number (optional)
                </label>
                <input
                  type="text"
                  value={abhaNumber}
                  onChange={(e) => setAbhaNumber(e.target.value)}
                  placeholder="XX-XXXX-XXXX-XXXX"
                  className="w-full px-3 py-2.5 text-[14px] soft-input bg-white tabular-nums"
                />
              </div>
            </div>
          )}

          <button
            type="submit"
            className="w-full pill-btn-black text-[16px] soft-focus"
          >
            Create
          </button>
            </>
          )}
        </form>
      </RightDrawer>

      <DocumentScanModal
        open={scanOpen}
        onClose={() => setScanOpen(false)}
        uploaderRole="staff"
        onAutofillRegistration={handleScanAutofill}
      />
    </>
  );
}
