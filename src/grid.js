// Preserve both earlier maps at their native resolution. Only the additional
// outer bands are sampled more sparsely, including along the river and shores.
export const CORE = 16,
  STEP = 0.125,
  OUTER_STEP = 0.375,
  FAR_STEP = 0.75
export const SHELF = CORE + 96 * OUTER_STEP,
  HALF = SHELF + 80 * FAR_STEP,
  SPAN = HALF * 2
const inner = CORE / STEP
const middle = inner + (SHELF - CORE) / OUTER_STEP
const center = middle + (HALF - SHELF) / FAR_STEP
export const N = 2 * center + 1
export const MIN_HEIGHT = -4.2,
  MAX_HEIGHT = 4.2,
  DRY = -10
export const AXIS = new Float32Array(N)
export const edge = new Float32Array(N)
export const width = new Float32Array(N)
for (let i = 0; i < N; i++) {
  const n = Math.abs(i - center)
  const d =
    n <= inner ? n * STEP : n <= middle ? CORE + (n - inner) * OUTER_STEP : SHELF + (n - middle) * FAR_STEP
  AXIS[i] = Math.sign(i - center) * d
}
for (let i = 0; i < N; i++) {
  edge[i] = i < N - 1 ? AXIS[i + 1] - AXIS[i] : FAR_STEP
  width[i] = 0.5 * (edge[i] + (i ? edge[i - 1] : FAR_STEP))
}

export function grid(x) {
  const d = Math.abs(x)
  if (d <= CORE) return center + x / STEP
  const n = d <= SHELF ? inner + (d - CORE) / OUTER_STEP : middle + (Math.min(HALF, d) - SHELF) / FAR_STEP
  return center + Math.sign(x) * n
}

// A tap midway between four distant vertices must still have enough weight
// to leave a visible mark. Keep the wider tip just below the medium brush.
export function brushRadius(x, z, r) {
  return Math.max(Math.abs(x), Math.abs(z)) > SHELF ? Math.max(r, 1.2 * FAR_STEP) : r
}
