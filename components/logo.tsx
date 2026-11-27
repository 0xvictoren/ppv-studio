export function Logo({ className, textClassName }: { className?: string; textClassName?: string }) {
  return (
    <span className={`inline-flex items-center gap-2 ${className ?? ""}`}>
      <svg viewBox="0 0 24 24" className="size-8" aria-hidden>
        <rect width="24" height="24" rx="12" fill="hsl(var(--accent))" />
        <path d="M10 7.8v8.4a.6.6 0 0 0 .9.5l6.6-4.2a.6.6 0 0 0 0-1L10.9 7.3a.6.6 0 0 0-.9.5Z" fill="#fff" />
      </svg>
      <span className={`font-display text-[16px] font-semibold tracking-[-0.03em] ${textClassName ?? ""}`}>PayPerWatch</span>
    </span>
  );
}
