/** The logo reduced to what reads at 20 px: a sheet with its gold header and
 *  four bubbles, one of them shaded. Flat, for the navigation and title bar. */
export function BrandMark({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" className={className} aria-hidden>
      <path d="M5 3.5h14a1.5 1.5 0 0 1 1.5 1.5v2.6h-17V5A1.5 1.5 0 0 1 5 3.5Z" fill="var(--gold)" />
      <path d="M3.5 7.6h17V19a1.5 1.5 0 0 1-1.5 1.5H5A1.5 1.5 0 0 1 3.5 19Z" fill="#fff" />
      {/* Keeps the white sheet visible on a light navigation. */}
      <rect x="3.5" y="3.5" width="17" height="17" rx="1.5" fill="none" stroke="#0f4a31" strokeOpacity=".28" strokeWidth=".8" />
      <circle cx="8.6" cy="11.4" r="1.9" fill="none" stroke="#9db8aa" strokeWidth="1.1" />
      <circle cx="15.4" cy="11.4" r="2.3" fill="#0f4a31" />
      <circle cx="8.6" cy="16.9" r="1.9" fill="none" stroke="#9db8aa" strokeWidth="1.1" />
      <circle cx="15.4" cy="16.9" r="1.9" fill="none" stroke="#9db8aa" strokeWidth="1.1" />
    </svg>
  );
}
