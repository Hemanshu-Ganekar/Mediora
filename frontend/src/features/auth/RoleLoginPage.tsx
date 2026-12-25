import { FormEvent, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { Eye, EyeOff, Play, ShieldCheck } from 'lucide-react';
import { useAppStore } from '../../store/useAppStore';
import { MORE_LANGUAGES, PHASE1_LANGUAGES, useI18n } from '../../i18n';
import { LanguageSwitcher } from '../../components/ui/LanguageSwitcher';
import { MedioraLogoMark } from '../../components/mascot/Mascot';
import { TrustProtectCard } from '../../components/ui/TrustCard';
import { AssistantFloatingButton } from '../assistant/AssistantChrome';
import { ApiError, loadBackendSnapshot, signIn } from '../../lib/api';

const ROLE_HOME = {
  super_admin: '/app/super-admin',
  hospital_admin: '/app/admin/today',
  patient: '/app/patient/home',
  doctor: '/app/doctor/home',
  staff: '/app/staff/queue',
  researcher: '/app/researcher',
} as const;

export function RoleLoginPage() {
  const navigate = useNavigate();
  const {
    language,
    hasChosenLanguage,
    setLanguage,
    easyMode,
    setEasyMode,
    demoSeen,
    demoDontShowAgain,
    openDemoOverlay,
    backendStatus,
    setBackendStatus,
    hydrateBackendData,
    setAuthenticatedUser,
    pushToast,
  } = useAppStore();
  const { t } = useI18n();
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [showMoreLangs, setShowMoreLangs] = useState(false);

  const handleSignIn = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setSubmitting(true);
    setBackendStatus('connecting');
    try {
      const { user } = await signIn(username.trim(), password);
      if (user.role === 'super_admin' || user.role === 'researcher') {
        setAuthenticatedUser(user);
      } else {
        const snapshot = await loadBackendSnapshot();
        if (snapshot.user.id !== user.id) {
          throw new Error('Authenticated account does not match the loaded session.');
        }
        hydrateBackendData(snapshot);
      }
      setBackendStatus('online');
      navigate(ROLE_HOME[user.role], { replace: true });
    } catch (error: unknown) {
      setBackendStatus(error instanceof ApiError && error.status < 500 ? 'online' : 'offline');
      console.error('Sign-in failed.', error);
      const message =
        error instanceof ApiError && error.status === 401
          ? 'Username or password is incorrect.'
          : error instanceof ApiError && error.status === 403
            ? 'Your hospital is inactive. Contact the platform administrator.'
          : error instanceof ApiError && error.status === 503
            ? 'The database is unavailable. Try again later.'
            : 'Could not sign in. Make sure the backend is running.';
      pushToast(message, 'err');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="min-h-screen flex flex-col justify-between max-w-[1280px] mx-auto px-8 py-7">
      <header className="flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <MedioraLogoMark size={40} />
          <span className="text-[22px] font-bold tracking-tight text-[#151A18]">
            {t('common.appName')}
          </span>
        </div>
        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={() => setEasyMode(!easyMode)}
            className={`h-11 px-4 rounded-full border text-sm font-semibold inline-flex items-center gap-2 cursor-pointer ${
              easyMode
                ? 'bg-[#C6F432] border-[#151A18] text-[#151A18]'
                : 'bg-white border-black/10 text-[#151A18]'
            }`}
          >
            <Eye className="w-4 h-4" />
            <span>{t('common.easyMode')}</span>
          </button>
          <LanguageSwitcher />
        </div>
      </header>

      <main className="my-auto py-10 grid grid-cols-1 lg:grid-cols-2 gap-10 items-center">
        <section className="space-y-7">
          <div>
            <div className="text-[13px] font-bold uppercase tracking-[0.12em] text-[#1D6B39]">
              <ShieldCheck className="w-4 h-4 inline me-1" />
              Secure account sign-in
            </div>
            <h1 className="mt-3 text-[40px] font-bold tracking-tight text-[#151A18]">
              {t('common.appName')}
            </h1>
            <p className="mt-2 text-[16px] text-[#65706A]">
              Sign in with an account provided by your clinic administrator.
            </p>
          </div>

          <form onSubmit={handleSignIn} className="soft-card p-6 sm:p-8 space-y-5">
            <div>
              <label htmlFor="username" className="block text-[13px] font-semibold text-[#65706A] mb-1.5">
                Username
              </label>
              <input
                id="username"
                name="username"
                autoComplete="username"
                required
                maxLength={80}
                value={username}
                onChange={(event) => setUsername(event.target.value)}
                className="w-full px-4 py-3 text-[16px] soft-input"
              />
            </div>
            <div>
              <label htmlFor="password" className="block text-[13px] font-semibold text-[#65706A] mb-1.5">
                Password
              </label>
              <div className="relative">
                <input
                  id="password"
                  name="password"
                  type={showPassword ? 'text' : 'password'}
                  autoComplete="current-password"
                  required
                  maxLength={256}
                  value={password}
                  onChange={(event) => setPassword(event.target.value)}
                  className="w-full px-4 pe-12 py-3 text-[16px] soft-input"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((visible) => !visible)}
                  aria-label={showPassword ? 'Hide password' : 'Show password'}
                  className="absolute end-3 top-1/2 -translate-y-1/2 p-2 text-[#65706A] cursor-pointer"
                >
                  {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </div>
            </div>
            <button
              type="submit"
              disabled={submitting}
              className="w-full pill-btn-black text-[16px] cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
            >
              {submitting ? 'Signing in...' : 'Sign in'}
            </button>
            {backendStatus === 'offline' && (
              <p role="status" className="text-[13px] font-semibold text-[#B42318]">
                Backend unavailable. Sign-in requires a server connection.
              </p>
            )}
            <p className="text-[12px] leading-relaxed text-[#65706A]">
              Staff accounts are created by a hospital administrator. Patients may create their own account.
            </p>
            <Link
              to="/register"
              className="block text-center text-[13px] font-semibold text-[#1D6B39] underline underline-offset-2"
            >
              Create a patient account
            </Link>
          </form>

          <div className="flex flex-wrap gap-3 items-center">
            <button
              type="button"
              onClick={() => openDemoOverlay(null)}
              className="px-4 py-2.5 rounded-full bg-[#C6F432] text-[#151A18] text-[13px] font-bold inline-flex items-center gap-2 cursor-pointer"
            >
              <Play className="w-4 h-4 fill-current" />
              {t('common.howToUse')}
            </button>
            {(!hasChosenLanguage || showMoreLangs) && (
              <div className="flex flex-wrap gap-2">
                {[...PHASE1_LANGUAGES, ...MORE_LANGUAGES].map((item) => (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => {
                      setLanguage(item.id);
                      setShowMoreLangs(false);
                    }}
                    className={`px-3 py-2 rounded-full text-[12px] font-bold cursor-pointer ${
                      language === item.id ? 'bg-[#151A18] text-white' : 'bg-white border border-black/10'
                    }`}
                  >
                    {item.nativeName}
                  </button>
                ))}
              </div>
            )}
            {hasChosenLanguage && (
              <button
                type="button"
                onClick={() => setShowMoreLangs((visible) => !visible)}
                className="text-[12px] font-semibold underline text-[#65706A] cursor-pointer"
              >
                {t('common.chooseLanguage')}
              </button>
            )}
          </div>
        </section>

        <section className="space-y-5">
          <TrustProtectCard />
          <p className="text-[12px] leading-relaxed text-[#65706A]">
            For patient privacy, sign in only on a trusted device and sign out when finished.
          </p>
        </section>
      </main>

      <footer className="flex justify-end text-[13px] text-[#65706A] border-t border-black/6 pt-4">
        <button
          type="button"
          onClick={() => openDemoOverlay(null)}
          className="hover:text-[#151A18] font-medium cursor-pointer"
        >
          {demoSeen && !demoDontShowAgain ? t('common.watchAgain') : t('common.howToUse')}
        </button>
      </footer>
      <AssistantFloatingButton roleOverride="staff" liftClass="bottom-16" />
    </div>
  );
}
