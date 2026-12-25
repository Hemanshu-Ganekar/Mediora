import { useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  AlertTriangle,
  ArrowRight,
  CalendarDays,
  ChevronLeft,
  ChevronRight,
  Clock,
  Flag,
  FolderOpen,
  Plus,
  RefreshCw,
  Stethoscope,
  UserCheck,
  UserX,
  Users,
  X,
} from 'lucide-react';
import { useAppStore } from '../../store/useAppStore';
import { useI18n } from '../../i18n';
import { isoOffsetDate } from '../../lib/dates';
import { AvatarCircle, SegmentedToggle } from '../../components/ui/Primitives';
import { SoftModal } from '../../components/ui/ToastAndModal';
import { Appointment, AppointmentStatus, AppointmentType } from '../../types';

const GRID_START_HOUR = 7; // 07:00
const GRID_END_HOUR = 21; // 21:00
const PX_PER_HOUR = 84;
const PX_PER_MIN = PX_PER_HOUR / 60;

export function toMinutes(hhmm: string): number {
  const [h, m] = (hhmm || '09:00').split(':').map((n) => Number(n) || 0);
  return h * 60 + m;
}

export function fromMinutes(total: number): string {
  const clamped = Math.max(0, Math.min(23 * 60 + 59, total));
  const h = Math.floor(clamped / 60);
  const m = clamped % 60;
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
}

export function formatTime12(hhmm: string): string {
  const [hRaw, mRaw] = (hhmm || '09:00').split(':').map((n) => Number(n) || 0);
  const suffix = hRaw >= 12 ? 'PM' : 'AM';
  const h12 = hRaw % 12 || 12;
  return `${h12}:${String(mRaw).padStart(2, '0')} ${suffix}`;
}

function addDaysIso(iso: string, delta: number): string {
  const d = new Date(`${iso}T12:00:00`);
  d.setDate(d.getDate() + delta);
  return d.toISOString().slice(0, 10);
}

function startOfWeekIso(iso: string): string {
  const d = new Date(`${iso}T12:00:00`);
  const day = d.getDay();
  const diff = day === 0 ? -6 : 1 - day;
  d.setDate(d.getDate() + diff);
  return d.toISOString().slice(0, 10);
}

function formatReadableDate(iso: string, lang: string): string {
  const d = new Date(`${iso}T12:00:00`);
  const loc = lang === 'hi' ? 'hi-IN' : lang === 'mr' ? 'mr-IN' : 'en-IN';
  return d.toLocaleDateString(loc, {
    weekday: 'short',
    day: 'numeric',
    month: 'short',
  });
}

export function waitMinutesSince(arrivedAt?: string): number {
  if (!arrivedAt) return 0;
  const now = new Date();
  const nowMins = now.getHours() * 60 + now.getMinutes();
  const diff = nowMins - toMinutes(arrivedAt);
  return diff > 0 ? diff : 4;
}

export function AppointmentStatusChip({ status }: { status: AppointmentStatus }) {
  const { t } = useI18n();
  const map: Record<AppointmentStatus, { bg: string; label: string }> = {
    booked: { bg: 'bg-[#EEF2EE] text-[#4E5A53]', label: t('schedule.statusBooked') },
    arrived: { bg: 'bg-[#FEF3C7] text-[#9A5B04]', label: t('schedule.statusArrived') },
    in_consultation: { bg: 'bg-[#C6F432] text-[#151A18]', label: t('schedule.statusInConsult') },
    done: { bg: 'bg-[#E3F5E8] text-[#1D6B39]', label: t('schedule.statusDone') },
    no_show: { bg: 'bg-[#F3E8FF] text-[#6B21A8]', label: t('schedule.statusNoShow') },
    cancelled: { bg: 'bg-[#FEE2E2] text-[#B42318]', label: t('schedule.statusCancelled') },
  };
  const info = map[status] || map.booked;
  return (
    <span className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-[11px] font-bold whitespace-nowrap ${info.bg}`}>
      {info.label}
    </span>
  );
}

export function AppointmentTypeBadge({ type }: { type: AppointmentType }) {
  const { t } = useI18n();
  if (type === 'emergency') {
    return (
      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-[#B42318] text-white text-[11px] font-bold">
        <AlertTriangle className="w-3 h-3" />
        {t('schedule.typeEmergency')}
      </span>
    );
  }
  if (type === 'new') {
    return (
      <span className="inline-flex items-center px-2 py-0.5 rounded-full bg-[#EEF2FF] text-[#3553A0] text-[11px] font-bold">
        {t('schedule.typeNew')}
      </span>
    );
  }
  return (
    <span className="inline-flex items-center px-2 py-0.5 rounded-full bg-[#F4F8F4] text-[#4E5A53] text-[11px] font-bold">
      {t('schedule.typeFollowUp')}
    </span>
  );
}

interface PositionedApt {
  apt: Appointment;
  col: number;
  cols: number;
  topPx: number;
  heightPx: number;
}

function layoutOverlappingAppointments(apts: Appointment[]): PositionedApt[] {
  const visible = apts
    .filter((a) => a.status !== 'cancelled')
    .sort((a, b) => toMinutes(a.startTime) - toMinutes(b.startTime));

  if (visible.length === 0) return [];

  const clusters: Appointment[][] = [];
  let current: Appointment[] = [];
  let clusterEnd = -1;

  for (const a of visible) {
    const s = toMinutes(a.startTime);
    const e = Math.max(toMinutes(a.endTime), s + 15);
    if (current.length === 0 || s < clusterEnd) {
      current.push(a);
      clusterEnd = Math.max(clusterEnd, e);
    } else {
      clusters.push(current);
      current = [a];
      clusterEnd = e;
    }
  }
  if (current.length > 0) clusters.push(current);

  const result: PositionedApt[] = [];
  for (const cluster of clusters) {
    const laneEnds: number[] = [];
    const assigned: Array<{ apt: Appointment; col: number }> = [];
    for (const a of cluster) {
      const s = toMinutes(a.startTime);
      const e = Math.max(toMinutes(a.endTime), s + 15);
      let lane = laneEnds.findIndex((end) => end <= s);
      if (lane === -1) {
        lane = laneEnds.length;
        laneEnds.push(e);
      } else {
        laneEnds[lane] = e;
      }
      assigned.push({ apt: a, col: lane });
    }
    const totalCols = Math.max(1, laneEnds.length);
    for (const item of assigned) {
      const s = toMinutes(item.apt.startTime);
      const e = Math.max(toMinutes(item.apt.endTime), s + 20);
      const topPx = (s - GRID_START_HOUR * 60) * PX_PER_MIN;
      const heightPx = Math.max(46, (e - s) * PX_PER_MIN - 2);
      result.push({
        apt: item.apt,
        col: item.col,
        cols: totalCols,
        topPx,
        heightPx,
      });
    }
  }
  return result;
}

interface FreeBlock {
  startTime: string;
  endTime: string;
  topPx: number;
  heightPx: number;
}

function computeFreeBlocks(
  apts: Appointment[],
  startHour: string,
  endHour: string,
  lunchStart?: string,
  lunchEnd?: string
): FreeBlock[] {
  const occupied: Array<[number, number]> = apts
    .filter((a) => a.status !== 'cancelled' && a.status !== 'no_show')
    .map((a) => [toMinutes(a.startTime), toMinutes(a.endTime)]);

  if (lunchStart && lunchEnd) {
    occupied.push([toMinutes(lunchStart), toMinutes(lunchEnd)]);
  }
  occupied.sort((a, b) => a[0] - b[0]);

  const blocks: FreeBlock[] = [];
  let cursor = Math.max(GRID_START_HOUR * 60, toMinutes(startHour));
  const limit = Math.min(GRID_END_HOUR * 60, toMinutes(endHour));

  for (const [s, e] of occupied) {
    if (s > cursor && s - cursor >= 30) {
      blocks.push({
        startTime: fromMinutes(cursor),
        endTime: fromMinutes(s),
        topPx: (cursor - GRID_START_HOUR * 60) * PX_PER_MIN,
        heightPx: (s - cursor) * PX_PER_MIN,
      });
    }
    cursor = Math.max(cursor, e);
  }
  if (limit - cursor >= 30) {
    blocks.push({
      startTime: fromMinutes(cursor),
      endTime: fromMinutes(limit),
      topPx: (cursor - GRID_START_HOUR * 60) * PX_PER_MIN,
      heightPx: (limit - cursor) * PX_PER_MIN,
    });
  }
  return blocks;
}

/* ============================================================================
   REUSABLE APPOINTMENT BOOKING / RESCHEDULE MODAL (Doctor, Staff, Admin)
============================================================================ */
export interface AppointmentBookingModalProps {
  open: boolean;
  onClose: () => void;
  defaultDate?: string;
  defaultTime?: string;
  defaultDoctorId?: string;
  defaultPatientId?: string;
  rescheduleTarget?: Appointment | null;
  bookedBy?: 'patient' | 'staff' | 'doctor';
}

export function AppointmentBookingModal({
  open,
  onClose,
  defaultDate,
  defaultTime,
  defaultDoctorId,
  defaultPatientId,
  rescheduleTarget,
  bookedBy = 'doctor',
}: AppointmentBookingModalProps) {
  const { t } = useI18n();
  const {
    patients,
    staffUsers,
    createAppointment,
    rescheduleAppointment,
    pushToast,
  } = useAppStore();

  const doctors = useMemo(
    () => staffUsers.filter((u) => u.role === 'doctor' && u.active),
    [staffUsers]
  );

  const [patientId, setPatientId] = useState(defaultPatientId || patients[0]?.id || '');
  const [doctorId, setDoctorId] = useState(defaultDoctorId || doctors[0]?.id || '');
  const [date, setDate] = useState(defaultDate || isoOffsetDate(0));
  const [startTime, setStartTime] = useState(defaultTime || '11:00');
  const [durationMins, setDurationMins] = useState(20);
  const [type, setType] = useState<AppointmentType>('follow-up');
  const [reason, setReason] = useState('');
  const [errorMsg, setErrorMsg] = useState('');

  useEffect(() => {
    if (!open) return;
    setErrorMsg('');
    if (rescheduleTarget) {
      setPatientId(rescheduleTarget.patientId);
      setDoctorId(rescheduleTarget.doctorId);
      setDate(rescheduleTarget.date);
      setStartTime(rescheduleTarget.startTime);
      const diff = Math.max(
        10,
        toMinutes(rescheduleTarget.endTime) - toMinutes(rescheduleTarget.startTime)
      );
      setDurationMins(diff);
      setType(rescheduleTarget.type);
      setReason(rescheduleTarget.reason);
    } else {
      setPatientId(defaultPatientId || patients[0]?.id || '');
      setDoctorId(defaultDoctorId || doctors[0]?.id || '');
      setDate(defaultDate || isoOffsetDate(0));
      setStartTime(defaultTime || '11:00');
      setDurationMins(20);
      setType('follow-up');
      setReason('');
    }
  }, [open, rescheduleTarget, defaultDate, defaultTime, defaultDoctorId, defaultPatientId, patients, doctors]);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg('');
    const endTime = fromMinutes(toMinutes(startTime) + durationMins);

    if (rescheduleTarget) {
      const res = rescheduleAppointment(rescheduleTarget.id, date, startTime, endTime);
      if (!res.ok) {
        setErrorMsg(res.error || t('schedule.slotConflict'));
        return;
      }
      pushToast(t('schedule.reschedule'), 'ok');
      onClose();
      return;
    }

    if (!reason.trim()) {
      setErrorMsg(t('schedule.reason'));
      return;
    }

    const res = createAppointment({
      patientId,
      doctorId,
      date,
      startTime,
      endTime,
      type,
      reason: reason.trim(),
      bookedBy,
    });
    if (!res.ok) {
      setErrorMsg(res.error || t('schedule.slotConflict'));
      return;
    }
    pushToast(t('schedule.bookAppointment'), 'ok');
    onClose();
  };

  return (
    <SoftModal
      open={open}
      onClose={onClose}
      title={rescheduleTarget ? t('schedule.reschedule') : t('schedule.newAppointment')}
      maxWidthClass="max-w-lg"
    >
      <form onSubmit={handleSubmit} className="space-y-4">
        {errorMsg && (
          <div className="p-3 rounded-[14px] bg-[#FEF3C7] border border-[#F59E0B] text-[13px] font-bold text-[#9A5B04] flex items-center gap-2">
            <AlertTriangle className="w-4 h-4 shrink-0" />
            <span>{errorMsg}</span>
          </div>
        )}

        {!rescheduleTarget && (
          <>
            <div>
              <label className="block text-[12px] font-semibold text-[#65706A] mb-1">
                {t('schedule.pickPatient')}
              </label>
              <select
                value={patientId}
                onChange={(e) => setPatientId(e.target.value)}
                className="w-full px-3.5 py-2.5 text-[15px] soft-input bg-white"
              >
                {patients.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.healthCard.name} · {p.phone}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-[12px] font-semibold text-[#65706A] mb-1">
                {t('schedule.pickDoctor')}
              </label>
              <select
                value={doctorId}
                onChange={(e) => setDoctorId(e.target.value)}
                className="w-full px-3.5 py-2.5 text-[15px] soft-input bg-white"
              >
                {doctors.map((d) => (
                  <option key={d.id} value={d.id}>
                    {d.name} {d.speciality ? `· ${d.speciality}` : ''}
                  </option>
                ))}
              </select>
            </div>
          </>
        )}

        <div className="grid grid-cols-3 gap-3">
          <div>
            <label className="block text-[12px] font-semibold text-[#65706A] mb-1">
              {t('schedule.pickDate')}
            </label>
            <input
              type="date"
              required
              value={date}
              onChange={(e) => setDate(e.target.value)}
              className="w-full px-3 py-2.5 text-[14px] soft-input tabular-nums"
            />
          </div>
          <div>
            <label className="block text-[12px] font-semibold text-[#65706A] mb-1">
              {t('schedule.pickTime')}
            </label>
            <input
              type="time"
              required
              value={startTime}
              onChange={(e) => setStartTime(e.target.value)}
              className="w-full px-3 py-2.5 text-[14px] soft-input tabular-nums"
            />
          </div>
          <div>
            <label className="block text-[12px] font-semibold text-[#65706A] mb-1">
              Min
            </label>
            <select
              value={durationMins}
              onChange={(e) => setDurationMins(Number(e.target.value))}
              className="w-full px-3 py-2.5 text-[14px] soft-input bg-white tabular-nums"
            >
              {[10, 15, 20, 30, 45, 60].map((m) => (
                <option key={m} value={m}>
                  {m}m
                </option>
              ))}
            </select>
          </div>
        </div>

        {!rescheduleTarget && (
          <>
            <div className="grid grid-cols-3 gap-2">
              {(
                [
                  { id: 'new', label: t('schedule.typeNew') },
                  { id: 'follow-up', label: t('schedule.typeFollowUp') },
                  { id: 'emergency', label: t('schedule.typeEmergency') },
                ] as const
              ).map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => setType(opt.id)}
                  className={`min-h-[42px] rounded-full text-[13px] font-bold cursor-pointer ${
                    type === opt.id
                      ? opt.id === 'emergency'
                        ? 'bg-[#B42318] text-white'
                        : 'bg-[#151A18] text-white'
                      : 'bg-[#EEF2EE] text-[#65706A]'
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>

            <div>
              <label className="block text-[12px] font-semibold text-[#65706A] mb-1">
                {t('schedule.reason')}
              </label>
              <input
                type="text"
                required
                value={reason}
                onChange={(e) => setReason(e.target.value)}
                placeholder="BP check, fever..."
                className="w-full px-3.5 py-2.5 text-[15px] soft-input"
              />
            </div>
          </>
        )}

        <div className="flex justify-end gap-2 pt-2">
          <button
            type="button"
            onClick={onClose}
            className="min-h-[46px] px-5 rounded-full bg-[#EEF2EE] text-[14px] font-semibold text-[#151A18] cursor-pointer"
          >
            {t('schedule.cancel')}
          </button>
          <button
            type="submit"
            className="pill-btn-black px-7 text-[14px] cursor-pointer"
          >
            {t('common.save')}
          </button>
        </div>
      </form>
    </SoftModal>
  );
}

/* ============================================================================
   DOCTOR HOME = TODAY'S DETAILED SCHEDULE
============================================================================ */
export function DoctorSchedulePage() {
  const navigate = useNavigate();
  const { t, language, formatNumber } = useI18n();
  const {
    appointments,
    patients,
    staffUsers,
    activeUserId,
    updateAppointmentStatus,
    setActiveAppointmentId,
    pushToast,
  } = useAppStore();

  const todayIso = isoOffsetDate(0);
  const [selectedDate, setSelectedDate] = useState(todayIso);
  const [viewMode, setViewMode] = useState<'day' | 'week'>('day');
  const [selectedApt, setSelectedApt] = useState<Appointment | null>(null);
  const [bookingOpen, setBookingOpen] = useState(false);
  const [bookingDefaultTime, setBookingDefaultTime] = useState<string>('11:00');
  const [rescheduleTarget, setRescheduleTarget] = useState<Appointment | null>(null);
  const [nowClock, setNowClock] = useState(() => new Date());

  const scrollRef = useRef<HTMLDivElement>(null);

  const activeDoctor = useMemo(
    () =>
      staffUsers.find((u) => u.id === activeUserId) ||
      null,
    [staffUsers, activeUserId]
  );

  const doctorId = activeDoctor?.id || activeUserId;
  const schedule = activeDoctor?.schedule || {
    workingDays: [1, 2, 3, 4, 5, 6],
    startHour: '08:00',
    endHour: '20:00',
    lunchStart: '13:00',
    lunchEnd: '14:00',
    slotMinutes: 15 as const,
  };

  useEffect(() => {
    const id = window.setInterval(() => setNowClock(new Date()), 60000);
    return () => window.clearInterval(id);
  }, []);

  const isToday = selectedDate === todayIso;
  const nowMinutes = nowClock.getHours() * 60 + nowClock.getMinutes();
  const nowLineTopPx = (nowMinutes - GRID_START_HOUR * 60) * PX_PER_MIN;
  const showNowLine =
    isToday && nowMinutes >= GRID_START_HOUR * 60 && nowMinutes <= GRID_END_HOUR * 60;

  useEffect(() => {
    if (viewMode !== 'day' || !scrollRef.current) return;
    const targetMins = isToday
      ? Math.max(GRID_START_HOUR * 60, Math.min(GRID_END_HOUR * 60 - 180, nowMinutes - 90))
      : 8.5 * 60 - GRID_START_HOUR * 60 + GRID_START_HOUR * 60;
    const top = Math.max(0, (targetMins - GRID_START_HOUR * 60) * PX_PER_MIN);
    scrollRef.current.scrollTo({ top, behavior: 'smooth' });
  }, [selectedDate, viewMode, isToday, nowMinutes]);

  const patientById = useMemo(
    () => new Map(patients.map((p) => [p.id, p])),
    [patients]
  );

  const dayApts = useMemo(
    () =>
      appointments
        .filter((a) => a.doctorId === doctorId && a.date === selectedDate)
        .sort((a, b) => toMinutes(a.startTime) - toMinutes(b.startTime)),
    [appointments, doctorId, selectedDate]
  );

  const stats = useMemo(() => {
    const active = dayApts.filter((a) => a.status !== 'cancelled');
    return {
      total: active.length,
      done: active.filter((a) => a.status === 'done').length,
      waiting: active.filter((a) => a.status === 'arrived').length,
      remaining: active.filter(
        (a) => a.status === 'booked' || a.status === 'arrived' || a.status === 'in_consultation'
      ).length,
    };
  }, [dayApts]);

  const positioned = useMemo(() => layoutOverlappingAppointments(dayApts), [dayApts]);
  const freeBlocks = useMemo(
    () =>
      computeFreeBlocks(
        dayApts,
        schedule.startHour,
        schedule.endHour,
        schedule.lunchStart,
        schedule.lunchEnd
      ),
    [dayApts, schedule]
  );

  const lunchRect = useMemo(() => {
    if (!schedule.lunchStart || !schedule.lunchEnd) return null;
    const s = toMinutes(schedule.lunchStart);
    const e = toMinutes(schedule.lunchEnd);
    if (e <= s) return null;
    return {
      topPx: (s - GRID_START_HOUR * 60) * PX_PER_MIN,
      heightPx: (e - s) * PX_PER_MIN,
      label: `${formatTime12(schedule.lunchStart)} – ${formatTime12(schedule.lunchEnd)}`,
    };
  }, [schedule]);

  const nextUpApt = useMemo(() => {
    const inConsult = dayApts.find((a) => a.status === 'in_consultation');
    if (inConsult) return inConsult;
    const waiting = dayApts.find((a) => a.status === 'arrived');
    if (waiting) return waiting;
    return dayApts.find((a) => a.status === 'booked') || null;
  }, [dayApts]);

  const waitingList = useMemo(
    () => dayApts.filter((a) => a.status === 'arrived'),
    [dayApts]
  );

  const needsAttention = useMemo(() => {
    const items: Array<{ id: string; title: string; subtitle: string; tone: 'red' | 'amber'; onClick: () => void }> = [];
    dayApts
      .filter((a) => a.type === 'emergency' && a.status !== 'done' && a.status !== 'cancelled')
      .forEach((a) => {
        const pat = patientById.get(a.patientId);
        items.push({
          id: `em-${a.id}`,
          title: pat?.healthCard.name || 'Patient',
          subtitle: `${t('schedule.typeEmergency')} · ${a.reason}`,
          tone: 'red',
          onClick: () => setSelectedApt(a),
        });
      });
    dayApts
      .filter((a) => a.rescheduleRequested && a.status !== 'cancelled')
      .forEach((a) => {
        const pat = patientById.get(a.patientId);
        items.push({
          id: `rs-${a.id}`,
          title: pat?.healthCard.name || 'Patient',
          subtitle: t('schedule.rescheduleRequested'),
          tone: 'amber',
          onClick: () => setRescheduleTarget(a),
        });
      });
    patients.forEach((p) => {
      p.documents
        .filter((d) => d.status === 'waiting_confirmation' || (d.fieldFlags || []).some((f) => !f.resolved))
        .slice(0, 2)
        .forEach((d) => {
          items.push({
            id: `doc-${d.id}`,
            title: p.healthCard.name,
            subtitle: d.title,
            tone: 'amber',
            onClick: () => navigate(`/app/doctor/confirm/${d.id}`),
          });
        });
    });
    return items.slice(0, 6);
  }, [dayApts, patients, patientById, t, navigate]);

  const weekDays = useMemo(() => {
    const start = startOfWeekIso(selectedDate);
    return Array.from({ length: 7 }, (_, i) => addDaysIso(start, i));
  }, [selectedDate]);

  const handleStartVisit = (apt: Appointment) => {
    updateAppointmentStatus(apt.id, 'in_consultation');
    setActiveAppointmentId(apt.id);
    setSelectedApt(null);
    navigate(`/app/doctor/visit/new?patient=${apt.patientId}&apt=${apt.id}`);
  };

  const hours = Array.from(
    { length: GRID_END_HOUR - GRID_START_HOUR + 1 },
    (_, i) => GRID_START_HOUR + i
  );
  const totalGridHeight = (GRID_END_HOUR - GRID_START_HOUR) * PX_PER_HOUR;

  return (
    <div className="space-y-5">
      {/* TOP HEADER & DATE CONTROLS */}
      <div className="soft-card p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="flex flex-wrap items-center gap-2.5">
            <button
              type="button"
              onClick={() => setSelectedDate(addDaysIso(selectedDate, viewMode === 'week' ? -7 : -1))}
              className="w-10 h-10 rounded-full bg-[#EEF2EE] hover:bg-[#DFE8DF] flex items-center justify-center cursor-pointer"
              aria-label={t('common.back')}
            >
              <ChevronLeft className="w-5 h-5" />
            </button>
            <div className="min-w-[160px] text-center">
              <div className="text-[20px] font-bold text-[#151A18] leading-tight">
                {formatReadableDate(selectedDate, language)}
              </div>
              <div className="text-[12px] font-semibold text-[#65706A] tabular-nums">
                {selectedDate}
              </div>
            </div>
            <button
              type="button"
              onClick={() => setSelectedDate(addDaysIso(selectedDate, viewMode === 'week' ? 7 : 1))}
              className="w-10 h-10 rounded-full bg-[#EEF2EE] hover:bg-[#DFE8DF] flex items-center justify-center cursor-pointer"
              aria-label={t('common.next')}
            >
              <ChevronRight className="w-5 h-5" />
            </button>
            <button
              type="button"
              onClick={() => setSelectedDate(todayIso)}
              className={`h-10 px-4 rounded-full text-[13px] font-bold cursor-pointer ${
                isToday ? 'bg-[#C6F432] text-[#151A18]' : 'bg-[#EEF2EE] text-[#151A18]'
              }`}
            >
              {t('schedule.todayBtn')}
            </button>
            <SegmentedToggle
              value={viewMode}
              onChange={setViewMode}
              options={[
                { id: 'day', label: t('schedule.dayView') },
                { id: 'week', label: t('schedule.weekView') },
              ]}
            />
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <button
              type="button"
              onClick={() => {
                setBookingDefaultTime('11:00');
                setRescheduleTarget(null);
                setBookingOpen(true);
              }}
              className="min-h-[48px] px-5 rounded-full bg-[#E9F2EC] hover:bg-[#DCEBDD] text-[#1D6B39] font-bold text-[14px] inline-flex items-center gap-1.5 cursor-pointer"
            >
              <Plus className="w-4 h-4" />
              <span>{t('schedule.newAppointment')}</span>
            </button>
            <button
              type="button"
              onClick={() => navigate('/app/doctor/patients')}
              className="pill-btn-black px-7 text-[15px] inline-flex items-center gap-2 cursor-pointer"
            >
              <Users className="w-4 h-4" />
              <span>{t('schedule.goToPatients')}</span>
              <ArrowRight className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* 4 small stat numbers */}
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 pt-1">
          {[
            { label: t('schedule.total'), value: stats.total, accent: 'bg-[#F4F8F4] text-[#151A18]' },
            { label: t('schedule.done'), value: stats.done, accent: 'bg-[#E3F5E8] text-[#1D6B39]' },
            { label: t('schedule.waiting'), value: stats.waiting, accent: 'bg-[#FEF3C7] text-[#9A5B04]' },
            { label: t('schedule.remaining'), value: stats.remaining, accent: 'bg-[#EEF2FF] text-[#3553A0]' },
          ].map((st) => (
            <div key={st.label} className={`rounded-[16px] px-4 py-2.5 flex items-center justify-between ${st.accent}`}>
              <span className="text-[13px] font-semibold">{st.label}</span>
              <span className="text-[24px] font-bold tabular-nums leading-none">
                {formatNumber(st.value)}
              </span>
            </div>
          ))}
        </div>
      </div>

      {/* MAIN 70 / 30 DESKTOP LAYOUT */}
      <div className="grid grid-cols-12 gap-6 items-start">
        {/* LEFT AGENDA (8 cols ~67-70%) */}
        <section className="col-span-12 lg:col-span-8 soft-card overflow-hidden">
          {viewMode === 'day' ? (
            <div ref={scrollRef} className="max-h-[700px] overflow-y-auto relative px-4 py-5">
              <div className="relative" style={{ height: `${totalGridHeight + 20}px` }}>
                {/* Hour grid lines */}
                {hours.map((h) => {
                  const top = (h - GRID_START_HOUR) * PX_PER_HOUR;
                  return (
                    <div
                      key={h}
                      className="absolute inset-x-0 flex items-start pointer-events-none"
                      style={{ top: `${top}px` }}
                    >
                      <div className="w-[68px] shrink-0 text-[12px] font-bold text-[#65706A] tabular-nums -mt-2">
                        {formatTime12(`${String(h).padStart(2, '0')}:00`)}
                      </div>
                      <div className="flex-1 border-t border-black/8" />
                    </div>
                  );
                })}

                {/* Slots container */}
                <div className="absolute top-0 bottom-0 left-[68px] right-0">
                  {/* Lunch break block */}
                  {lunchRect && (
                    <div
                      className="absolute inset-x-1 rounded-[16px] bg-[#E8ECE8]/80 border border-dashed border-black/15 px-3.5 py-2 flex items-center justify-between text-[13px] font-semibold text-[#5A655F] pointer-events-none"
                      style={{ top: `${lunchRect.topPx}px`, height: `${lunchRect.heightPx}px` }}
                    >
                      <span>{t('schedule.lunchBreak')}</span>
                      <span className="tabular-nums text-[12px]">{lunchRect.label}</span>
                    </div>
                  )}

                  {/* Free gap blocks */}
                  {freeBlocks.map((fb) => (
                    <button
                      key={`${fb.startTime}-${fb.endTime}`}
                      type="button"
                      onClick={() => {
                        setBookingDefaultTime(fb.startTime);
                        setRescheduleTarget(null);
                        setBookingOpen(true);
                      }}
                      className="absolute inset-x-1 rounded-[14px] border border-dashed border-black/8 hover:border-[#151A18]/30 hover:bg-[#F4F8F4]/70 text-start px-3 py-1 flex items-center justify-between text-[12px] text-[#7D8882] transition-colors cursor-pointer"
                      style={{ top: `${fb.topPx}px`, height: `${fb.heightPx}px` }}
                    >
                      <span>{t('schedule.freeSlot')} · {formatTime12(fb.startTime)}</span>
                      <Plus className="w-3.5 h-3.5 opacity-60" />
                    </button>
                  ))}

                  {/* Appointments (side-by-side when overlapping) */}
                  {positioned.map(({ apt, col, cols, topPx, heightPx }) => {
                    const pat = patientById.get(apt.patientId);
                    const widthPct = 100 / cols;
                    const leftPct = col * widthPct;
                    const isEmergency = apt.type === 'emergency';
                    const isActive = apt.status === 'in_consultation';
                    const isDone = apt.status === 'done';
                    const isNoShow = apt.status === 'no_show';

                    return (
                      <button
                        key={apt.id}
                        type="button"
                        onClick={() => setSelectedApt(apt)}
                        style={{
                          top: `${topPx}px`,
                          height: `${heightPx}px`,
                          left: `calc(${leftPct}% + 3px)`,
                          width: `calc(${widthPct}% - 6px)`,
                        }}
                        className={`absolute rounded-[16px] border px-3 py-2 text-start overflow-hidden flex flex-col justify-between transition-shadow hover:shadow-md cursor-pointer ${
                          isActive
                            ? 'bg-[#F1FCD3] border-[#151A18] ring-1 ring-[#151A18]'
                            : isEmergency
                            ? 'bg-[#FEF2F2] border-[#FCA5A5]'
                            : isDone
                            ? 'bg-[#F2F9F3] border-[#B7DFC0]'
                            : isNoShow
                            ? 'bg-[#FAF5FF] border-[#E9D5FF]'
                            : 'bg-white border-black/10 shadow-xs'
                        }`}
                      >
                        <div className="flex items-center justify-between gap-2 min-w-0">
                          <div className="flex items-center gap-1.5 min-w-0">
                            <span className="text-[11px] font-bold text-[#65706A] tabular-nums shrink-0">
                              {formatTime12(apt.startTime)}
                            </span>
                            <span className="text-[14px] font-bold text-[#151A18] truncate">
                              {pat?.healthCard.name || 'Patient'}
                            </span>
                          </div>
                          <div className="flex items-center gap-1 shrink-0">
                            <span className="text-[11px] font-bold px-1.5 py-0.5 rounded-full bg-black/6 text-[#151A18] tabular-nums">
                              #{apt.tokenNumber}
                            </span>
                            <AppointmentStatusChip status={apt.status} />
                          </div>
                        </div>

                        {heightPx >= 50 && (
                          <div className="flex items-center justify-between gap-2 min-w-0">
                            <span className="text-[12px] text-[#5A655F] truncate">
                              {apt.reason}
                            </span>
                            <AppointmentTypeBadge type={apt.type} />
                          </div>
                        )}
                      </button>
                    );
                  })}

                  {/* Red "now" line */}
                  {showNowLine && (
                    <div
                      className="absolute inset-x-0 z-20 flex items-center pointer-events-none"
                      style={{ top: `${nowLineTopPx}px` }}
                    >
                      <span className="w-2.5 h-2.5 rounded-full bg-[#B42318] -ms-1.5 shrink-0" />
                      <div className="flex-1 border-t-2 border-[#B42318]" />
                      <span className="ms-1 px-1.5 py-0.5 rounded-full bg-[#B42318] text-white text-[10px] font-bold tabular-nums">
                        {formatTime12(fromMinutes(nowMinutes))}
                      </span>
                    </div>
                  )}
                </div>
              </div>
            </div>
          ) : (
            /* WEEK VIEW */
            <div className="p-5 grid grid-cols-1 md:grid-cols-7 gap-3">
              {weekDays.map((iso) => {
                const list = appointments
                  .filter((a) => a.doctorId === doctorId && a.date === iso && a.status !== 'cancelled')
                  .sort((a, b) => toMinutes(a.startTime) - toMinutes(b.startTime));
                const activeDay = iso === selectedDate;
                return (
                  <div
                    key={iso}
                    className={`rounded-[18px] border p-3 min-h-[260px] flex flex-col gap-2 ${
                      activeDay ? 'bg-[#F3FBD8] border-[#151A18]' : 'bg-[#F8FAF8] border-black/6'
                    }`}
                  >
                    <button
                      type="button"
                      onClick={() => {
                        setSelectedDate(iso);
                        setViewMode('day');
                      }}
                      className="text-start flex items-center justify-between cursor-pointer"
                    >
                      <span className="text-[13px] font-bold text-[#151A18]">
                        {formatReadableDate(iso, language)}
                      </span>
                      <span className="text-[11px] font-bold text-[#65706A] tabular-nums">
                        {list.length}
                      </span>
                    </button>

                    <div className="space-y-1.5">
                      {list.slice(0, 6).map((a) => {
                        const pat = patientById.get(a.patientId);
                        return (
                          <button
                            key={a.id}
                            type="button"
                            onClick={() => setSelectedApt(a)}
                            className={`w-full p-2 rounded-[12px] text-start text-[12px] border cursor-pointer ${
                              a.type === 'emergency'
                                ? 'bg-[#FEF2F2] border-[#FCA5A5]'
                                : 'bg-white border-black/6'
                            }`}
                          >
                            <div className="font-bold text-[#151A18] truncate">
                              {pat?.healthCard.name || 'Patient'}
                            </div>
                            <div className="text-[11px] text-[#65706A] tabular-nums">
                              {formatTime12(a.startTime)} · #{a.tokenNumber}
                            </div>
                          </button>
                        );
                      })}
                      {list.length > 6 && (
                        <button
                          type="button"
                          onClick={() => {
                            setSelectedDate(iso);
                            setViewMode('day');
                          }}
                          className="text-[11px] font-bold text-[#1D6B39] cursor-pointer"
                        >
                          +{list.length - 6}
                        </button>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </section>

        {/* RIGHT COLUMN (4 cols ~30-33%) */}
        <aside className="col-span-12 lg:col-span-4 space-y-5">
          {/* Next Up */}
          <section className="soft-card p-5 space-y-3.5">
            <div className="flex items-center gap-2 text-[15px] font-bold text-[#151A18]">
              <Stethoscope className="w-4 h-4 text-[#1D6B39]" />
              <span>{t('schedule.nextUp')}</span>
            </div>

            {nextUpApt ? (() => {
              const pat = patientById.get(nextUpApt.patientId);
              return (
                <div className="space-y-3.5">
                  <div className="soft-subcard p-4 space-y-2">
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-2.5 min-w-0">
                        <AvatarCircle name={pat?.healthCard.name || 'P'} size="sm" />
                        <div className="min-w-0">
                          <div className="text-[16px] font-bold text-[#151A18] truncate">
                            {pat?.healthCard.name || 'Patient'}
                          </div>
                          <div className="text-[12px] text-[#65706A] tabular-nums">
                            {formatTime12(nextUpApt.startTime)} · #{nextUpApt.tokenNumber}
                          </div>
                        </div>
                      </div>
                      <AppointmentStatusChip status={nextUpApt.status} />
                    </div>
                    <div className="text-[13px] text-[#151A18] font-medium">
                      {nextUpApt.reason}
                    </div>
                  </div>
                  <div className="grid grid-cols-2 gap-2.5">
                    <button
                      type="button"
                      onClick={() => navigate(`/app/doctor/patient/${nextUpApt.patientId}`)}
                      className="min-h-[46px] px-4 rounded-full bg-[#EEF2EE] hover:bg-[#DFE8DF] text-[#151A18] text-[13px] font-bold inline-flex items-center justify-center gap-1.5 cursor-pointer"
                    >
                      <FolderOpen className="w-4 h-4" />
                      <span>{t('schedule.openFolder')}</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => handleStartVisit(nextUpApt)}
                      className="pill-btn-black min-h-[46px] px-4 text-[13px] inline-flex items-center justify-center gap-1.5 cursor-pointer"
                    >
                      <span>{t('schedule.startVisit')}</span>
                    </button>
                  </div>
                </div>
              );
            })() : (
              <div className="soft-subcard p-4 text-[13px] text-[#65706A]">
                {t('schedule.noNextUp')}
              </div>
            )}
          </section>

          {/* Waiting Now */}
          <section className="soft-card p-5 space-y-3">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2 text-[15px] font-bold text-[#151A18]">
                <Clock className="w-4 h-4 text-[#9A5B04]" />
                <span>{t('schedule.waitingNow')}</span>
              </div>
              <span className="text-[13px] font-bold text-[#9A5B04] tabular-nums">
                {formatNumber(waitingList.length)}
              </span>
            </div>
            {waitingList.length === 0 ? (
              <div className="soft-subcard p-3.5 text-[13px] text-[#65706A]">
                {t('common.allClear')}
              </div>
            ) : (
              <div className="space-y-2">
                {waitingList.map((a) => {
                  const pat = patientById.get(a.patientId);
                  const mins = waitMinutesSince(a.arrivedAt);
                  return (
                    <button
                      key={a.id}
                      type="button"
                      onClick={() => setSelectedApt(a)}
                      className="w-full p-3.5 rounded-[16px] bg-[#FEF3C7]/70 hover:bg-[#FEF3C7] flex items-center justify-between gap-2 text-start cursor-pointer"
                    >
                      <div className="min-w-0">
                        <div className="text-[14px] font-bold text-[#151A18] truncate">
                          #{a.tokenNumber} · {pat?.healthCard.name || 'Patient'}
                        </div>
                        <div className="text-[12px] text-[#65706A] truncate">{a.reason}</div>
                      </div>
                      <span className="px-2.5 py-1 rounded-full bg-white text-[#9A5B04] text-[11px] font-bold shrink-0 tabular-nums">
                        {t('schedule.minWait', { min: mins })}
                      </span>
                    </button>
                  );
                })}
              </div>
            )}
          </section>

          {/* Needs Attention */}
          <section className="soft-card p-5 space-y-3">
            <div className="flex items-center gap-2 text-[15px] font-bold text-[#151A18]">
              <Flag className="w-4 h-4 text-[#B42318]" />
              <span>{t('schedule.needsAttention')}</span>
            </div>
            {needsAttention.length === 0 ? (
              <div className="soft-subcard p-3.5 text-[13px] text-[#65706A]">
                {t('common.allClear')}
              </div>
            ) : (
              <div className="space-y-2">
                {needsAttention.map((item) => (
                  <button
                    key={item.id}
                    type="button"
                    onClick={item.onClick}
                    className={`w-full p-3 rounded-[16px] text-start cursor-pointer ${
                      item.tone === 'red'
                        ? 'bg-[#FEE2E2] hover:bg-[#FECACA] text-[#B42318]'
                        : 'bg-[#FEF3C7] hover:bg-[#FDE68A] text-[#9A5B04]'
                    }`}
                  >
                    <div className="text-[13px] font-bold truncate">{item.title}</div>
                    <div className="text-[12px] opacity-90 truncate">{item.subtitle}</div>
                  </button>
                ))}
              </div>
            )}
          </section>
        </aside>
      </div>

      {/* APPOINTMENT CLICK POPOVER MODAL */}
      <SoftModal
        open={Boolean(selectedApt)}
        onClose={() => setSelectedApt(null)}
        title={
          selectedApt
            ? `${patientById.get(selectedApt.patientId)?.healthCard.name || 'Patient'} · #${selectedApt.tokenNumber}`
            : ''
        }
        maxWidthClass="max-w-md"
      >
        {selectedApt && (
          <div className="space-y-4">
            <div className="soft-subcard p-4 space-y-1.5">
              <div className="flex items-center justify-between gap-2">
                <span className="text-[14px] font-bold text-[#151A18] tabular-nums">
                  {formatTime12(selectedApt.startTime)} – {formatTime12(selectedApt.endTime)}
                </span>
                <AppointmentStatusChip status={selectedApt.status} />
              </div>
              <div className="text-[14px] text-[#151A18]">{selectedApt.reason}</div>
              <div className="flex items-center gap-2 pt-1">
                <AppointmentTypeBadge type={selectedApt.type} />
                <span className="text-[12px] text-[#65706A]">{selectedApt.date}</span>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-2.5">
              <button
                type="button"
                onClick={() => {
                  const pid = selectedApt.patientId;
                  setSelectedApt(null);
                  navigate(`/app/doctor/patient/${pid}`);
                }}
                className="min-h-[46px] rounded-full bg-[#EEF2EE] text-[#151A18] text-[13px] font-bold inline-flex items-center justify-center gap-1.5 cursor-pointer"
              >
                <FolderOpen className="w-4 h-4" />
                <span>{t('schedule.openFolder')}</span>
              </button>
              <button
                type="button"
                onClick={() => handleStartVisit(selectedApt)}
                className="pill-btn-black min-h-[46px] text-[13px] inline-flex items-center justify-center gap-1.5 cursor-pointer"
              >
                <CalendarDays className="w-4 h-4" />
                <span>{t('schedule.startVisit')}</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  updateAppointmentStatus(selectedApt.id, 'arrived');
                  setSelectedApt(null);
                  pushToast(t('schedule.markArrived'), 'ok');
                }}
                className="min-h-[44px] rounded-full bg-[#FEF3C7] text-[#9A5B04] text-[13px] font-bold inline-flex items-center justify-center gap-1.5 cursor-pointer"
              >
                <UserCheck className="w-4 h-4" />
                <span>{t('schedule.markArrived')}</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  updateAppointmentStatus(selectedApt.id, 'no_show');
                  setSelectedApt(null);
                  pushToast(t('schedule.markNoShow'), 'warn');
                }}
                className="min-h-[44px] rounded-full bg-[#F3E8FF] text-[#6B21A8] text-[13px] font-bold inline-flex items-center justify-center gap-1.5 cursor-pointer"
              >
                <UserX className="w-4 h-4" />
                <span>{t('schedule.markNoShow')}</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  setRescheduleTarget(selectedApt);
                  setSelectedApt(null);
                  setBookingOpen(true);
                }}
                className="min-h-[44px] rounded-full bg-[#F4F8F4] border border-black/10 text-[#151A18] text-[13px] font-bold inline-flex items-center justify-center gap-1.5 cursor-pointer"
              >
                <RefreshCw className="w-4 h-4" />
                <span>{t('schedule.reschedule')}</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  updateAppointmentStatus(selectedApt.id, 'cancelled');
                  setSelectedApt(null);
                  pushToast(t('schedule.cancel'), 'warn');
                }}
                className="min-h-[44px] rounded-full bg-[#FEE2E2] text-[#B42318] text-[13px] font-bold inline-flex items-center justify-center gap-1.5 cursor-pointer"
              >
                <X className="w-4 h-4" />
                <span>{t('schedule.cancel')}</span>
              </button>
            </div>
          </div>
        )}
      </SoftModal>

      <AppointmentBookingModal
        open={bookingOpen}
        onClose={() => {
          setBookingOpen(false);
          setRescheduleTarget(null);
        }}
        defaultDate={selectedDate}
        defaultTime={bookingDefaultTime}
        defaultDoctorId={doctorId}
        rescheduleTarget={rescheduleTarget}
        bookedBy="doctor"
      />
    </div>
  );
}
