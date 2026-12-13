// Hand-rolled SVG charts for the Reports page. No chart library — the app
// keeps its dependency list at zero beyond React, and v1 needs only two
// chart types. Tooltips can wait.

interface BarChartProps {
  // One stack per month; each series is a labelled list of values (one per
  // month), stacked bottom-up in the given order.
  labels: string[] // x-axis labels, one per bar
  series: { name: string; values: number[]; color: string }[]
  height?: number
}

const WIDTH = 640
const PAD = 8

export const BarChart = ({ labels, series, height = 160 }: BarChartProps) => {
  // Stacked bars scale to the tallest month's stack sum, not to any single
  // series' total across the year.
  const max = Math.max(
    1,
    ...labels.map((_, i) =>
      series.reduce((sum, s) => sum + Math.max(s.values[i] ?? 0, 0), 0),
    ),
  )
  const barWidth = (WIDTH - PAD * 2) / Math.max(labels.length, 1)
  const barPad = barWidth * 0.25
  return (
    <svg
      viewBox={`0 0 ${WIDTH} ${height}`}
      className="chart"
      role="img"
      aria-label="Monthly outflows by category"
    >
      {labels.map((label, i) => {
        let yCursor = height - PAD
        const x = PAD + i * barWidth + barPad
        const w = barWidth - barPad * 2
        return (
          <g key={label}>
            {series.map((s) => {
              // Negative values (e.g. a coupon-heavy month) clamp to zero:
              // bars show outflow size only; the table carries the signed number.
              const v = Math.max(s.values[i] ?? 0, 0)
              const h = (v / max) * (height - PAD * 2)
              yCursor -= h
              return (
                <rect
                  key={s.name}
                  x={x}
                  y={yCursor}
                  width={w}
                  height={h}
                  fill={s.color}
                >
                  <title>{`${label}: ${s.name}`}</title>
                </rect>
              )
            })}
            <text
              x={x + w / 2}
              y={height - 0}
              textAnchor="middle"
              className="chart-label"
              dy={-1}
            >
              {label}
            </text>
          </g>
        )
      })}
    </svg>
  )
}

interface LineChartProps {
  labels: string[] // x-axis labels, one per point
  values: number[]
  color?: string
  height?: number
}

export const LineChart = ({
  labels,
  values,
  color = 'var(--accent, #4a7dff)',
  height = 160,
}: LineChartProps) => {
  if (!values.length) return null
  // Zero-baseline on purpose for v1: the area fill reads as a level, and a
  // padded min would exaggerate small trends. Revisit if trends flatten.
  const min = Math.min(...values, 0)
  const max = Math.max(...values, 1)
  const span = max - min || 1
  const x = (i: number) =>
    PAD + (i * (WIDTH - PAD * 2)) / Math.max(values.length - 1, 1)
  const y = (v: number) => height - PAD - ((v - min) / span) * (height - PAD * 2)
  const points = values.map((v, i) => `${x(i)},${y(v)}`).join(' ')
  // The area closes at the zero baseline (y(0)), not the plot bottom, so a
  // negative dip is not filled; for positive-only series y(0) is the bottom.
  const area = `${PAD},${y(0)} ${points} ${x(values.length - 1)},${y(0)}`
  return (
    <svg
      viewBox={`0 0 ${WIDTH} ${height}`}
      className="chart"
      role="img"
      aria-label="Net worth over the financial year"
    >
      <polygon points={area} fill={color} opacity={0.12} />
      <polyline points={points} fill="none" stroke={color} strokeWidth={2} />
      {values.map((v, i) => (
        <circle key={labels[i]} cx={x(i)} cy={y(v)} r={2.5} fill={color}>
          <title>{`${labels[i]}`}</title>
        </circle>
      ))}
    </svg>
  )
}