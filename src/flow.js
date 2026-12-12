import { AXIS, CORE, DRY, HALF, N, STEP, edge, grid, width } from './grid.js'
import { mouthZ, riverLevel, upperReach } from './estuary.js'

const count = N * N
const { min, max, abs } = Math
const gravity = 18
// An edge flux is discharge per unit length of face. Divide by the width
// of the *receiving or sending cell* to turn it into a rate of depth change.
// The pressure gradient instead uses the distance between cell centers.
const invWidth = Float64Array.from(width, (w) => 1 / w)
const invEdge = Float64Array.from(edge, (dx) => (dx > 0 ? 1 / dx : 0))
const headwater = riverLevel(HALF)
const mouthRow = grid(mouthZ)
const riverStart = grid(mouthZ - 1)
const shelfLength = Math.round(grid(-CORE))
const CANDIDATE = 1,
  CONNECTED = 2

// Limit the effective pipe depth, not the stored volume. This bounds the
// pressure wave speed to 2.4 units/s, below the 2D CFL limit at 30 Hz.
const pipeDepth = 0.32
export const waterStep = 1 / 30
const calmDrop = 0.018
const calmFlux = 0.68
const calmSlope = calmDrop / STEP
const cruiseSpeed = 1.12

// Signed discharge per unit width at the shared edge, positive toward b.
// Only the column above the higher bed can pass through this edge.
function flux(previous, a, b, h, surface, depth, barrier, invLength, dt, drag, river) {
  if (barrier[a] || barrier[b]) return 0
  const head = max(surface[a], surface[b]) - max(h[a], h[b])
  if (head <= 0) return 0
  const drop = surface[a] - surface[b]
  const acceleration = gravity * dt * invLength
  // In gently moving deep water neither braking nor the donor cap can
  // activate. Skip both clamps for the most frequent offshore case.
  if (
    head >= pipeDepth &&
    abs(drop) <= calmDrop &&
    abs(previous) < calmFlux &&
    (!river || abs(previous) <= cruiseSpeed * head)
  ) {
    return previous * drag + acceleration * pipeDepth * drop
  }
  const push = acceleration * min(head, pipeDepth) * drop
  // A steady grade crosses larger height differences on the coarse upper
  // grid. Brake steep drops by slope there, and add drag to fast, thin
  // sheets so they don't outrun the supply and empty an open river.
  const limit = river ? calmSlope / invLength : calmDrop
  const friction = river ? dt * 0.65 * max(0, abs(previous) / max(0.08, head) - cruiseSpeed) : 0
  const braking = min(0.65, acceleration * max(0, abs(drop) - limit)) + friction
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
  tidal = new Uint8Array(count)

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
      const z = AXIS[j]
      const center = coast === 3 && z > HALF - 1 ? this.beach.sourceX(z) : Infinity
      for (let i = 0; i < N; i++) {
        const k = j * N + i
        depth[k] = barrier[k] || water[k] === DRY ? 0 : max(0, water[k] - h[k])
        if (abs(AXIS[i] - center) < 0.95) this.inlet.push(k)
        if (i && j && i < N - 1 && j < N - 1) continue
        if (coast !== 3 || (h[k] < 0 && z < 5)) this.ocean.push(k)
      }
    }
    this.mapTide()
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
      const z = AXIS[j]
      if (z < mouthZ) continue
      const center = beach.sourceX(z)
      const tangent = (beach.sourceX(AXIS[j + 1]) - beach.sourceX(AXIS[j - 1])) / (2 * width[j])
      const speed = 0.88 * min(1, (z - mouthZ) / 3.5)
      for (let i = 1; i < N - 1; i++) {
        const k = j * N + i
        if (!depth[k] || abs(AXIS[i] - center) > 1.75) continue
        if (beach.water[k + N] <= beach.water[k - N]) continue
        east[k] = -speed * tangent * min(depth[k], depth[k + 1])
        south[k] = -speed * min(depth[k], depth[k + N])
      }
    }
  }

  // Trace open water around the island chains after a build or brush stroke.
  // Only untouched, connected deep water outside the original bay receives a
  // gradual tidal correction. Enclosed pools and canals rely on flux alone.
  mapTide() {
    const { h, base, barrier, queue } = this.beach
    const { tidal, ocean } = this
    for (let j = 0; j < N; j++) {
      const offshore = j < shelfLength || j >= N - shelfLength
      for (let i = 0, k = j * N; i < N; i++, k++) {
        tidal[k] =
          (offshore || i < shelfLength || i >= N - shelfLength) &&
          h[k] <= -1.5 &&
          h[k] === base[k] &&
          !barrier[k]
            ? CANDIDATE
            : 0
      }
    }
    let end = 0
    const enqueue = (k) => {
      if (tidal[k] !== CANDIDATE) return
      tidal[k] = CONNECTED
      queue[end++] = k
    }
    for (const k of ocean) enqueue(k)
    for (let i = 0; i < end; i++) {
      const k = queue[i]
      if (k % N) enqueue(k - 1)
      if (k % N < N - 1) enqueue(k + 1)
      if (k >= N) enqueue(k - N)
      if (k < count - N) enqueue(k + N)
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
    const level = headwater + 0.15 * (min(3, sourceRate) - 1)
    for (let i = 0; i < inlet.length; i++) {
      const k = inlet[i]
      depth[k] = barrier[k] ? 0 : max(0, level - h[k])
    }
  }

  advance(dt, tide, start = 0) {
    const { depth, surface, east, south, tidal } = this
    const { h, barrier, base } = this.beach
    const fraction = 0.6 * dt
    const acceleration = gravity * dt
    const estuary = this.beach.coast === 3
    const seaDrag = 1 / (1 + dt * (estuary ? 0.17 : 0.3))
    // More resistance on the steep final reach keeps the flow attached
    // to the bends. The gentler headwaters need less to sustain a current.
    const lowerDrag = 1 / (1 + dt * 0.56)
    const upperDrag = 1 / (1 + dt * 0.125)
    for (let k = start * N; k < count; k++) {
      if (barrier[k]) depth[k] = 0
      surface[k] = h[k] + depth[k]
    }

    // Each edge belongs to its left/top cell. In row-major order the left
    // and top fluxes already exist when computing the right and bottom ones.
    // This lets us scale a donor's four outward fluxes together on the spot.
    for (let j = start; j < N; j++) {
      const az = acceleration * invEdge[j]
      const iz = invWidth[j]
      const river = estuary && j >= mouthRow
      const outlet = estuary && j === mouthRow
      const drag = !river ? seaDrag : AXIS[j] > upperReach ? upperDrag : lowerDrag
      for (let i = 0, k = j * N; i < N; i++, k++) {
        // In calm deep water both forward edges take the linear flux path.
        // With dt <= 1/30 and widths >= 1/8 each new flux is below .71:
        // .68 + 18/30 * 8 * .32 * .018. Even four outward edges remove
        // < .76 of depth, so a donor above .8 cannot need rescaling.
        if (
          dt <= waterStep &&
          depth[k] > 0.8 &&
          !outlet &&
          i < N - 1 &&
          j < N - 1 &&
          depth[k + 1] > 0.35 &&
          depth[k + N] > 0.35 &&
          max(abs(surface[k] - surface[k + 1]), abs(surface[k] - surface[k + N])) <= calmDrop &&
          max(abs(east[k]), abs(south[k])) < calmFlux &&
          (!i || east[k - 1] >= -calmFlux) &&
          (!j || south[k - N] >= -calmFlux)
        ) {
          east[k] = east[k] * drag + acceleration * invEdge[i] * pipeDepth * (surface[k] - surface[k + 1])
          south[k] = south[k] * drag + az * pipeDepth * (surface[k] - surface[k + N])
          continue
        }
        if (!depth[k] && (i === N - 1 || !depth[k + 1]) && (j === N - 1 || !depth[k + N])) {
          east[k] = south[k] = 0
          continue
        }
        if (i < N - 1)
          east[k] = flux(east[k], k, k + 1, h, surface, depth, barrier, invEdge[i], dt, drag, river)
        if (j < N - 1)
          south[k] = flux(south[k], k, k + N, h, surface, depth, barrier, invEdge[j], dt, drag, river)
        // An excavated channel can lie below sea level. Treat its mouth
        // as an outfall: high tide can slow discharge but cannot feed it.
        if (outlet && h[k + N] < 0) south[k] = min(0, south[k])
        if (!depth[k]) continue
        const left = i ? east[k - 1] : 0
        const top = j > start ? south[k - N] : 0
        const loss =
          dt * ((max(0, east[k]) - min(0, left)) * invWidth[i] + (max(0, south[k]) - min(0, top)) * iz)
        if (loss <= depth[k]) continue
        const f = depth[k] / loss
        if (east[k] > 0) east[k] *= f
        if (south[k] > 0) south[k] *= f
        if (left < 0) east[k - 1] *= f
        if (top < 0) south[k - N] *= f
      }
    }
    for (let j = start; j < N; j++) {
      const iz = invWidth[j]
      for (let i = 0, k = j * N; i < N; i++, k++) {
        const left = i ? east[k - 1] : 0
        const top = j > start ? south[k - N] : 0
        const d = depth[k] + dt * ((left - east[k]) * invWidth[i] + (top - south[k]) * iz)
        // Thin films sink into dry sand faster than deeper pools.
        const dep = max(0, d - dt * (d < 0.012 ? 0.003 : 0.00032))
        // Couple offshore water gradually while traversing the depth buffer.
        // A stroke in progress can change the bed before mapTide runs again.
        depth[k] =
          tidal[k] === CONNECTED && dep > 0.8 && h[k] === base[k] ? dep + fraction * (tide - h[k] - dep) : dep
      }
    }
  }

  publish() {
    const { h, water, barrier } = this.beach
    const { depth, vx, vz, east, south } = this
    for (let k = 0; k < count; k++) {
      if (barrier[k]) depth[k] = 0
      const d = depth[k]
      water[k] = d > 0 ? h[k] + d : DRY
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
    if (dt === 0) this.mapTide()
    const n = Math.ceil(dt / waterStep)
    this.boundaries(tide, sourceRate)
    for (let i = 0; i < n; i++) {
      this.advance(dt / n, tide)
      this.boundaries(tide, sourceRate)
      // Run the river twice per tick without increasing the stable step
      // size or speeding up offshore waves. Include a strip of surf so the
      // mouth drains on both passes. Its outer edge is shared only once.
      if (this.beach.coast === 3) {
        this.advance(dt / n, tide, riverStart)
        this.boundaries(tide, sourceRate)
      }
    }
    this.publish()
  }

  // A broad push on the seaward shelf. Seed forward momentum as well as
  // height so the crest travels toward the land instead of forming a puddle.
  wave() {
    const { h, barrier, coast } = this.beach
    const z0 = coast === 3 ? -6.7 : coast === 0 ? -9 : -11.4
    for (let j = 1; j < N - 1; j++) {
      const z = AXIS[j]
      if (Math.abs(z - z0) > 3.2) continue
      for (let i = 1; i < N - 1; i++) {
        const k = j * N + i
        if (h[k] > -0.38 || barrier[k] || this.depth[k] < 0.2) continue
        const x = AXIS[i]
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
    const x0 = max(1, Math.ceil(grid(x - radius)))
    const x1 = min(N - 2, Math.floor(grid(x + radius)))
    const z0 = max(1, Math.ceil(grid(z - radius)))
    const z1 = min(N - 2, Math.floor(grid(z + radius)))
    for (let j = z0; j <= z1; j++) {
      for (let i = x0; i <= x1; i++) {
        const k = j * N + i
        const w = 1 - ((AXIS[i] - x) ** 2 + (AXIS[j] - z) ** 2) / (radius * radius)
        if (w <= 0 || barrier[k]) continue
        this.depth[k] = min(5.5, this.depth[k] + amount * w * w)
        water[k] = h[k] + this.depth[k]
      }
    }
  }
}
