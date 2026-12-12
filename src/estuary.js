// Inlet at +Z, two exits through a sand spit at -Z.
import { starterCastle } from './castle.js'

const { sin, cos, min, max, abs } = Math
const smooth = (a, b, x) => {
  const t = min(1, max(0, (x - a) / (b - a)))
  return t * t * (3 - 2 * t)
}
export const riverX = (z) => -0.35 + 1.48 * sin(0.48 * z + 0.1) + 0.37 * sin(0.89 * z + 0.64)
const originalLevel = (z) =>
  0.42 * smooth(-2, 18, z) * 0.48 + 0.52 * 0.42 * min(1, max(0, (z + 1) / 17)) + 0.023 * max(0, z - 16)

// Lift the bed, banks and starting water together. The last reach drops
// steeply into the sea so the bed under the bridge can drain at low tide.
// Flatten the long upper reach a little to leave room to build at the inlet.
export const mouthZ = -2
export const upperReach = 13
export function riverLift(z) {
  return (
    0.12 * max(0, min(3, z) - mouthZ) +
    0.055 * max(0, min(upperReach, z) - 3) -
    0.008 * max(0, z - upperReach)
  )
}
export const riverLevel = (z) => originalLevel(z) + riverLift(z)

export function deltaHeight(x, z) {
  const bed = originalLevel(z)
  const r = riverX(z)
  const outlet = 1 - smooth(-3.7, 1.3, z)
  const bank = abs(x - r) / (1.46 + 0.15 * cos(z) + outlet * 0.73)
  const primary = bed - 0.61 + 0.625 * bank ** 1.85
  // A shallow distributary that can go dry if the course is diverted.
  const split = 1 - smooth(-3, 4.2, z)
  const sideX = r + split * (6.35 + 0.56 * sin(z * 1.8))
  const side = bed - 0.285 + 0.33 * (abs(x - sideX) / (0.81 + 0.2 * split)) ** 1.78 + 0.81 * smooth(3.1, 5, z)
  // A normally dry hollow on the east bank leads overflow toward the
  // smaller mouth. Like the rest of the sand, it can be dammed or dug out.
  const hollowX = 4.85 - 5.9 * smooth(5.5, 11.5, z) + 0.18 * sin(z)
  const hollow =
    bed + 0.055 +
    0.315 * smooth(4.5, 10, z) +
    0.09 * (x - hollowX) ** 2 +
    0.4 * smooth(10, 12, z) +
    0.56 * (1 - smooth(-3, 0, z))
  const bend = 0.29 * sin(x * 1.6 + z * 0.37) + 0.125 * sin(x * 3.13 - z * 0.47) + 0.085 * cos(z * 2.1)
  const d = z + 2.44 - 0.7 * sin(x * 0.76) - 0.33 * cos(x * 0.44) + bend
  const coast = d < 0 ? max(-1.8, d * 0.228) : (0.55 + 0.22 * bed) * smooth(-0.55, 2.62, d)
  const inland = bed + 0.56 + 0.09 * sin(x * 1.69) * sin(z * 1.07)
  const dune = (0.24 + 0.16 * cos(x * 1.43 + z)) * smooth(5, 9, abs(x)) * smooth(0, 4, z + 1.75)
  return (
    riverLift(z) +
    min(primary, side, hollow, min(inland, coast + bed) + dune) +
    0.022 * sin(x * 2.3 + z) * sin(z * 3.1 - x) +
    0.013 * sin(x * 7.1 - z * 1.3)
  )
}

export function deltaScene(beach, starter) {
  const items = []
  const at = (type, x, z, size = 1, rotation = 0, variant = 0, extra = {}) =>
    items.push({ type, x, z, size, rotation, variant, ...extra })
  let seed = 5782
  const random = () => (seed = Math.imul(seed, 16807) >>> 0) / 4294967296
  if (starter) {
    const a = 1.12,
      scale = 0.66
    for (const s of starterCastle) {
      at(
        s.type,
        -5.18 + scale * (s.x * cos(a) + s.z * sin(a)),
        3.42 + scale * (s.z * cos(a) - s.x * sin(a)),
        scale * s.size,
        s.rotation + a,
        s.variant,
        s.length ? { length: s.length * scale } : {},
      )
    }
    at('bridge', riverX(3.29), 3.29, 1, -0.16, 0, { length: 4.42 })
    at('sluice', riverX(9.2), 9.2, 1, 0.43, 0, { length: 5.2, open: true })
  }
  // Sheltered patches of plants frame the open, buildable sand.
  for (const [x, z, size, angle] of [
    [-7.35, 8.7, 1.05, 0.4],
    [-5.85, 10.4, 0.78, -1.28],
    [-9.45, 1.52, 0.84, 2.02],
    [6.7, 11.3, 0.85, -0.67],
    [9.45, 7.45, 0.7, 2.04],
    [10.93, 1.15, 0.81, -2.77],
    [-1.21, 14.1, 0.71, -1],
  ]) {
    if (beach.height(x, z) < 0.25) continue
    at('palm', x, z, size, angle, (random() * 3) | 0)
    at('rock', x + 0.36, z + 0.6, 1.75, angle)
    for (let j = 0; j < 5; j++) {
      const u = x + random() * 2.4 - 1.2,
        v = z + random() * 2.4 - 1.2
      if (beach.height(u, v) > 0.27) at('grass', u, v, 0.55 + random() * 0.66, random() * 6, j % 3)
    }
  }
  for (const [x, z] of [
    [-3.6, 7.35],
    [-2.74, 0.82],
    [2.12, 5.62],
    [2.73, 6.8],
    [3.52, 2.12],
    [6.92, -0.19],
    [-7.43, -0.21],
    [-6, 11.5],
    [6.75, 6.44],
    [-8.57, 5.3],
    [8.56, 10.23],
    [-1.21, 12.2],
    [-8, -2.3],
    [-11, 3.7],
    [10.8, 6.13],
  ]) {
    for (let i = 0; i < 7; i++) {
      const u = x + random() * 1.96 - 0.98,
        v = z + random() * 1.42 - 0.71
      if (beach.height(u, v) < riverLevel(v) - 0.03) continue
      at(
        i === 0 ? 'rock' : i < 3 ? 'reeds' : 'grass',
        u,
        v,
        (i === 0 ? 1.48 : 0.5) + random() * 0.57,
        random() * 6,
        i % 3,
      )
    }
  }
  at('umbrella', 4.95, 8.8, 0.81, 0.4, 1)
  at('boat', -0.86, -5.93, 1.45, 2.32, 0, { moored: true })
  for (const [x, z, size] of [
    [-5.88, -3.15, 2.67],
    [-5.14, -3.77, 1.82],
    [5.45, -5.54, 3.04],
    [4.71, -5.24, 1.53],
    [6.57, -6.2, 1.91],
    [-2.1, -7.16, 2.36],
    [-8.27, -6.48, 3.21],
  ]) {
    at('rock', x, z, size, random() * 5, 1)
  }
  at('crab', 3.6, 3.51, 1.03, 1.22)
  at('wood', -3.6, -0.38, 1.31, 0.85)
  at('shell', -1.03, 4.9, 1.12, 0.4)
  at('shell', 4.88, 4.32, 1.2, 1.57, 2)
  for (let i = 0; i < 120; i++) {
    const x = random() * 23 - 11.5,
      z = random() * 18 - 3.8
    const y = beach.height(x, z)
    if ((abs(x + 5.18) < 2.65 && abs(z - 3.42) < 2.9) || y < -0.22) continue
    at(i % 4 ? 'pebbles' : 'shell', x, z, 0.31 + random() * 0.54, random() * 6.28, i % 3)
  }
  const stars = [
    [-2.21, 3.82],
    [5.75, 1.94],
    [-5.93, 7.14],
    [2.12, 10.85],
    [-4.68, -1.32],
  ]
  stars.forEach(([x, z], i) => at('star', x, z, 1.18, i * 0.56, 0, { treasure: true }))
  return items
}
