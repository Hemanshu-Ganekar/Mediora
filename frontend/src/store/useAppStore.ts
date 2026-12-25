import { create } from 'zustand';
import {
  AccessGrant,
  ActivityActionType,
  ActivityLogEntry,
  Appointment,
  AppointmentStatus,
  AppointmentType,
  ChangeLogEntry,
  ChatDraftPayload,
  ChatMessage,
  ChatSession,
  DoctorSchedule,
  ExportJob,
  FileMeta,
  HealthDocument,
  HospitalSettings,
  IncidentReport,
  LanguageId,
  Medicine,
  ParsedDocumentFields,
  Patient,
  PatientRequest,
  PatientRequestStatus,
  PatientRequestType,
  PatientStatus,
  RoleId,
  SafetyChecklistItem,
  StaffUser,
  Visit,
} from '../types';
import { isoOffsetDate } from '../lib/dates';
import {
  grantPatientHospitalAccess as createPatientHospitalAccessGrant,
  revokePatientHospitalAccess,
  signOut,
} from '../lib/api';
import type { AuthenticatedUser, BackendSnapshot } from '../lib/api';

export interface ToastNotice {
  id: string;
  text: string;
  tone: 'ok' | 'warn' | 'err';
}

function readPref(key: string, fallback: string): string {
  try {
    return window.localStorage.getItem(key) || fallback;
  } catch {
    return fallback;
  }
}

function writePref(key: string, value: string): void {
  try {
    window.localStorage.setItem(key, value);
  } catch {
    // ignore storage errors
  }
}

interface MedioraStore {
  backendStatus: 'connecting' | 'online' | 'offline';
  setBackendStatus: (status: MedioraStore['backendStatus']) => void;
  hydrateBackendData: (snapshot: BackendSnapshot) => void;
  setAuthenticatedUser: (user: AuthenticatedUser) => void;
  updateAuthenticatedUser: (user: AuthenticatedUser) => void;

  language: LanguageId;
  hasChosenLanguage: boolean;
  setLanguage: (lang: LanguageId, remember?: boolean) => void;

  easyMode: boolean;
  setEasyMode: (val: boolean) => void;

  useLocalDigits: boolean;
  setUseLocalDigits: (val: boolean) => void;

  pseudoLocale: boolean;
  setPseudoLocale: (val: boolean) => void;

  demoOverlayOpen: boolean;
  demoOverlayRole: 'patient' | 'doctor' | 'staff' | null;
  demoSeen: boolean;
  demoDontShowAgain: boolean;
  openDemoOverlay: (role?: 'patient' | 'doctor' | 'staff' | null) => void;
  closeDemoOverlay: (dontShowAgain?: boolean) => void;

  dismissedCoachMarks: string[];
  dismissCoachMark: (id: string) => void;

  role: RoleId | null;
  activeUserName: string;
  activeUserId: string;
  activeUserPhone: string;
  activeHospitalId: string;
  activeHospitalName: string;
  activePatientId: string;

  logout: () => void;

  patients: Patient[];
  staffUsers: StaffUser[];
  activityLogs: ActivityLogEntry[];
  toasts: ToastNotice[];

  pushToast: (text: string, tone?: ToastNotice['tone']) => void;
  dismissToast: (id: string) => void;

  // Patient actions
  toggleMedicineTaken: (patientId: string, medicineId: string) => void;
  skipMedicineToday: (patientId: string, medicineId: string) => void;
  uploadPatientDocument: (
    patientId: string,
    originalMeta: FileMeta,
    parsed: ParsedDocumentFields,
    options?: {
      additionalFiles?: FileMeta[];
      failedRead?: boolean;
    }
  ) => HealthDocument | null;
  revokeAccessGrant: (patientId: string, grantId: string) => Promise<void>;
  toggleAnonymousResearch: (patientId: string) => void;
  markNotificationsRead: (patientId: string) => void;
  addPatientFromLookup: (patient: Patient) => void;
  updateOwnPatientDetails: (
    patientId: string,
    age: number,
    sex: 'Male' | 'Female' | 'Other'
  ) => void;

  // Access & Consent
  hasHospitalAccess: (patientId: string) => boolean;
  grantHospitalAccess: (
    patientId: string,
    duration: 'this_visit' | '30_days' | 'break_glass',
    breakGlassReason?: string
  ) => void;
  patientGrantHospitalAccess: (
    patientId: string,
    hospitalId: string,
    doctorName: string
  ) => Promise<void>;

  // Registration (<20s, 3 required fields, zero fake vitals)
  addPatient: (input: {
    name: string;
    phone: string;
    age: number;
    sex: 'Male' | 'Female' | 'Other';
    bloodGroup?: string;
    allergies?: string[];
    conditions?: string[];
    emergencyName?: string;
    emergencyPhone?: string;
    provisional?: boolean;
  }) => Patient;

  // Core Auto-Update Rules
  applyConfirmedVisit: (
    patientId: string,
    visitInput: Omit<Visit, 'id' | 'status'>,
    options?: {
      confirmedDocId?: string;
      originalMeta?: FileMeta;
      additionalFiles?: FileMeta[];
      parsedFields?: ParsedDocumentFields;
      newAllergies?: string[];
      stopMedicineNames?: string[];
      editedFields?: string[];
    }
  ) => Visit;

  confirmDocument: (
    patientId: string,
    docId: string,
    editedParsed: ParsedDocumentFields,
    editedFields?: string[]
  ) => void;
  rejectDocument: (patientId: string, docId: string) => void;
  updateDocumentParsed: (
    patientId: string,
    docId: string,
    parsed: ParsedDocumentFields,
    status?: HealthDocument['status']
  ) => void;
  editSystemCopyField: (
    patientId: string,
    docId: string,
    fieldPath: string,
    oldValue: string,
    newValue: string,
    updater: (parsed: ParsedDocumentFields) => ParsedDocumentFields
  ) => void;
  flagDocumentMismatch: (
    patientId: string,
    docId: string,
    fieldPath: string,
    fieldLabel: string,
    note?: string
  ) => void;
  resolveDocumentFlag: (patientId: string, docId: string, flagId: string) => void;
  logOriginalView: (patientId: string, docId: string, docTitle: string) => void;

  setStatusOverride: (
    patientId: string,
    status: PatientStatus | null,
    reason?: string
  ) => void;
  addDoctorNote: (patientId: string, text: string) => void;

  // Admin
  setHospitalName: (name: string) => void;
  addStaffUser: (u: Omit<StaffUser, 'active'>) => void;
  toggleStaffUserActive: (id: string) => void;
  updateDoctorSchedule: (doctorId: string, schedule: DoctorSchedule) => void;

  // Appointments & Schedule
  appointments: Appointment[];
  activeAppointmentId: string | null;
  setActiveAppointmentId: (id: string | null) => void;
  createAppointment: (input: {
    patientId: string;
    doctorId: string;
    date: string;
    startTime: string;
    endTime: string;
    type: AppointmentType;
    reason: string;
    bookedBy?: 'patient' | 'staff' | 'doctor';
    notes?: string;
    allowOverlap?: boolean;
  }) => { ok: boolean; error?: string; appointment?: Appointment };
  updateAppointmentStatus: (
    id: string,
    status: AppointmentStatus,
    notes?: string
  ) => void;
  rescheduleAppointment: (
    id: string,
    date: string,
    startTime: string,
    endTime: string
  ) => { ok: boolean; error?: string };
  requestAppointmentReschedule: (id: string) => void;

  // Export Jobs
  exportJobs: ExportJob[];
  logExportJob: (
    format: 'pdf' | 'csv',
    patientIds: string[],
    sections: ExportJob['sections']
  ) => void;

  // Privacy & Hospital Settings
  patientRequests: PatientRequest[];
  addPatientRequest: (
    patientId: string,
    type: PatientRequestType,
    note?: string
  ) => void;
  updatePatientRequestStatus: (
    id: string,
    status: PatientRequestStatus,
    resolutionNote?: string
  ) => void;
  incidents: IncidentReport[];
  reportIncident: (
    summary: string,
    happenedAt: string,
    patientsAffected: number
  ) => IncidentReport;
  toggleIncidentChecklist: (
    id: string,
    key: keyof IncidentReport['checklist']
  ) => void;
  safetyChecklist: SafetyChecklistItem[];
  toggleSafetyItem: (id: string) => void;
  hospitalSettings: HospitalSettings;
  updateHospitalSettings: (patch: Partial<HospitalSettings>) => void;

  // AI Assistant (client-only session state)
  chatUiMode: 'closed' | 'popover' | 'docked';
  chatDockWidth: number;
  chatContextPatientId: string | null;
  chatContextDetached: boolean;
  chatSessions: ChatSession[];
  activeChatSessionId: string | null;
  pendingVisitDraft: ChatDraftPayload | null;
  setChatUiMode: (mode: 'closed' | 'popover' | 'docked') => void;
  setChatDockWidth: (w: number) => void;
  setChatContextPatientId: (id: string | null) => void;
  setChatContextDetached: (detached: boolean) => void;
  setPendingVisitDraft: (draft: ChatDraftPayload | null) => void;
  createChatSession: (patientId?: string) => string;
  selectChatSession: (id: string) => void;
  appendChatMessage: (sessionId: string, msg: ChatMessage) => void;
  updateChatMessage: (
    sessionId: string,
    msgId: string,
    patch: Partial<ChatMessage>
  ) => void;
  clearChatSession: (sessionId: string) => void;
  logAiUsed: (patientId?: string) => void;
}

const todayLabel = () => {
  const d = new Date();
  return d.toLocaleDateString('en-GB', { day: '2-digit', month: 'short' });
};
const todayIso = () => isoOffsetDate(0);
const nowTimeHHMM = () => {
  const d = new Date();
  return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
};
const nowStamp = () => {
  const d = new Date();
  const hh = d.getHours();
  const mm = String(d.getMinutes()).padStart(2, '0');
  const ampm = hh >= 12 ? 'PM' : 'AM';
  const h12 = hh % 12 || 12;
  return `${todayLabel()} · ${h12}:${mm} ${ampm}`;
};

function timesOverlap(aStart: string, aEnd: string, bStart: string, bEnd: string): boolean {
  return aStart < bEnd && bStart < aEnd;
}

const savedLang = readPref('mediora-lang', '') as LanguageId | '';
const validSavedLang: LanguageId =
  savedLang && ['en', 'hi', 'mr', 'gu', 'ta', 'te', 'kn', 'bn', 'ml', 'pa'].includes(savedLang)
    ? savedLang
    : 'en';

const EMPTY_HOSPITAL_SETTINGS: HospitalSettings = {
  name: '',
  area: '',
  city: '',
  address: '',
  phone: '',
  registrationNumber: '',
  abdmFacilityId: '',
  workingHours: '',
  defaultLanguage: 'en',
  sessionTimeoutMinutes: 30,
  otpRequired: true,
  lastBackupAt: '',
};

export const useAppStore = create<MedioraStore>((set, get) => ({
  backendStatus: 'connecting',
  setBackendStatus: (backendStatus) => set({ backendStatus }),
  hydrateBackendData: (snapshot) =>
    set((state) => ({
      patients: snapshot.patients,
      staffUsers: snapshot.staffUsers,
      appointments: snapshot.appointments,
      activityLogs: snapshot.activityLogs,
      incidents: snapshot.incidents,
      patientRequests: snapshot.patientRequests,
      safetyChecklist: snapshot.safetyChecklist,
      exportJobs: snapshot.exportJobs,
      chatSessions: snapshot.chatSessions,
      hospitalSettings: snapshot.hospitalSettings,
      activeUserName: snapshot.user.name,
      activeUserId: snapshot.user.id,
      activeUserPhone: snapshot.user.phone,
      activeHospitalId: snapshot.user.hospitalId,
      activeHospitalName: snapshot.user.hospitalName,
      activePatientId: snapshot.user.patientId || state.activePatientId || snapshot.patients[0]?.id || '',
      role: snapshot.user.role,
    })),
  setAuthenticatedUser: (user) =>
    set({
      role: user.role,
      activeUserName: user.name,
      activeUserId: user.id,
      activeUserPhone: user.phone,
      activeHospitalId: user.hospitalId,
      activeHospitalName: user.hospitalName,
      activePatientId: user.patientId || '',
      patients: [],
      staffUsers: [],
      activityLogs: [],
      appointments: [],
      incidents: [],
      patientRequests: [],
      safetyChecklist: [],
      exportJobs: [],
      chatSessions: [],
      hospitalSettings: EMPTY_HOSPITAL_SETTINGS,
      backendStatus: 'connecting',
    }),
  updateAuthenticatedUser: (user) =>
    set((state) => ({
      role: user.role,
      activeUserName: user.name,
      activeUserId: user.id,
      activeUserPhone: user.phone,
      activeHospitalId: user.hospitalId,
      activeHospitalName: user.hospitalName,
      patients:
        user.role === 'patient' && user.patientId
          ? state.patients.map((patient) =>
              patient.id === user.patientId
                ? {
                    ...patient,
                    phone: user.phone,
                    healthCard: {
                      ...patient.healthCard,
                      name: user.name,
                      phone: user.phone,
                    },
                  }
                : patient
            )
          : state.patients,
    })),

  language: validSavedLang,
  hasChosenLanguage: Boolean(savedLang),
  setLanguage: (language, remember = true) => {
    if (remember) writePref('mediora-lang', language);
    const { role, activePatientId, activeUserName } = get();
    set((s) => ({
      language,
      hasChosenLanguage: true,
      patients:
        role === 'patient'
          ? s.patients.map((p) =>
              p.id === activePatientId ? { ...p, preferredLanguage: language } : p
            )
          : s.patients,
      staffUsers:
        role && role !== 'patient'
          ? s.staffUsers.map((u) =>
              u.name === activeUserName ? { ...u, preferredLanguage: language } : u
            )
          : s.staffUsers,
    }));
  },

  patientGrantHospitalAccess: async (patientId, hospitalId, doctorName) => {
    const { role, activePatientId, activeUserId, patients } = get();
    const patient = patients.find((item) => item.id === patientId);
    if (role !== 'patient' || !patient || patientId !== activePatientId) return;
    const grant = await createPatientHospitalAccessGrant({
      hospitalId,
      doctorName,
      duration: '30_days',
    });
    if (get().activeUserId !== activeUserId || get().activePatientId !== patientId) return;
    set((state) => ({
      patients: state.patients.map((item) =>
        item.id === patientId
          ? {
              ...item,
              accessGrants: [
                grant,
                ...item.accessGrants.filter(
                  (existing) => existing.hospitalId !== grant.hospitalId
                ),
              ],
            }
          : item
      ),
      activityLogs: [
        {
          id: `act-${Date.now()}`,
          timestamp: nowStamp(),
          isoDate: todayIso(),
          actorName: patient.healthCard.name,
          actorRole: 'patient',
          hospitalName: 'Patient App',
          action: `Granted 30-day access to ${grant.hospitalName}`,
          actionType: 'opened_card',
          patientId,
          patientName: patient.healthCard.name,
          outcome: 'ok',
        },
        ...state.activityLogs,
      ],
    }));
  },

  easyMode: readPref('mediora-easy', 'false') === 'true',
  setEasyMode: (val) => {
    writePref('mediora-easy', String(val));
    set({ easyMode: val });
  },

  useLocalDigits: readPref('mediora-local-digits', 'false') === 'true',
  setUseLocalDigits: (val) => {
    writePref('mediora-local-digits', String(val));
    set({ useLocalDigits: val });
  },

  pseudoLocale: false,
  setPseudoLocale: (val) => set({ pseudoLocale: val }),

  demoOverlayOpen: false,
  demoOverlayRole: null,
  demoSeen: readPref('mediora-demo-seen', 'false') === 'true',
  demoDontShowAgain: readPref('mediora-demo-hide', 'false') === 'true',
  openDemoOverlay: (role = null) => set({ demoOverlayOpen: true, demoOverlayRole: role }),
  closeDemoOverlay: (dontShowAgain) => {
    writePref('mediora-demo-seen', 'true');
    if (dontShowAgain) {
      writePref('mediora-demo-hide', 'true');
    }
    set((s) => ({
      demoOverlayOpen: false,
      demoSeen: true,
      demoDontShowAgain: dontShowAgain ? true : s.demoDontShowAgain,
    }));
  },

  dismissedCoachMarks: (() => {
    try {
      const raw = readPref('mediora-coach-dismissed', '[]');
      const arr = JSON.parse(raw);
      return Array.isArray(arr) ? arr : [];
    } catch {
      return [];
    }
  })(),
  dismissCoachMark: (id) =>
    set((s) => {
      const next = Array.from(new Set([...s.dismissedCoachMarks, id]));
      writePref('mediora-coach-dismissed', JSON.stringify(next));
      return { dismissedCoachMarks: next };
    }),

  role: null,
  activeUserName: '',
  activeUserId: '',
  activeUserPhone: '',
  activeHospitalId: '',
  activeHospitalName: '',
  activePatientId: '',

  logout: () => {
    void signOut().catch((error: unknown) => {
      console.error('Unable to close backend session.', error);
    });
    set({
      role: null,
      activeUserName: '',
      activeUserId: '',
      activeUserPhone: '',
      activePatientId: '',
      patients: [],
      staffUsers: [],
      activityLogs: [],
      appointments: [],
      incidents: [],
      patientRequests: [],
      safetyChecklist: [],
      exportJobs: [],
      chatSessions: [],
      hospitalSettings: EMPTY_HOSPITAL_SETTINGS,
      backendStatus: 'online',
      chatUiMode: 'closed',
      chatContextPatientId: null,
    });
  },

  patients: [],
  staffUsers: [],
  activityLogs: [],
  toasts: [],

  pushToast: (text, tone = 'ok') => {
    const id = `t-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`;
    set((s) => ({ toasts: [...s.toasts, { id, text, tone }] }));
    setTimeout(() => get().dismissToast(id), 3200);
  },
  dismissToast: (id) =>
    set((s) => ({ toasts: s.toasts.filter((t) => t.id !== id) })),

  toggleMedicineTaken: (patientId, medicineId) => {
    set((s) => ({
      patients: s.patients.map((p) =>
        p.id !== patientId
          ? p
          : {
              ...p,
              medicines: p.medicines.map((m) =>
                m.id !== medicineId
                  ? m
                  : { ...m, takenToday: !m.takenToday, skippedToday: false }
              ),
            }
      ),
    }));
  },

  skipMedicineToday: (patientId, medicineId) => {
    set((s) => ({
      patients: s.patients.map((p) =>
        p.id !== patientId
          ? p
          : {
              ...p,
              medicines: p.medicines.map((m) =>
                m.id !== medicineId
                  ? m
                  : { ...m, takenToday: false, skippedToday: true }
              ),
            }
      ),
    }));
  },

  uploadPatientDocument: (patientId, originalMeta, parsed, options) => {
    const pat = get().patients.find((p) => p.id === patientId);
    if (!pat) return null;

    const docId = `doc-${Date.now()}`;
    const hospitalId = parsed.hospital ? get().activeHospitalId : undefined;
    const newDoc: HealthDocument = {
      id: docId,
      type: parsed.documentType,
      title:
        parsed.reason ||
        `${parsed.documentType.replace('_', ' ')} · ${parsed.date || todayLabel()}`,
      date: parsed.date || todayLabel(),
      isoDate: todayIso(),
      hospitalId,
      hospitalName: parsed.hospital || 'Patient Upload',
      doctorName: parsed.doctor.name || 'Pending',
      originalFileId: originalMeta.id,
      originalMeta,
      additionalFiles: options?.additionalFiles,
      mimeType: originalMeta.mimeType,
      parsedFields: parsed,
      status: options?.failedRead ? 'not_read' : 'waiting_confirmation',
      uploadedBy: pat.healthCard.name,
      uploadedByRole: 'patient',
      systemCopyVersion: 1,
      fieldFlags: [],
      rawTextSearchable: `${parsed.originalText || ''} ${parsed.reason || ''} ${parsed.hospital || ''}`,
    };

    const log: ActivityLogEntry = {
      id: `act-${Date.now()}`,
      timestamp: nowStamp(),
      actorName: pat.healthCard.name,
      actorRole: 'patient',
      hospitalName: 'Patient App',
      action: options?.failedRead
        ? 'Uploaded original (not read yet)'
        : 'Uploaded original & system copy (waiting check)',
      patientId,
      patientName: pat.healthCard.name,
      patientText: `You uploaded ${newDoc.title} · ${todayLabel()}`,
    };

    set((s) => ({
      patients: s.patients.map((p) =>
        p.id !== patientId
          ? p
          : {
              ...p,
              documents: [newDoc, ...p.documents],
              notifications: [
                {
                  id: `not-${Date.now()}`,
                  text: `Uploaded ${newDoc.title} (waiting for doctor).`,
                  date: todayLabel(),
                  read: false,
                },
                ...p.notifications,
              ],
            }
      ),
      activityLogs: [log, ...s.activityLogs],
    }));
    return newDoc;
  },

  revokeAccessGrant: async (patientId, grantId) => {
    const { role, activePatientId, activeUserId, patients } = get();
    if (role !== 'patient' || activePatientId !== patientId) return;
    const pat = patients.find((p) => p.id === patientId);
    const grant = pat?.accessGrants.find((g) => g.id === grantId);
    if (!pat || !grant) return;
    await revokePatientHospitalAccess(grantId);
    if (get().activeUserId !== activeUserId || get().activePatientId !== patientId) return;
    set((s) => ({
      patients: s.patients.map((p) =>
        p.id !== patientId
          ? p
          : {
              ...p,
              accessGrants: p.accessGrants.filter((g) => g.id !== grantId),
            }
      ),
      activityLogs: [
        {
          id: `act-${Date.now()}`,
          timestamp: nowStamp(),
          isoDate: todayIso(),
          actorName: pat?.healthCard.name || 'Patient',
          actorRole: 'patient',
          hospitalName: 'Patient App',
          action: `Removed access for ${grant?.hospitalName || 'hospital'}`,
          actionType: 'access_removed',
          patientId,
          patientName: pat?.healthCard.name,
          outcome: 'ok',
        },
        ...s.activityLogs,
      ],
    }));
  },

  toggleAnonymousResearch: (patientId) => {
    set((s) => ({
      patients: s.patients.map((p) =>
        p.id !== patientId
          ? p
          : { ...p, shareAnonymousResearch: !p.shareAnonymousResearch }
      ),
    }));
  },

  markNotificationsRead: (patientId) => {
    set((s) => ({
      patients: s.patients.map((p) =>
        p.id !== patientId
          ? p
          : {
              ...p,
              notifications: p.notifications.map((n) => ({ ...n, read: true })),
            }
      ),
    }));
  },

  addPatientFromLookup: (patient) => {
    if (get().role !== 'doctor') return;
    set((state) => ({
      patients: [
        patient,
        ...state.patients.filter((existing) => existing.id !== patient.id),
      ],
    }));
  },

  updateOwnPatientDetails: (patientId, age, sex) => {
    const { role, activePatientId } = get();
    if (role !== 'patient' || activePatientId !== patientId) {
      get().pushToast('You can only update your own patient details.', 'err');
      return;
    }
    if (!Number.isInteger(age) || age < 0 || age > 120) {
      get().pushToast('Enter an age between 0 and 120.', 'warn');
      return;
    }
    set((state) => ({
      patients: state.patients.map((patient) =>
        patient.id === patientId
          ? {
              ...patient,
              healthCard: { ...patient.healthCard, age, sex },
            }
          : patient
      ),
    }));
  },

  hasHospitalAccess: (patientId) => {
    const { role, activeHospitalId, patients } = get();
    if (role === 'patient') return true;
    const pat = patients.find((p) => p.id === patientId);
    if (!pat) return false;
    if (pat.hospitalId === activeHospitalId) return true;
    return pat.accessGrants.some(
      (grant) =>
        grant.hospitalId === activeHospitalId &&
        Boolean(grant.expiresAt) &&
        Date.parse(grant.expiresAt || '') > Date.now()
    );
  },

  grantHospitalAccess: (patientId, duration, breakGlassReason) => {
    const { activeHospitalId, activeHospitalName, activeUserName, role, patients } = get();
    const pat = patients.find((p) => p.id === patientId);
    if (!pat) return;

    const grant: AccessGrant = {
      id: `acc-${Date.now()}`,
      hospitalId: activeHospitalId,
      hospitalName: activeHospitalName,
      doctorName: activeUserName || 'Clinic Doctor',
      grantedOn: todayLabel(),
      duration,
      breakGlassReason,
    };

    const isBreakGlass = duration === 'break_glass';
    const actText = isBreakGlass
      ? `Emergency break-glass access (${breakGlassReason || 'Urgent care'})`
      : `Granted access (${duration === '30_days' ? '30 days' : 'this visit'})`;

    const log: ActivityLogEntry = {
      id: `act-${Date.now()}`,
      timestamp: nowStamp(),
      isoDate: todayIso(),
      actorName: activeUserName || 'Doctor',
      actorRole: role || 'doctor',
      hospitalName: activeHospitalName,
      action: actText,
      actionType: isBreakGlass ? 'break_glass' : 'opened_card',
      patientId,
      patientName: pat.healthCard.name,
      patientText: `${activeUserName} (${activeHospitalName}) opened your card · ${todayLabel()}`,
      outcome: isBreakGlass ? 'flagged' : 'ok',
      unusualReason: isBreakGlass ? 'Emergency break-glass access' : undefined,
    };

    set((s) => ({
      patients: s.patients.map((p) =>
        p.id !== patientId
          ? p
          : {
              ...p,
              provisional: false,
              accessGrants: [
                grant,
                ...p.accessGrants.filter(
                  (g) =>
                    g.hospitalId !== activeHospitalId &&
                    g.hospitalName !== activeHospitalName
                ),
              ],
              notifications: isBreakGlass
                ? [
                    {
                      id: `not-${Date.now()}`,
                      text: `Emergency access by ${activeUserName} (${activeHospitalName}): ${breakGlassReason || 'Urgent'}`,
                      date: todayLabel(),
                      read: false,
                    },
                    ...p.notifications,
                  ]
                : p.notifications,
            }
      ),
      activityLogs: [log, ...s.activityLogs],
    }));
  },

  addPatient: (input) => {
    const { activeUserName, activeHospitalId, activeHospitalName, role } = get();
    const healthId = `MED-${Math.floor(1300 + Math.random() * 8600)}`;
    const newPatient: Patient = {
      id: `pat-${Date.now()}`,
      hospitalId: activeHospitalId,
      healthId,
      phone: input.phone.trim(),
      provisional: input.provisional,
      shareAnonymousResearch: false,
      healthCard: {
        name: input.name.trim(),
        age: input.age,
        sex: input.sex,
        bloodGroup: input.bloodGroup || 'Not added',
        phone: input.phone.trim(),
        emergencyContact: {
          name: input.emergencyName || 'Not added',
          phone: input.emergencyPhone || '--',
          relation: 'Family',
        },
        allergies: input.allergies || [],
        longTermConditions: input.conditions || [],
        pastSurgeries: [],
        vaccines: [],
        latestVitals: { bp: '--', sugar: '--', weight: '--', spo2: '--' },
        lastUpdated: todayLabel(),
        lastUpdatedBy: activeUserName || 'Clinic Staff',
        version: 1,
      },
      medicines: [],
      visits: [],
      documents: [],
      doctorNotes: [],
      changeLog: [
        {
          id: `chg-${Date.now()}`,
          whatChanged: 'Created Health Card',
          oldValue: '',
          newValue: input.provisional ? 'Provisional card' : 'Confirmed card',
          byWhom: activeUserName || 'Clinic Staff',
          hospitalId: activeHospitalId,
          hospitalName: activeHospitalName,
          when: todayLabel(),
        },
      ],
      accessGrants: [
        {
          id: `acc-${Date.now()}`,
          hospitalId: activeHospitalId,
          hospitalName: activeHospitalName,
          doctorName: activeUserName || 'Clinic Staff',
          grantedOn: todayLabel(),
          duration: '30_days',
        },
      ],
      notifications: [],
    };

    const log: ActivityLogEntry = {
      id: `act-${Date.now()}`,
      timestamp: nowStamp(),
      actorName: activeUserName || 'Clinic Staff',
      actorRole: role || 'doctor',
      hospitalName: activeHospitalName,
      action: 'Registered patient',
      patientId: newPatient.id,
      patientName: newPatient.healthCard.name,
    };

    set((s) => ({
      patients: [newPatient, ...s.patients],
      activityLogs: [log, ...s.activityLogs],
    }));
    return newPatient;
  },

  applyConfirmedVisit: (patientId, visitInput, options) => {
    const { activeUserName, activeHospitalId, activeHospitalName, role, language, patients } = get();
    const actor = visitInput.doctorName || activeUserName || 'Dr. Ananya Rao';
    const hospital = visitInput.hospitalName || activeHospitalName;
    const visitId = `vis-${Date.now()}`;
    const docId =
      options?.confirmedDocId || (options?.originalMeta ? `doc-${Date.now()}` : undefined);

    const visit: Visit = {
      ...visitInput,
      id: visitId,
      isoDate: visitInput.isoDate || todayIso(),
      hospitalId: visitInput.hospitalId || activeHospitalId,
      hospitalName: hospital,
      status: 'confirmed',
      sourceLanguage: visitInput.sourceLanguage || language,
      attachedDocumentIds: docId
        ? Array.from(new Set([...visitInput.attachedDocumentIds, docId]))
        : visitInput.attachedDocumentIds,
    };

    const targetPat = patients.find((p) => p.id === patientId);
    const changes: ChangeLogEntry[] = [];

    const addedMedicines: Medicine[] = [];
    const stoppedNames = new Set(
      (options?.stopMedicineNames || []).map((n) => n.toLowerCase())
    );

    for (const mc of visit.medicinesChanged) {
      if (mc.action === 'stop') {
        stoppedNames.add(mc.name.toLowerCase());
        changes.push({
          id: `chg-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
          whatChanged: `Stopped: ${mc.name}`,
          oldValue: mc.dose || 'Active',
          newValue: mc.reason || 'Stopped by doctor',
          byWhom: actor,
          hospitalId: visit.hospitalId,
          hospitalName: visit.hospitalName,
          when: visit.date || todayLabel(),
          linkedVisitId: visitId,
        });
      } else {
        const lowerFreq = mc.frequency.toLowerCase();
        const timing: Medicine['timing'] =
          lowerFreq.includes('night') || mc.frequency.trim().endsWith('1') && mc.frequency.trim().startsWith('0')
            ? 'Night'
            : lowerFreq.includes('afternoon') || lowerFreq.includes('twice') || lowerFreq.includes('1-0-1')
            ? 'Afternoon'
            : 'Morning';
        addedMedicines.push({
          id: `med-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
          name: mc.name,
          dose: mc.dose || '1 tablet',
          frequency: mc.frequency || '1-0-0',
          timing,
          forWhat: mc.forWhat || visit.whatWasFound || 'Treatment',
          prescribedBy: actor,
          hospitalId: visit.hospitalId,
          hospitalName: visit.hospitalName,
          startedOn: visit.date || todayLabel(),
          daysLeft: mc.durationDays || 7,
          takenToday: false,
          missedThisWeek: 0,
          active: true,
        });
        changes.push({
          id: `chg-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
          whatChanged: `${mc.action === 'change' ? 'Changed' : 'Started'}: ${mc.name}`,
          oldValue: mc.action === 'change' ? 'Previous dose' : 'None',
          newValue: `${mc.dose} (${mc.forWhat || visit.whatWasFound})`,
          byWhom: actor,
          hospitalId: visit.hospitalId,
          hospitalName: visit.hospitalName,
          when: visit.date || todayLabel(),
          linkedVisitId: visitId,
        });
      }
    }

    if (
      visit.whatWasFound &&
      targetPat &&
      !targetPat.healthCard.longTermConditions.includes(visit.whatWasFound)
    ) {
      changes.push({
        id: `chg-${Date.now()}-diag`,
        whatChanged: `Added finding: ${visit.whatWasFound}`,
        oldValue: 'None',
        newValue: visit.whatWasFound,
        byWhom: actor,
        hospitalId: visit.hospitalId,
        hospitalName: visit.hospitalName,
        when: visit.date || todayLabel(),
        linkedVisitId: visitId,
      });
    }

    const firstChangeText =
      changes[0]?.whatChanged || `added visit (${visit.whatWasFound || visit.reason})`;
    const notificationText = `${actor} updated your card: ${firstChangeText}.`;

    set((s) => ({
      patients: s.patients.map((p) => {
        if (p.id !== patientId) return p;

        const updatedMeds = [
          ...addedMedicines,
          ...p.medicines.map((m) =>
            stoppedNames.has(m.name.toLowerCase())
              ? {
                  ...m,
                  active: false,
                  stoppedOn: todayLabel(),
                  stoppedReason: 'Stopped by doctor',
                }
              : m
          ),
        ];

        const nextConditions =
          visit.whatWasFound &&
          !p.healthCard.longTermConditions.includes(visit.whatWasFound)
            ? [visit.whatWasFound, ...p.healthCard.longTermConditions]
            : p.healthCard.longTermConditions;

        const nextAllergies = options?.newAllergies?.length
          ? Array.from(new Set([...p.healthCard.allergies, ...options.newAllergies]))
          : p.healthCard.allergies;

        const hasNewVitals =
          visit.vitalsRecorded &&
          (visit.vitalsRecorded.bp ||
            visit.vitalsRecorded.sugar ||
            visit.vitalsRecorded.weight ||
            visit.vitalsRecorded.spo2);

        const nextVitals = hasNewVitals
          ? {
              bp: visit.vitalsRecorded?.bp || p.healthCard.latestVitals.bp,
              sugar: visit.vitalsRecorded?.sugar || p.healthCard.latestVitals.sugar,
              weight: visit.vitalsRecorded?.weight || p.healthCard.latestVitals.weight,
              spo2: visit.vitalsRecorded?.spo2 || p.healthCard.latestVitals.spo2,
            }
          : p.healthCard.latestVitals;

        let nextDocs = p.documents;
        if (options?.confirmedDocId) {
          nextDocs = p.documents.map((d) =>
            d.id === options.confirmedDocId
              ? {
                  ...d,
                  status: 'confirmed',
                  visitId,
                  checkedBy: actor,
                  checkedAt: todayLabel(),
                  parsedFields: options.parsedFields || d.parsedFields,
                  editedFields: options.editedFields
                    ? Array.from(new Set([...(d.editedFields || []), ...options.editedFields]))
                    : d.editedFields,
                  systemCopyVersion: (d.systemCopyVersion || 1) + 1,
                }
              : d
          );
        } else if (options?.originalMeta && options?.parsedFields) {
          const newDoc: HealthDocument = {
            id: docId!,
            type: options.parsedFields.documentType,
            title:
              options.parsedFields.reason ||
              `${options.parsedFields.documentType.replace('_', ' ')} · ${visit.date}`,
            date: visit.date,
            isoDate: todayIso(),
            hospitalId: visit.hospitalId,
            hospitalName: visit.hospitalName,
            doctorName: actor,
            originalFileId: options.originalMeta.id,
            originalMeta: options.originalMeta,
            additionalFiles: options.additionalFiles,
            mimeType: options.originalMeta.mimeType,
            parsedFields: options.parsedFields,
            status: 'confirmed',
            uploadedBy: actor,
            uploadedByRole: role || 'doctor',
            visitId,
            checkedBy: actor,
            checkedAt: todayLabel(),
            editedFields: options.editedFields || [],
            systemCopyVersion: 1,
            fieldFlags: [],
            rawTextSearchable: `${options.parsedFields.originalText || ''} ${options.parsedFields.reason || ''}`,
          };
          nextDocs = [newDoc, ...p.documents];
        }

        return {
          ...p,
          medicines: updatedMeds,
          visits: [visit, ...p.visits],
          documents: nextDocs,
          changeLog: [...changes, ...p.changeLog],
          notifications: [
            {
              id: `not-${Date.now()}`,
              text: notificationText,
              date: todayLabel(),
              read: false,
              linkedVisitId: visitId,
            },
            ...p.notifications,
          ],
          healthCard: {
            ...p.healthCard,
            allergies: nextAllergies,
            longTermConditions: nextConditions,
            previousVitals: hasNewVitals
              ? p.healthCard.latestVitals
              : p.healthCard.previousVitals,
            latestVitals: nextVitals,
            lastUpdated: todayLabel(),
            lastUpdatedBy: actor,
            version: p.healthCard.version + 1,
            nextAppointment: visit.followUpDate
              ? {
                  date: visit.followUpDate,
                  doctorName: actor,
                  hospitalName: visit.hospitalName,
                }
              : p.healthCard.nextAppointment,
          },
        };
      }),
      activityLogs: [
        {
          id: `act-${Date.now()}`,
          timestamp: nowStamp(),
          actorName: actor,
          actorRole: role || 'doctor',
          hospitalName: visit.hospitalName,
          action: `Saved visit (${visit.whatWasFound || visit.reason})`,
          patientId,
          patientName: targetPat?.healthCard.name,
          patientText: `${actor} (${visit.hospitalName}) updated your card · ${todayLabel()}`,
        },
        ...s.activityLogs,
      ],
    }));

    return visit;
  },

  confirmDocument: (patientId, docId, editedParsed, editedFields) => {
    const doc = get()
      .patients.find((p) => p.id === patientId)
      ?.documents.find((d) => d.id === docId);

    get().applyConfirmedVisit(
      patientId,
      {
        date: editedParsed.date || todayLabel(),
        isoDate: doc?.isoDate || todayIso(),
        hospitalId: doc?.hospitalId || get().activeHospitalId,
        hospitalName: editedParsed.hospital || doc?.hospitalName || get().activeHospitalName,
        doctorName: editedParsed.doctor.name || doc?.doctorName || get().activeUserName,
        doctorSpeciality: editedParsed.doctor.speciality || 'General Medicine',
        reason: editedParsed.reason || 'Scanned document record',
        whatWasFound: editedParsed.diagnoses.join(', ') || 'Document confirmed',
        testsDone: editedParsed.labs,
        treatmentGiven: editedParsed.notes || 'Confirmed from uploaded document',
        medicinesChanged: editedParsed.medicines.map((m) => ({
          name: m.name,
          dose: m.dose,
          frequency: m.frequency,
          durationDays: m.durationDays || 7,
          forWhat: m.forWhat || editedParsed.diagnoses[0] || 'Treatment',
          action: m.action || 'new',
        })),
        followUpDate: editedParsed.followUpDate || undefined,
        attachedDocumentIds: [docId],
        vitalsRecorded: editedParsed.vitals,
      },
      {
        confirmedDocId: docId,
        parsedFields: editedParsed,
        newAllergies: editedParsed.allergies,
        editedFields,
      }
    );
  },

  rejectDocument: (patientId, docId) => {
    set((s) => ({
      patients: s.patients.map((p) =>
        p.id !== patientId
          ? p
          : {
              ...p,
              documents: p.documents.map((d) =>
                d.id === docId ? { ...d, status: 'rejected' } : d
              ),
            }
      ),
    }));
  },

  updateDocumentParsed: (patientId, docId, parsed, status = 'waiting_confirmation') => {
    set((s) => ({
      patients: s.patients.map((p) =>
        p.id !== patientId
          ? p
          : {
              ...p,
              documents: p.documents.map((d) =>
                d.id === docId
                  ? {
                      ...d,
                      parsedFields: parsed,
                      status,
                      rawTextSearchable: `${parsed.originalText || ''} ${parsed.reason || ''}`,
                    }
                  : d
              ),
            }
      ),
    }));
  },

  editSystemCopyField: (patientId, docId, fieldPath, oldValue, newValue, updater) => {
    const { activeUserName, activeHospitalName, role, patients } = get();
    const pat = patients.find((p) => p.id === patientId);
    const actor = activeUserName || 'Doctor';

    set((s) => ({
      patients: s.patients.map((p) =>
        p.id !== patientId
          ? p
          : {
              ...p,
              documents: p.documents.map((d) => {
                if (d.id !== docId) return d;
                const nextVer = (d.systemCopyVersion || 1) + 1;
                return {
                  ...d,
                  parsedFields: updater(d.parsedFields),
                  editedFields: Array.from(new Set([...(d.editedFields || []), fieldPath])),
                  systemCopyVersion: nextVer,
                  systemVersionHistory: [
                    {
                      version: nextVer,
                      editedAt: nowStamp(),
                      editedBy: actor,
                      fieldPath,
                      oldValue,
                      newValue,
                    },
                    ...(d.systemVersionHistory || []),
                  ],
                };
              }),
            }
      ),
      activityLogs: [
        {
          id: `act-${Date.now()}`,
          timestamp: nowStamp(),
          actorName: actor,
          actorRole: role || 'doctor',
          hospitalName: activeHospitalName,
          action: `Edited system copy (${fieldPath}): ${oldValue || '—'} → ${newValue}`,
          patientId,
          patientName: pat?.healthCard.name,
        },
        ...s.activityLogs,
      ],
    }));
  },

  flagDocumentMismatch: (patientId, docId, fieldPath, fieldLabel, note = '') => {
    const { activeUserName, activeHospitalName, role, patients } = get();
    const pat = patients.find((p) => p.id === patientId);
    const actor = activeUserName || (role === 'patient' ? pat?.healthCard.name : 'User') || 'User';

    set((s) => ({
      patients: s.patients.map((p) =>
        p.id !== patientId
          ? p
          : {
              ...p,
              documents: p.documents.map((d) =>
                d.id !== docId
                  ? d
                  : {
                      ...d,
                      fieldFlags: [
                        {
                          id: `flg-${Date.now()}`,
                          fieldPath,
                          fieldLabel,
                          note: note || 'Marked as looks wrong',
                          flaggedBy: actor,
                          flaggedByRole: role || 'patient',
                          flaggedAt: todayLabel(),
                          resolved: false,
                        },
                        ...(d.fieldFlags || []),
                      ],
                    }
              ),
              notifications: [
                {
                  id: `not-${Date.now()}`,
                  text: `Flagged "${fieldLabel}" for doctor review.`,
                  date: todayLabel(),
                  read: false,
                },
                ...p.notifications,
              ],
            }
      ),
      activityLogs: [
        {
          id: `act-${Date.now()}`,
          timestamp: nowStamp(),
          actorName: actor,
          actorRole: role || 'patient',
          hospitalName: activeHospitalName,
          action: `Flagged mismatch on ${fieldLabel}`,
          patientId,
          patientName: pat?.healthCard.name,
          patientText: `You flagged "${fieldLabel}" · ${todayLabel()}`,
        },
        ...s.activityLogs,
      ],
    }));
  },

  resolveDocumentFlag: (patientId, docId, flagId) => {
    set((s) => ({
      patients: s.patients.map((p) =>
        p.id !== patientId
          ? p
          : {
              ...p,
              documents: p.documents.map((d) =>
                d.id !== docId
                  ? d
                  : {
                      ...d,
                      fieldFlags: (d.fieldFlags || []).map((f) =>
                        f.id === flagId ? { ...f, resolved: true } : f
                      ),
                    }
              ),
            }
      ),
    }));
  },

  logOriginalView: (patientId, docId, docTitle) => {
    const { activeUserName, activeHospitalName, role, patients } = get();
    const pat = patients.find((p) => p.id === patientId);
    const actor = activeUserName || 'User';
    set((s) => ({
      activityLogs: [
        {
          id: `act-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
          timestamp: nowStamp(),
          isoDate: todayIso(),
          actorName: actor,
          actorRole: role || 'patient',
          hospitalName: role === 'patient' ? 'Patient App' : activeHospitalName,
          action: `Viewed original: ${docTitle} (${docId})`,
          actionType: 'viewed_original',
          patientId,
          patientName: pat?.healthCard.name,
          outcome: 'ok',
        },
        ...s.activityLogs.slice(0, 120),
      ],
    }));
  },

  setStatusOverride: (patientId, status, reason) => {
    const { activeUserName } = get();
    set((s) => ({
      patients: s.patients.map((p) =>
        p.id !== patientId
          ? p
          : {
              ...p,
              statusOverride: status
                ? {
                    status,
                    reason: reason || 'Set by doctor',
                    byDoctor: activeUserName || 'Doctor',
                  }
                : undefined,
            }
      ),
    }));
  },

  addDoctorNote: (patientId, text) => {
    const { activeUserName, activeHospitalName, patients } = get();
    const pat = patients.find((p) => p.id === patientId);
    set((s) => ({
      patients: s.patients.map((p) =>
        p.id !== patientId
          ? p
          : {
              ...p,
              doctorNotes: [
                {
                  id: `dn-${Date.now()}`,
                  date: todayLabel(),
                  doctorName: activeUserName || 'Doctor',
                  hospitalName: activeHospitalName,
                  text: text.trim(),
                },
                ...p.doctorNotes,
              ],
            }
      ),
      activityLogs: [
        {
          id: `act-${Date.now()}`,
          timestamp: nowStamp(),
          actorName: activeUserName || 'Doctor',
          actorRole: 'doctor',
          hospitalName: activeHospitalName,
          action: 'Added doctor note',
          patientId,
          patientName: pat?.healthCard.name,
        },
        ...s.activityLogs,
      ],
    }));
  },

  setHospitalName: (name) => set({ activeHospitalName: name }),

  addStaffUser: (u) => {
    const { activeUserName, activeHospitalName } = get();
    const newUser: StaffUser = {
      ...u,
      hospitalId: u.hospitalId || get().activeHospitalId,
      hospitalName: u.hospitalName || get().activeHospitalName,
      active: true,
    };
    set((s) => ({
      staffUsers: [newUser, ...s.staffUsers],
      activityLogs: [
        {
          id: `act-${Date.now()}`,
          timestamp: nowStamp(),
          actorName: activeUserName || 'Admin',
          actorRole: 'hospital_admin',
          hospitalName: activeHospitalName,
          action: `Added ${u.role}: ${u.name}`,
        },
        ...s.activityLogs,
      ],
    }));
  },

  toggleStaffUserActive: (id) => {
    const { activeUserName, activeHospitalName, staffUsers } = get();
    const target = staffUsers.find((u) => u.id === id);
    set((s) => ({
      staffUsers: s.staffUsers.map((u) =>
        u.id === id ? { ...u, active: !u.active } : u
      ),
      activityLogs: target
        ? [
            {
              id: `act-${Date.now()}`,
              timestamp: nowStamp(),
              isoDate: todayIso(),
              actorName: activeUserName || 'Admin',
              actorRole: 'hospital_admin',
              hospitalName: activeHospitalName,
              action: `${target.active ? 'Disabled' : 'Enabled'} ${target.name}`,
              actionType: 'admin_change',
              outcome: 'ok',
            },
            ...s.activityLogs,
          ]
        : s.activityLogs,
    }));
  },

  updateDoctorSchedule: (doctorId, schedule) => {
    const { activeUserName, activeHospitalName, staffUsers } = get();
    const doc = staffUsers.find((u) => u.id === doctorId);
    set((s) => ({
      staffUsers: s.staffUsers.map((u) =>
        u.id === doctorId ? { ...u, schedule } : u
      ),
      activityLogs: [
        {
          id: `act-${Date.now()}`,
          timestamp: nowStamp(),
          isoDate: todayIso(),
          actorName: activeUserName || 'Admin',
          actorRole: 'hospital_admin',
          hospitalName: activeHospitalName,
          action: `Updated hours for ${doc?.name || 'doctor'} (${schedule.startHour}-${schedule.endHour})`,
          actionType: 'admin_change',
          outcome: 'ok',
        },
        ...s.activityLogs,
      ],
    }));
  },

  // Appointments & Schedule
  appointments: [],
  activeAppointmentId: null,
  setActiveAppointmentId: (id) => set({ activeAppointmentId: id }),

  createAppointment: (input) => {
    const { appointments, staffUsers, patients, activeHospitalId, activeHospitalName, activeUserName, role } = get();
    const conflict = appointments.find(
      (a) =>
        a.doctorId === input.doctorId &&
        a.date === input.date &&
        a.status !== 'cancelled' &&
        timesOverlap(input.startTime, input.endTime, a.startTime, a.endTime)
    );
    if (conflict && !input.allowOverlap) {
      return { ok: false, error: 'slot_conflict' };
    }

    const doc = staffUsers.find((u) => u.id === input.doctorId);
    const pat = patients.find((p) => p.id === input.patientId);
    const dayTokens = appointments.filter(
      (a) => a.doctorId === input.doctorId && a.date === input.date
    ).length;

    const newApt: Appointment = {
      id: `apt-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
      patientId: input.patientId,
      doctorId: input.doctorId,
      doctorName: doc?.name || 'Dr. Ananya Rao',
      hospitalId: activeHospitalId,
      hospitalName: activeHospitalName,
      date: input.date,
      startTime: input.startTime,
      endTime: input.endTime,
      type: input.type,
      reason: input.reason.trim() || 'Consultation',
      status: 'booked',
      tokenNumber: dayTokens + 1,
      bookedBy: input.bookedBy || (role === 'staff' ? 'staff' : role === 'patient' ? 'patient' : 'doctor'),
      reminderSent: true,
      notes: input.notes,
    };

    set((s) => ({
      appointments: [...s.appointments, newApt],
      activityLogs: [
        {
          id: `act-${Date.now()}`,
          timestamp: nowStamp(),
          isoDate: todayIso(),
          actorName: activeUserName || 'User',
          actorRole: role || 'doctor',
          hospitalName: activeHospitalName,
          action: `Booked appointment (${input.date} ${input.startTime})`,
          actionType: 'appointment_created',
          patientId: input.patientId,
          patientName: pat?.healthCard.name,
          outcome: 'ok',
        },
        ...s.activityLogs,
      ],
    }));

    return { ok: true, appointment: newApt };
  },

  updateAppointmentStatus: (id, status, notes) => {
    const { appointments, patients, activeUserName, activeHospitalName, role } = get();
    const target = appointments.find((a) => a.id === id);
    if (!target) return;
    const pat = patients.find((p) => p.id === target.patientId);
    const actionMap: Record<AppointmentStatus, ActivityActionType> = {
      booked: 'appointment_created',
      arrived: 'appointment_arrived',
      in_consultation: 'appointment_started',
      done: 'appointment_done',
      no_show: 'appointment_no_show',
      cancelled: 'appointment_cancelled',
    };

    set((s) => ({
      appointments: s.appointments.map((a) =>
        a.id === id
          ? {
              ...a,
              status,
              arrivedAt: status === 'arrived' && !a.arrivedAt ? nowTimeHHMM() : a.arrivedAt,
              rescheduleRequested: status === 'cancelled' ? false : a.rescheduleRequested,
              notes: notes ?? a.notes,
            }
          : a
      ),
      activityLogs: [
        {
          id: `act-${Date.now()}`,
          timestamp: nowStamp(),
          isoDate: todayIso(),
          actorName: activeUserName || 'User',
          actorRole: role || 'doctor',
          hospitalName: activeHospitalName,
          action: `Appointment ${status.replace('_', ' ')} (${target.startTime})`,
          actionType: actionMap[status],
          patientId: target.patientId,
          patientName: pat?.healthCard.name,
          outcome: 'ok',
        },
        ...s.activityLogs,
      ],
    }));
  },

  rescheduleAppointment: (id, date, startTime, endTime) => {
    const { appointments, patients, activeUserName, activeHospitalName, role } = get();
    const target = appointments.find((a) => a.id === id);
    if (!target) return { ok: false, error: 'not_found' };
    const conflict = appointments.find(
      (a) =>
        a.id !== id &&
        a.doctorId === target.doctorId &&
        a.date === date &&
        a.status !== 'cancelled' &&
        timesOverlap(startTime, endTime, a.startTime, a.endTime)
    );
    if (conflict) return { ok: false, error: 'slot_conflict' };
    const pat = patients.find((p) => p.id === target.patientId);

    set((s) => ({
      appointments: s.appointments.map((a) =>
        a.id === id
          ? { ...a, date, startTime, endTime, status: 'booked', rescheduleRequested: false }
          : a
      ),
      activityLogs: [
        {
          id: `act-${Date.now()}`,
          timestamp: nowStamp(),
          isoDate: todayIso(),
          actorName: activeUserName || 'User',
          actorRole: role || 'staff',
          hospitalName: activeHospitalName,
          action: `Rescheduled appointment to ${date} ${startTime}`,
          actionType: 'appointment_rescheduled',
          patientId: target.patientId,
          patientName: pat?.healthCard.name,
          outcome: 'ok',
        },
        ...s.activityLogs,
      ],
    }));
    return { ok: true };
  },

  requestAppointmentReschedule: (id) => {
    const { appointments, patients, activeUserName } = get();
    const target = appointments.find((a) => a.id === id);
    if (!target) return;
    const pat = patients.find((p) => p.id === target.patientId);
    set((s) => ({
      appointments: s.appointments.map((a) =>
        a.id === id ? { ...a, rescheduleRequested: true } : a
      ),
      activityLogs: [
        {
          id: `act-${Date.now()}`,
          timestamp: nowStamp(),
          isoDate: todayIso(),
          actorName: activeUserName || pat?.healthCard.name || 'Patient',
          actorRole: 'patient',
          hospitalName: target.hospitalName,
          action: `Requested reschedule for ${target.date} ${target.startTime}`,
          actionType: 'appointment_rescheduled',
          patientId: target.patientId,
          patientName: pat?.healthCard.name,
          outcome: 'ok',
        },
        ...s.activityLogs,
      ],
    }));
  },

  // Export Jobs
  exportJobs: [],
  logExportJob: (format, patientIds, sections) => {
    const { activeUserName, activeUserId, activeHospitalName, role } = get();
    const actor = activeUserName || 'Doctor';
    const isLarge = patientIds.length >= 20;
    const job: ExportJob = {
      id: `exp-${Date.now()}`,
      doctorId: activeUserId,
      doctorName: actor,
      format,
      patientIds,
      sections,
      createdAt: nowStamp(),
    };
    set((s) => ({
      exportJobs: [job, ...s.exportJobs],
      patients: s.patients.map((p) =>
        patientIds.includes(p.id)
          ? {
              ...p,
              notifications: [
                {
                  id: `not-${Date.now()}-${p.id}`,
                  text: `Your card was exported by ${actor} (${format.toUpperCase()}).`,
                  date: todayLabel(),
                  read: false,
                },
                ...p.notifications,
              ],
            }
          : p
      ),
      activityLogs: [
        {
          id: `act-${Date.now()}`,
          timestamp: nowStamp(),
          isoDate: todayIso(),
          actorName: actor,
          actorRole: role || 'doctor',
          hospitalName: activeHospitalName,
          action: `Exported ${patientIds.length} patient(s) (${format.toUpperCase()})`,
          actionType: 'exported',
          outcome: isLarge ? 'flagged' : 'ok',
          unusualReason: isLarge ? 'Large export (20+ patients)' : undefined,
        },
        ...s.activityLogs,
      ],
    }));
  },

  // Privacy & Hospital Settings
  patientRequests: [],
  addPatientRequest: (patientId, type, note) => {
    const pat = get().patients.find((p) => p.id === patientId);
    const req: PatientRequest = {
      id: `req-${Date.now()}`,
      patientId,
      patientName: pat?.healthCard.name || 'Patient',
      type,
      createdDate: isoOffsetDate(0),
      dueDate: isoOffsetDate(90),
      status: 'new',
      note,
    };
    set((s) => ({ patientRequests: [req, ...s.patientRequests] }));
  },
  updatePatientRequestStatus: (id, status, resolutionNote) => {
    const { activeUserName, activeHospitalName } = get();
    set((s) => ({
      patientRequests: s.patientRequests.map((r) =>
        r.id === id ? { ...r, status, resolutionNote: resolutionNote ?? r.resolutionNote } : r
      ),
      activityLogs: [
        {
          id: `act-${Date.now()}`,
          timestamp: nowStamp(),
          isoDate: todayIso(),
          actorName: activeUserName || 'Admin',
          actorRole: 'hospital_admin',
          hospitalName: activeHospitalName,
          action: `Patient request marked ${status}`,
          actionType: 'admin_change',
          outcome: 'ok',
        },
        ...s.activityLogs,
      ],
    }));
  },

  incidents: [],
  reportIncident: (summary, happenedAt, patientsAffected) => {
    const { activeUserName, activeHospitalName } = get();
    const now = new Date();
    const deadline = new Date(now.getTime() + 72 * 60 * 60 * 1000);
    const inc: IncidentReport = {
      id: `inc-${Date.now()}`,
      summary,
      happenedAt,
      patientsAffected,
      reportedAt: now.toISOString(),
      authorityDeadline: deadline.toISOString(),
      checklist: {
        contained: false,
        assessedScope: false,
        notifiedAdvisor: false,
        notifiedAuthority: false,
        informedPatients: false,
      },
    };
    set((s) => ({
      incidents: [inc, ...s.incidents],
      activityLogs: [
        {
          id: `act-${Date.now()}`,
          timestamp: nowStamp(),
          isoDate: todayIso(),
          actorName: activeUserName || 'Admin',
          actorRole: 'hospital_admin',
          hospitalName: activeHospitalName,
          action: `Data incident logged (${patientsAffected} patients)`,
          actionType: 'admin_change',
          outcome: 'flagged',
          unusualReason: 'Data incident reported',
        },
        ...s.activityLogs,
      ],
    }));
    return inc;
  },
  toggleIncidentChecklist: (id, key) =>
    set((s) => ({
      incidents: s.incidents.map((inc) =>
        inc.id === id
          ? { ...inc, checklist: { ...inc.checklist, [key]: !inc.checklist[key] } }
          : inc
      ),
    })),

  safetyChecklist: [],
  toggleSafetyItem: (id) =>
    set((s) => ({
      safetyChecklist: s.safetyChecklist.map((item) =>
        item.id === id ? { ...item, checked: !item.checked } : item
      ),
    })),

  hospitalSettings: EMPTY_HOSPITAL_SETTINGS,
  updateHospitalSettings: (patch) => {
    const { activeUserName, hospitalSettings } = get();
    const merged = { ...hospitalSettings, ...patch, otpRequired: true as const };
    const displayLabel = `${merged.name} · ${merged.area}, ${merged.city}`;
    set((s) => ({
      hospitalSettings: merged,
      activeHospitalName: displayLabel,
      activityLogs: [
        {
          id: `act-${Date.now()}`,
          timestamp: nowStamp(),
          isoDate: todayIso(),
          actorName: activeUserName || 'Admin',
          actorRole: 'hospital_admin',
          hospitalName: displayLabel,
          action: 'Updated hospital settings',
          actionType: 'admin_change',
          outcome: 'ok',
        },
        ...s.activityLogs,
      ],
    }));
  },

  // AI Assistant state (session only)
  chatUiMode: 'closed',
  chatDockWidth: 420,
  chatContextPatientId: null,
  chatContextDetached: false,
  chatSessions: [],
  activeChatSessionId: null,
  pendingVisitDraft: null,

  setChatUiMode: (mode) => {
    const { role, activePatientId, activeUserName } = get();
    if (role) {
      writePref(`mediora-chat-mode-${role}-${activePatientId || activeUserName || 'u'}`, mode);
    }
    set({ chatUiMode: mode });
  },
  setChatDockWidth: (w) => {
    const clamped = Math.min(540, Math.max(360, Math.round(w)));
    const { role, activePatientId, activeUserName } = get();
    if (role) {
      writePref(
        `mediora-chat-w-${role}-${activePatientId || activeUserName || 'u'}`,
        String(clamped)
      );
    }
    set({ chatDockWidth: clamped });
  },
  setChatContextPatientId: (id) =>
    set({ chatContextPatientId: id, chatContextDetached: false }),
  setChatContextDetached: (detached) => set({ chatContextDetached: detached }),
  setPendingVisitDraft: (draft) => set({ pendingVisitDraft: draft }),

  createChatSession: (patientId) => {
    const { role } = get();
    const id = `chat-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`;
    const session: ChatSession = {
      id,
      title: 'New chat',
      role: role || 'patient',
      patientId,
      createdAt: nowStamp(),
      messages: [],
    };
    set((s) => ({
      chatSessions: [session, ...s.chatSessions],
      activeChatSessionId: id,
    }));
    return id;
  },
  selectChatSession: (id) => set({ activeChatSessionId: id }),
  appendChatMessage: (sessionId, msg) =>
    set((s) => ({
      chatSessions: s.chatSessions.map((sess) => {
        if (sess.id !== sessionId) return sess;
        const nextTitle =
          sess.messages.length === 0 && msg.role === 'user'
            ? msg.text.slice(0, 34)
            : sess.title;
        return { ...sess, title: nextTitle, messages: [...sess.messages, msg] };
      }),
    })),
  updateChatMessage: (sessionId, msgId, patch) =>
    set((s) => ({
      chatSessions: s.chatSessions.map((sess) =>
        sess.id !== sessionId
          ? sess
          : {
              ...sess,
              messages: sess.messages.map((m) => (m.id === msgId ? { ...m, ...patch } : m)),
            }
      ),
    })),
  clearChatSession: (sessionId) =>
    set((s) => ({
      chatSessions: s.chatSessions.map((sess) =>
        sess.id === sessionId ? { ...sess, messages: [], title: 'New chat' } : sess
      ),
    })),
  logAiUsed: (patientId) => {
    const { activeUserName, activeHospitalName, role, patients } = get();
    if (role !== 'doctor' || !patientId) return;
    const pat = patients.find((p) => p.id === patientId);
    set((s) => ({
      activityLogs: [
        {
          id: `act-${Date.now()}-${Math.random().toString(36).slice(2, 4)}`,
          timestamp: nowStamp(),
          isoDate: todayIso(),
          actorName: activeUserName || 'Doctor',
          actorRole: 'doctor',
          hospitalName: activeHospitalName,
          action: `AI assistant used on Patient/${pat?.healthCard.name || patientId}`,
          actionType: 'ai_used',
          patientId,
          patientName: pat?.healthCard.name,
          outcome: 'ok',
        },
        ...s.activityLogs.slice(0, 120),
      ],
    }));
  },
}));
