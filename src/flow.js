import { HALF, N, STEP } from './terrain.js'

const count = N * N
const { min, max, abs } = Math
const gravity = 18
// Limit the effective pipe depth, not the stored volume. This bounds the
// pressure wave speed to 2.4 units/s, below the 2D CFL limit at 30 Hz.
const pipeDepth = 0.32
const maxStep = 1 / 30

// Signed discharge per unit width at the shared edge, positive toward b.
// Only the column above the higher bed can pass through this edge.
function flux(previous, a, b, h, surface, depth, barrier, acceleration, drag) {
  if (barrier[a] || barrier[b]) return 0
  const head = max(surface[a], surface[b]) - max(h[a], h[b])
  if (head <= 0) return 0
  const drop = surface[a] - surface[b]
  const push = acceleration * min(head, pipeDepth) * drop
  // Damp sharp bores at dam breaks without slowing smooth river currents.
  const braking = min(0.65, acceleration * max(0, abs(drop) - 0.018))
  const q = (previous * drag + push) / (1 + braking)
  // Prevent a moving sheet from launching across a newly raised bank.
  return q > 0 ? min(q, 2.8 * min(depth[a], head)) : max(q, -2.8 * min(depth[b], head))
}

export class Flow {
  // Depth is authoritative across sand edits. Lowering the bed beneath a pond
  // moves its surface down instead of creating water to fill the excavation.
  depth = new Float32Array(count)
  vx = new Float32Array(count)
  vz = new Float32Array(count)
  east = new Float32Array(count)
  south = new Float32Array(count)
  surface = new Float32Array(count)
  outgoing = new Float32Array(count)

  constructor(beach) {
    this.beach = beach
    this.reset(0)
  }

  reset(tide = 0, sourceRate = 1) {
    const { h, water, barrier, coast } = this.beach
    const { depth, vx, vz, east, south } = this
    vx.fill(0)
    vz.fill(0)
    east.fill(0)
    south.fill(0)
    this.ocean = []
    this.inlet = []
    for (let j = 0; j < N; j++) {
      const z = j * STEP - HALF
      const center = coast === 3 && z > 15 ? this.beach.sourceX(z) : Infinity
      for (let i = 0; i < N; i++) {
        const k = j * N + i
        depth[k] = barrier[k] || water[k] === -2 ? 0 : max(0, water[k] - h[k])
        if (abs(i * STEP - HALF - center) < 0.95) this.inlet.push(k)
        if (i && j && i < N - 1 && j < N - 1) continue
        if (coast !== 3 || (h[k] < 0 && z < 5)) this.ocean.push(k)
      }
    }
    this.boundaries(tide, sourceRate)
    if (coast === 3 && sourceRate > 0) this.seedCurrent()
    this.publish()
  }

  // Start a prefilled river in motion along the channel tangent. This is only
  // an initial condition: every later velocity follows the pressure gradient.
  // Skip dry cells, flat lakes behind dams and sections with saved backwater.
  seedCurrent() {
    const { depth, east, south, beach } = this
    for (let j = 1; j < N - 1; j++) {
      const z = j * STEP - HALF
      if (z < -1) continue
      const center = beach.sourceX(z)
      const tangent = (beach.sourceX(z + STEP) - beach.sourceX(z - STEP)) / (2 * STEP)
      const speed = 0.88 * min(1, (z + 1) / 2.5)
      for (let i = 1; i < N - 1; i++) {
        const k = j * N + i
        if (!depth[k] || abs(i * STEP - HALF - center) > 1.75) continue
        if (beach.water[k + N] <= beach.water[k - N]) continue
        east[k] = -speed * tangent * min(depth[k], depth[k + 1])
        south[k] = -speed * min(depth[k], depth[k + N])
      }
    }
  }

  boundaries(tide, sourceRate) {
    const { depth, ocean, inlet } = this
    const { h, barrier } = this.beach
    for (let i = 0; i < ocean.length; i++) {
      const k = ocean[i]
      depth[k] = barrier[k] ? 0 : max(0, tide - h[k])
    }
    // A fixed upstream head lets water back up naturally when dammed, with
    // no unbounded mass injection. At zero rate the existing water drains.
    if (sourceRate <= 0) return
    const level = 0.42 + 0.15 * (min(3, sourceRate) - 1)
    for (let i = 0; i < inlet.length; i++) {
      const k = inlet[i]
      depth[k] = barrier[k] ? 0 : max(0, level - h[k])
    }
  }

  advance(dt) {
    const { depth, surface, east, south, outgoing } = this
    const { h, barrier } = this.beach
    const ratio = dt / STEP
    const acceleration = gravity * ratio
    const drag = 1 / (1 + dt * (this.beach.coast === 3 ? 0.17 : 0.3))
    for (let k = 0; k < count; k++) {
      if (barrier[k]) depth[k] = 0
      surface[k] = h[k] + depth[k]
    }

    // Each pair of neighbours has one shared pipe, so flux leaving one cell
    // necessarily reaches the next. Do not connect opposite edges of a row.
    outgoing.fill(0)
    for (let j = 0; j < N; j++) {
      const end = (j + 1) * N - 1
      for (let k = j * N; k <= end; k++) {
        if (k < end) {
          const q = flux(east[k], k, k + 1, h, surface, depth, barrier, acceleration, drag)
          east[k] = q
          if (q > 0) outgoing[k] += q
          else outgoing[k + 1] -= q
        }
        if (j < N - 1) {
          const q = flux(south[k], k, k + N, h, surface, depth, barrier, acceleration, drag)
          south[k] = q
          if (q > 0) outgoing[k] += q
          else outgoing[k + N] -= q
        }
      }
    }
    // Scale all outward fluxes from a cell by the same factor. Splitting a
    // very thin layer in several directions must never create negative depth.
    for (let k = 0; k < count; k++) {
      if (outgoing[k] * ratio <= depth[k]) continue
      const f = depth[k] / (outgoing[k] * ratio)
      if (east[k] > 0) east[k] *= f
      if (south[k] > 0) south[k] *= f
      if (k >= 1 && east[k - 1] < 0) east[k - 1] *= f
      if (k >= N && south[k - N] < 0) south[k - N] *= f
    }
    for (let k = 0; k < count; k++) {
      const left = k ? east[k - 1] : 0
      const top = k >= N ? south[k - N] : 0
      const d = depth[k] + ratio * (left - east[k] + top - south[k])
      // Thin films sink into dry sand faster than deeper pools.
      depth[k] = max(0, d - dt * (d < 0.012 ? 0.003 : 0.00032))
    }
  }

  publish() {
    const { h, water, barrier } = this.beach
    const { depth, vx, vz, east, south } = this
    for (let k = 0; k < count; k++) {
      if (barrier[k]) depth[k] = 0
      const d = depth[k]
      water[k] = d > 0 ? h[k] + d : -2
      if (d > 0.002) {
        const scale = 0.5 / max(d, 0.025)
        vx[k] = min(2.8, max(-2.8, ((k ? east[k - 1] : 0) + east[k]) * scale))
        vz[k] = min(2.8, max(-2.8, ((k >= N ? south[k - N] : 0) + south[k]) * scale))
      } else {
        vx[k] = vz[k] = 0
      }
    }
  }

  step(dt, tide, sourceRate = 1) {
    const n = Math.ceil(dt / maxStep)
    this.boundaries(tide, sourceRate)
    for (let i = 0; i < n; i++) {
      this.advance(dt / n)
      this.boundaries(tide, sourceRate)
    }
    this.publish()
  }

  // A broad push on the seaward shelf. Seed forward momentum as well as
  // height so the crest travels toward the land instead of forming a puddle.
  wave() {
    const { h, barrier, coast } = this.beach
    const z0 = coast === 3 ? -6.7 : coast === 0 ? -9 : -11.4
    for (let j = 1; j < N - 1; j++) {
      const z = j * STEP - HALF
      if (Math.abs(z - z0) > 3.2) continue
      for (let i = 1; i < N - 1; i++) {
        const k = j * N + i
        if (h[k] > -0.38 || barrier[k] || this.depth[k] < 0.2) continue
        const x = i * STEP - HALF
        const r = (z - z0 + 0.25 * Math.sin(x * 0.84) + 0.18 * Math.cos(x * 0.5)) / 0.93
        const pulse = Math.exp(-r * r) * Math.min(1, (HALF - Math.abs(x)) * 0.64)
        const amount = Math.max(0, Math.min(0.46 * pulse, 0.64 - h[k] - this.depth[k]))
        this.depth[k] += amount
        this.south[k] = Math.min(1.3, this.south[k] + amount * 2.12)
      }
    }
    this.publish()
  }

  // Amount is the peak depth added by this stamp, in scene units.
  pour(x, z, radius, amount) {
    if (!(radius > 0 && amount > 0)) return
    const { h, water, barrier } = this.beach
    const a = (x + HALF) / STEP
    const b = (z + HALF) / STEP
    const r = radius / STEP
    for (let j = max(1, Math.ceil(b - r)); j <= min(N - 2, b + r); j++) {
      for (let i = max(1, Math.ceil(a - r)); i <= min(N - 2, a + r); i++) {
        const k = j * N + i
        const w = 1 - ((i - a) ** 2 + (j - b) ** 2) / (r * r)
        if (w <= 0 || barrier[k]) continue
        this.depth[k] = min(5.5, this.depth[k] + amount * w * w)
        water[k] = h[k] + this.depth[k]
      }
    }
  }
}
