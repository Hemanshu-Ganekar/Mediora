import { useMemo, useState } from 'react';
import {
  Bell,
  CalendarDays,
  Check,
  Phone,
  Plus,
  RefreshCw,
  UserCheck,
  UserPlus,
} from 'lucide-react';
import { useAppStore } from '../../store/useAppStore';
import { useI18n } from '../../i18n';
import { isoOffsetDate } from '../../lib/dates';
import { FastRegisterDrawer } from '../../components/patients/FastRegisterDrawer';
import {
  AppointmentBookingModal,
  AppointmentStatusChip,
  formatTime12,
  toMinutes,
  waitMinutesSince,
} from '../doctor/DoctorSchedulePage';
import { Appointment } from '../../types';

/* ============================================================================
   1. STAFF QUEUE (Home — NO clinical fields shown anywhere)
============================================================================ */
export function StaffQueuePage() {
  const { t, formatNumber } = useI18n();
  const {
    appointments,
    patients,
    updateAppointmentStatus,
    pushToast,
  } = useAppStore();

  const todayIso = isoOffsetDate(0);
  const [registerOpen, setRegisterOpen] = useState(false);
  const [bookingOpen, setBookingOpen] = useState(false);

  const patMap = useMemo(() => new Map(patients.map((p) => [p.id, p])), [patients]);

  const todayApts = useMemo(
    () =>
      appointments
        .filter((a) => a.date === todayIso && a.status !== 'cancelled')
        .sort((a, b) => toMinutes(a.startTime) - toMinutes(b.startTime)),
    [appointments, todayIso]
  );

  const cols = useMemo(
    () => [
      {
        id: 'waiting',
        label: t('schedule.waiting'),
        items: todayApts.filter((a) => a.status === 'booked' || a.status === 'arrived'),
        bg: 'bg-[#FEF3C7]/45',
      },
      {
        id: 'with_doctor',
        label: t('schedule.statusInConsult'),
        items: todayApts.filter((a) => a.status === 'in_consultation'),
        bg: 'bg-[#F2FCD2]/70',
      },
      {
        id: 'done',
        label: t('schedule.statusDone'),
        items: todayApts.filter((a) => a.status === 'done'),
        bg: 'bg-[#E3F5E8]/60',
      },
      {
        id: 'no_show',
        label: t('schedule.statusNoShow'),
        items: todayApts.filter((a) => a.status === 'no_show'),
        bg: 'bg-[#F3E8FF]/60',
      },
    ],
    [todayApts, t]
  );

  const arrivedCount = todayApts.filter((a) => a.status === 'arrived').length;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <h1 className="text-[28px] font-bold text-[#151A18] tracking-tight">
            {t('nav.queue')}
          </h1>
          <span className="px-3.5 py-1 rounded-full bg-[#FEF3C7] text-[#9A5B04] text-[13px] font-bold tabular-nums">
            {t('schedule.waiting')}: {formatNumber(arrivedCount)}
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <button
            type="button"
            onClick={() => setBookingOpen(true)}
            className="min-h-[48px] px-5 rounded-full bg-[#E9F2EC] hover:bg-[#DCEBDD] text-[#1D6B39] font-bold text-[14px] inline-flex items-center gap-1.5 cursor-pointer"
          >
            <Plus className="w-4 h-4" />
            <span>{t('schedule.bookAppointment')}</span>
          </button>
          <button
            type="button"
            onClick={() => setRegisterOpen(true)}
            className="pill-btn-black px-6 text-[14px] inline-flex items-center gap-2 cursor-pointer"
          >
            <UserPlus className="w-4 h-4" />
            <span>{t('doctor.newPatient')}</span>
          </button>
        </div>
      </div>

      {/* 4 Columns: Waiting / With doctor / Done / No-show */}
      <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 gap-4 items-start">
        {cols.map((col) => (
          <section key={col.id} className={`rounded-[24px] p-4 space-y-3 border border-black/6 ${col.bg}`}>
            <div className="flex items-center justify-between px-1">
              <h2 className="text-[15px] font-bold text-[#151A18]">{col.label}</h2>
              <span className="text-[13px] font-bold text-[#65706A] tabular-nums">
                {formatNumber(col.items.length)}
              </span>
            </div>

            {col.items.length === 0 ? (
              <div className="bg-white/70 rounded-[16px] p-4 text-center text-[13px] text-[#65706A]">
                —
              </div>
            ) : (
              <div className="space-y-2.5">
                {col.items.map((a) => {
                  const pat = patMap.get(a.patientId);
                  return (
                    <div key={a.id} className="bg-white rounded-[18px] p-4 border border-black/7 space-y-2.5 shadow-xs">
                      <div className="flex items-center justify-between gap-2">
                        <span className="px-2.5 py-0.5 rounded-full bg-[#151A18] text-[#C6F432] text-[12px] font-bold tabular-nums">
                          #{a.tokenNumber}
                        </span>
                        <span className="text-[12px] font-bold text-[#65706A] tabular-nums">
                          {formatTime12(a.startTime)}
                        </span>
                      </div>

                      <div>
                        <div className="text-[15px] font-bold text-[#151A18]">
                          {pat?.healthCard.name || 'Patient'}
                        </div>
                        <div className="text-[12px] text-[#65706A]">
                          {a.doctorName}
                        </div>
                      </div>

                      {a.status === 'booked' && (
                        <button
                          type="button"
                          onClick={() => {
                            updateAppointmentStatus(a.id, 'arrived');
                            pushToast(t('schedule.markArrived'), 'ok');
                          }}
                          className="w-full min-h-[44px] rounded-full bg-[#151A18] text-white text-[13px] font-bold inline-flex items-center justify-center gap-1.5 cursor-pointer"
                        >
                          <UserCheck className="w-4 h-4" />
                          <span>{t('schedule.markArrived')}</span>
                        </button>
                      )}

                      {a.status === 'arrived' && (
                        <div className="flex items-center justify-between">
                          <span className="inline-flex items-center gap-1 text-[12px] font-bold text-[#1D6B39]">
                            <Check className="w-3.5 h-3.5" />
                            {t('schedule.statusArrived')}
                          </span>
                          <span className="text-[11px] font-bold text-[#9A5B04] tabular-nums">
                            {t('schedule.minWait', { min: waitMinutesSince(a.arrivedAt) })}
                          </span>
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </section>
        ))}
      </div>

      <FastRegisterDrawer
        open={registerOpen}
        onClose={() => setRegisterOpen(false)}
        onCreated={() => pushToast(t('doctor.newPatient'), 'ok')}
        onOpenExisting={() => pushToast(t('schedule.bookAppointment'), 'ok')}
      />

      <AppointmentBookingModal
        open={bookingOpen}
        onClose={() => setBookingOpen(false)}
        defaultDate={todayIso}
        bookedBy="staff"
      />
    </div>
  );
}

/* ============================================================================
   2. STAFF REGISTER
============================================================================ */
export function StaffRegisterPage() {
  const { t } = useI18n();
  const { patients, pushToast } = useAppStore();
  const [open, setOpen] = useState(true);

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <h1 className="text-[28px] font-bold text-[#151A18] tracking-tight">
          {t('nav.register')}
        </h1>
        <button
          type="button"
          onClick={() => setOpen(true)}
          className="pill-btn-black px-6 text-[14px] inline-flex items-center gap-2 cursor-pointer"
        >
          <UserPlus className="w-4 h-4" />
          <span>{t('doctor.newPatient')}</span>
        </button>
      </div>

      <section className="soft-card p-6 space-y-3">
        <div className="text-[14px] font-bold text-[#65706A]">
          Recent registrations ({patients.length})
        </div>
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
          {patients.slice(0, 9).map((p) => (
            <div key={p.id} className="soft-subcard p-4">
              <div className="text-[15px] font-bold text-[#151A18]">{p.healthCard.name}</div>
              <div className="text-[12px] text-[#65706A] tabular-nums">
                {p.healthId} · {p.phone}
              </div>
            </div>
          ))}
        </div>
      </section>

      <FastRegisterDrawer
        open={open}
        onClose={() => setOpen(false)}
        onCreated={() => pushToast('Patient registered', 'ok')}
        onOpenExisting={() => pushToast('Patient already registered', 'warn')}
      />
    </div>
  );
}

/* ============================================================================
   3. STAFF APPOINTMENTS (Day per doctor, Reminder sent chip, tel: Call link)
============================================================================ */
export function StaffAppointmentsPage() {
  const { t } = useI18n();
  const { appointments, staffUsers, patients } = useAppStore();

  const [selectedDate, setSelectedDate] = useState(isoOffsetDate(0));
  const [bookingOpen, setBookingOpen] = useState(false);
  const [rescheduleTarget, setRescheduleTarget] = useState<Appointment | null>(null);

  const doctors = useMemo(
    () => staffUsers.filter((u) => u.role === 'doctor' && u.active),
    [staffUsers]
  );
  const patMap = useMemo(() => new Map(patients.map((p) => [p.id, p])), [patients]);

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <h1 className="text-[28px] font-bold text-[#151A18] tracking-tight">
          {t('nav.appointments')}
        </h1>
        <div className="flex flex-wrap items-center gap-2.5">
          <input
            type="date"
            value={selectedDate}
            onChange={(e) => setSelectedDate(e.target.value)}
            className="px-4 py-2.5 rounded-full bg-white border border-black/10 text-[14px] tabular-nums"
          />
          <button
            type="button"
            onClick={() => {
              setRescheduleTarget(null);
              setBookingOpen(true);
            }}
            className="pill-btn-black min-h-[44px] px-5 text-[13px] inline-flex items-center gap-1.5 cursor-pointer"
          >
            <CalendarDays className="w-4 h-4" />
            <span>{t('schedule.bookAppointment')}</span>
          </button>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
        {doctors.map((doc) => {
          const list = appointments
            .filter((a) => a.doctorId === doc.id && a.date === selectedDate && a.status !== 'cancelled')
            .sort((a, b) => toMinutes(a.startTime) - toMinutes(b.startTime));

          return (
            <section key={doc.id} className="soft-card p-5 space-y-3">
              <div className="border-b border-black/6 pb-3 flex items-center justify-between">
                <div className="text-[16px] font-bold text-[#151A18]">{doc.name}</div>
                <span className="px-2.5 py-0.5 rounded-full bg-[#EEF2EE] text-[12px] font-bold tabular-nums">
                  {list.length}
                </span>
              </div>

              {list.length === 0 ? (
                <div className="text-[13px] text-[#65706A] py-4 text-center">—</div>
              ) : (
                <div className="space-y-2.5">
                  {list.map((a) => {
                    const pat = patMap.get(a.patientId);
                    const telHref = pat ? `tel:${pat.phone.replace(/\s+/g, '')}` : undefined;
                    return (
                      <div key={a.id} className="soft-subcard p-3.5 space-y-2">
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-[12px] font-bold text-[#65706A] tabular-nums">
                            {formatTime12(a.startTime)} · #{a.tokenNumber}
                          </span>
                          <AppointmentStatusChip status={a.status} />
                        </div>
                        <div className="text-[14px] font-bold text-[#151A18]">
                          {pat?.healthCard.name || 'Patient'}
                        </div>
                        <div className="flex flex-wrap items-center gap-2 pt-0.5">
                          <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-[#E3F5E8] text-[#1D6B39] text-[11px] font-bold">
                            <Bell className="w-3 h-3" />
                            {t('schedule.reminderSent')}
                          </span>
                          {telHref && (
                            <a
                              href={telHref}
                              className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-white border border-black/10 text-[#151A18] text-[11px] font-bold"
                            >
                              <Phone className="w-3 h-3" />
                              {t('schedule.callPatient')}
                            </a>
                          )}
                          <button
                            type="button"
                            onClick={() => {
                              setRescheduleTarget(a);
                              setBookingOpen(true);
                            }}
                            className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-[#EEF2EE] text-[#151A18] text-[11px] font-bold cursor-pointer"
                          >
                            <RefreshCw className="w-3 h-3" />
                            {t('schedule.reschedule')}
                          </button>
                        </div>
                      </div>
                    );
                  })}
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
