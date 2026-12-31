/** A badminton court's lines, tilted, faint in the corner of a large card. */
export const CourtLines = () => (
  <svg class="sp-court" viewBox="0 0 200 220" fill="none" stroke="currentColor" stroke-width="3" aria-hidden="true">
    <g transform="rotate(18 100 110)">
      <rect x="30" y="10" width="140" height="200" rx="2" />
      <path d="M30 110h140M100 10v72M100 138v72M30 82h140M30 138h140M42 10v200M158 10v200M30 26h140M30 194h140" />
    </g>
  </svg>
);

/**
 * A court as in the app's icon, broad lines running off the top right corner of an event's large card (Ke Li 2026-12-30:
 * 「B 粗线」), and fading before they reach its words. In decimetres: 61 wide, 134 long, twice over.
 */
export const BoldCourt = () => (
  <svg class="rs-court" viewBox="0 0 354 300" fill="none" stroke="currentColor" stroke-width="2.5" aria-hidden="true">
    <g transform="translate(288 -145) rotate(18) scale(1.7)">
      <path d="M0 0h122v268H0z" fill="currentColor" fill-opacity="0.09" stroke="none" />
      <path d="M0 0h122v268H0zM9 0v268M113 0v268M0 15h122M0 253h122M0 94h122M0 174h122M61 0v94M61 174v94" />
      <path d="M-8 134h138" stroke-width="1.4" />
    </g>
  </svg>
);
