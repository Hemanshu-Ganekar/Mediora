import { FormEvent, useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  ApiError,
  listActiveHospitals,
  loadBackendSnapshot,
  registerPatient,
} from '../../lib/api';
import { useAppStore } from '../../store/useAppStore';
import type { HospitalRecord } from '../../lib/api';
import { MedioraLogoMark } from '../../components/mascot/Mascot';

export function PatientRegistrationPage() {
  const navigate = useNavigate();
  const setAuthenticatedUser = useAppStore((state) => state.setAuthenticatedUser);
  const hydrateBackendData = useAppStore((state) => state.hydrateBackendData);
  const setBackendStatus = useAppStore((state) => state.setBackendStatus);
  const [hospitals, setHospitals] = useState<HospitalRecord[]>([]);
  const [hospitalError, setHospitalError] = useState('');
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
  const [hospitalId, setHospitalId] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    let active = true;
    listActiveHospitals().then(
      (items) => {
        if (!active) return;
        setHospitals(items);
        setHospitalId(items[0]?.id || '');
      },
      (reason: unknown) => {
        if (!active) return;
        console.error('Unable to load active hospitals.', reason);
        setHospitalError('Hospitals could not be loaded. Please try again later.');
      }
    );
    return () => {
      active = false;
    };
  }, []);

  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setSubmitting(true);
    setError('');
    setBackendStatus('connecting');
    try {
      const { user } = await registerPatient({
        username: username.trim(),
        password,
        name: name.trim(),
        phone: phone.trim(),
        hospitalId,
      });
      setAuthenticatedUser(user);
      const snapshot = await loadBackendSnapshot();
      if (snapshot.user.id !== user.id) {
        throw new Error('Registered account does not match the loaded session.');
      }
      hydrateBackendData(snapshot);
      setBackendStatus('online');
      navigate('/app/patient/home', { replace: true });
    } catch (reason: unknown) {
      setBackendStatus(reason instanceof ApiError && reason.status < 500 ? 'online' : 'offline');
      console.error('Patient registration failed.', reason);
      setError(
        reason instanceof ApiError && reason.status === 409
          ? 'That username is already in use.'
          : reason instanceof ApiError && reason.status === 404
            ? 'The selected hospital is no longer accepting registrations.'
            : 'Could not create your account. Check the backend connection and try again.'
      );
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <main className="min-h-screen max-w-2xl mx-auto px-6 py-10 flex flex-col justify-center">
      <Link to="/" className="flex items-center gap-3 mb-8 w-fit">
        <MedioraLogoMark size={40} />
        <span className="text-[22px] font-bold tracking-tight text-[#151A18]">Mediora</span>
      </Link>
      <section className="soft-card p-6 sm:p-8 space-y-6">
        <div>
          <h1 className="text-[28px] font-bold text-[#151A18]">Create patient account</h1>
          <p className="mt-2 text-sm text-[#65706A]">
            Your account will be linked to a new private patient record at the selected hospital.
          </p>
        </div>
        <form onSubmit={submit} className="space-y-4">
          <label className="block text-[13px] font-semibold text-[#65706A]">
            Full name
            <input
              required
              maxLength={120}
              value={name}
              onChange={(event) => setName(event.target.value)}
              className="mt-1.5 w-full px-4 py-3 soft-input"
            />
          </label>
          <label className="block text-[13px] font-semibold text-[#65706A]">
            Phone
            <input
              required
              maxLength={40}
              type="tel"
              value={phone}
              onChange={(event) => setPhone(event.target.value)}
              className="mt-1.5 w-full px-4 py-3 soft-input"
            />
          </label>
          <label className="block text-[13px] font-semibold text-[#65706A]">
            Hospital
            <select
              required
              disabled={!hospitals.length}
              value={hospitalId}
              onChange={(event) => setHospitalId(event.target.value)}
              className="mt-1.5 w-full px-4 py-3 soft-input bg-white"
            >
              <option value="" disabled>Select an active hospital</option>
              {hospitals.map((hospital) => (
                <option key={hospital.id} value={hospital.id}>
                  {hospital.name}{hospital.city ? ` · ${hospital.city}` : ''}
                </option>
              ))}
            </select>
          </label>
          <label className="block text-[13px] font-semibold text-[#65706A]">
            Username
            <input
              required
              minLength={3}
              maxLength={80}
              autoComplete="username"
              value={username}
              onChange={(event) => setUsername(event.target.value)}
              className="mt-1.5 w-full px-4 py-3 soft-input"
            />
          </label>
          <label className="block text-[13px] font-semibold text-[#65706A]">
            Password (12+ characters)
            <input
              required
              minLength={12}
              maxLength={256}
              type="password"
              autoComplete="new-password"
              value={password}
              onChange={(event) => setPassword(event.target.value)}
              className="mt-1.5 w-full px-4 py-3 soft-input"
            />
          </label>
          {(hospitalError || (hospitals.length === 0 && !hospitalError)) && (
            <p role="status" className="text-[13px] text-[#B42318]">
              {hospitalError || 'No active hospitals are accepting registrations yet.'}
            </p>
          )}
          {error && <p role="alert" className="text-[13px] text-[#B42318]">{error}</p>}
          <button
            type="submit"
            disabled={submitting || !hospitals.length}
            className="w-full pill-btn-black text-[15px] disabled:opacity-50"
          >
            {submitting ? 'Creating account...' : 'Create account'}
          </button>
        </form>
        <p className="text-center text-[13px] text-[#65706A]">
          Already registered? <Link to="/" className="font-semibold underline">Sign in</Link>
        </p>
      </section>
    </main>
  );
}
