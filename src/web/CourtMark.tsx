import { MARK } from "../shared/courtMark";

/**
 * The app's mark (shared/courtMark.ts) for a tile that gives it its colours: the lines take the
 * tile's text colour, the shuttle --mark-ball (else the same colour).
 */
export function CourtMark() {
  const f = MARK.frame;
  return (
    <svg class="court-mark" viewBox="0 0 512 512" aria-hidden="true">
      <g transform={MARK.place}>
        <g transform={MARK.tilt} fill="none" stroke="currentColor" stroke-linejoin="round">
          <rect x={f.x} y={f.y} width={f.width} height={f.height} rx={f.rx} stroke-width={MARK.lineWidth} />
          <path d={MARK.lines} stroke-width={MARK.lineWidth} />
          <path d={MARK.net} stroke-width={MARK.netWidth} />
        </g>
      </g>
      <g class="court-mark-ball" transform={MARK.shuttle}>
        <path d={MARK.feathers} />
        <path d={MARK.cork} />
      </g>
    </svg>
  );
}
