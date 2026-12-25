import { ShieldCheck, Eye, Lock, Building2 } from 'lucide-react';
import { useI18n } from '../../i18n';

export function TrustProtectCard({ compact = false }: { compact?: boolean }) {
  const { t } = useI18n();
  const points = [
    { icon: ShieldCheck, text: t('trust.protect1') },
    { icon: Eye, text: t('trust.protect2') },
    { icon: Lock, text: t('trust.protect3') },
    { icon: Building2, text: t('trust.protect4') },
  ];

  return (
    <section
      className={`soft-card ${compact ? 'p-4' : 'p-5'} space-y-3 border border-black/7`}
      aria-label={t('trust.protectTitle')}
    >
      <div className="flex items-center gap-2 text-[14px] font-bold text-[#151A18]">
        <ShieldCheck className="w-4 h-4 text-[#1D6B39] shrink-0" />
        <span>{t('trust.protectTitle')}</span>
      </div>
      <div className={`grid grid-cols-1 ${compact ? 'sm:grid-cols-2' : 'sm:grid-cols-2 lg:grid-cols-4'} gap-2.5`}>
        {points.map((pt, idx) => {
          const Icon = pt.icon;
          return (
            <div
              key={idx}
              className="flex items-center gap-2.5 rounded-[14px] bg-[#F4F8F4] px-3 py-2.5 text-[13px] font-semibold text-[#151A18]"
            >
              <Icon className="w-4 h-4 text-[#1D6B39] shrink-0" />
              <span>{pt.text}</span>
            </div>
          );
        })}
      </div>
    </section>
  );
}
