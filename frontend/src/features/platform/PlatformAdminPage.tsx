import { FormEvent, useCallback, useEffect, useState } from 'react';
import { Building2, Plus, ShieldCheck, Users } from 'lucide-react';
import {
  createAccount,
  createHospital,
  getPlatformOverview,
  listHospitalAdmins,
  listHospitals,
  setHospitalAdminActive,
  updateHospital,
  type HospitalRecord,
  type HospitalUser,
  type PlatformOverview,
} from '../../lib/api';

const EMPTY_HOSPITAL = { name: '', area: '', city: '', address: '', phone: '' };
const EMPTY_ADMIN = { username: '', password: '', name: '', phone: '' };

export function PlatformAdminPage() {
  const [overview, setOverview] = useState<PlatformOverview | null>(null);
  const [hospitals, setHospitals] = useState<HospitalRecord[]>([]);
  const [admins, setAdmins] = useState<HospitalUser[]>([]);
  const [selectedHospitalId, setSelectedHospitalId] = useState('');
  const [hospitalForm, setHospitalForm] = useState(EMPTY_HOSPITAL);
  const [adminForm, setAdminForm] = useState(EMPTY_ADMIN);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const refresh = useCallback(async () => {
    const [nextOverview, nextHospitals] = await Promise.all([
      getPlatformOverview(),
      listHospitals(),
    ]);
    setOverview(nextOverview);
    setHospitals(nextHospitals);
    setSelectedHospitalId((current) =>
      nextHospitals.some((hospital) => hospital.id === current)
        ? current
        : nextHospitals[0]?.id || ''
    );
  }, []);

  useEffect(() => {
    refresh().catch((reason: unknown) => {
      console.error('Unable to load platform administration data.', reason);
      setError('Platform data could not be loaded. Check your connection and try again.');
    });
  }, [refresh]);

  useEffect(() => {
    if (!selectedHospitalId) {
      setAdmins([]);
      return;
    }
    let active = true;
    listHospitalAdmins(selectedHospitalId).then(
      (items) => {
        if (active) setAdmins(items);
      },
      (reason: unknown) => {
        if (!active) return;
        console.error('Unable to load hospital administrators.', reason);
        setError('Hospital administrator accounts could not be loaded.');
      }
    );
    return () => {
      active = false;
    };
  }, [selectedHospitalId]);

  const submitHospital = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setBusy(true);
    setError('');
    try {
      const hospital = await createHospital(hospitalForm);
      setHospitalForm(EMPTY_HOSPITAL);
      await refresh();
      setSelectedHospitalId(hospital.id);
    } catch (reason: unknown) {
      console.error('Unable to create hospital.', reason);
      setError(reason instanceof Error ? reason.message : 'Could not create hospital.');
    } finally {
      setBusy(false);
    }
  };

  const submitAdmin = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!selectedHospitalId) return;
    setBusy(true);
    setError('');
    try {
      await createAccount({
        ...adminForm,
        role: 'hospital_admin',
        hospitalId: selectedHospitalId,
      });
      setAdminForm(EMPTY_ADMIN);
      setAdmins(await listHospitalAdmins(selectedHospitalId));
      await refresh();
    } catch (reason: unknown) {
      console.error('Unable to create hospital administrator.', reason);
      setError(reason instanceof Error ? reason.message : 'Could not create administrator.');
    } finally {
      setBusy(false);
    }
  };

  const toggleHospital = async (hospital: HospitalRecord) => {
    setBusy(true);
    setError('');
    try {
      await updateHospital(hospital.id, { active: !hospital.active });
      await refresh();
    } catch (reason: unknown) {
      console.error('Unable to update hospital status.', reason);
      setError(reason instanceof Error ? reason.message : 'Could not update hospital status.');
    } finally {
      setBusy(false);
    }
  };

  const toggleAdmin = async (admin: HospitalUser) => {
    setBusy(true);
    setError('');
    try {
      await setHospitalAdminActive(admin.id, !admin.active);
      setAdmins(await listHospitalAdmins(selectedHospitalId));
      await refresh();
    } catch (reason: unknown) {
      console.error('Unable to update hospital administrator status.', reason);
      setError(reason instanceof Error ? reason.message : 'Could not update administrator.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-6">
      <header>
        <h1 className="text-[28px] font-bold text-[#151A18] tracking-tight">Platform administration</h1>
        <p className="mt-1 text-sm text-[#65706A]">
          Manage participating hospitals and their administrator accounts. Clinical records are not shown here.
        </p>
      </header>
      {error && <p role="alert" className="soft-card p-4 text-sm text-[#B42318]">{error}</p>}

      <section className="grid grid-cols-2 xl:grid-cols-4 gap-3">
        {[
          { label: 'Hospitals', value: overview?.hospitals, icon: Building2 },
          { label: 'Active hospitals', value: overview?.activeHospitals, icon: ShieldCheck },
          { label: 'Hospital admins', value: overview?.hospitalAdmins, icon: Users },
          { label: 'Active accounts', value: overview?.activeUsers, icon: Users },
        ].map((item) => {
          const Icon = item.icon;
          return (
            <div key={item.label} className="soft-card p-4">
              <Icon className="w-5 h-5 text-[#1D6B39]" />
              <div className="mt-3 text-2xl font-bold text-[#151A18] tabular-nums">
                {item.value ?? '—'}
              </div>
              <div className="text-[12px] text-[#65706A]">{item.label}</div>
            </div>
          );
        })}
      </section>

      <div className="grid grid-cols-1 xl:grid-cols-2 gap-6">
        <section className="soft-card p-5 space-y-4">
          <h2 className="text-lg font-bold text-[#151A18]">Register a hospital</h2>
          <form onSubmit={submitHospital} className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <input
              required
              maxLength={160}
              placeholder="Hospital name"
              value={hospitalForm.name}
              onChange={(event) => setHospitalForm({ ...hospitalForm, name: event.target.value })}
              className="sm:col-span-2 px-4 py-3 soft-input"
            />
            <input
              maxLength={120}
              placeholder="Area"
              value={hospitalForm.area}
              onChange={(event) => setHospitalForm({ ...hospitalForm, area: event.target.value })}
              className="px-4 py-3 soft-input"
            />
            <input
              maxLength={120}
              placeholder="City"
              value={hospitalForm.city}
              onChange={(event) => setHospitalForm({ ...hospitalForm, city: event.target.value })}
              className="px-4 py-3 soft-input"
            />
            <input
              maxLength={240}
              placeholder="Address"
              value={hospitalForm.address}
              onChange={(event) => setHospitalForm({ ...hospitalForm, address: event.target.value })}
              className="sm:col-span-2 px-4 py-3 soft-input"
            />
            <input
              maxLength={40}
              placeholder="Phone"
              value={hospitalForm.phone}
              onChange={(event) => setHospitalForm({ ...hospitalForm, phone: event.target.value })}
              className="px-4 py-3 soft-input"
            />
            <button disabled={busy} className="pill-btn-black px-5 inline-flex items-center justify-center gap-2 disabled:opacity-50">
              <Plus className="w-4 h-4" /> Register hospital
            </button>
          </form>

          <div className="space-y-2 pt-3 border-t border-black/6">
            <h3 className="text-sm font-bold text-[#151A18]">Hospitals</h3>
            {hospitals.map((hospital) => (
              <div
                key={hospital.id}
                className={`rounded-2xl border p-3 flex items-center justify-between gap-3 ${
                  selectedHospitalId === hospital.id ? 'border-[#1D6B39] bg-[#F6F9F6]' : 'border-black/8'
                }`}
              >
                <button
                  type="button"
                  onClick={() => setSelectedHospitalId(hospital.id)}
                  className="min-w-0 text-start"
                >
                  <span className="block truncate text-sm font-bold text-[#151A18]">{hospital.name}</span>
                  <span className="block text-xs text-[#65706A]">
                    {[hospital.area, hospital.city].filter(Boolean).join(' · ') || 'Location not set'}
                  </span>
                </button>
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => toggleHospital(hospital)}
                  className={`shrink-0 rounded-full px-3 py-1.5 text-xs font-bold disabled:opacity-50 ${
                    hospital.active ? 'bg-[#C6F432] text-[#151A18]' : 'bg-[#FEE2E2] text-[#B42318]'
                  }`}
                >
                  {hospital.active ? 'Deactivate' : 'Activate'}
                </button>
              </div>
            ))}
            {hospitals.length === 0 && (
              <p className="text-sm text-[#65706A]">No hospitals are registered.</p>
            )}
          </div>
        </section>

        <section className="soft-card p-5 space-y-4">
          <div>
            <h2 className="text-lg font-bold text-[#151A18]">Hospital administrators</h2>
            <p className="text-xs text-[#65706A]">Select a hospital to manage its administrators.</p>
          </div>
          <select
            value={selectedHospitalId}
            onChange={(event) => setSelectedHospitalId(event.target.value)}
            className="w-full px-4 py-3 soft-input bg-white"
          >
            <option value="">Select hospital</option>
            {hospitals.map((hospital) => (
              <option key={hospital.id} value={hospital.id}>{hospital.name}</option>
            ))}
          </select>
          <form onSubmit={submitAdmin} className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <input
              required
              minLength={3}
              maxLength={80}
              placeholder="Username"
              autoComplete="username"
              value={adminForm.username}
              onChange={(event) => setAdminForm({ ...adminForm, username: event.target.value })}
              className="px-4 py-3 soft-input"
            />
            <input
              required
              minLength={12}
              maxLength={256}
              type="password"
              autoComplete="new-password"
              placeholder="Temporary password (12+)"
              value={adminForm.password}
              onChange={(event) => setAdminForm({ ...adminForm, password: event.target.value })}
              className="px-4 py-3 soft-input"
            />
            <input
              required
              maxLength={120}
              placeholder="Full name"
              value={adminForm.name}
              onChange={(event) => setAdminForm({ ...adminForm, name: event.target.value })}
              className="px-4 py-3 soft-input"
            />
            <input
              required
              maxLength={40}
              type="tel"
              placeholder="Phone"
              value={adminForm.phone}
              onChange={(event) => setAdminForm({ ...adminForm, phone: event.target.value })}
              className="px-4 py-3 soft-input"
            />
            <button
              disabled={busy || !selectedHospitalId || !hospitals.find((hospital) => hospital.id === selectedHospitalId)?.active}
              className="sm:col-span-2 pill-btn-black px-5 disabled:opacity-50"
            >
              Create hospital administrator
            </button>
          </form>
          <div className="space-y-2 border-t border-black/6 pt-3">
            {admins.map((admin) => (
              <div key={admin.id} className="flex items-center justify-between gap-3 rounded-xl bg-[#F6F9F6] px-3 py-2.5">
                <div className="min-w-0">
                  <div className="truncate text-sm font-bold text-[#151A18]">{admin.name}</div>
                  <div className="truncate text-xs text-[#65706A]">{admin.username} · {admin.phone}</div>
                </div>
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => toggleAdmin(admin)}
                  className={`rounded-full px-3 py-1.5 text-xs font-bold disabled:opacity-50 ${
                    admin.active ? 'bg-[#C6F432] text-[#151A18]' : 'bg-[#FEE2E2] text-[#B42318]'
                  }`}
                >
                  {admin.active ? 'Disable' : 'Activate'}
                </button>
              </div>
            ))}
            {selectedHospitalId && admins.length === 0 && (
              <p className="text-sm text-[#65706A]">No hospital administrators found.</p>
            )}
          </div>
        </section>
      </div>
    </div>
  );
}
