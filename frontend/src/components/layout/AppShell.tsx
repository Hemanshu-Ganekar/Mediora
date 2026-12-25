import React, { useEffect, useMemo, useRef, useState } from 'react';
import { NavLink, Outlet, useNavigate } from 'react-router-dom';
import {
  BarChart3,
  Bell,
  Building2,
  CalendarDays,
  CreditCard,
  Eye,
  FileImage,
  HelpCircle,
  Home,
  LayoutDashboard,
  ListChecks,
  LogOut,
  ScanLine,
  Search,
  ShieldCheck,
  Sparkles,
  UserPlus,
  Users,
} from 'lucide-react';
import { useAppStore } from '../../store/useAppStore';
import { useI18n } from '../../i18n';
import { AvatarCircle, StatusChip } from '../ui/Primitives';
import { LanguageSwitcher } from '../ui/LanguageSwitcher';
import { MedioraLogoMark } from '../mascot/Mascot';
import { computePatientStatus } from '../../lib/patientClinical';
import {
  AssistantDockedPanel,
  AssistantFloatingButton,
} from '../../features/assistant/AssistantChrome';

interface SidebarItem {
  to: string;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
}

export function AppShell() {
  const navigate = useNavigate();
  const {
    role,
    activeUserName,
    activeHospitalName,
    activePatientId,
    patients,
    easyMode,
    setEasyMode,
    pseudoLocale,
    setPseudoLocale,
    openDemoOverlay,
    logout,
    markNotificationsRead,
    chatUiMode,
    chatDockWidth,
    hospitalSettings,
  } = useAppStore();
  const { t } = useI18n();

  const searchRef = useRef<HTMLInputElement>(null);
  const [searchQuery, setSearchQuery] = useState('');
  const [searchFocused, setSearchFocused] = useState(false);
  const [bellOpen, setBellOpen] = useState(false);
  const [userMenuOpen, setUserMenuOpen] = useState(false);
  const [timeoutWarning, setTimeoutWarning] = useState(false);

  const lastActivityRef = useRef<number>(Date.now());

  // Gentle inactivity session timeout from hospitalSettings.sessionTimeoutMinutes
  useEffect(() => {
    const bump = () => {
      lastActivityRef.current = Date.now();
      setTimeoutWarning(false);
    };
    window.addEventListener('pointerdown', bump);
    window.addEventListener('keydown', bump);
    const id = window.setInterval(() => {
      const limitMs = (hospitalSettings.sessionTimeoutMinutes || 30) * 60 * 1000;
      const idleMs = Date.now() - lastActivityRef.current;
      if (idleMs >= limitMs) {
        logout();
        navigate('/');
      } else if (idleMs >= limitMs - 60000) {
        setTimeoutWarning(true);
      }
    }, 15000);
    return () => {
      window.removeEventListener('pointerdown', bump);
      window.removeEventListener('keydown', bump);
      window.clearInterval(id);
    };
  }, [hospitalSettings.sessionTimeoutMinutes, logout, navigate]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (
        e.key === '/' &&
        document.activeElement?.tagName !== 'INPUT' &&
        document.activeElement?.tagName !== 'TEXTAREA'
      ) {
        if (searchRef.current) {
          e.preventDefault();
          searchRef.current.focus();
        }
      } else if (e.key === 'Escape') {
        setSearchFocused(false);
        setBellOpen(false);
        setUserMenuOpen(false);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  // The assistant entry is limited to clinical and patient roles.
  const navItems: SidebarItem[] =
    role === 'super_admin'
      ? [{ to: '/app/super-admin', label: 'Platform', icon: Building2 }]
      : role === 'researcher'
      ? [{ to: '/app/researcher', label: 'Research', icon: BarChart3 }]
      : role === 'patient'
      ? [
          { to: '/app/assistant', label: t('nav.assistant'), icon: Sparkles },
          { to: '/app/patient/home', label: t('nav.home'), icon: Home },
          { to: '/app/patient/card', label: t('nav.card'), icon: CreditCard },
          { to: '/app/patient/visits', label: t('nav.visits'), icon: CalendarDays },
          { to: '/app/patient/reports', label: t('nav.reports'), icon: FileImage },
          { to: '/app/patient/access', label: t('nav.access'), icon: ShieldCheck },
        ]
      : role === 'doctor'
      ? [
          { to: '/app/assistant', label: t('nav.assistant'), icon: Sparkles },
          { to: '/app/doctor/home', label: t('nav.home'), icon: Home },
          { to: '/app/doctor/patients', label: t('nav.patients'), icon: Users },
          { to: '/app/doctor/scan', label: t('nav.scan'), icon: ScanLine },
          { to: '/app/doctor/insights', label: t('nav.insights'), icon: BarChart3 },
        ]
      : role === 'staff'
      ? [
          { to: '/app/assistant', label: t('nav.assistant'), icon: Sparkles },
          { to: '/app/staff/queue', label: t('nav.queue'), icon: ListChecks },
          { to: '/app/staff/register', label: t('nav.register'), icon: UserPlus },
          { to: '/app/staff/appointments', label: t('nav.appointments'), icon: CalendarDays },
          { to: '/app/staff/scan', label: t('nav.scan'), icon: ScanLine },
        ]
      : role === 'hospital_admin'
      ? [
          { to: '/app/assistant', label: t('nav.assistant'), icon: Sparkles },
          { to: '/app/admin/today', label: t('nav.today'), icon: LayoutDashboard },
          { to: '/app/admin/people', label: t('nav.people'), icon: Users },
          { to: '/app/admin/appointments', label: t('nav.appointments'), icon: CalendarDays },
          { to: '/app/admin/privacy', label: t('nav.privacy'), icon: ShieldCheck },
          { to: '/app/admin/reports', label: t('nav.reports'), icon: BarChart3 },
          { to: '/app/admin/hospital', label: t('nav.hospital'), icon: Building2 },
        ]
      : [];

  const activePatient = patients.find((p) => p.id === activePatientId) || patients[0];
  const roleLabel =
    role === 'super_admin'
      ? 'Super Admin'
      : role === 'hospital_admin'
        ? 'Hospital Admin'
        : role === 'researcher'
          ? 'Researcher'
          : role
            ? t(`common.${role}`)
            : '';

  const notifications = useMemo(() => {
    if (role === 'patient') {
      return activePatient.notifications.map((n) => ({
        id: n.id,
        text: n.text,
        date: n.date,
        unread: !n.read,
        onClick: () => {
          markNotificationsRead(activePatient.id);
          setBellOpen(false);
          if (n.linkedVisitId) navigate(`/app/patient/visits/${n.linkedVisitId}`);
          else navigate('/app/patient/card');
        },
      }));
    }
    if (role === 'doctor') {
      const pending: Array<{
        id: string;
        text: string;
        date: string;
        unread: boolean;
        onClick: () => void;
      }> = [];
      patients.forEach((p) => {
        p.documents
          .filter(
            (d) =>
              d.status === 'waiting_confirmation' ||
              (d.fieldFlags || []).some((f) => !f.resolved)
          )
          .forEach((d) => {
            const flagCount = (d.fieldFlags || []).filter((f) => !f.resolved).length;
            pending.push({
              id: d.id,
              text: `${p.healthCard.name}: ${d.title}${flagCount > 0 ? ` (${flagCount})` : ''}`,
              date: d.date,
              unread: true,
              onClick: () => {
                setBellOpen(false);
                navigate(`/app/doctor/confirm/${d.id}`);
              },
            });
          });
      });
      return pending;
    }
    return [];
  }, [role, activePatient, patients, markNotificationsRead, navigate]);

  const unreadCount = notifications.filter((n) => n.unread).length;

  const globalMatches = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return [];
    return patients
      .filter(
        (p) =>
          p.healthCard.name.toLowerCase().includes(q) ||
          p.phone.toLowerCase().includes(q) ||
          p.healthId.toLowerCase().includes(q)
      )
      .slice(0, 6);
  }, [patients, searchQuery]);

  const handleSelectPatient = (patId: string) => {
    setSearchQuery('');
    setSearchFocused(false);
    if (role === 'doctor') navigate(`/app/doctor/patient/${patId}`);
    else if (role === 'staff') navigate('/app/staff/queue');
  };

  return (
    <div className="min-h-screen flex bg-transparent">
      {/* Persistent Slim Left Sidebar */}
      <aside
        aria-label="Sidebar navigation"
        className="group no-print fixed inset-y-0 start-0 z-40 w-[84px] hover:w-[228px] transition-[width] duration-200 bg-white/95 backdrop-blur-md border-e border-black/7 flex flex-col justify-between py-5 px-2.5 shadow-[4px_0_24px_rgba(21,26,24,0.03)] overflow-y-auto"
      >
        <div className="space-y-6">
          <div className="flex items-center gap-3 px-2.5 overflow-hidden">
            <MedioraLogoMark size={38} />
            <span className="text-[18px] font-bold text-[#151A18] whitespace-nowrap opacity-0 group-hover:opacity-100 transition-opacity duration-150">
              {t('common.appName')}
            </span>
          </div>

          <nav className="space-y-1">
            {navItems.map((item) => {
              const Icon = item.icon;
              return (
                <NavLink
                  key={item.to}
                  to={item.to}
                  className={({ isActive }) =>
                    `min-h-[50px] px-2.5 py-2 rounded-[18px] flex flex-col group-hover:flex-row items-center justify-center group-hover:justify-start gap-1 group-hover:gap-3 transition-colors soft-focus ${
                      isActive
                        ? 'bg-[#151A18] text-white shadow-xs'
                        : 'text-[#65706A] hover:text-[#151A18] hover:bg-[#F2F6F2]'
                    }`
                  }
                >
                  <Icon className="w-5 h-5 shrink-0" />
                  <span className="text-[10px] group-hover:text-[13px] font-semibold leading-tight text-center group-hover:text-start">
                    {item.label}
                  </span>
                </NavLink>
              );
            })}
          </nav>
        </div>

        <button
          type="button"
          onClick={() => {
            logout();
            navigate('/');
          }}
          className="min-h-[46px] px-2.5 rounded-[18px] text-[#65706A] hover:text-[#151A18] hover:bg-[#F2F6F2] flex flex-col group-hover:flex-row items-center justify-center group-hover:justify-start gap-1 group-hover:gap-3 transition-colors soft-focus cursor-pointer"
        >
          <LogOut className="w-5 h-5 shrink-0" />
          <span className="text-[11px] group-hover:text-[13px] font-semibold">
            {t('common.signOut')}
          </span>
        </button>
      </aside>

      {/* Main Column (pushes left when assistant is docked) */}
      <div
        className="flex-1 ps-[84px] min-w-0 flex flex-col transition-[padding] duration-150"
        style={chatUiMode === 'docked' ? { paddingInlineEnd: `${chatDockWidth}px` } : undefined}
      >
        {timeoutWarning && (
          <div className="no-print bg-[#FEF3C7] text-[#9A5B04] px-6 py-2 text-[13px] font-bold text-center">
            {t('trust.timeoutWarning')}
          </div>
        )}

        {/* Print-only Brand Header */}
        <div className="print-only items-center justify-between border-b border-black/15 pb-3 mb-5 px-6 pt-4">
          <div className="flex items-center gap-2.5">
            <MedioraLogoMark size={30} />
            <span className="text-[18px] font-bold text-[#151A18]">{t('common.appName')}</span>
          </div>
          <div className="text-[14px] font-semibold text-[#151A18]">
            {activeHospitalName}
          </div>
        </div>

        {/* Desktop Top Bar */}
        <header className="no-print sticky top-0 z-30 h-20 bg-[#EEF2EC]/85 backdrop-blur-md border-b border-black/6">
          <div className="max-w-[1440px] mx-auto h-full px-6 flex items-center justify-between gap-4">
            {/* Left: Global Search (Doctor/Staff) */}
            <div className="flex-1 max-w-md relative">
              {role === 'doctor' || role === 'staff' ? (
                <div className="relative">
                  <Search className="w-4 h-4 text-[#65706A] absolute start-4 top-1/2 -translate-y-1/2" />
                  <input
                    ref={searchRef}
                    type="search"
                    value={searchQuery}
                    onFocus={() => setSearchFocused(true)}
                    onBlur={() => setTimeout(() => setSearchFocused(false), 180)}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder={t('doctor.globalSearch')}
                    className="w-full h-12 ps-11 pe-4 rounded-full bg-white border border-black/8 text-[15px] text-[#151A18] shadow-xs focus:outline-none focus:border-[#151A18]"
                  />
                  {searchFocused && globalMatches.length > 0 && (
                    <div className="absolute top-14 inset-x-0 bg-white rounded-[20px] border border-black/8 shadow-[0_18px_40px_rgba(21,26,24,0.12)] p-2 z-50 space-y-1">
                      {globalMatches.map((p) => {
                        const st = computePatientStatus(p);
                        return (
                          <button
                            key={p.id}
                            type="button"
                            onMouseDown={() => handleSelectPatient(p.id)}
                            className="w-full px-3.5 py-2.5 rounded-[14px] hover:bg-[#F4F8F4] flex items-center justify-between gap-3 text-start cursor-pointer"
                          >
                            <div className="min-w-0">
                              <div className="text-[14px] font-bold text-[#151A18]">
                                {p.healthCard.name}
                              </div>
                              <div className="text-[12px] text-[#65706A] tabular-nums">
                                {p.phone} · {p.healthId}
                              </div>
                            </div>
                            <StatusChip status={st.status} />
                          </button>
                        );
                      })}
                    </div>
                  )}
                </div>
              ) : (
                <div className="text-[16px] font-semibold text-[#151A18]">
                  {role === 'patient' ? activePatient.healthCard.name : activeHospitalName}
                </div>
              )}
            </div>

            {/* Right: Help, Easy Mode, Language Switcher, Bell, Avatar */}
            <div className="flex items-center gap-2.5 shrink-0">
              <button
                type="button"
                onClick={() =>
                  openDemoOverlay(
                    role === 'patient' || role === 'doctor' || role === 'staff' ? role : null
                  )
                }
                title={t('common.howToUse')}
                aria-label={t('common.help')}
                className="w-11 h-11 rounded-full bg-white border border-black/10 flex items-center justify-center text-[#151A18] hover:bg-[#C6F432]/50 cursor-pointer soft-focus"
              >
                <HelpCircle className="w-5 h-5" />
              </button>

              <button
                type="button"
                onClick={() => setEasyMode(!easyMode)}
                className={`h-11 px-3.5 rounded-full border text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer ${
                  easyMode
                    ? 'bg-[#C6F432] border-[#151A18] text-[#151A18]'
                    : 'bg-white border-black/10 text-[#151A18] hover:bg-[#F5F8F5]'
                }`}
              >
                <Eye className="w-4 h-4" />
                <span className="hidden xl:inline">{t('common.easyMode')}</span>
              </button>

              <LanguageSwitcher />

              {/* Notifications Bell */}
              <div className="relative">
                <button
                  type="button"
                  onClick={() => {
                    setBellOpen((v) => !v);
                    setUserMenuOpen(false);
                  }}
                  aria-label={t('common.notifications')}
                  className="w-11 h-11 rounded-full bg-white border border-black/8 flex items-center justify-center text-[#151A18] hover:bg-[#F5F8F5] relative soft-focus cursor-pointer"
                >
                  <Bell className="w-5 h-5" />
                  {unreadCount > 0 && (
                    <span className="absolute -top-1 -end-1 min-w-[20px] h-5 px-1 rounded-full bg-[#151A18] text-white text-[11px] font-bold flex items-center justify-center tabular-nums">
                      {unreadCount}
                    </span>
                  )}
                </button>

                {bellOpen && (
                  <div className="absolute end-0 top-14 w-80 bg-white rounded-[22px] border border-black/8 shadow-[0_18px_40px_rgba(21,26,24,0.14)] p-4 z-50 space-y-2.5">
                    <div className="text-[14px] font-bold text-[#151A18]">
                      {t('common.notifications')}
                    </div>
                    {notifications.length === 0 ? (
                      <div className="text-[13px] text-[#65706A] py-2">
                        {t('common.allClear')}
                      </div>
                    ) : (
                      notifications.slice(0, 6).map((n) => (
                        <button
                          key={n.id}
                          type="button"
                          onClick={n.onClick}
                          className="w-full p-3 rounded-[14px] bg-[#F6F9F6] hover:bg-[#EAF3EC] text-start space-y-0.5 cursor-pointer"
                        >
                          <div className="text-[13px] font-semibold text-[#151A18]">{n.text}</div>
                          <div className="text-[11px] text-[#65706A]">{n.date}</div>
                        </button>
                      ))
                    )}
                  </div>
                )}
              </div>

              {/* User Avatar Menu */}
              <div className="relative">
                <button
                  type="button"
                  onClick={() => {
                    setUserMenuOpen((v) => !v);
                    setBellOpen(false);
                  }}
                  className="flex items-center gap-2.5 ps-1.5 pe-3.5 py-1 rounded-full bg-white border border-black/8 hover:bg-[#F5F8F5] soft-focus cursor-pointer"
                >
                  <AvatarCircle name={activeUserName || 'User'} size="sm" />
                  <div className="text-start hidden lg:block">
                    <div className="text-[13px] font-bold text-[#151A18] leading-tight whitespace-nowrap">
                      {activeUserName}
                    </div>
                    <div className="text-[11px] text-[#65706A] leading-tight whitespace-nowrap">
                      {roleLabel}
                    </div>
                  </div>
                </button>

                {userMenuOpen && (
                  <div className="absolute end-0 top-14 w-64 bg-white rounded-[22px] border border-black/8 shadow-[0_18px_40px_rgba(21,26,24,0.14)] p-4 z-50 space-y-3">
                    <div>
                      <div className="text-[14px] font-bold text-[#151A18]">
                        {activeUserName}
                      </div>
                      <div className="text-[12px] text-[#65706A]">{activeHospitalName}</div>
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        setUserMenuOpen(false);
                        navigate('/app/account');
                      }}
                      className="w-full text-start px-3 py-2 rounded-xl text-[13px] font-semibold text-[#151A18] hover:bg-[#F2F6F2]"
                    >
                      Account settings
                    </button>

                    {import.meta.env.DEV && (
                      <label className="flex items-center justify-between text-xs font-semibold text-[#5A655F] border-t border-black/6 pt-2 cursor-pointer">
                        <span>{t('common.pseudoLocale')}</span>
                        <input
                          type="checkbox"
                          checked={pseudoLocale}
                          onChange={(e) => setPseudoLocale(e.target.checked)}
                        />
                      </label>
                    )}

                    <button
                      type="button"
                      onClick={() => {
                        setUserMenuOpen(false);
                        logout();
                        navigate('/');
                      }}
                      className="w-full min-h-[44px] rounded-full bg-[#151A18] text-white text-[13px] font-semibold flex items-center justify-center gap-2 cursor-pointer"
                    >
                      <LogOut className="w-4 h-4" />
                      <span>{t('common.signOut')}</span>
                    </button>
                  </div>
                )}
              </div>
            </div>
          </div>
        </header>

        {/* Main 1440px Content Container */}
        <main className="flex-1 w-full max-w-[1440px] mx-auto px-6 py-6">
          <Outlet />
        </main>

        {/* Quiet Demo Data Ribbon */}
        <footer className="no-print px-6 pb-4 pt-1 flex items-center justify-center">
          <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-white/70 border border-black/6 text-[11px] font-semibold text-[#65706A]">
            {t('trust.demoRibbon')}
          </span>
        </footer>
      </div>

      {/* Global AI Assistant Entry Points */}
      {role !== 'super_admin' && role !== 'researcher' && (
        <>
          <AssistantFloatingButton />
          <AssistantDockedPanel />
        </>
      )}
    </div>
  );
}
