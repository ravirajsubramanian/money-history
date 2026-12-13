// A dependency-free SVG pie chart for the allocation widgets: plain SVG arcs,
// no charting library. Slices are coloured by their `data-key` via CSS, the
// same swatch colours the legend uses, and the whole chart carries an
// accessible label listing every slice's percentage.
import type { AllocationSlice } from './logic'

interface Props {
  slices: AllocationSlice[]
  // Total the percentages are computed against (sum of slice values).
  total: number
  ariaLabel: string
}

const SIZE = 200
const CENTER = SIZE / 2
const RADIUS = SIZE / 2 - 4 // small margin so anti-aliased edges aren't clipped

// A point on the circle at `deg` degrees (0° = 3 o'clock; slices start at
// the top, so the caller passes angles offset by -90).
const point = (deg: number): [number, number] => {
  const rad = (deg * Math.PI) / 180
  return [
    CENTER + RADIUS * Math.cos(rad),
    CENTER + RADIUS * Math.sin(rad),
  ]
}

export const AllocationPie = ({ slices, total, ariaLabel }: Props) => {
  // One slice fills the whole circle: an arc path with a 360° sweep would
  // render nothing (start and end points coincide), so use a plain circle.
  if (slices.length === 1) {
    return (
      <svg
        className="allocation-pie"
        viewBox={`0 0 ${SIZE} ${SIZE}`}
        role="img"
        aria-label={ariaLabel}
      >
        <circle
          cx={CENTER}
          cy={CENTER}
          r={RADIUS}
          data-key={slices[0].key}
        />
      </svg>
    )
  }

  let angle = -90 // start at 12 o'clock
  return (
    <svg
      className="allocation-pie"
      viewBox={`0 0 ${SIZE} ${SIZE}`}
      role="img"
      aria-label={ariaLabel}
    >
      {slices.map((s) => {
        const sweep = (s.value / total) * 360
        const start = angle
        const end = Math.min(angle + sweep, 270) // cap: avoid the 360° gap case
        angle += sweep
        const [x1, y1] = point(start)
        const [x2, y2] = point(end)
        const largeArc = sweep > 180 ? 1 : 0
        return (
          <path
            key={s.key}
            data-key={s.key}
            d={`M ${CENTER} ${CENTER} L ${x1} ${y1} A ${RADIUS} ${RADIUS} 0 ${largeArc} 1 ${x2} ${y2} Z`}
          />
        )
      })}
    </svg>
  )
}