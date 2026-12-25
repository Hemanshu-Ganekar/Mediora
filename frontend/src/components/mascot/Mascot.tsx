export function MedioraLogoMark({ size = 34 }: { size?: number }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 40 40"
      className="shrink-0"
      aria-hidden="true"
    >
      <rect width="40" height="40" rx="12" fill="#151A18" />
      <circle cx="20" cy="20" r="9" fill="#84B89A" />
      <circle cx="26" cy="14" r="3.5" fill="#C6F432" />
    </svg>
  );
}

export function EmptyStateIcon({ size = 54 }: { size?: number }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 64 64"
      className="mx-auto shrink-0"
      aria-hidden="true"
    >
      <circle cx="32" cy="32" r="28" fill="#E6F0E8" />
      <circle cx="32" cy="32" r="16" fill="#9BC9AD" />
      <circle cx="42" cy="22" r="5" fill="#C6F432" />
    </svg>
  );
}
