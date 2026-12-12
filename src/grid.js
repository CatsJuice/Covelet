// Keep the original beach at its native resolution. The outer banks and sea
// share the same editable mesh and flow field, at a coarser spacing.
export const CORE = 16,
  STEP = 0.125,
  OUTER_STEP = 0.375
export const HALF = CORE + 96 * OUTER_STEP,
  SPAN = HALF * 2
export const N = 2 * (CORE / STEP + (HALF - CORE) / OUTER_STEP) + 1
export const MIN_HEIGHT = -4.2,
  MAX_HEIGHT = 4.2,
  DRY = -10
const center = (N - 1) / 2
export const AXIS = new Float32Array(N)
export const edge = new Float32Array(N)
export const width = new Float32Array(N)
for (let i = 0; i < N; i++) {
  const n = Math.abs(i - center)
  AXIS[i] =
    Math.sign(i - center) * (Math.min(n, CORE / STEP) * STEP + Math.max(0, n - CORE / STEP) * OUTER_STEP)
}
for (let i = 0; i < N; i++) {
  edge[i] = i < N - 1 ? AXIS[i + 1] - AXIS[i] : OUTER_STEP
  width[i] = 0.5 * (edge[i] + (i ? edge[i - 1] : OUTER_STEP))
}

export function grid(x) {
  const d = Math.abs(x)
  return (
    center + (d <= CORE ? x / STEP : Math.sign(x) * (CORE / STEP + (Math.min(HALF, d) - CORE) / OUTER_STEP))
  )
}
