/** A badminton court's lines, tilted, faint in the corner of a large card. */
export const CourtLines = () => (
  <svg class="sp-court" viewBox="0 0 200 220" fill="none" stroke="currentColor" stroke-width="3" aria-hidden="true">
    <g transform="rotate(18 100 110)">
      <rect x="30" y="10" width="140" height="200" rx="2" />
      <path d="M30 110h140M100 10v72M100 138v72M30 82h140M30 138h140M42 10v200M158 10v200M30 26h140M30 194h140" />
    </g>
  </svg>
);

/** A badminton court from above, the net across the middle: over the words of an event's card without a map. */
export const FlatCourt = () => (
  <svg
    class="rs-court"
    viewBox="0 0 268 122"
    preserveAspectRatio="xMidYMid slice"
    fill="none"
    stroke="currentColor"
    stroke-width="1.1"
    aria-hidden="true"
  >
    <path d="M1 1h266v120H1zM1 10h266M1 112h266M16 1v120M252 1v120M94 1v120M174 1v120M1 61h93M174 61h93" />
    <path d="M134-4v130" stroke-width="2.2" stroke-dasharray="2 1.5" />
  </svg>
);
