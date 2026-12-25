import { lazy, Suspense, useEffect } from 'react';
import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { MotionConfig } from 'motion/react';
import { I18nProvider } from './i18n';
import { ToastContainer } from './components/ui/ToastAndModal';
import {
  ApiError,
  createBackendAppointment,
  getCurrentUser,
  loadBackendSnapshot,
  saveBackendAppointment,
  savePatient,
  saveBackendResource,
} from './lib/api';
import { useAppStore } from './store/useAppStore';
import { RoleGuard } from './features/auth/RoleGuard';

const HowToUseOverlay = lazy(() =>
  import('./features/demo/HowToUseOverlay').then((module) => ({ default: module.HowToUseOverlay }))
);
const AppShell = lazy(() =>
  import('./components/layout/AppShell').then((module) => ({ default: module.AppShell }))
);
const RoleLoginPage = lazy(() =>
  import('./features/auth/RoleLoginPage').then((module) => ({ default: module.RoleLoginPage }))
);
const PatientRegistrationPage = lazy(() =>
  import('./features/auth/PatientRegistrationPage').then((module) => ({
    default: module.PatientRegistrationPage,
  }))
);
const AccountSettingsPage = lazy(() =>
  import('./features/account/AccountSettingsPage').then((module) => ({
    default: module.AccountSettingsPage,
  }))
);
const PlatformAdminPage = lazy(() =>
  import('./features/platform/PlatformAdminPage').then((module) => ({
    default: module.PlatformAdminPage,
  }))
);
const ResearcherPage = lazy(() =>
  import('./features/researcher/ResearcherPage').then((module) => ({
    default: module.ResearcherPage,
  }))
);
const PatientHomePage = lazy(() =>
  import('./features/patient/PatientPortalPages').then((module) => ({ default: module.PatientHomePage }))
);
const PatientHealthCardPage = lazy(() =>
  import('./features/patient/PatientPortalPages').then((module) => ({ default: module.PatientHealthCardPage }))
);
const PatientVisitsPage = lazy(() =>
  import('./features/patient/PatientPortalPages').then((module) => ({ default: module.PatientVisitsPage }))
);
const PatientReportsPage = lazy(() =>
  import('./features/patient/PatientPortalPages').then((module) => ({ default: module.PatientReportsPage }))
);
const PatientAccessPage = lazy(() =>
  import('./features/patient/PatientPortalPages').then((module) => ({ default: module.PatientAccessPage }))
);
const DoctorSchedulePage = lazy(() =>
  import('./features/doctor/DoctorSchedulePage').then((module) => ({ default: module.DoctorSchedulePage }))
);
const DoctorPatientsPage = lazy(() =>
  import('./features/doctor/DoctorPages').then((module) => ({ default: module.DoctorPatientsPage }))
);
const PatientFolderPage = lazy(() =>
  import('./features/doctor/DoctorPages').then((module) => ({ default: module.PatientFolderPage }))
);
const PatientExportPage = lazy(() =>
  import('./features/doctor/PatientExportView').then((module) => ({ default: module.PatientExportPage }))
);
const NewVisitPage = lazy(() =>
  import('./features/doctor/NewVisitPage').then((module) => ({ default: module.NewVisitPage }))
);
const DoctorInsightsPage = lazy(() =>
  import('./features/doctor/DoctorInsightsPage').then((module) => ({ default: module.DoctorInsightsPage }))
);
const AssistantPage = lazy(() =>
  import('./features/assistant/AssistantPage').then((module) => ({ default: module.AssistantPage }))
);
const StandaloneScanPage = lazy(() =>
  import('./features/scanner/DocumentScanModal').then((module) => ({ default: module.StandaloneScanPage }))
);
const StaffQueuePage = lazy(() =>
  import('./features/staff/StaffPages').then((module) => ({ default: module.StaffQueuePage }))
);
const StaffRegisterPage = lazy(() =>
  import('./features/staff/StaffPages').then((module) => ({ default: module.StaffRegisterPage }))
);
const StaffAppointmentsPage = lazy(() =>
  import('./features/staff/StaffPages').then((module) => ({ default: module.StaffAppointmentsPage }))
);
const AdminTodayPage = lazy(() =>
  import('./features/admin/AdminPages').then((module) => ({ default: module.AdminTodayPage }))
);
const AdminPeoplePage = lazy(() =>
  import('./features/admin/AdminPages').then((module) => ({ default: module.AdminPeoplePage }))
);
const AdminAppointmentsPage = lazy(() =>
  import('./features/admin/AdminPages').then((module) => ({ default: module.AdminAppointmentsPage }))
);
const AdminPrivacyPage = lazy(() =>
  import('./features/admin/AdminPages').then((module) => ({ default: module.AdminPrivacyPage }))
);
const AdminReportsPage = lazy(() =>
  import('./features/admin/AdminPages').then((module) => ({ default: module.AdminReportsPage }))
);
const AdminHospitalPage = lazy(() =>
  import('./features/admin/AdminPages').then((module) => ({ default: module.AdminHospitalPage }))
);

const syncQueues = new Map<string, Promise<void>>();

function queueBackendSync(key: string, resource: string, save: () => Promise<unknown>): void {
  const previous = syncQueues.get(key) || Promise.resolve();
  const next = previous.then(save).then(
    () => undefined,
    (error: unknown) => {
      console.error(`Unable to sync ${resource} with the backend.`, error);
      useAppStore.getState().pushToast(`Could not save ${resource} to the backend.`, 'err');
    }
  );
  syncQueues.set(key, next);
}

function syncChangedRecords<T extends { id: string }>(
  kind: string,
  current: T[],
  previous: T[],
  saveRecord: (record: T) => Promise<unknown> = (record) =>
    saveBackendResource(kind, record.id, record)
): void {
  const previousRecords = new Map(previous.map((record) => [record.id, record]));
  current.forEach((record) => {
    if (previousRecords.get(record.id) !== record) {
      queueBackendSync(`${kind}:${record.id}`, kind, () =>
        saveRecord(record)
      );
    }
  });
}

export default function App() {
  const hydrateBackendData = useAppStore((state) => state.hydrateBackendData);
  const setAuthenticatedUser = useAppStore((state) => state.setAuthenticatedUser);
  const setBackendStatus = useAppStore((state) => state.setBackendStatus);
  const pushToast = useAppStore((state) => state.pushToast);

  useEffect(() => {
    return useAppStore.subscribe((state, previousState) => {
      if (state.backendStatus !== 'online' || !state.role) return;

      if (state.patients !== previousState.patients) {
        syncChangedRecords('patients', state.patients, previousState.patients, savePatient);
      }

      if (state.appointments !== previousState.appointments) {
        const previousAppointments = new Map(
          previousState.appointments.map((appointment) => [appointment.id, appointment])
        );
        state.appointments.forEach((appointment) => {
          if (previousAppointments.get(appointment.id) === appointment) return;
          const save = previousAppointments.has(appointment.id)
            ? () => saveBackendAppointment(appointment)
            : () => createBackendAppointment(appointment);
          queueBackendSync(`appointment:${appointment.id}`, 'appointment', save);
        });
      }

      if (state.staffUsers !== previousState.staffUsers) {
        syncChangedRecords('staffUsers', state.staffUsers, previousState.staffUsers);
      }
      if (state.activityLogs !== previousState.activityLogs) {
        syncChangedRecords('activityLogs', state.activityLogs, previousState.activityLogs);
      }
      if (state.incidents !== previousState.incidents) {
        syncChangedRecords('incidents', state.incidents, previousState.incidents);
      }
      if (state.patientRequests !== previousState.patientRequests) {
        syncChangedRecords('patientRequests', state.patientRequests, previousState.patientRequests);
      }
      if (state.safetyChecklist !== previousState.safetyChecklist) {
        syncChangedRecords('safetyChecklist', state.safetyChecklist, previousState.safetyChecklist);
      }
      if (state.exportJobs !== previousState.exportJobs) {
        syncChangedRecords('exportJobs', state.exportJobs, previousState.exportJobs);
      }
      if (state.chatSessions !== previousState.chatSessions) {
        syncChangedRecords('chatSessions', state.chatSessions, previousState.chatSessions);
      }
      if (state.hospitalSettings !== previousState.hospitalSettings) {
        queueBackendSync(`hospitalSettings:${state.activeHospitalId}`, 'hospital settings', () =>
          saveBackendResource('hospitalSettings', state.activeHospitalId, state.hospitalSettings)
        );
      }
    });
  }, []);

  useEffect(() => {
    let active = true;
    getCurrentUser().then(
      async (user) => {
        try {
          if (user.role === 'super_admin' || user.role === 'researcher') {
            if (!active) return;
            setAuthenticatedUser(user);
            setBackendStatus('online');
            return;
          }
          const snapshot = await loadBackendSnapshot();
          if (!active) return;
          hydrateBackendData(snapshot);
          setBackendStatus('online');
        } catch (error: unknown) {
          if (!active) return;
          setBackendStatus('offline');
          console.error('Unable to load authenticated backend records.', error);
          pushToast('Could not load your records. Check the backend connection and sign in again.', 'err');
        }
      },
      (error: unknown) => {
        if (!active) return;
        if (error instanceof ApiError && error.status === 401) {
          setBackendStatus('online');
          return;
        }
        setBackendStatus('offline');
        console.error('Unable to verify backend session.', error);
        pushToast('Backend unavailable. Sign-in requires a server connection.', 'err');
      }
    );
    return () => {
      active = false;
    };
  }, [hydrateBackendData, pushToast, setAuthenticatedUser, setBackendStatus]);

  return (
    <I18nProvider>
      <MotionConfig reducedMotion="user">
        <BrowserRouter>
          <ToastContainer />
          <Suspense fallback={<div className="min-h-screen grid place-items-center text-sm text-[#65706A]">Loading...</div>}>
            <HowToUseOverlay />
            <Routes>
              <Route path="/" element={<RoleLoginPage />} />
              <Route path="/login/:role" element={<RoleLoginPage />} />
              <Route path="/register" element={<PatientRegistrationPage />} />

              <Route
                path="/app"
                element={
                  <RoleGuard>
                    <AppShell />
                  </RoleGuard>
                }
              >
                <Route path="assistant" element={<AssistantPage />} />
                <Route path="account" element={<AccountSettingsPage />} />
                <Route path="super-admin" element={<PlatformAdminPage />} />
                <Route path="researcher" element={<ResearcherPage />} />
                <Route path="patient/home" element={<PatientHomePage />} />
                <Route path="patient/card" element={<PatientHealthCardPage />} />
                <Route path="patient/visits" element={<PatientVisitsPage />} />
                <Route path="patient/visits/:id" element={<PatientVisitsPage />} />
                <Route path="patient/reports" element={<PatientReportsPage />} />
                <Route path="patient/access" element={<PatientAccessPage />} />
                <Route path="doctor/home" element={<DoctorSchedulePage />} />
                <Route path="doctor/patients" element={<DoctorPatientsPage />} />
                <Route path="doctor/patients/export" element={<PatientExportPage />} />
                <Route path="doctor/patient/:id" element={<PatientFolderPage />} />
                <Route path="doctor/visit/new" element={<NewVisitPage />} />
                <Route path="doctor/scan" element={<StandaloneScanPage uploaderRole="doctor" />} />
                <Route path="doctor/confirm/:docId" element={<StandaloneScanPage uploaderRole="doctor" />} />
                <Route path="doctor/insights" element={<DoctorInsightsPage />} />
                <Route path="staff/home" element={<Navigate to="/app/staff/queue" replace />} />
                <Route path="staff/queue" element={<StaffQueuePage />} />
                <Route path="staff/register" element={<StaffRegisterPage />} />
                <Route path="staff/appointments" element={<StaffAppointmentsPage />} />
                <Route path="staff/scan" element={<StandaloneScanPage uploaderRole="staff" />} />
                <Route path="admin/today" element={<AdminTodayPage />} />
                <Route path="admin/people" element={<AdminPeoplePage />} />
                <Route path="admin/appointments" element={<AdminAppointmentsPage />} />
                <Route path="admin/privacy" element={<AdminPrivacyPage />} />
                <Route path="admin/activity" element={<Navigate to="/app/admin/privacy" replace />} />
                <Route path="admin/reports" element={<AdminReportsPage />} />
                <Route path="admin/hospital" element={<AdminHospitalPage />} />
              </Route>

              <Route path="*" element={<Navigate to="/" replace />} />
            </Routes>
          </Suspense>
        </BrowserRouter>
      </MotionConfig>
    </I18nProvider>
  );
}
