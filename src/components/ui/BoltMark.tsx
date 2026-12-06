/**
 * Signature Thunder lightning bolt SVG mark (shared across landing, builder, and preview).
 */
export function BoltMark({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 20 24" className={className} aria-hidden="true">
      <path
        d="M12 0 L1 14 H9 L7 24 L19 9 H11 Z"
        fill="var(--st-volt)"
        stroke="var(--st-volt-ink)"
        strokeWidth="1.5"
        strokeLinejoin="round"
      />
    </svg>
  );
}
