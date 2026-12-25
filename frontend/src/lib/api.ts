import type {
  AccessGrant,
  ActivityLogEntry,
  Appointment,
  ExportJob,
  HospitalSettings,
  IncidentReport,
  Patient,
  PatientRequest,
  SafetyChecklistItem,
  StaffUser,
  RoleId,
} from '../types';

export interface AuthenticatedUser {
  id: string;
  username: string;
  name: string;
  role: RoleId;
  phone: string;
  hospitalId: string;
  hospitalName: string;
  patientId?: string;
  active?: boolean;
}

export interface HospitalRecord {
  id: string;
  name: string;
  area: string;
  city: string;
  address: string;
  phone: string;
  active: boolean;
}

export interface PlatformOverview {
  hospitals: number;
  activeHospitals: number;
  hospitalAdmins: number;
  activeUsers: number;
}

export interface ResearchSummary {
  hospitalName: string;
  eligiblePatientCount: number | null;
  suppressed: boolean;
}

export type HospitalUser = AuthenticatedUser;

export interface BackendSnapshot {
  patients: Patient[];
  staffUsers: StaffUser[];
  appointments: Appointment[];
  activityLogs: ActivityLogEntry[];
  incidents: IncidentReport[];
  patientRequests: PatientRequest[];
  safetyChecklist: SafetyChecklistItem[];
  exportJobs: ExportJob[];
  chatSessions: import('../types').ChatSession[];
  hospitalSettings: HospitalSettings;
  user: AuthenticatedUser;
}

export class ApiError extends Error {
  constructor(
    message: string,
    readonly status: number
  ) {
    super(message);
    this.name = 'ApiError';
  }
}

const API_BASE_URL = (import.meta.env.VITE_API_BASE_URL || '/api').replace(/\/$/, '');

export function apiUrl(path: string): string {
  return `${API_BASE_URL}${path}`;
}

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  const response = await fetch(apiUrl(path), {
    ...init,
    credentials: 'include',
    headers: {
      'Content-Type': 'application/json',
      ...init?.headers,
    },
  });
  if (!response.ok) {
    const body = await response.text();
    let message = body || response.statusText || 'Request failed';
    try {
      const parsed = JSON.parse(body) as { detail?: unknown };
      if (typeof parsed.detail === 'string') message = parsed.detail;
    } catch {
      // Non-JSON API responses keep their original response text.
    }
    throw new ApiError(
      message,
      response.status
    );
  }
  if (response.status === 204) return undefined as T;
  return response.json() as Promise<T>;
}

export function signIn(username: string, password: string): Promise<{ user: AuthenticatedUser }> {
  return request('/auth/login', {
    method: 'POST',
    body: JSON.stringify({ username, password }),
  });
}

export function getCurrentUser(): Promise<AuthenticatedUser> {
  return request('/auth/me');
}

export function signOut(): Promise<void> {
  return request('/auth/logout', { method: 'POST' });
}

export function registerPatient(input: {
  username: string;
  password: string;
  name: string;
  phone: string;
  hospitalId: string;
}): Promise<{ user: AuthenticatedUser }> {
  return request('/auth/register/patient', {
    method: 'POST',
    body: JSON.stringify(input),
  });
}

export function updateOwnAccount(input: {
  name: string;
  phone: string;
  currentPassword?: string;
  newPassword?: string;
}): Promise<AuthenticatedUser> {
  return request('/auth/me', { method: 'PUT', body: JSON.stringify(input) });
}

export function createAccount(input: {
  username: string;
  password: string;
  name: string;
  role: 'hospital_admin' | 'patient' | 'doctor' | 'staff' | 'researcher';
  phone: string;
  hospitalId?: string;
  hospitalName?: string;
  patientId?: string;
  speciality?: string;
}): Promise<AuthenticatedUser> {
  return request('/admin/users', {
    method: 'POST',
    body: JSON.stringify(input),
  });
}

export function listActiveHospitals(): Promise<HospitalRecord[]> {
  return request('/hospitals/active');
}

export function listHospitalUsers(): Promise<HospitalUser[]> {
  return request('/admin/users');
}

export function setHospitalUserActive(userId: string, active: boolean): Promise<HospitalUser> {
  return request(`/admin/users/${encodeURIComponent(userId)}/status`, {
    method: 'PATCH',
    body: JSON.stringify({ active }),
  });
}

export function getPlatformOverview(): Promise<PlatformOverview> {
  return request('/super-admin/overview');
}

export function listHospitals(): Promise<HospitalRecord[]> {
  return request('/super-admin/hospitals');
}

export function createHospital(input: {
  name: string;
  area: string;
  city: string;
  address: string;
  phone: string;
}): Promise<HospitalRecord> {
  return request('/super-admin/hospitals', {
    method: 'POST',
    body: JSON.stringify(input),
  });
}

export function updateHospital(
  hospitalId: string,
  input: Partial<Pick<HospitalRecord, 'name' | 'area' | 'city' | 'address' | 'phone' | 'active'>>
): Promise<HospitalRecord> {
  return request(`/super-admin/hospitals/${encodeURIComponent(hospitalId)}`, {
    method: 'PUT',
    body: JSON.stringify(input),
  });
}

export function listHospitalAdmins(hospitalId: string): Promise<HospitalUser[]> {
  return request(`/super-admin/hospital-admins?hospitalId=${encodeURIComponent(hospitalId)}`);
}

export function setHospitalAdminActive(userId: string, active: boolean): Promise<HospitalUser> {
  return request(`/super-admin/hospital-admins/${encodeURIComponent(userId)}/status`, {
    method: 'PATCH',
    body: JSON.stringify({ active }),
  });
}

export function getResearchSummary(): Promise<ResearchSummary> {
  return request('/research/summary');
}

export function loadBackendSnapshot(): Promise<BackendSnapshot> {
  return request('/bootstrap');
}

export function savePatient(patient: Patient): Promise<Patient> {
  return request(`/patients/${encodeURIComponent(patient.id)}`, {
    method: 'PUT',
    body: JSON.stringify(patient),
  });
}

export function lookupPatientByUsername(username: string): Promise<Patient> {
  return request(`/patients/lookup?username=${encodeURIComponent(username)}`);
}

export function grantPatientHospitalAccess(input: {
  hospitalId: string;
  doctorName: string;
  duration: '30_days';
}): Promise<AccessGrant> {
  return request('/patients/me/access-grants', {
    method: 'POST',
    body: JSON.stringify(input),
  });
}

export function revokePatientHospitalAccess(grantId: string): Promise<void> {
  return request(`/patients/me/access-grants/${encodeURIComponent(grantId)}`, {
    method: 'DELETE',
  });
}

export function saveBackendResource<T>(kind: string, id: string, value: T): Promise<T> {
  return request(`/resources/${encodeURIComponent(kind)}/${encodeURIComponent(id)}`, {
    method: 'PUT',
    body: JSON.stringify(value),
  });
}

export function createBackendAppointment(appointment: Appointment): Promise<Appointment> {
  return request('/appointments', {
    method: 'POST',
    body: JSON.stringify(appointment),
  });
}

export function saveBackendAppointment(appointment: Appointment): Promise<Appointment> {
  return request(`/appointments/${encodeURIComponent(appointment.id)}`, {
    method: 'PUT',
    body: JSON.stringify(appointment),
  });
}
