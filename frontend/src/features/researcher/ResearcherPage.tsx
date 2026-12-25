import { useEffect, useState } from 'react';
import { BarChart3, LockKeyhole } from 'lucide-react';
import { getResearchSummary, type ResearchSummary } from '../../lib/api';

export function ResearcherPage() {
  const [summary, setSummary] = useState<ResearchSummary | null>(null);
  const [error, setError] = useState('');

  useEffect(() => {
    let active = true;
    getResearchSummary().then(
      (result) => {
        if (active) setSummary(result);
      },
      (reason: unknown) => {
        if (!active) return;
        console.error('Unable to load research summary.', reason);
        setError('Research summary is unavailable. Please try again later.');
      }
    );
    return () => {
      active = false;
    };
  }, []);

  return (
    <div className="max-w-4xl space-y-6">
      <header>
        <h1 className="text-[28px] font-bold text-[#151A18] tracking-tight">Research overview</h1>
        <p className="mt-1 text-sm text-[#65706A]">
          Hospital-scoped, aggregate participation data only.
        </p>
      </header>
      {error && <p role="alert" className="soft-card p-5 text-sm text-[#B42318]">{error}</p>}
      {summary && (
        <section className="soft-card p-6 space-y-5">
          <div className="flex items-center gap-3">
            <div className="w-12 h-12 rounded-2xl bg-[#E9F2EC] grid place-items-center text-[#1D6B39]">
              <BarChart3 className="w-6 h-6" />
            </div>
            <div>
              <h2 className="text-lg font-bold text-[#151A18]">{summary.hospitalName}</h2>
              <p className="text-sm text-[#65706A]">Anonymous research participation</p>
            </div>
          </div>
          <div className="rounded-2xl bg-[#F6F9F6] p-5">
            <div className="text-[12px] font-bold uppercase tracking-wide text-[#65706A]">
              Patients opted in
            </div>
            <div className="mt-2 text-3xl font-bold text-[#151A18] tabular-nums">
              {summary.suppressed ? 'Suppressed' : summary.eligiblePatientCount}
            </div>
            <p className="mt-2 text-[13px] text-[#65706A]">
              Counts below five are hidden to reduce the chance of identifying individuals.
            </p>
          </div>
          <div className="flex items-start gap-2 text-[13px] text-[#65706A]">
            <LockKeyhole className="w-4 h-4 mt-0.5 shrink-0" />
            <span>Patient records, appointments, files, and administrative settings are not available to researcher accounts.</span>
          </div>
        </section>
      )}
    </div>
  );
}
