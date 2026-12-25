import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  Building2,
  CalendarDays,
  Check,
  Clock,
  Download,
  Lock,
  Plus,
  RefreshCw,
  Search,
  ShieldAlert,
  ShieldCheck,
  Stethoscope,
  Upload,
  Users,
  X,
} from 'lucide-react';
import {
  ApiError,
  createAccount,
  listHospitalUsers,
  setHospitalUserActive,
  HospitalUser,
} from '../../lib/api';
import { useAppStore } from '../../store/useAppStore';
import { useI18n } from '../../i18n';
import { isoOffsetDate } from '../../lib/dates';
import { AvatarCircle } from '../../components/ui/Primitives';
import { SoftModal } from '../../components/ui/ToastAndModal';
import {
  AppointmentBookingModal,
  AppointmentStatusChip,
  formatTime12,
  toMinutes,
} from '../doctor/DoctorSchedulePage';
import {
  exportSummaryReportPdf,
  triggerBlobDownload,
} from '../../lib/exportPatients';
import {
  Appointment,
  DoctorSchedule,
  LanguageId,
  PatientRequestStatus,
  StaffUser,
} from '../../types';

function daysUntilIso(targetIso: string): number {
  const now = new Date();
  now.setHours(0, 0, 0, 0);
  const tgt = new Date(`${targetIso}T00:00:00`);
  return Math.ceil((tgt.getTime() - now.getTime()) / (1000 * 60 * 60 * 24));
}

function hoursUntilIso(isoDateTime: string): number {
  const now = Date.now();
  const tgt = new Date(isoDateTime).getTime();
  return Math.max(0, Math.round((tgt - now) / (1000 * 60 * 60)));
}

const WEEKDAY_LABELS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

/* ============================================================================
   1. ADMIN TODAY
============================================================================ */
export function AdminTodayPage() {
  const { t, formatNumber } = useI18n();
  const {
    appointments,
    staffUsers,
    patientRequests,
    activityLogs,
    patients,
    activeHospitalName,
  } = useAppStore();

  const todayIso = isoOffsetDate(0);
  const todayApts = useMemo(
    () => appointments.filter((a) => a.date === todayIso),
    [appointments, todayIso]
  );

  const doctorsOnDuty = useMemo(
    () => staffUsers.filter((u) => u.role === 'doctor' && u.active),
    [staffUsers]
  );

  const stats = useMemo(() => {
    const active = todayApts.filter((a) => a.status !== 'cancelled');
    return {
      patientsToday: new Set(active.map((a) => a.patientId)).size,
      booked: active.length,
      waiting: active.filter((a) => a.status === 'arrived').length,
      noShows: active.filter((a) => a.status === 'no_show').length,
    };
  }, [todayApts]);

  const needsAttention = useMemo(() => {
    const items: Array<{ id: string; title: string; meta: string; tone: 'amber' | 'red' }> = [];
    const unusual = activityLogs.find((l) => Boolean(l.unusualReason));
    if (unusual) {
      items.push({
        id: 'att-log',
        title: unusual.unusualReason || t('privacy.unusualFlag'),
        meta: `${unusual.actorName} · ${unusual.timestamp}`,
        tone: 'amber',
      });
    }
    const openReq = patientRequests.find((r) => r.status !== 'done');
    if (openReq) {
      items.push({
        id: 'att-req',
        title: openReq.patientName,
        meta: t('privacy.replyWithin90', { days: Math.max(0, daysUntilIso(openReq.dueDate)) }),
        tone: 'amber',
      });
    }
    const pendingScans = patients.reduce(
      (sum, p) => sum + p.documents.filter((d) => d.status === 'waiting_confirmation').length,
      0
    );
    if (pendingScans > 0) {
      items.push({
        id: 'att-scan',
        title: `${pendingScans} unconfirmed scan(s)`,
        meta: activeHospitalName,
        tone: 'amber',
      });
    }
    return items.slice(0, 3);
  }, [activityLogs, patientRequests, patients, activeHospitalName, t]);

  // Simple 7-day line chart series
  const weeklySeries = useMemo(() => {
    const pts: Array<{ label: string; count: number }> = [];
    for (let i = -5; i <= 1; i++) {
      const iso = isoOffsetDate(i);
      const count = appointments.filter((a) => a.date === iso && a.status !== 'cancelled').length;
      pts.push({ label: iso.slice(5), count: i === 0 ? stats.booked : count });
    }
    return pts;
  }, [appointments, stats.booked]);

  const maxVal = Math.max(10, ...weeklySeries.map((p) => p.count));
  const chartW = 540;
  const chartH = 150;
  const polylinePoints = weeklySeries
    .map((p, idx) => {
      const x = 24 + (idx / Math.max(1, weeklySeries.length - 1)) * (chartW - 48);
      const y = chartH - 22 - (p.count / maxVal) * (chartH - 44);
      return `${x},${y}`;
    })
    .join(' ');

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-[28px] font-bold text-[#151A18] tracking-tight">
          {t('nav.today')} · {activeHospitalName}
        </h1>
      </div>

      {/* 4 Big Stats */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        {[
          { label: t('admin.patientsToday'), value: stats.patientsToday, tone: 'bg-white' },
          { label: t('admin.appointmentsBooked'), value: stats.booked, tone: 'bg-white' },
          { label: t('admin.waitingNow'), value: stats.waiting, tone: 'bg-[#FEF3C7]' },
          { label: t('admin.noShows'), value: stats.noShows, tone: 'bg-[#F3E8FF]' },
        ].map((st) => (
          <div key={st.label} className={`soft-card p-6 ${st.tone} space-y-1`}>
            <div className="text-[13px] font-semibold text-[#65706A]">{st.label}</div>
            <div className="text-[36px] font-bold text-[#151A18] tabular-nums leading-none">
              {formatNumber(st.value)}
            </div>
          </div>
        ))}
      </div>

      <div className="grid grid-cols-12 gap-6 items-start">
        {/* Weekly Line Chart */}
        <section className="col-span-12 lg:col-span-8 soft-card p-6 space-y-4">
          <h2 className="text-[18px] font-bold text-[#151A18]">
            {t('admin.patientsThisWeek')}
          </h2>
          <div className="w-full overflow-x-auto">
            <svg viewBox={`0 0 ${chartW} ${chartH}`} className="w-full h-44">
              <polyline
                fill="none"
                stroke="#151A18"
                strokeWidth="3"
                strokeLinecap="round"
                strokeLinejoin="round"
                points={polylinePoints}
              />
              {weeklySeries.map((p, idx) => {
                const x = 24 + (idx / Math.max(1, weeklySeries.length - 1)) * (chartW - 48);
                const y = chartH - 22 - (p.count / maxVal) * (chartH - 44);
                return (
                  <g key={p.label}>
                    <circle cx={x} cy={y} r="5.5" fill="#C6F432" stroke="#151A18" strokeWidth="2" />
                    <text
                      x={x}
                      y={chartH - 4}
                      textAnchor="middle"
                      fontSize="11"
                      fill="#65706A"
                      fontWeight="600"
                    >
                      {p.label}
                    </text>
                  </g>
                );
              })}
            </svg>
          </div>
        </section>

        {/* Needs Attention (max 3) */}
        <section className="col-span-12 lg:col-span-4 soft-card p-6 space-y-3">
          <h2 className="text-[18px] font-bold text-[#151A18]">
            {t('schedule.needsAttention')}
          </h2>
          {needsAttention.length === 0 ? (
            <div className="soft-subcard p-4 text-[14px] text-[#65706A]">
              {t('common.allClear')}
            </div>
          ) : (
            <div className="space-y-2.5">
              {needsAttention.map((item) => (
                <div
                  key={item.id}
                  className="p-3.5 rounded-[16px] bg-[#FEF3C7] text-[#9A5B04] space-y-0.5"
                >
                  <div className="text-[14px] font-bold">{item.title}</div>
                  <div className="text-[12px] opacity-90">{item.meta}</div>
                </div>
              ))}
            </div>
          )}
        </section>
      </div>

      {/* Doctors on duty */}
      <section className="soft-card p-6 space-y-4">
        <div className="flex items-center gap-2 text-[18px] font-bold text-[#151A18]">
          <Stethoscope className="w-5 h-5 text-[#1D6B39]" />
          <span>{t('admin.doctorsOnDuty')}</span>
        </div>
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          {doctorsOnDuty.map((doc) => {
            const count = todayApts.filter((a) => a.doctorId === doc.id && a.status !== 'cancelled').length;
            return (
              <div key={doc.id} className="soft-subcard p-4 flex items-center justify-between gap-3">
                <div className="flex items-center gap-3 min-w-0">
                  <AvatarCircle name={doc.name} size="sm" />
                  <div className="min-w-0">
                    <div className="text-[15px] font-bold text-[#151A18] truncate">{doc.name}</div>
                    <div className="text-[12px] text-[#65706A] truncate">
                      {doc.speciality || t('common.doctor')} ·{' '}
                      {doc.schedule ? `${doc.schedule.startHour}–${doc.schedule.endHour}` : '09:00–17:00'}
                    </div>
                  </div>
                </div>
                <span className="px-3 py-1 rounded-full bg-[#C6F432] text-[#151A18] text-[12px] font-bold tabular-nums shrink-0">
                  {formatNumber(count)}
                </span>
              </div>
            );
          })}
        </div>
      </section>
    </div>
  );
}

/* ============================================================================
   2. ADMIN PEOPLE (Working hours editor + read-only capabilities)
============================================================================ */
const ROLE_CAPABILITIES: Record<'doctor' | 'staff' | 'hospital_admin' | 'researcher', string[]> = {
  doctor: [
    'Open patient folders with consent',
    'Add visits, diagnoses & medicines',
    'Confirm scanned reports',
    'Export selected patient records',
  ],
  staff: [
    'Register new patients (<20s)',
    'Manage queue & check-ins',
    'Upload original slips for review',
    'No access to clinical notes or export',
  ],
  hospital_admin: [
    'Manage people & doctor hours',
    'Review privacy log & requests',
    'View aggregated monthly reports',
    'Manage this hospital only',
  ],
  researcher: [
    'View aggregate, non-identifying participation data',
    'Access only data approved for research',
    'No access to patient records or files',
    'No administrative controls',
  ],
};

export function AdminPeoplePage() {
  const { t } = useI18n();
  const {
    staffUsers,
    patients,
    activeUserId,
    addStaffUser,
    toggleStaffUserActive,
    updateDoctorSchedule,
    pushToast,
  } = useAppStore();
  const [accounts, setAccounts] = useState<HospitalUser[]>([]);

  const [addOpen, setAddOpen] = useState(false);
  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
  const [username, setUsername] = useState('');
  const [initialPassword, setInitialPassword] = useState('');
  const [creatingAccount, setCreatingAccount] = useState(false);
  const [role, setRole] = useState<'patient' | 'doctor' | 'staff' | 'researcher'>('doctor');
  const [patientId, setPatientId] = useState('');
  const [speciality, setSpeciality] = useState('General Medicine');

  const [editingDoc, setEditingDoc] = useState<StaffUser | null>(null);
  const [draftSched, setDraftSched] = useState<DoctorSchedule>({
    workingDays: [1, 2, 3, 4, 5, 6],
    startHour: '09:00',
    endHour: '18:00',
    lunchStart: '13:00',
    lunchEnd: '14:00',
    slotMinutes: 15,
  });

  const refreshAccounts = useCallback(async () => {
    setAccounts(await listHospitalUsers());
  }, []);

  useEffect(() => {
    refreshAccounts().catch((error: unknown) => {
      console.error('Unable to load hospital accounts.', error);
      pushToast('Could not load hospital accounts.', 'err');
    });
  }, [pushToast, refreshAccounts]);

  const openScheduleEditor = (doc: StaffUser) => {
    setEditingDoc(doc);
    setDraftSched(
      doc.schedule || {
        workingDays: [1, 2, 3, 4, 5, 6],
        startHour: '09:00',
        endHour: '18:00',
        lunchStart: '13:00',
        lunchEnd: '14:00',
        slotMinutes: 15,
      }
    );
  };

  const handleAdd = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim() || !phone.trim() || !username.trim() || initialPassword.length < 12) return;
    setCreatingAccount(true);
    try {
      const account = await createAccount({
        username: username.trim(),
        password: initialPassword,
        name: name.trim(),
        phone: phone.trim(),
        role,
        patientId: role === 'patient' ? patientId : undefined,
        speciality: role === 'doctor' ? speciality : undefined,
      });
      if (role === 'doctor' || role === 'staff') {
        addStaffUser({
          id: account.id,
          name: name.trim(),
          phone: phone.trim(),
          role,
          speciality: role === 'doctor' ? speciality : undefined,
          hospitalId: account.hospitalId,
          hospitalName: account.hospitalName,
        });
      }
      setName('');
      setPhone('');
      setUsername('');
      setInitialPassword('');
      setAddOpen(false);
      await refreshAccounts();
      pushToast('Account created. Share its credentials securely.', 'ok');
    } catch (error: unknown) {
      console.error('Unable to create staff account.', error);
      pushToast(
        error instanceof ApiError && error.status === 409
          ? 'That username is already in use.'
          : 'Could not create the account. Check the backend connection.',
        'err'
      );
    } finally {
      setCreatingAccount(false);
    }
  };

  const toggleAccountActive = async (account: HospitalUser) => {
    try {
      const updated = await setHospitalUserActive(account.id, !account.active);
      setAccounts((current) =>
        current.map((item) => (item.id === updated.id ? updated : item))
      );
      if (staffUsers.some((item) => item.id === updated.id)) {
        toggleStaffUserActive(updated.id);
      }
    } catch (error: unknown) {
      console.error('Unable to update hospital account status.', error);
      pushToast('Could not update account status.', 'err');
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <h1 className="text-[28px] font-bold text-[#151A18] tracking-tight">
          {t('nav.people')}
        </h1>
        <button
          type="button"
          onClick={() => setAddOpen(true)}
          className="pill-btn-black px-6 text-[14px] inline-flex items-center gap-2 cursor-pointer"
        >
          <Plus className="w-4 h-4" />
          <span>{t('admin.addPerson')}</span>
        </button>
      </div>

      {/* People Table */}
      <section className="soft-card overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-start border-collapse">
            <thead>
              <tr className="border-b border-black/6 bg-[#FAFDFB] text-[12px] font-bold text-[#65706A]">
                <th className="py-3.5 px-6 text-start">Person</th>
                <th className="py-3.5 px-4 text-start">Role</th>
                <th className="py-3.5 px-4 text-start">{t('admin.lastLogin')}</th>
                <th className="py-3.5 px-4 text-start">{t('admin.workingHours')}</th>
                <th className="py-3.5 px-6 text-end">Status</th>
              </tr>
            </thead>
            <tbody>
              {accounts.map((u) => {
                const staffProfile = staffUsers.find((item) => item.id === u.id);
                const roleLabel =
                  u.role === 'hospital_admin'
                    ? 'Hospital Admin'
                    : u.role === 'researcher'
                      ? 'Researcher'
                      : t(`common.${u.role}`);
                return (
                <tr key={u.id} className="border-b border-black/5">
                  <td className="py-4 px-6">
                    <div className="flex items-center gap-3">
                      <AvatarCircle name={u.name} size="sm" />
                      <div>
                        <div className="text-[15px] font-bold text-[#151A18]">{u.name}</div>
                        <div className="text-[12px] text-[#65706A] tabular-nums">
                          {u.username} · {u.phone}
                        </div>
                      </div>
                    </div>
                  </td>
                  <td className="py-4 px-4">
                    <span className="px-3 py-1 rounded-full bg-[#EEF2EE] text-[12px] font-bold text-[#151A18] capitalize">
                      {roleLabel}
                    </span>
                  </td>
                  <td className="py-4 px-4 text-[13px] text-[#65706A]">
                    —
                  </td>
                  <td className="py-4 px-4">
                    {u.role === 'doctor' ? (
                      <button
                        type="button"
                        onClick={() => staffProfile && openScheduleEditor(staffProfile)}
                        disabled={!staffProfile}
                        className="px-3 py-1.5 rounded-full bg-[#E9F2EC] hover:bg-[#DCEBDD] text-[#1D6B39] text-[12px] font-bold inline-flex items-center gap-1.5 cursor-pointer"
                      >
                        <Clock className="w-3.5 h-3.5" />
                        <span>
                          {staffProfile?.schedule
                            ? `${staffProfile.schedule.startHour}–${staffProfile.schedule.endHour} · ${staffProfile.schedule.slotMinutes}m`
                            : t('admin.workingHours')}
                        </span>
                      </button>
                    ) : (
                      <span className="text-[12px] text-[#65706A]">—</span>
                    )}
                  </td>
                  <td className="py-4 px-6 text-end">
                    <button
                      type="button"
                      disabled={u.id === activeUserId}
                      onClick={() => toggleAccountActive(u)}
                      className={`px-3.5 py-1.5 rounded-full text-[12px] font-bold cursor-pointer ${
                        u.active
                          ? 'bg-[#C6F432] text-[#151A18]'
                          : 'bg-[#FEE2E2] text-[#B42318]'
                      }`}
                    >
                      {u.active ? t('admin.active') : t('admin.disabled')}
                    </button>
                  </td>
                </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </section>

      {/* Read-only Role Capabilities (4 ticks each) */}
      <section className="space-y-3">
        <h2 className="text-[18px] font-bold text-[#151A18]">
          {t('admin.roleCapabilities')}
        </h2>
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          {(['doctor', 'staff', 'hospital_admin', 'researcher'] as const).map((r) => (
            <div key={r} className="soft-card p-5 space-y-3">
              <div className="text-[16px] font-bold text-[#151A18] capitalize">
                {r === 'hospital_admin' ? 'Hospital Admin' : r === 'researcher' ? 'Researcher' : t(`common.${r}`)}
              </div>
              <ul className="space-y-2">
                {ROLE_CAPABILITIES[r].map((cap) => (
                  <li key={cap} className="flex items-start gap-2 text-[13px] text-[#4E5A53]">
                    <Check className="w-4 h-4 text-[#1D6B39] shrink-0 mt-0.5" />
                    <span>{cap}</span>
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </div>
      </section>

      {/* Add Person Modal */}
      <SoftModal open={addOpen} onClose={() => setAddOpen(false)} title={t('admin.addPerson')}>
        <form onSubmit={handleAdd} className="space-y-4">
          <input
            type="text"
            required
            minLength={3}
            maxLength={80}
            autoComplete="username"
            value={username}
            onChange={(e) => setUsername(e.target.value)}
            placeholder="Username"
            className="w-full px-4 py-3 text-[15px] soft-input"
          />
          <input
            type="password"
            required
            minLength={12}
            maxLength={256}
            autoComplete="new-password"
            value={initialPassword}
            onChange={(e) => setInitialPassword(e.target.value)}
            placeholder="Temporary password (12+ characters)"
            className="w-full px-4 py-3 text-[15px] soft-input"
          />
          <input
            type="text"
            required
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="Full name"
            className="w-full px-4 py-3 text-[15px] soft-input"
          />
          <input
            type="tel"
            required
            value={phone}
            onChange={(e) => setPhone(e.target.value)}
            placeholder="+91 98230 00000"
            className="w-full px-4 py-3 text-[15px] soft-input tabular-nums"
          />
          <select
            value={role}
            onChange={(e) =>
            setRole(e.target.value as 'patient' | 'doctor' | 'staff' | 'researcher')
            }
            className="w-full px-4 py-3 text-[15px] soft-input bg-white"
          >
            <option value="patient">{t('common.patient')}</option>
            <option value="doctor">{t('common.doctor')}</option>
            <option value="staff">{t('common.staff')}</option>
            <option value="researcher">Researcher</option>
          </select>
          {role === 'patient' && (
            <select
              required
              value={patientId}
              onChange={(e) => setPatientId(e.target.value)}
              className="w-full px-4 py-3 text-[15px] soft-input bg-white"
            >
              <option value="">Link to patient record</option>
              {patients.map((patient) => (
                <option key={patient.id} value={patient.id}>
                  {patient.healthCard.name} · {patient.healthId}
                </option>
              ))}
            </select>
          )}
          {role === 'doctor' && (
            <input
              type="text"
              value={speciality}
              onChange={(e) => setSpeciality(e.target.value)}
              placeholder="Speciality"
              className="w-full px-4 py-3 text-[15px] soft-input"
            />
          )}
          <button
            type="submit"
            disabled={creatingAccount}
            className="w-full pill-btn-black text-[15px] cursor-pointer disabled:opacity-50"
          >
            {creatingAccount ? 'Creating account...' : t('common.save')}
          </button>
        </form>
      </SoftModal>

      {/* Doctor Schedule Editor Modal */}
      <SoftModal
        open={Boolean(editingDoc)}
        onClose={() => setEditingDoc(null)}
        title={editingDoc ? `${editingDoc.name} · ${t('admin.workingHours')}` : ''}
      >
        <div className="space-y-4">
          <div className="flex flex-wrap gap-1.5">
            {WEEKDAY_LABELS.map((lbl, dayIdx) => {
              const active = draftSched.workingDays.includes(dayIdx);
              return (
                <button
                  key={lbl}
                  type="button"
                  onClick={() =>
                    setDraftSched((prev) => ({
                      ...prev,
                      workingDays: active
                        ? prev.workingDays.filter((d) => d !== dayIdx)
                        : [...prev.workingDays, dayIdx].sort(),
                    }))
                  }
                  className={`px-3 py-2 rounded-full text-[12px] font-bold cursor-pointer ${
                    active ? 'bg-[#151A18] text-white' : 'bg-[#EEF2EE] text-[#65706A]'
                  }`}
                >
                  {lbl}
                </button>
              );
            })}
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-[12px] font-semibold text-[#65706A] mb-1">Start</label>
              <input
                type="time"
                value={draftSched.startHour}
                onChange={(e) => setDraftSched((p) => ({ ...p, startHour: e.target.value }))}
                className="w-full px-3 py-2.5 soft-input"
              />
            </div>
            <div>
              <label className="block text-[12px] font-semibold text-[#65706A] mb-1">End</label>
              <input
                type="time"
                value={draftSched.endHour}
                onChange={(e) => setDraftSched((p) => ({ ...p, endHour: e.target.value }))}
                className="w-full px-3 py-2.5 soft-input"
              />
            </div>
            <div>
              <label className="block text-[12px] font-semibold text-[#65706A] mb-1">Lunch start</label>
              <input
                type="time"
                value={draftSched.lunchStart || '13:00'}
                onChange={(e) => setDraftSched((p) => ({ ...p, lunchStart: e.target.value }))}
                className="w-full px-3 py-2.5 soft-input"
              />
            </div>
            <div>
              <label className="block text-[12px] font-semibold text-[#65706A] mb-1">Lunch end</label>
              <input
                type="time"
                value={draftSched.lunchEnd || '14:00'}
                onChange={(e) => setDraftSched((p) => ({ ...p, lunchEnd: e.target.value }))}
                className="w-full px-3 py-2.5 soft-input"
              />
            </div>
          </div>
          <div>
            <label className="block text-[12px] font-semibold text-[#65706A] mb-1">
              {t('admin.slotLength')}
            </label>
            <div className="flex gap-2">
              {([10, 15, 20] as const).map((m) => (
                <button
                  key={m}
                  type="button"
                  onClick={() => setDraftSched((p) => ({ ...p, slotMinutes: m }))}
                  className={`px-4 py-2 rounded-full text-[13px] font-bold cursor-pointer ${
                    draftSched.slotMinutes === m
                      ? 'bg-[#C6F432] text-[#151A18]'
                      : 'bg-[#EEF2EE] text-[#65706A]'
                  }`}
                >
                  {m} min
                </button>
              ))}
            </div>
          </div>
          <button
            type="button"
            onClick={() => {
              if (!editingDoc) return;
              updateDoctorSchedule(editingDoc.id, draftSched);
              setEditingDoc(null);
              pushToast(t('common.save'), 'ok');
            }}
            className="w-full pill-btn-black text-[15px] cursor-pointer"
          >
            {t('common.save')}
          </button>
        </div>
      </SoftModal>
    </div>
  );
}

/* ============================================================================
   3. ADMIN APPOINTMENTS (Multi-doctor day columns + no-show rate)
============================================================================ */
export function AdminAppointmentsPage() {
  const { t, formatNumber } = useI18n();
  const { appointments, staffUsers, patients, updateAppointmentStatus, pushToast } = useAppStore();

  const [selectedDate, setSelectedDate] = useState(isoOffsetDate(0));
  const [doctorFilter, setDoctorFilter] = useState('all');
  const [statusFilter, setStatusFilter] = useState('all');
  const [rescheduleTarget, setRescheduleTarget] = useState<Appointment | null>(null);
  const [bookingOpen, setBookingOpen] = useState(false);

  const doctors = useMemo(
    () => staffUsers.filter((u) => u.role === 'doctor' && u.active),
    [staffUsers]
  );
  const visibleDocs = doctorFilter === 'all' ? doctors : doctors.filter((d) => d.id === doctorFilter);
  const patMap = useMemo(() => new Map(patients.map((p) => [p.id, p])), [patients]);

  const noShowRate = useMemo(() => {
    const total = appointments.filter((a) => a.status !== 'cancelled').length;
    if (!total) return 0;
    const ns = appointments.filter((a) => a.status === 'no_show').length;
    return Math.round((ns / total) * 100);
  }, [appointments]);

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-[28px] font-bold text-[#151A18] tracking-tight">
            {t('nav.appointments')}
          </h1>
          <div className="text-[14px] font-semibold text-[#65706A]">
            {t('admin.noShowRate')}: <span className="text-[#151A18] font-bold">{formatNumber(noShowRate)}%</span>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2.5">
          <input
            type="date"
            value={selectedDate}
            onChange={(e) => setSelectedDate(e.target.value)}
            className="px-4 py-2.5 rounded-full bg-white border border-black/10 text-[14px] tabular-nums"
          />
          <select
            value={doctorFilter}
            onChange={(e) => setDoctorFilter(e.target.value)}
            className="px-4 py-2.5 rounded-full bg-white border border-black/10 text-[14px]"
          >
            <option value="all">{t('common.doctor')}: All</option>
            {doctors.map((d) => (
              <option key={d.id} value={d.id}>{d.name}</option>
            ))}
          </select>
          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            className="px-4 py-2.5 rounded-full bg-white border border-black/10 text-[14px]"
          >
            <option value="all">Status: All</option>
            <option value="booked">{t('schedule.statusBooked')}</option>
            <option value="arrived">{t('schedule.statusArrived')}</option>
            <option value="in_consultation">{t('schedule.statusInConsult')}</option>
            <option value="done">{t('schedule.statusDone')}</option>
            <option value="no_show">{t('schedule.statusNoShow')}</option>
          </select>
          <button
            type="button"
            onClick={() => {
              setRescheduleTarget(null);
              setBookingOpen(true);
            }}
            className="pill-btn-black min-h-[44px] px-5 text-[13px] inline-flex items-center gap-1.5 cursor-pointer"
          >
            <Plus className="w-4 h-4" />
            <span>{t('schedule.newAppointment')}</span>
          </button>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
        {visibleDocs.map((doc) => {
          const docApts = appointments
            .filter((a) => {
              if (a.doctorId !== doc.id || a.date !== selectedDate) return false;
              if (statusFilter !== 'all' && a.status !== statusFilter) return false;
              return true;
            })
            .sort((a, b) => toMinutes(a.startTime) - toMinutes(b.startTime));

          return (
            <section key={doc.id} className="soft-card p-5 space-y-3">
              <div className="flex items-center justify-between border-b border-black/6 pb-3">
                <div>
                  <div className="text-[16px] font-bold text-[#151A18]">{doc.name}</div>
                  <div className="text-[12px] text-[#65706A]">{doc.speciality}</div>
                </div>
                <span className="px-2.5 py-1 rounded-full bg-[#EEF2EE] text-[12px] font-bold tabular-nums">
                  {docApts.length}
                </span>
              </div>

              {docApts.length === 0 ? (
                <div className="text-[13px] text-[#65706A] py-4 text-center">
                  {t('common.allClear')}
                </div>
              ) : (
                <div className="space-y-2.5">
                  {docApts.map((a) => (
                    <div key={a.id} className="soft-subcard p-3.5 space-y-2">
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-[12px] font-bold text-[#65706A] tabular-nums">
                          {formatTime12(a.startTime)} · #{a.tokenNumber}
                        </span>
                        <AppointmentStatusChip status={a.status} />
                      </div>
                      <div className="text-[14px] font-bold text-[#151A18]">
                        {patMap.get(a.patientId)?.healthCard.name || 'Patient'}
                      </div>
                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() => {
                            setRescheduleTarget(a);
                            setBookingOpen(true);
                          }}
                          className="px-3 py-1 rounded-full bg-white border border-black/10 text-[11px] font-bold inline-flex items-center gap-1 cursor-pointer"
                        >
                          <RefreshCw className="w-3 h-3" />
                          {t('schedule.reschedule')}
                        </button>
                        {a.status !== 'cancelled' && (
                          <button
                            type="button"
                            onClick={() => {
                              updateAppointmentStatus(a.id, 'cancelled');
                              pushToast(t('schedule.statusCancelled'), 'warn');
                            }}
                            className="px-3 py-1 rounded-full bg-[#FEE2E2] text-[#B42318] text-[11px] font-bold inline-flex items-center gap-1 cursor-pointer"
                          >
                            <X className="w-3 h-3" />
                            {t('schedule.cancel')}
                          </button>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </section>
          );
        })}
      </div>

      <AppointmentBookingModal
        open={bookingOpen}
        onClose={() => {
          setBookingOpen(false);
          setRescheduleTarget(null);
        }}
        defaultDate={selectedDate}
        rescheduleTarget={rescheduleTarget}
        bookedBy="staff"
      />
    </div>
  );
}

/* ============================================================================
   4. ADMIN PRIVACY (Zero "compliant"/"certified" badges!)
============================================================================ */
export function AdminPrivacyPage() {
  const { t, formatNumber } = useI18n();
  const {
    activityLogs,
    patients,
    patientRequests,
    updatePatientRequestStatus,
    incidents,
    reportIncident,
    toggleIncidentChecklist,
    safetyChecklist,
    toggleSafetyItem,
    pushToast,
  } = useAppStore();

  const [logQuery, setLogQuery] = useState('');
  const [onlyUnusual, setOnlyUnusual] = useState(false);

  const [incOpen, setIncOpen] = useState(false);
  const [incSummary, setIncSummary] = useState('');
  const [incWhen, setIncWhen] = useState(() => new Date().toISOString().slice(0, 16));
  const [incCount, setIncCount] = useState(1);

  const filteredLogs = useMemo(() => {
    const q = logQuery.trim().toLowerCase();
    return activityLogs.filter((l) => {
      if (onlyUnusual && !l.unusualReason) return false;
      if (!q) return true;
      return `${l.actorName} ${l.action} ${l.hospitalName} ${l.unusualReason || ''}`
        .toLowerCase()
        .includes(q);
    });
  }, [activityLogs, logQuery, onlyUnusual]);

  const sharedCount = useMemo(
    () => patients.filter((p) => p.accessGrants.length > 0).length,
    [patients]
  );
  const removedCount = useMemo(
    () => activityLogs.filter((l) => l.actionType === 'access_removed').length,
    [activityLogs]
  );
  const accessReqWeek = useMemo(
    () =>
      activityLogs.filter(
        (l) => l.actionType === 'opened_card' || l.actionType === 'break_glass'
      ).length,
    [activityLogs]
  );

  const doneChecklist = safetyChecklist.filter((s) => s.checked).length;
  const pctChecklist = Math.round((doneChecklist / Math.max(1, safetyChecklist.length)) * 100);
  const ringR = 26;
  const ringC = 2 * Math.PI * ringR;
  const ringOffset = ringC - (pctChecklist / 100) * ringC;

  const handleLogCsv = () => {
    const header = 'Timestamp,Actor,Role,Hospital,Action,Unusual Flag';
    const lines = filteredLogs.map((l) =>
      [l.timestamp, l.actorName, l.actorRole, l.hospitalName, l.action, l.unusualReason || '']
        .map((v) => `"${String(v).replace(/"/g, '""')}"`)
        .join(',')
    );
    const blob = new Blob(['\uFEFF' + [header, ...lines].join('\r\n')], {
      type: 'text/csv;charset=utf-8;',
    });
    triggerBlobDownload(blob, `activity-log-${isoOffsetDate(0)}.csv`);
    pushToast(t('admin.downloadCsv'), 'ok');
  };

  const reqTypeLabel = (type: string) =>
    type === 'correct_data'
      ? t('privacy.reqCorrect')
      : type === 'delete_data'
      ? t('privacy.reqDelete')
      : type === 'download_data'
      ? t('privacy.reqDownload')
      : t('privacy.reqComplaint');

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-[28px] font-bold text-[#151A18] tracking-tight">
          {t('nav.privacy')}
        </h1>
        <button
          type="button"
          onClick={() => setIncOpen(true)}
          className="min-h-[44px] px-5 rounded-full bg-[#FEE2E2] hover:bg-[#FECACA] text-[#B42318] text-[13px] font-bold inline-flex items-center gap-2 cursor-pointer"
        >
          <ShieldAlert className="w-4 h-4" />
          <span>{t('privacy.reportIncident')}</span>
        </button>
      </div>

      {/* Patient Permissions KPI Row */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        {[
          { label: t('privacy.sharedCount'), value: sharedCount },
          { label: t('privacy.requestsWeek'), value: accessReqWeek },
          { label: t('privacy.removedCount'), value: removedCount },
        ].map((k) => (
          <div key={k.label} className="soft-card p-5 space-y-1">
            <div className="text-[13px] font-semibold text-[#65706A]">{k.label}</div>
            <div className="text-[32px] font-bold text-[#151A18] tabular-nums">
              {formatNumber(k.value)}
            </div>
          </div>
        ))}
      </div>

      <div className="grid grid-cols-12 gap-6 items-start">
        {/* Left: Activity Log + Patient Requests */}
        <div className="col-span-12 xl:col-span-8 space-y-6">
          <section className="soft-card p-6 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <h2 className="text-[18px] font-bold text-[#151A18]">
                {t('privacy.whoAccessed')}
              </h2>
              <div className="flex flex-wrap items-center gap-2">
                <div className="relative">
                  <Search className="w-4 h-4 text-[#65706A] absolute start-3 top-1/2 -translate-y-1/2" />
                  <input
                    type="search"
                    value={logQuery}
                    onChange={(e) => setLogQuery(e.target.value)}
                    placeholder={t('common.search')}
                    className="h-9 ps-9 pe-3 rounded-full bg-[#F4F8F4] border border-black/8 text-[13px]"
                  />
                </div>
                <label className="inline-flex items-center gap-1.5 text-[12px] font-bold text-[#9A5B04] cursor-pointer">
                  <input
                    type="checkbox"
                    checked={onlyUnusual}
                    onChange={(e) => setOnlyUnusual(e.target.checked)}
                  />
                  <span>{t('privacy.unusualFlag')}</span>
                </label>
                <button
                  type="button"
                  onClick={handleLogCsv}
                  className="h-9 px-3.5 rounded-full bg-[#EEF2EE] hover:bg-[#DFE8DF] text-[12px] font-bold inline-flex items-center gap-1 cursor-pointer"
                >
                  <Download className="w-3.5 h-3.5" />
                  CSV
                </button>
              </div>
            </div>

            <div className="space-y-2 max-h-[380px] overflow-y-auto">
              {filteredLogs.slice(0, 30).map((l) => (
                <div
                  key={l.id}
                  className={`p-3.5 rounded-[16px] flex flex-wrap items-center justify-between gap-2 ${
                    l.unusualReason
                      ? 'bg-[#FEF3C7] border border-[#F59E0B]/50'
                      : 'bg-[#F6F9F6]'
                  }`}
                >
                  <div className="min-w-0">
                    <div className="text-[14px] font-bold text-[#151A18] flex flex-wrap items-center gap-2">
                      <span>{l.actorName}</span>
                      <span className="text-[12px] font-normal text-[#65706A]">
                        · {l.action}
                      </span>
                      {l.unusualReason && (
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-white text-[#9A5B04] text-[11px] font-bold">
                          <AlertTriangle className="w-3 h-3" />
                          {l.unusualReason}
                        </span>
                      )}
                    </div>
                    <div className="text-[12px] text-[#65706A]">
                      {l.hospitalName} · {l.timestamp}
                    </div>
                  </div>
                </div>
              ))}
            </div>
          </section>

          {/* Patient Requests Tracker (90-day window) */}
          <section className="soft-card p-6 space-y-4">
            <h2 className="text-[18px] font-bold text-[#151A18]">
              {t('privacy.patientRequests')}
            </h2>
            <div className="space-y-2.5">
              {patientRequests.map((req) => {
                const daysLeft = Math.max(0, daysUntilIso(req.dueDate));
                return (
                  <div
                    key={req.id}
                    className="soft-subcard p-4 flex flex-wrap items-center justify-between gap-3"
                  >
                    <div>
                      <div className="text-[15px] font-bold text-[#151A18]">
                        {req.patientName} · {reqTypeLabel(req.type)}
                      </div>
                      <div className="text-[12px] text-[#65706A]">
                        {req.status === 'done'
                          ? t('schedule.statusDone')
                          : t('privacy.replyWithin90', { days: daysLeft })}
                      </div>
                    </div>
                    {req.status !== 'done' ? (
                      <div className="flex items-center gap-2">
                        <select
                          value={req.status}
                          onChange={(e) =>
                            updatePatientRequestStatus(
                              req.id,
                              e.target.value as PatientRequestStatus
                            )
                          }
                          className="h-9 px-3 rounded-full bg-white border border-black/10 text-[12px] font-bold"
                        >
                          <option value="new">New</option>
                          <option value="in_progress">In progress</option>
                          <option value="done">Done</option>
                        </select>
                        <button
                          type="button"
                          onClick={() => updatePatientRequestStatus(req.id, 'done')}
                          className="h-9 px-4 rounded-full bg-[#151A18] text-white text-[12px] font-bold cursor-pointer"
                        >
                          {t('privacy.markDone')}
                        </button>
                      </div>
                    ) : (
                      <span className="px-3 py-1 rounded-full bg-[#E3F5E8] text-[#1D6B39] text-[12px] font-bold">
                        {t('schedule.statusDone')}
                      </span>
                    )}
                  </div>
                );
              })}
            </div>
          </section>

          {/* Incidents (72h window) */}
          {incidents.length > 0 && (
            <section className="soft-card p-6 space-y-4">
              <h2 className="text-[18px] font-bold text-[#B42318]">
                {t('privacy.somethingWrong')}
              </h2>
              {incidents.map((inc) => (
                <div key={inc.id} className="p-4 rounded-[18px] bg-[#FEF2F2] border border-[#FCA5A5] space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="text-[15px] font-bold text-[#151A18]">{inc.summary}</div>
                    <span className="px-3 py-1 rounded-full bg-[#B42318] text-white text-[11px] font-bold tabular-nums">
                      {t('privacy.hoursLeft', { hrs: hoursUntilIso(inc.authorityDeadline) })}
                    </span>
                  </div>
                  <div className="text-[12px] font-semibold text-[#991B1B]">
                    {t('privacy.checkAdvisor')}
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                    {(
                      [
                        ['contained', 'Issue contained'],
                        ['assessedScope', 'Scope assessed'],
                        ['notifiedAdvisor', 'Advisor informed'],
                        ['notifiedAuthority', 'Authority reported'],
                        ['informedPatients', 'Affected patients informed'],
                      ] as const
                    ).map(([k, lbl]) => (
                      <label key={k} className="inline-flex items-center gap-2 text-[13px] font-semibold cursor-pointer">
                        <input
                          type="checkbox"
                          checked={inc.checklist[k]}
                          onChange={() => toggleIncidentChecklist(inc.id, k)}
                        />
                        <span>{lbl}</span>
                      </label>
                    ))}
                  </div>
                </div>
              ))}
            </section>
          )}
        </div>

        {/* Right: 8-item Safety Checklist with SVG ring + Where data stays */}
        <aside className="col-span-12 xl:col-span-4 space-y-5">
          <section className="soft-card p-6 space-y-4">
            <div className="flex items-center justify-between gap-3">
              <div>
                <h2 className="text-[18px] font-bold text-[#151A18]">
                  {t('privacy.safetyChecklist')}
                </h2>
                <div className="text-[12px] font-semibold text-[#65706A]">
                  {doneChecklist} / {safetyChecklist.length}
                </div>
              </div>
              <svg width="64" height="64" className="-rotate-90">
                <circle cx="32" cy="32" r={ringR} fill="none" stroke="#E5ECE6" strokeWidth="6" />
                <circle
                  cx="32"
                  cy="32"
                  r={ringR}
                  fill="none"
                  stroke="#C6F432"
                  strokeWidth="6"
                  strokeLinecap="round"
                  strokeDasharray={ringC}
                  strokeDashoffset={ringOffset}
                />
              </svg>
            </div>

            <div className="space-y-2.5">
              {safetyChecklist.map((item) => (
                <label
                  key={item.id}
                  className="soft-subcard p-3 flex items-center gap-2.5 text-[13px] font-semibold text-[#151A18] cursor-pointer"
                >
                  <input
                    type="checkbox"
                    checked={item.checked}
                    onChange={() => toggleSafetyItem(item.id)}
                  />
                  <span>{t(item.labelKey)}</span>
                </label>
              ))}
            </div>
          </section>

          <section className="soft-card p-5 space-y-3">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2 text-[15px] font-bold text-[#151A18]">
                <Lock className="w-4 h-4 text-[#1D6B39]" />
                <span>{t('privacy.whereDataStays')}</span>
              </div>
              <span className="px-2 py-0.5 rounded-full bg-[#FEF3C7] text-[#9A5B04] text-[10px] font-bold">
                Demo
              </span>
            </div>
            <ul className="space-y-1.5 text-[13px] text-[#4E5A53]">
              <li className="flex items-center gap-2"><Check className="w-4 h-4 text-[#1D6B39]" />{t('privacy.storedHere')}</li>
              <li className="flex items-center gap-2"><Check className="w-4 h-4 text-[#1D6B39]" />{t('privacy.sharedOnlyAllowed')}</li>
              <li className="flex items-center gap-2"><Check className="w-4 h-4 text-[#1D6B39]" />{t('privacy.backupsOn')}</li>
            </ul>
          </section>
        </aside>
      </div>

      {/* Required quiet footer */}
      <footer className="text-[12px] text-[#65706A] border-t border-black/6 pt-4 text-center">
        {t('privacy.dpdpFooter')}
      </footer>

      {/* Incident Report Modal */}
      <SoftModal open={incOpen} onClose={() => setIncOpen(false)} title={t('privacy.reportIncident')}>
        <form
          onSubmit={(e) => {
            e.preventDefault();
            if (!incSummary.trim()) return;
            reportIncident(incSummary.trim(), incWhen, Math.max(1, incCount));
            setIncSummary('');
            setIncOpen(false);
            pushToast(t('privacy.reportIncident'), 'warn');
          }}
          className="space-y-4"
        >
          <textarea
            required
            rows={3}
            value={incSummary}
            onChange={(e) => setIncSummary(e.target.value)}
            placeholder={t('privacy.incidentSummary')}
            className="w-full px-4 py-3 text-[14px] soft-input"
          />
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-[12px] font-semibold text-[#65706A] mb-1">
                {t('privacy.incidentWhen')}
              </label>
              <input
                type="datetime-local"
                value={incWhen}
                onChange={(e) => setIncWhen(e.target.value)}
                className="w-full px-3 py-2.5 soft-input text-[13px]"
              />
            </div>
            <div>
              <label className="block text-[12px] font-semibold text-[#65706A] mb-1">
                {t('privacy.incidentCount')}
              </label>
              <input
                type="number"
                min={1}
                value={incCount}
                onChange={(e) => setIncCount(Number(e.target.value))}
                className="w-full px-3 py-2.5 soft-input text-[13px] tabular-nums"
              />
            </div>
          </div>
          <div className="text-[12px] text-[#9A5B04] font-semibold">
            {t('privacy.checkAdvisor')}
          </div>
          <button type="submit" className="w-full min-h-[48px] rounded-full bg-[#B42318] text-white font-bold cursor-pointer">
            {t('privacy.reportIncident')}
          </button>
        </form>
      </SoftModal>
    </div>
  );
}

/* ============================================================================
   5. ADMIN REPORTS (Aggregated only, <5 suppressed, PDF + CSV)
============================================================================ */
export function AdminReportsPage() {
  const { t, formatNumber } = useI18n();
  const { patients, appointments, activeHospitalName, pushToast } = useAppStore();

  const summary = useMemo(() => {
    const counts = new Map<string, number>();
    patients.forEach((p) => {
      p.visits.forEach((v) => {
        const key = (v.whatWasFound || v.reason || 'General').trim();
        counts.set(key, (counts.get(key) || 0) + 1);
      });
    });
    const topIllnesses = Array.from(counts.entries())
      .filter(([, count]) => count >= 5)
      .sort((a, b) => b[1] - a[1])
      .slice(0, 5);

    const noShows = appointments.filter((a) => a.status === 'no_show').length;
    const overdueFollowups = patients.filter((p) => p.healthCard.nextAppointment).length;
    return {
      totalPatients: patients.length,
      newPatients: patients.filter((p) => p.visits.length <= 1).length,
      appointments: appointments.filter((a) => a.status !== 'cancelled').length,
      noShows,
      overdueFollowups,
      topIllnesses,
    };
  }, [patients, appointments]);

  const rows = [
    { label: t('admin.patientsToday'), value: String(summary.totalPatients) },
    { label: t('admin.newPatients'), value: String(summary.newPatients) },
    { label: t('admin.appointmentsBooked'), value: String(summary.appointments) },
    { label: t('admin.noShows'), value: String(summary.noShows) },
    { label: t('admin.overdueFollowups'), value: String(summary.overdueFollowups) },
  ];

  const handleCsv = () => {
    const csv = ['Metric,Value', ...rows.map((r) => `"${r.label}",${r.value}`)].join('\r\n');
    triggerBlobDownload(
      new Blob(['\uFEFF' + csv], { type: 'text/csv;charset=utf-8;' }),
      `hospital-summary-${isoOffsetDate(0)}.csv`
    );
    pushToast(t('admin.downloadCsv'), 'ok');
  };

  const handlePdf = async () => {
    await exportSummaryReportPdf(
      t('admin.monthlySummary'),
      activeHospitalName,
      rows,
      t('admin.suppressedNote')
    );
    pushToast(t('admin.downloadPdf'), 'ok');
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <h1 className="text-[28px] font-bold text-[#151A18] tracking-tight">
          {t('admin.monthlySummary')}
        </h1>
        <div className="flex items-center gap-2.5">
          <button
            type="button"
            onClick={handleCsv}
            className="min-h-[44px] px-5 rounded-full bg-white border border-black/10 text-[13px] font-bold inline-flex items-center gap-1.5 cursor-pointer"
          >
            <Download className="w-4 h-4" />
            {t('admin.downloadCsv')}
          </button>
          <button
            type="button"
            onClick={handlePdf}
            className="pill-btn-black min-h-[44px] px-5 text-[13px] inline-flex items-center gap-1.5 cursor-pointer"
          >
            <Download className="w-4 h-4" />
            {t('admin.downloadPdf')}
          </button>
        </div>
      </div>

      <div className="grid grid-cols-2 lg:grid-cols-5 gap-4">
        {rows.map((r) => (
          <div key={r.label} className="soft-card p-5 space-y-1">
            <div className="text-[12px] font-semibold text-[#65706A]">{r.label}</div>
            <div className="text-[32px] font-bold text-[#151A18] tabular-nums">
              {formatNumber(Number(r.value))}
            </div>
          </div>
        ))}
      </div>

      <section className="soft-card p-6 space-y-3">
        <h2 className="text-[18px] font-bold text-[#151A18]">
          {t('admin.topIllnesses')}
        </h2>
        <div className="text-[12px] font-semibold text-[#65706A]">
          {t('admin.suppressedNote')}
        </div>
        {summary.topIllnesses.length === 0 ? (
          <div className="soft-subcard p-5 text-[14px] text-[#65706A]">
            {t('admin.suppressedNote')}
          </div>
        ) : (
          <div className="space-y-2">
            {summary.topIllnesses.map(([label, cnt]) => (
              <div key={label} className="soft-subcard p-4 flex items-center justify-between">
                <span className="font-bold text-[#151A18]">{label}</span>
                <span className="font-bold tabular-nums">{formatNumber(cnt)}</span>
              </div>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}

/* ============================================================================
   6. ADMIN HOSPITAL SETTINGS
============================================================================ */
export function AdminHospitalPage() {
  const { t } = useI18n();
  const { hospitalSettings, updateHospitalSettings, pushToast } = useAppStore();
  const [form, setForm] = useState(hospitalSettings);

  const handleLogoFile = (file?: File) => {
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        setForm((p) => ({ ...p, logoDataUrl: reader.result as string }));
      }
    };
    reader.readAsDataURL(file);
  };

  return (
    <div className="max-w-3xl space-y-6">
      <h1 className="text-[28px] font-bold text-[#151A18] tracking-tight">
        {t('nav.hospital')}
      </h1>

      <form
        onSubmit={(e) => {
          e.preventDefault();
          updateHospitalSettings(form);
          pushToast(t('common.save'), 'ok');
        }}
        className="soft-card p-6 space-y-5"
      >
        {/* Logo upload */}
        <div className="flex items-center gap-4">
          <div className="w-16 h-16 rounded-[18px] bg-[#EEF2EE] border border-black/8 flex items-center justify-center overflow-hidden shrink-0">
            {form.logoDataUrl ? (
              <img src={form.logoDataUrl} alt="Hospital logo" className="w-full h-full object-cover" />
            ) : (
              <Building2 className="w-7 h-7 text-[#65706A]" />
            )}
          </div>
          <label className="min-h-[42px] px-4 rounded-full bg-[#EEF2EE] hover:bg-[#DFE8DF] text-[13px] font-bold text-[#151A18] inline-flex items-center gap-2 cursor-pointer">
            <Upload className="w-4 h-4" />
            <span>{t('admin.logoUpload')}</span>
            <input
              type="file"
              accept="image/*"
              className="hidden"
              onChange={(e) => handleLogoFile(e.target.files?.[0])}
            />
          </label>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div className="sm:col-span-2">
            <label className="block text-[12px] font-semibold text-[#65706A] mb-1">
              {t('admin.hospitalName')}
            </label>
            <input
              type="text"
              required
              value={form.name}
              onChange={(e) => setForm((p) => ({ ...p, name: e.target.value }))}
              className="w-full px-4 py-3 soft-input"
            />
          </div>
          <div>
            <label className="block text-[12px] font-semibold text-[#65706A] mb-1">
              {t('admin.area')}
            </label>
            <input
              type="text"
              value={form.area}
              onChange={(e) => setForm((p) => ({ ...p, area: e.target.value }))}
              className="w-full px-4 py-3 soft-input"
            />
          </div>
          <div>
            <label className="block text-[12px] font-semibold text-[#65706A] mb-1">
              {t('admin.city')}
            </label>
            <input
              type="text"
              value={form.city}
              onChange={(e) => setForm((p) => ({ ...p, city: e.target.value }))}
              className="w-full px-4 py-3 soft-input"
            />
          </div>
          <div className="sm:col-span-2">
            <label className="block text-[12px] font-semibold text-[#65706A] mb-1">
              {t('admin.address')}
            </label>
            <input
              type="text"
              value={form.address}
              onChange={(e) => setForm((p) => ({ ...p, address: e.target.value }))}
              className="w-full px-4 py-3 soft-input"
            />
          </div>
          <div>
            <label className="block text-[12px] font-semibold text-[#65706A] mb-1">
              {t('admin.phone')}
            </label>
            <input
              type="tel"
              value={form.phone}
              onChange={(e) => setForm((p) => ({ ...p, phone: e.target.value }))}
              className="w-full px-4 py-3 soft-input tabular-nums"
            />
          </div>
          <div>
            <label className="block text-[12px] font-semibold text-[#65706A] mb-1">
              {t('admin.regNumber')}
            </label>
            <input
              type="text"
              value={form.registrationNumber || ''}
              onChange={(e) => setForm((p) => ({ ...p, registrationNumber: e.target.value }))}
              className="w-full px-4 py-3 soft-input"
            />
          </div>
          <div>
            <label className="block text-[12px] font-semibold text-[#65706A] mb-1">
              {t('admin.abdmId')}
            </label>
            <input
              type="text"
              value={form.abdmFacilityId || ''}
              onChange={(e) => setForm((p) => ({ ...p, abdmFacilityId: e.target.value }))}
              placeholder="IN-MH-XXXX"
              className="w-full px-4 py-3 soft-input"
            />
            <div className="text-[11px] text-[#65706A] mt-1">{t('admin.abdmHelper')}</div>
          </div>
          <div>
            <label className="block text-[12px] font-semibold text-[#65706A] mb-1">
              {t('admin.workingHours')}
            </label>
            <input
              type="text"
              value={form.workingHours}
              onChange={(e) => setForm((p) => ({ ...p, workingHours: e.target.value }))}
              className="w-full px-4 py-3 soft-input"
            />
          </div>
          <div>
            <label className="block text-[12px] font-semibold text-[#65706A] mb-1">
              Default language
            </label>
            <select
              value={form.defaultLanguage}
              onChange={(e) => setForm((p) => ({ ...p, defaultLanguage: e.target.value as LanguageId }))}
              className="w-full px-4 py-3 soft-input bg-white"
            >
              <option value="en">English</option>
              <option value="hi">हिन्दी</option>
              <option value="mr">मराठी</option>
            </select>
          </div>
          <div>
            <label className="block text-[12px] font-semibold text-[#65706A] mb-1">
              {t('admin.sessionTimeout')}
            </label>
            <select
              value={form.sessionTimeoutMinutes}
              onChange={(e) =>
                setForm((p) => ({
                  ...p,
                  sessionTimeoutMinutes: Number(e.target.value) as 15 | 30 | 60,
                }))
              }
              className="w-full px-4 py-3 soft-input bg-white tabular-nums"
            >
              <option value={15}>15 min</option>
              <option value={30}>30 min</option>
              <option value={60}>60 min</option>
            </select>
          </div>
        </div>

        {/* Locked-on OTP Toggle */}
        <div className="soft-subcard p-4 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 text-[14px] font-bold text-[#151A18]">
            <ShieldCheck className="w-5 h-5 text-[#1D6B39]" />
            <span>{t('admin.otpRequired')}</span>
          </div>
          <span className="px-3 py-1 rounded-full bg-[#C6F432] text-[#151A18] text-[12px] font-bold inline-flex items-center gap-1">
            <Lock className="w-3.5 h-3.5" />
            On
          </span>
        </div>

        <button type="submit" className="pill-btn-black px-8 text-[15px] cursor-pointer">
          {t('common.save')}
        </button>
      </form>
    </div>
  );
}

// Keep unused icon import clean if needed
export { CalendarDays, Users };
