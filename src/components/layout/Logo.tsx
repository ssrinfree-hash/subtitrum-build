/** Текстовый знак «СУБТИТРУМ» + иконка таймкода (две черты и волна). */
export default function Logo({ compact = false }: { compact?: boolean }) {
  return (
    <span className="inline-flex items-center gap-2 select-none">
      <svg width="26" height="26" viewBox="0 0 26 26" aria-hidden="true" className="shrink-0">
        <rect x="0" y="0" width="26" height="26" rx="7" fill="#0D1320" stroke="rgba(255,255,255,0.14)" />
        {/* две вертикальные черты — таймкод */}
        <rect x="6" y="7" width="2.4" height="12" rx="1.2" fill="#5EEAD4" />
        <rect x="10.4" y="9" width="2.4" height="8" rx="1.2" fill="#67E8F9" />
        {/* волна */}
        <path
          d="M15 13c1.3-2.6 2.7-2.6 4 0s2.7 2.6 4 0"
          stroke="#A78BFA"
          strokeWidth="1.8"
          fill="none"
          strokeLinecap="round"
          transform="translate(-1.4 0)"
        />
      </svg>
      {!compact && (
        <span className="font-head font-bold tracking-wide text-[17px]" style={{ letterSpacing: '0.06em' }}>
          СУБТИТРУМ
        </span>
      )}
    </span>
  );
}
