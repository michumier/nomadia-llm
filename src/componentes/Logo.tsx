export function Logo({ tamano = 32 }: { readonly tamano?: number }) {
  return (
    <svg className="logo" width={tamano} height={tamano} viewBox="0 0 32 32" aria-hidden="true">
      <rect width="32" height="32" rx="9" fill="var(--inc)" />
      <path
        pathLength={1}
        d="M10 23V10l12 12V9"
        fill="none"
        stroke="var(--card)"
        strokeWidth="2.6"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <circle cx="10" cy="23.5" r="2.9" fill="var(--card)" />
      <circle cx="22" cy="8.5" r="2.9" fill="var(--hl)" />
    </svg>
  );
}
