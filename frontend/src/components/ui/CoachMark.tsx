import React from 'react';
import { X } from 'lucide-react';
import { useAppStore } from '../../store/useAppStore';

export const CoachMark: React.FC<{
  id: string;
  text: string;
  className?: string;
}> = ({ id, text, className = '' }) => {
  const dismissed = useAppStore((s) => s.dismissedCoachMarks.includes(id));
  const dismiss = useAppStore((s) => s.dismissCoachMark);

  if (dismissed) return null;

  return (
    <div
      role="status"
      className={`inline-flex items-center gap-2 rounded-full bg-[#151A18] text-white px-3.5 py-1.5 text-xs font-semibold shadow-md border border-[#C6F432]/40 ${className}`}
    >
      <span className="h-2 w-2 rounded-full bg-[#C6F432] shrink-0" />
      <span>{text}</span>
      <button
        type="button"
        onClick={() => dismiss(id)}
        aria-label="Dismiss tip"
        className="ms-1 rounded-full p-0.5 text-white/70 hover:text-white cursor-pointer"
      >
        <X className="h-3.5 w-3.5" />
      </button>
    </div>
  );
};
