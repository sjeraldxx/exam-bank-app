export function ProgressRing({ value, max, label, size = 84 }: { value: number; max: number; label: string; size?: number }) {
  const r = (size - 10) / 2
  const c = 2 * Math.PI * r
  const frac = max > 0 ? Math.min(1, value / max) : 0
  return (
    <div class="ring" role="progressbar" aria-label={label} aria-valuenow={Math.min(value, max)} aria-valuemin={0} aria-valuemax={max} style={{ width: size, height: size }}>
      <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} aria-hidden="true">
        <circle cx={size / 2} cy={size / 2} r={r} class="ring-track" />
        <circle cx={size / 2} cy={size / 2} r={r} class="ring-fill" stroke-dasharray={c} stroke-dashoffset={c * (1 - frac)} transform={`rotate(-90 ${size / 2} ${size / 2})`} />
      </svg>
      <span class="ring-text"><b>{value}</b><small>/{max}</small></span>
    </div>
  )
}
