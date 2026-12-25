import React from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { Lock } from 'lucide-react';
import { useAppStore } from '../../store/useAppStore';
import { RoleId } from '../../types';

const ROLE_ALLOWED_PREFIXES: Record<RoleId, string[]> = {
  super_admin: ['/app/super-admin', '/app/account'],
  hospital_admin: ['/app/admin', '/app/assistant', '/app/account'],
  patient: ['/app/patient', '/app/assistant', '/app/account'],
  doctor: ['/app/doctor', '/app/assistant', '/app/account'],
  staff: ['/app/staff', '/app/assistant', '/app/account'],
  researcher: ['/app/researcher', '/app/account'],
};

const ROLE_HOME: Record<RoleId, string> = {
  super_admin: '/app/super-admin',
  hospital_admin: '/app/admin/today',
  patient: '/app/patient/home',
  doctor: '/app/doctor/home',
  staff: '/app/staff/queue',
  researcher: '/app/researcher',
};

export function RoleGuard({ children }: { children: React.ReactNode }) {
  const role = useAppStore((s) => s.role);
  const backendStatus = useAppStore((s) => s.backendStatus);
  const location = useLocation();
  const navigate = useNavigate();

  if (!role) {
    if (backendStatus === 'connecting') {
      return <div className="min-h-screen grid place-items-center text-sm text-[#65706A]">Checking sign-in...</div>;
    }
    return (
      <div className="min-h-screen flex items-center justify-center p-8">
        <div className="soft-card p-10 max-w-md w-full text-center space-y-5">
          <div className="w-14 h-14 mx-auto rounded-full bg-[#EEF2EE] flex items-center justify-center text-[#151A18]">
            <Lock className="w-6 h-6" />
          </div>
          <div className="text-[18px] font-bold text-[#151A18]">
            Please sign in to open Mediora.
          </div>
          <button
            type="button"
            onClick={() => navigate('/')}
            className="pill-btn-black px-8 text-[15px] soft-focus"
          >
            Go to login
          </button>
        </div>
      </div>
    );
  }

  const allowed = ROLE_ALLOWED_PREFIXES[role].some((prefix) =>
    location.pathname.startsWith(prefix)
  );

  if (!allowed) {
    return (
      <div className="min-h-screen flex items-center justify-center p-8">
        <div className="soft-card p-10 max-w-md w-full text-center space-y-5">
          <div className="w-14 h-14 mx-auto rounded-full bg-[#FEE2E2] flex items-center justify-center text-[#B42318]">
            <Lock className="w-6 h-6" />
          </div>
          <div className="text-[18px] font-bold text-[#151A18]">
            This page is not available for your role.
          </div>
          <button
            type="button"
            onClick={() => navigate(ROLE_HOME[role])}
            className="pill-btn-black px-8 text-[15px] soft-focus"
          >
            Go to my home
          </button>
        </div>
      </div>
    );
  }

  return <>{children}</>;
}
