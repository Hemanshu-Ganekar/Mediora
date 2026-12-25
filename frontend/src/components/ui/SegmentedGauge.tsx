interface SegmentedGaugeProps {
  value: number;
  max: number;
  label?: string;
  segments?: number;
  size?: number;
}

export function SegmentedGauge({
  value,
  max,
  label,
  segments = 24,
  size = 220,
}: SegmentedGaugeProps) {
  const safeMax = Math.max(max, 1);
  const ratio = Math.min(1, Math.max(0, value / safeMax));
  const activeCount = Math.round(ratio * segments);

  const cx = 110;
  const cy = 104;
  const rInner = 68;
  const rOuter = 88;

  const ticks = Array.from({ length: segments }, (_, idx) => {
    const angleDeg = -180 + (idx / (segments - 1)) * 180;
    const rad = (angleDeg * Math.PI) / 180;
    return {
      idx,
      x1: cx + rInner * Math.cos(rad),
      y1: cy + rInner * Math.sin(rad),
      x2: cx + rOuter * Math.cos(rad),
      y2: cy + rOuter * Math.sin(rad),
      isActive: idx < activeCount,
    };
  });

  return (
    <div
      className="relative flex flex-col items-center justify-center select-none shrink-0"
      style={{ width: size }}
    >
      <svg viewBox="0 0 220 124" className="w-full h-auto overflow-visible">
        {ticks.map((t) => (
          <line
            key={t.idx}
            x1={t.x1}
            y1={t.y1}
            x2={t.x2}
            y2={t.y2}
            stroke={t.isActive ? '#C6F432' : '#E7ECE7'}
            strokeWidth="6.5"
            strokeLinecap="round"
          />
        ))}
      </svg>

      <div className="absolute bottom-2 inset-x-0 flex flex-col items-center">
        <div className="text-[38px] leading-none font-bold tracking-tight text-[#151A18] tabular-nums">
          {value}
          <span className="text-[24px] font-semibold text-[#65706A]">/{max}</span>
        </div>
        {label && (
          <div className="mt-1.5 text-[13px] font-medium text-[#65706A]">
            {label}
          </div>
        )}
      </div>
    </div>
  );
}
