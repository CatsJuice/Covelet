import { deltaHeight, mouthZ, riverX, riverLevel } from './estuary.js'
import { outerIslands } from './islands.js'
import {
  N,
  AXIS,
  grid,
  width,
  edge,
  MIN_HEIGHT,
  MAX_HEIGHT,
  DRY,
  brushRadius,
  SHELF,
  FAR_STEP,
} from './grid.js'
import { encodeDepth, restoreDepth, restorePairs, LEGACY_SIZE } from './storage.js'
export * from './grid.js'

// X and Z are measured in beach units. Each cell stores its own sand height,
// moisture and water level, so inland pits can stay dry below sea level.
export const clamp = (x, lo, hi) => Math.max(lo, Math.min(hi, x))
export const mix = (a, b, t) => a + (b - a) * t
const count = N * N
const { sin, cos, hypot } = Math
const offsets = [1, -1, N, -N]

export const beaches = ['贝壳湾', '月牙滩', '双子屿', '洄湾河口']
export function shoreHeight(x, z, coast) {
  if (coast === 3) return deltaHeight(x, z)
  if (Math.max(Math.abs(x), Math.abs(z)) > SHELF) return outerIslands(x, z, coast)
  const bend = 0.33 * sin(x * 0.88 + z * 0.47) + 0.28 * cos(z * 1.3 - 0.25 * x) + 0.1 * sin(z * 2.2 + x * 1.9)
  let d
  if (coast === 1) {
    d = Math.max(hypot(x * 0.68, z - 1) - 8.1, 4.65 - hypot(x - 2, z + 4.4))
  } else if (coast === 2) {
    d = Math.min(hypot((x + 4.5) * 1.13, z - 1) - 6.6, hypot(x - 6, (z + 1) * 0.71) - 4.1)
  } else {
    d = hypot((x + 0.9) * 0.82, z - 3.2) - 8.3
  }
  d += bend
  const inland = clamp(-d / 2.4, 0, 1)
  return (
    0.46 * inland * (2 - inland) -
    Math.max(d, 0) * 0.32 +
    (0.016 * sin(x * 2.1 + z * 0.75) * cos(z * 1.65) +
      0.01 * cos(x * 4.9 - z * 3) +
      0.032 * cos(z * 1.3 + x * 0.74) * sin(z * 0.43 - x * 1.3)) *
      (1 - 0.65 * inland)
  )
}
export function tideAt(t) {
  return 0.115 * sin(t * 0.088) + 0.033 * sin(t * 1.04) + 0.018 * sin(t * 1.76 + 3)
}

export class Beach {
  sourceX = riverX
  h = new Float32Array(count)
  base = new Float32Array(count)
  wet = new Float32Array(count)
  packed = new Uint8Array(count)
  water = new Float32Array(count)
  reach = new Uint8Array(count)
  barrier = new Uint8Array(count)
  queue = new Int32Array(count)

  constructor(coast = 0) {
    this.reset(coast)
  }

  reset(coast, heights, pools) {
    // Reuse the immutable height field when restoring an undo snapshot.
    if (this.coast !== coast) {
      this.coast = coast
      for (let j = 0; j < N; j++)
        for (let i = 0; i < N; i++) this.base[j * N + i] = Math.max(-1.8, shoreHeight(AXIS[i], AXIS[j], coast))
    }
    this.barrier.fill(0)
    this.h.set(heights?.length === count ? heights : this.base)
    this.water.fill(DRY)
    if (pools?.length === count) this.water.set(pools)
    this.packed.fill(0)
    this.wet.fill(0)
    this.flood(0, 0)
  }

  height(x, z) {
    const u = grid(x),
      v = grid(z)
    const col = Math.min(N - 2, Math.floor(u)),
      row = Math.min(N - 2, Math.floor(v))
    const i = col + row * N,
      t = u - col
    return mix(mix(this.h[i], this.h[i + 1], t), mix(this.h[i + N], this.h[i + N + 1], t), v - row)
  }

  index(x, z) {
    return Math.round(grid(x)) + Math.round(grid(z)) * N
  }

  sculpt(mode, x, z, r, force, level, angle = 0) {
    const { h, wet } = this
    r = brushRadius(x, z, r)
    // Work in world units so the stroke stays circular across the grid seams.
    const x0 = Math.max(2, Math.floor(grid(x - r))),
      x1 = Math.min(N - 3, Math.ceil(grid(x + r)))
    const z0 = Math.max(2, Math.floor(grid(z - r))),
      z1 = Math.min(N - 3, Math.ceil(grid(z + r)))
    for (let j = z0; j <= z1; j++)
      for (let i = x0; i <= x1; i++) {
        const dx = AXIS[i] - x,
          dz = AXIS[j] - z
        const q = (dx * dx + dz * dz) / (r * r)
        if (q >= 1) continue
        const k = j * N + i,
          strength = (1 - q) ** 2 * (1 + q * 1.8) * force
        if (mode === 'rake') {
          const cross = dx * sin(angle) - dz * cos(angle)
          const spacing = Math.max(0.32, r * 0.48, 2.5 * Math.max(width[i], width[j]))
          const offset = 0.038 * Math.cos((cross * 6.283185) / spacing)
          const target = clamp(level + offset, MIN_HEIGHT, MAX_HEIGHT)
          h[k] = mix(h[k], target, Math.min(1, strength * 1.35))
        } else if (mode === 'press') {
          this.packed[k] = Math.min(255, this.packed[k] + Math.round(strength * 190))
          const avg = (h[k - 1] + h[k + 1] + h[k + N] + h[k - N]) * 0.25
          h[k] = mix(h[k], avg, Math.min(1, strength * 0.64))
        } else if (mode === 'smooth') {
          const avg = (h[k - 1] + h[k + 1] + h[k + N] + h[k - N]) / 4
          h[k] = mix(h[k], mix(level, avg, 0.28), Math.min(1, strength * 0.8))
        } else {
          this.packed[k] = 0
          const amount = mode === 'dig' ? -0.37 : 0.255
          h[k] = clamp(h[k] + strength * amount, MIN_HEIGHT, MAX_HEIGHT)
        }
      }
    // Spill steep faces into lower neighbors. Damp sand can support steeper slopes.
    for (let pass = 0; pass < 3; pass++) {
      for (let j = z0 - 1; j <= z1 + 1; j++)
        for (let i = x0 - 1; i <= x1 + 1; i++) {
          const k = j * N + i
          const slope = 1.26 + 1.25 * wet[k] + this.packed[k] * 0.006
          for (const d of offsets) {
            const a = Math.abs(d) === 1 ? i : j
            const b = a + Math.sign(d)
            const spill = h[k] - h[k + d] - edge[Math.min(a, b)] * slope
            if (spill > 0) {
              // Adjacent cells can have unequal areas at a resolution change.
              const transfer = (0.6 * spill) / (width[a] + width[b])
              h[k] -= transfer * width[b]
              h[k + d] += transfer * width[a]
            }
          }
        }
    }
  }

  foundation(s) {
    const y = this.height(s.x, s.z)
    const floor = Math.max(y, s.deck ?? MIN_HEIGHT)
    if (!['wall', 'bridge', 'sluice'].includes(s.type)) return floor
    const dx = (cos(s.rotation) * s.length) / 2,
      dz = (-sin(s.rotation) * s.length) / 2
    const left = this.height(s.x + dx, s.z + dz),
      right = this.height(s.x - dx, s.z - dz)
    if (s.type !== 'wall') return Math.max(floor, (left + right) * 0.5)
    const lowEnd = Math.min(left, right)
    return Math.max(floor, Math.min(lowEnd, y + 2.5))
  }

  // Rasterize solid footprints independently of the sculptable layer.
  // Removing a wall exposes the existing channel without refilling it with sand.
  setStructures(items) {
    this.barrier.fill(0)
    for (const s of items) {
      if (!['tower', 'keep', 'wall', 'gate', 'sluice'].includes(s.type)) continue
      const size = s.size || 1
      if (s.type === 'sluice' && s.open) continue
      const wall = s.type === 'wall' || s.type === 'sluice'
      if (s.deck == null && this.foundation(s) + (wall ? 1 : 2) * size < 0.12) continue
      const radius = wall ? s.length / 2 + 0.52 * size : 1.8 * size
      const x0 = clamp(Math.floor(grid(s.x - radius)), 1, N - 2)
      const x1 = clamp(Math.ceil(grid(s.x + radius)), 1, N - 2)
      const z0 = clamp(Math.floor(grid(s.z - radius)), 1, N - 2)
      const z1 = clamp(Math.ceil(grid(s.z + radius)), 1, N - 2)
      const c = cos(s.rotation || 0),
        d = sin(s.rotation || 0)
      const farGate = s.type === 'gate' && Math.max(Math.abs(s.x), Math.abs(s.z)) > SHELF
      const opening = farGate ? this.index(s.x, s.z) : -1
      if (farGate) {
        // A small arch may be narrower than two coarse cells. Keep at least
        // one open cell between the nearest samples of its two supports.
        const x = AXIS[opening % N],
          z = AXIS[Math.floor(opening / N)]
        for (const side of [1, -1]) {
          const foot = this.index(s.x + side * c * 0.785 * size, s.z - side * d * 0.785 * size)
          const nearest = this.index(x + side * c * FAR_STEP, z - side * d * FAR_STEP)
          this.barrier[foot === opening ? nearest : foot] = 1
        }
      }
      for (let j = z0; j <= z1; j++)
        for (let i = x0; i <= x1; i++) {
          const x = AXIS[i] - s.x,
            z = AXIS[j] - s.z
          const u = Math.abs(x * c - z * d) / size,
            v = Math.abs(z * c + x * d) / size
          // A thin or angled sluice must cover a connected line on coarse sand.
          // Project half a cell onto its normal to catch gaps between samples.
          const cellX = Math.max(edge[i - 1], edge[i]),
            cellZ = Math.max(edge[j - 1], edge[j])
          const halfCell = 0.51 * (Math.abs(d) * cellX + Math.abs(c) * cellZ)
          const halfAlong = 0.51 * (Math.abs(c) * cellX + Math.abs(d) * cellZ)
          const solid = wall
            ? u * size <= Math.max(s.length / 2, halfAlong) &&
              v * size <= Math.max(halfCell, (s.type === 'sluice' ? 0.1 : 0.42) * size)
            : s.type === 'tower'
              ? u * u + v * v < 0.75
              : s.type === 'gate'
                ? u >= 0.53 && u <= 1.04 && v < 0.43
                : u >= 0.39 && u < 1.24 && v < 1
          if (solid && j * N + i !== opening) this.barrier[j * N + i] = 1
        }
    }
  }

  flood(tide, dt, erode = true) {
    const { h, wet, base, water, reach, queue } = this
    reach.fill(0)
    // Seed a new map or a legacy save by filling connected low ground
    // from the boundary. During play, Flow advances the actual depths.
    let end = 0
    for (let i = 0; i < N; i++) {
      for (const k of [i, count - 1 - i, i * N, i * N + N - 1]) {
        if (reach[k] || h[k] >= tide || this.barrier[k]) continue
        reach[k] = 1
        queue[end++] = k
      }
    }
    for (let p = 0; p < end; p++) {
      const k = queue[p]
      for (let j = 0; j < 4; j++) {
        const q = k + offsets[j]
        if ((j === 0 && q % N === 0) || (j === 1 && k % N === 0)) continue
        if (reach[q] === 0 && h[q] < tide && !this.barrier[q]) {
          queue[end++] = q
          reach[q] = 1
        }
      }
    }
    let changed = false
    for (let k = 0; k < count; k++) {
      let level = DRY
      const z = AXIS[Math.floor(k / N)]
      if (this.coast === 3 && z > mouthZ && h[k] < riverLevel(z) && !this.barrier[k])
        level = Math.max(tide, riverLevel(z))
      else if (reach[k]) level = tide
      else if (!this.barrier[k] && water[k] > h[k]) level = water[k] - dt * 0.0018
      water[k] = level
      const soaked = level > h[k]
      wet[k] = soaked ? 1 : Math.max(0, wet[k] - dt * 0.046)
      if (erode && dt && soaked && h[k] > base[k] + 0.005 && h[k] > tide - 0.24) {
        h[k] = Math.max(base[k], h[k] - 0.012 * dt)
        changed = true
      }
    }
    return changed
  }

  weather(dt, flow, erode, dusk) {
    let changed = false
    const { wet, h, base, packed } = this
    for (let k = 0; k < count; k++) {
      const depth = flow.depth[k]
      if (depth < 0.005) {
        if (wet[k] > 0) wet[k] = Math.max(0, wet[k] - dt * (dusk ? 0.012 : 0.036))
        continue
      }
      wet[k] = 1
      if (erode && depth < 0.48 && h[k] > base[k] + 0.003) {
        const speed = Math.min(1.6, Math.abs(flow.vx[k]) + Math.abs(flow.vz[k]))
        h[k] = Math.max(base[k], h[k] - dt * (0.005 + 0.023 * speed) * (1 - (0.9 * packed[k]) / 255))
        changed = true
      }
    }
    return changed
  }

  // Quantize only when saving, with sparse edits to keep localStorage small.
  encode(flow) {
    const edits = [],
      pools = [],
      hard = []
    for (let i = 0; i < count; i++) {
      if (Math.abs(this.h[i] - this.base[i]) > 0.0005) edits.push(i, Math.round(this.h[i] * 1000))
      if (this.packed[i]) hard.push(i, this.packed[i])
      if (!flow && !this.reach[i] && this.water[i] > this.h[i]) pools.push(i, Math.round(this.water[i] * 1000))
    }
    const result = { gridSize: N, coast: this.coast, edits, pools }
    if (hard.length) result.hard = hard
    if (flow) result.liquid = encodeDepth(flow.depth)
    return result
  }

  decode({ coast, edits, pools = [], items = [], tideTime = 0, liquid, hard = [], gridSize = LEGACY_SIZE }) {
    this.reset(coast)
    restorePairs(this.h, edits, gridSize, 1000)
    restorePairs(this.packed, hard, gridSize, 1)
    this.setStructures(items)
    if (!liquid || gridSize !== N) {
      // Initialise the new outer ocean before overlaying the saved inner depths.
      this.water.fill(DRY)
      restorePairs(this.water, pools, gridSize, 1000)
      this.flood(tideAt(tideTime), 0)
    }
    if (liquid) restoreDepth(this, liquid, gridSize)
  }
}
