export type RoleId =
  | 'super_admin'
  | 'hospital_admin'
  | 'doctor'
  | 'staff'
  | 'researcher'
  | 'patient';

export type LanguageId =
  | 'en'
  | 'hi'
  | 'mr'
  | 'gu'
  | 'ta'
  | 'te'
  | 'kn'
  | 'bn'
  | 'ml'
  | 'pa';

export type PatientStatus = 'stable' | 'watch' | 'urgent';

export type DocumentType =
  | 'prescription'
  | 'lab_report'
  | 'consult_slip'
  | 'discharge_summary'
  | 'scan_report'
  | 'id_card'
  | 'other';

export type DocumentStatus = 'waiting_confirmation' | 'confirmed' | 'rejected' | 'not_read';

export interface HospitalInfo {
  id: string;
  name: string;
  area: string;
  city: string;
  displayLabel: string; // e.g. "City Hospital · Kothrud, Pune"
}

export interface BoundingBox {
  page: number; // 1-based
  x: number; // 0-1000
  y: number; // 0-1000
  w: number; // 0-1000
  h: number; // 0-1000
}

export interface FileMeta {
  id: string;
  fileName: string;
  mimeType: string;
  size: number;
  pageCount: number;
  sha256: string;
  uploadedBy: string;
  uploadedAt: string;
  linkedVisitId?: string;
  url: string;
  storage: 'server' | 'indexeddb';
}

export interface FlaggedMismatch {
  id: string;
  fieldPath: string;
  fieldLabel: string;
  note: string;
  flaggedBy: string;
  flaggedByRole: RoleId;
  flaggedAt: string;
  resolved: boolean;
}

export interface SystemCopyVersion {
  version: number;
  editedAt: string;
  editedBy: string;
  fieldPath: string;
  oldValue: string;
  newValue: string;
}

export interface MedicineChange {
  name: string;
  dose: string;
  frequency: string;
  durationDays: number;
  forWhat: string;
  action: 'new' | 'continue' | 'stop' | 'change';
  reason?: string;
}

export interface Medicine {
  id: string;
  name: string;
  dose: string;
  frequency: string;
  timing: 'Morning' | 'Afternoon' | 'Night';
  forWhat: string;
  prescribedBy: string;
  hospitalId?: string;
  hospitalName: string;
  startedOn: string;
  stoppedOn?: string;
  stoppedReason?: string;
  daysLeft: number;
  takenToday: boolean;
  skippedToday?: boolean;
  missedThisWeek: number;
  active: boolean;
}

export interface LabValue {
  name: string;
  value: string;
  unit: string;
  refRange: string;
  flag: 'normal' | 'high' | 'low';
}

export interface VitalsSnapshot {
  bp: string;
  sugar: string;
  weight: string;
  spo2: string;
}

export interface ParsedDocumentFields {
  documentType: DocumentType;
  detectedLanguage?: string;
  originalText?: string;
  confidence: number;
  qualityNote?: string;
  patient: {
    name: string;
    age: string;
    sex: 'Male' | 'Female' | 'Other' | '';
    phone: string;
    id: string;
  };
  hospital: string;
  hospitalId?: string;
  doctor: {
    name: string;
    speciality: string;
  };
  date: string;
  reason: string;
  diagnoses: string[];
  allergies: string[];
  medicines: Array<{
    name: string;
    dose: string;
    frequency: string;
    durationDays: number;
    instructions: string;
    forWhat: string;
    action: 'new' | 'continue' | 'stop' | 'change';
  }>;
  labs: LabValue[];
  vitals: VitalsSnapshot;
  followUpDate: string;
  notes: string;
  fieldConfidence: Record<string, number>;
  fieldBoxes?: Record<string, BoundingBox>;
  isDemo?: boolean;
}

export interface HealthDocument {
  id: string;
  type: DocumentType;
  title: string;
  date: string;
  isoDate?: string; // YYYY-MM-DD for sorting / date range
  hospitalId?: string;
  hospitalName: string;
  doctorName: string;
  // Original untouched file reference (NO base64 in Zustand state!)
  originalFileId: string;
  originalMeta: FileMeta;
  additionalFiles?: FileMeta[];
  mimeType: string;
  parsedFields: ParsedDocumentFields;
  status: DocumentStatus;
  uploadedBy: string;
  uploadedByRole: RoleId;
  visitId?: string;
  checkedBy?: string;
  checkedAt?: string;
  editedFields?: string[];
  systemCopyVersion?: number;
  systemVersionHistory?: SystemCopyVersion[];
  fieldFlags?: FlaggedMismatch[];
  rawTextSearchable?: string;
}

export interface Visit {
  id: string;
  date: string;
  isoDate?: string; // YYYY-MM-DD
  hospitalId?: string;
  hospitalName: string;
  doctorName: string;
  doctorSpeciality: string;
  reason: string;
  reasonKey?: string; // optional keyed chip ID for instant translation
  whatWasFound: string;
  testsDone: LabValue[];
  treatmentGiven: string;
  medicinesChanged: MedicineChange[];
  followUpDate?: string;
  attachedDocumentIds: string[];
  status: 'confirmed' | 'waiting_confirmation';
  doctorNote?: string;
  vitalsRecorded?: VitalsSnapshot;
  sourceLanguage?: LanguageId;
}

export interface ChangeLogEntry {
  id: string;
  whatChanged: string;
  oldValue: string;
  newValue: string;
  byWhom: string;
  hospitalId?: string;
  hospitalName: string;
  when: string;
  linkedVisitId?: string;
}

export interface AccessGrant {
  id: string;
  hospitalId?: string;
  hospitalName: string;
  doctorName: string;
  grantedOn: string;
  duration: 'this_visit' | '30_days' | 'break_glass';
  breakGlassReason?: string;
  consentedAt?: string;
  consentedByUserId?: string;
  expiresAt?: string;
}

export interface PatientNotification {
  id: string;
  text: string;
  date: string;
  read: boolean;
  linkedVisitId?: string;
}

export interface HealthCard {
  name: string;
  age: number;
  sex: 'Male' | 'Female' | 'Other';
  bloodGroup: string;
  phone: string;
  emergencyContact: {
    name: string;
    phone: string;
    relation: string;
  };
  allergies: string[];
  longTermConditions: string[];
  pastSurgeries: string[];
  vaccines: string[];
  latestVitals: VitalsSnapshot;
  previousVitals?: VitalsSnapshot;
  lastUpdated: string;
  lastUpdatedBy: string;
  version: number;
  nextAppointment?: {
    date: string;
    doctorName: string;
    hospitalName: string;
  };
}

export interface Patient {
  id: string;
  hospitalId?: string;
  healthId: string;
  phone: string;
  preferredLanguage?: LanguageId;
  provisional?: boolean;
  shareAnonymousResearch: boolean;
  statusOverride?: {
    status: PatientStatus;
    reason: string;
    byDoctor: string;
  };
  healthCard: HealthCard;
  medicines: Medicine[];
  visits: Visit[];
  documents: HealthDocument[];
  doctorNotes: Array<{
    id: string;
    date: string;
    doctorName: string;
    hospitalName: string;
    text: string;
  }>;
  changeLog: ChangeLogEntry[];
  accessGrants: AccessGrant[];
  notifications: PatientNotification[];
}

export interface DoctorSchedule {
  workingDays: number[]; // 0 = Sun ... 6 = Sat
  startHour: string; // "09:00"
  endHour: string; // "18:00"
  lunchStart?: string; // "13:00"
  lunchEnd?: string; // "14:00"
  slotMinutes: 10 | 15 | 20;
}

export interface StaffUser {
  id: string;
  name: string;
  phone: string;
  role: 'doctor' | 'staff' | 'hospital_admin' | 'admin';
  speciality?: string;
  hospitalId?: string;
  hospitalName: string;
  preferredLanguage?: LanguageId;
  active: boolean;
  lastLogin?: string;
  schedule?: DoctorSchedule;
}

export type AppointmentType = 'new' | 'follow-up' | 'emergency';
export type AppointmentStatus =
  | 'booked'
  | 'arrived'
  | 'in_consultation'
  | 'done'
  | 'no_show'
  | 'cancelled';

export interface Appointment {
  id: string;
  patientId: string;
  doctorId: string;
  doctorName: string;
  hospitalId: string;
  hospitalName: string;
  date: string; // YYYY-MM-DD
  startTime: string; // HH:mm
  endTime: string; // HH:mm
  type: AppointmentType;
  reason: string;
  status: AppointmentStatus;
  tokenNumber: number;
  bookedBy: 'patient' | 'staff' | 'doctor';
  arrivedAt?: string; // HH:mm for wait-time display
  reminderSent?: boolean;
  rescheduleRequested?: boolean;
  notes?: string;
}

export interface ChatSourceChip {
  label: string;
  visitId?: string;
  docId?: string;
  route?: string;
}

export interface ChatDraftPayload {
  kind: 'visit_note';
  reason?: string;
  whatWasFound?: string;
  treatmentGiven?: string;
}

export interface ChatMessage {
  id: string;
  role: 'user' | 'assistant';
  text: string;
  createdAt: string;
  sources?: ChatSourceChip[];
  emergency?: boolean;
  draft?: ChatDraftPayload;
  demo?: boolean;
}

export interface ChatSession {
  id: string;
  title: string;
  role: RoleId;
  patientId?: string;
  createdAt: string;
  messages: ChatMessage[];
}

export interface ExportJob {
  id: string;
  doctorId: string;
  doctorName: string;
  format: 'pdf' | 'csv';
  patientIds: string[];
  sections: {
    healthCard: boolean;
    medicines: boolean;
    visits: boolean;
    reports: boolean;
  };
  createdAt: string;
}

export type PatientRequestType = 'correct_data' | 'delete_data' | 'download_data' | 'complaint';
export type PatientRequestStatus = 'new' | 'in_progress' | 'done';

export interface PatientRequest {
  id: string;
  patientId: string;
  patientName: string;
  type: PatientRequestType;
  createdDate: string; // YYYY-MM-DD
  dueDate: string; // YYYY-MM-DD (90 days from created)
  status: PatientRequestStatus;
  note?: string;
  resolutionNote?: string;
}

export interface IncidentReport {
  id: string;
  summary: string;
  happenedAt: string; // ISO string or YYYY-MM-DDTHH:mm
  patientsAffected: number;
  reportedAt: string; // ISO string
  authorityDeadline: string; // ISO +72h
  checklist: {
    contained: boolean;
    assessedScope: boolean;
    notifiedAdvisor: boolean;
    notifiedAuthority: boolean;
    informedPatients: boolean;
  };
}

export interface SafetyChecklistItem {
  id: string;
  labelKey: string;
  checked: boolean;
}

export interface HospitalSettings {
  name: string;
  area: string;
  city: string;
  address: string;
  phone: string;
  registrationNumber?: string;
  abdmFacilityId?: string;
  logoDataUrl?: string;
  workingHours: string;
  defaultLanguage: LanguageId;
  sessionTimeoutMinutes: 15 | 30 | 60;
  otpRequired: true;
  lastBackupAt: string;
}

export type ActivityActionType =
  | 'opened_card'
  | 'viewed_original'
  | 'exported'
  | 'scanned'
  | 'ai_used'
  | 'break_glass'
  | 'access_removed'
  | 'appointment_created'
  | 'appointment_arrived'
  | 'appointment_started'
  | 'appointment_done'
  | 'appointment_rescheduled'
  | 'appointment_cancelled'
  | 'appointment_no_show'
  | 'visit_saved'
  | 'admin_change'
  | 'other';

export interface ActivityLogEntry {
  id: string;
  timestamp: string;
  isoDate?: string;
  actorName: string;
  actorRole: RoleId;
  hospitalName: string;
  action: string;
  actionType?: ActivityActionType;
  patientId?: string;
  patientName?: string;
  patientText?: string;
  outcome?: 'ok' | 'denied' | 'flagged';
  unusualReason?: string;
}
