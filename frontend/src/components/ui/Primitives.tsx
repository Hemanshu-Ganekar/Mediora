import { AlertCircle, AlertTriangle, CheckCircle2 } from 'lucide-react';
import { useAppStore } from '../../store/useAppStore';
import { useI18n } from '../../i18n';
import { LanguageId, PatientStatus } from '../../types';

export function StatusChip({
  status,
  size = 'sm',
}: {
  status: PatientStatus;
  size?: 'sm' | 'lg';
}) {
  const { t } = useI18n();
  const label =
    status === 'stable'
      ? t('common.stable')
      : status === 'watch'
      ? t('common.watch')
      : t('common.urgent');

  const palette: Record<PatientStatus, string> = {
    stable: 'bg-[#E3F5E8] text-[#1D6B39]',
    watch: 'bg-[#FEF3C7] text-[#9A5B04]',
    urgent: 'bg-[#FEE2E2] text-[#B42318]',
  };

  const Icon =
    status === 'stable'
      ? CheckCircle2
      : status === 'watch'
      ? AlertCircle
      : AlertTriangle;

  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-full font-semibold whitespace-nowrap ${
        size === 'lg' ? 'px-4 py-1.5 text-[14px]' : 'px-3 py-1 text-[13px]'
      } ${palette[status]}`}
    >
      <Icon className={size === 'lg' ? 'w-4 h-4 shrink-0' : 'w-3.5 h-3.5 shrink-0'} />
      <span>{label}</span>
    </span>
  );
}

interface SegmentedToggleProps<T extends string> {
  options: { id: T; label: string }[];
  value: T;
  onChange: (value: T) => void;
}

export function SegmentedToggle<T extends string>({
  options,
  value,
  onChange,
}: SegmentedToggleProps<T>) {
  return (
    <div
      className="inline-flex items-center p-1 rounded-full bg-[#EEF2EE] border border-black/5"
      role="tablist"
    >
      {options.map((opt) => {
        const active = opt.id === value;
        return (
          <button
            key={opt.id}
            type="button"
            role="tab"
            aria-selected={active}
            onClick={() => onChange(opt.id)}
            className={`min-h-[42px] px-4 py-1.5 rounded-full text-[14px] font-semibold transition-all whitespace-nowrap shrink-0 soft-focus ${
              active
                ? 'bg-[#151A18] text-white shadow-xs'
                : 'text-[#65706A] hover:text-[#151A18]'
            }`}
          >
            {opt.label}
          </button>
        );
      })}
    </div>
  );
}

export function SegmentedProgress({
  value,
  max,
  segments = 24,
}: {
  value: number;
  max: number;
  segments?: number;
}) {
  const safeMax = Math.max(max, 1);
  const activeCount = Math.round(Math.min(1, Math.max(0, value / safeMax)) * segments);

  return (
    <div className="flex items-center gap-[3px] w-full" aria-hidden="true">
      {Array.from({ length: segments }, (_, i) => (
        <span
          key={i}
          className={`h-7 flex-1 rounded-[4px] transition-colors ${
            i < activeCount ? 'bg-[#C6F432]' : 'bg-[#E8EEE9]'
          }`}
        />
      ))}
    </div>
  );
}

export function LangToggle() {
  const { language, setLanguage } = useAppStore();
  const langs: { id: LanguageId; label: string }[] = [
    { id: 'en', label: 'English' },
    { id: 'hi', label: 'हिन्दी' },
    { id: 'mr', label: 'मराठी' },
  ];

  return (
    <div
      className="inline-flex items-center p-0.5 rounded-full bg-[#F5F8F5] border border-black/8"
      role="group"
      aria-label="Language"
    >
      {langs.map((l) => {
        const active = language === l.id;
        return (
          <button
            key={l.id}
            type="button"
            onClick={() => setLanguage(l.id)}
            className={`min-h-[36px] px-3 rounded-full text-[13px] font-semibold transition-colors whitespace-nowrap soft-focus ${
              active
                ? 'bg-[#151A18] text-white'
                : 'text-[#65706A] hover:text-[#151A18]'
            }`}
          >
            {l.label}
          </button>
        );
      })}
    </div>
  );
}

export function AvatarCircle({
  name,
  size = 'md',
}: {
  name: string;
  size?: 'sm' | 'md' | 'lg';
}) {
  const initials = name
    .split(' ')
    .filter(Boolean)
    .slice(0, 2)
    .map((n) => n[0]?.toUpperCase())
    .join('');

  const sizeClass =
    size === 'sm'
      ? 'w-9 h-9 text-[12px]'
      : size === 'lg'
      ? 'w-16 h-16 text-[20px]'
      : 'w-11 h-11 text-[14px]';

  return (
    <div
      className={`${sizeClass} shrink-0 rounded-full bg-[#DCE9DF] text-[#151A18] font-bold flex items-center justify-center border border-white shadow-xs`}
    >
      {initials || 'P'}
    </div>
  );
}

export function QrCodeSvg({ code, size = 104 }: { code: string; size?: number }) {
  let hash = 0;
  for (let i = 0; i < code.length; i++) {
    hash = (hash * 31 + code.charCodeAt(i)) % 9973;
  }
  const cells: boolean[] = [];
  for (let i = 0; i < 49; i++) {
    const r = Math.floor(i / 7);
    const c = i % 7;
    const corner =
      (r < 2 && c < 2) || (r < 2 && c > 4) || (r > 4 && c < 2);
    cells.push(corner || ((hash + r * 17 + c * 29 + i * 7) % 3 === 0));
  }
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 70 70"
      className="rounded-[14px] bg-white p-2 border border-black/10 shrink-0"
      aria-label={`QR ${code}`}
    >
      {cells.map((on, i) =>
        on ? (
          <rect
            key={i}
            x={(i % 7) * 10 + 1}
            y={Math.floor(i / 7) * 10 + 1}
            width="8"
            height="8"
            rx="1.5"
            fill="#151A18"
          />
        ) : null
      )}
    </svg>
  );
}
