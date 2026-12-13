/** The product mark: an emitter and two wavefronts. */
export function Mark({ size = 16 }: { size?: number }) {
  return (
    <svg viewBox="0 0 16 16" width={size} height={size} aria-hidden>
      <circle cx="4" cy="8" r="2" fill="var(--signal)" />
      <path d="M 7.5 4.5 A 5 5 0 0 1 7.5 11.5" fill="none" stroke="var(--signal)" strokeWidth="1.5" strokeLinecap="round" />
      <path d="M 10.5 2 A 8.5 8.5 0 0 1 10.5 14" fill="none" stroke="var(--signal)" strokeWidth="1.5" strokeLinecap="round" opacity="0.5" />
    </svg>
  );
}
