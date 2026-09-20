export function LivemarkMark({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 32 32" className={className} aria-hidden="true">
      <rect width="32" height="32" rx="7" fill="currentColor" className="text-surface" />
      <path d="M11 9.5v13l12-6.5-12-6.5z" fill="currentColor" className="text-paper" />
      <circle cx="24" cy="9" r="3.2" fill="currentColor" className="text-live" />
    </svg>
  );
}
