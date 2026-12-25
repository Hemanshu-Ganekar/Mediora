import { useMemo } from 'react';
import {
  Area,
  AreaChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { Download, TrendingUp } from 'lucide-react';
import { useAppStore } from '../../store/useAppStore';
import { useI18n } from '../../i18n';
import { SegmentedProgress } from '../../components/ui/Primitives';
import { computePatientStatus } from '../../lib/patientClinical';

const WEEKLY_CASES = [
  { week: 'W1', lastWeek: 12, thisWeek: 14 },
  { week: 'W2', lastWeek: 15, thisWeek: 16 },
  { week: 'W3', lastWeek: 14, thisWeek: 19 },
  { week: 'W4', lastWeek: 16, thisWeek: 24 },
];

export function DoctorInsightsPage() {
  const { patients, activeHospitalName, pushToast } = useAppStore();
  const { t, formatNumber } = useI18n();

  const topConditions = useMemo(() => {
    const map = new Map<string, number>();
    patients.forEach((p) => {
      p.healthCard.longTermConditions.forEach((c) => {
        map.set(c, (map.get(c) || 0) + 1);
      });
    });
    return Array.from(map.entries())
      .sort((a, b) => b[1] - a[1])
      .slice(0, 5);
  }, [patients]);

  const overdueFollowups = patients.filter(
    (p) => computePatientStatus(p).status !== 'stable'
  ).length;

  const totalVisits = patients.reduce((acc, p) => acc + p.visits.length, 0);

  const handleDownloadCsv = () => {
    // Anonymised counts only, no names or phones, suppress groups < 5 if external
    const header = 'metric,count';
    const rows = [
      `Patients seen this month,${patients.length}`,
      `Total visits,${totalVisits}`,
      `Follow-up watch or urgent,${overdueFollowups}`,
      ...topConditions.map(([name, cnt]) => `Condition: ${name},${cnt >= 5 ? cnt : '<5'}`),
    ];
    const csv = [header, ...rows].join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'mediora-hospital-summary.csv';
    a.click();
    URL.revokeObjectURL(url);
    pushToast('CSV downloaded', 'ok');
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <h1 className="text-[28px] font-bold text-[#151A18] tracking-tight">
          {t('nav.insights')} · {activeHospitalName}
        </h1>
        <button
          type="button"
          onClick={handleDownloadCsv}
          className="pill-btn-black px-6 inline-flex items-center gap-2 text-[14px] soft-focus"
        >
          <Download className="w-4 h-4" />
          <span>CSV</span>
        </button>
      </div>

      {/* 4 Stat Cards Across the Top */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="soft-card p-6">
          <div className="text-[14px] font-semibold text-[#65706A]">
            Patients this month
          </div>
          <div className="text-[44px] font-bold text-[#151A18] tabular-nums mt-1">
            {formatNumber(patients.length)}
          </div>
        </div>

        <div className="soft-card p-6">
          <div className="text-[14px] font-semibold text-[#65706A]">
            Top condition
          </div>
          <div className="text-[26px] font-bold text-[#151A18] mt-3 truncate">
            {topConditions[0]?.[0] || 'High BP'}
          </div>
        </div>

        <div className="soft-card p-6">
          <div className="text-[14px] font-semibold text-[#65706A]">
            Fever & cough this week
          </div>
          <div className="flex items-center gap-3 mt-1">
            <span className="text-[44px] font-bold text-[#151A18] tabular-nums">
              24
            </span>
            <span className="px-3 py-1 rounded-full bg-[#FEF3C7] text-[#9A5B04] text-[12px] font-bold inline-flex items-center gap-1">
              <TrendingUp className="w-3.5 h-3.5" />
              Rising
            </span>
          </div>
        </div>

        <div className="soft-card p-6">
          <div className="text-[14px] font-semibold text-[#65706A]">
            Overdue follow-up
          </div>
          <div className="text-[44px] font-bold text-[#9A5B04] tabular-nums mt-1">
            {formatNumber(overdueFollowups)}
          </div>
        </div>
      </div>

      {/* 2-Column Section */}
      <div className="grid grid-cols-12 gap-6 items-start">
        <section className="col-span-12 lg:col-span-6 soft-card p-6 space-y-4">
          <h2 className="text-[18px] font-bold text-[#151A18]">
            Top 5 conditions
          </h2>
          <div className="space-y-3.5">
            {topConditions.map(([name, count]) => (
              <div key={name} className="space-y-1.5">
                <div className="flex items-center justify-between text-[15px]">
                  <span className="font-semibold text-[#151A18]">{name}</span>
                  <span className="font-bold text-[#151A18] tabular-nums">
                    {count}
                  </span>
                </div>
                <SegmentedProgress
                  value={count}
                  max={Math.max(patients.length, 1)}
                  segments={20}
                />
              </div>
            ))}
          </div>
        </section>

        <section className="col-span-12 lg:col-span-6 soft-card p-6 space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="text-[18px] font-bold text-[#151A18]">
              Weekly infection trend
            </h2>
            <span className="px-3 py-1 rounded-full bg-[#FEF3C7] text-[#9A5B04] text-[12px] font-bold">
              Rising vs last week
            </span>
          </div>
          <div className="h-64 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart data={WEEKLY_CASES}>
                <XAxis dataKey="week" stroke="#65706A" fontSize={13} />
                <YAxis stroke="#65706A" fontSize={13} />
                <Tooltip />
                <Area
                  type="monotone"
                  dataKey="lastWeek"
                  stroke="#94A3B8"
                  fill="#E2E8F0"
                  strokeWidth={2}
                />
                <Area
                  type="monotone"
                  dataKey="thisWeek"
                  stroke="#1D6B39"
                  fill="#C6F432"
                  fillOpacity={0.45}
                  strokeWidth={3}
                />
              </AreaChart>
            </ResponsiveContainer>
          </div>
        </section>
      </div>
    </div>
  );
}
