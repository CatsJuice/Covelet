const { abs, min, max, hypot, sin, cos } = Math

// Positive distances are inland. Roll the top of each bank into a flat,
// buildable patch but leave enough slope below sea level to show the tide.
const oval = (x, z, a, b) => min(a, b) * (1 - hypot(x / a, z / b))
function bank(d) {
  if (d < 0) return d * (0.26 - 0.028 * d)
  const t = min(1, d * 0.53)
  return 0.52 * t * (2 - t)
}

function lagoon(x, z, bend) {
  const outer = oval(x, z, 10.3, 7.5) + bend + 0.48 * sin(x * 0.72 + z)
  const lake = oval(x - 0.45, z + 0.14, 6.45, 4.26) - 0.52 * bend
  // One deep pass through the near rim feeds the lagoon. A gently rising
  // shelf beside the pass stays shallow enough to see the rocks below.
  const pass = min(z - 2, 1.17 - abs(x + 0.34 * z + 0.43 * sin(z)))
  const rim = bank(min(outer, -lake, -pass))
  const shelf = -0.19 - 0.043 * ((x + 3.75) ** 2 + (z - 0.46) ** 2)
  return max(rim, shelf)
}

function sandbars(x, z, bend) {
  const d = max(
    oval(x + 7.2, z + 1.1, 3.55, 4.18),
    oval(x, z - 1.65, 2.01, 2.35),
    oval(x - 6.72, z + 0.45, 2.97, 3.46),
  )
  // Tide height is about ±0.12. The sand ridge only just breaks the
  // surface at mean tide, so both saddles disappear at high water.
  const spine = 0.29 + 1.39 * cos(0.52 * x) + 0.24 * sin(1.26 * x)
  const ridge = 0.032 + 0.024 * sin(x * 1.31) - 0.124 * (z - spine) ** 2 - max(0, abs(x) - 7)
  // A shallow sill on the south side fills the natural pool at startup
  // and lets the surrounding sand emerge without draining the whole pool.
  const pool = oval(x + 7.18, z - 0.55, 1.51, 1.23)
  const sill = max(-0.052, abs(x + 7.4 + 0.3 * cos(2 * z)) - 0.41, 0.4 - z)
  return min(max(bank(d + bend), ridge), -pool * 0.48, sill)
}

function harbour(x, z, bend) {
  const headland = oval(x - 0.64, z + 2.62, 10.12, 5.55)
  const inlet = oval(x + 0.28, z - 2.05, 5.1, 5.28)
  const cape = oval(x - 6.97, z - 0.65, 3.08, 3.85)
  const rock = oval(x + 4.89, z - 2.45, 2.2, 1.91)
  return bank(max(min(headland, -inlet, -z - 1.14), cape, rock) + bend)
}

const terrain = [lagoon, sandbars, harbour]
export function islandHeight(x, z, coast) {
  if (max(abs(x), abs(z)) > 19) return -1.8
  const bend = 0.24 * sin(x * 1.34 + z * 0.42) + 0.18 * cos(z * 1.76 - x) + 0.08 * sin(x * 3.76 + z * 2.98)
  const h = terrain[coast - 9](x, z, bend)
  return max(-1.8, h + 0.014 * sin(z * 3.1 + x * 1.2) * cos(x * 4.34 - z * 0.55))
}

export const islandViews = [
  { yaw: 0.19, pitch: 1.01, x: 0, y: 0.53, z: 0.72, zoom: 0.76 },
  { yaw: -0.22, pitch: 0.91, x: 0, y: 0.55, z: 0.32, zoom: 0.84 },
  { yaw: 0.24, pitch: 0.69, x: 0.36, y: 1.07, z: 0.3, zoom: 0.87 },
]
export const islandChests = [[-7.32, -1.83], [-0.88, 1.35], [2.59, -5.21]]

export function islandScene(beach, starter) {
  const items = []
  const add = (type, x, z, size = 1, rotation = 0, variant = 0, extra) =>
    items.push({ type, x, z, size, rotation, variant, ...extra })
  const boat = (x, z, a, v) => add('boat', x, z, 1.72, a, v, { moored: true })
  const rocks = (x, z, scale, a) => {
    add('rock', x, z, scale, a, 1)
    add('rock', x + 0.46 * scale * cos(a), z + 0.46 * scale * sin(a), scale * 0.61, -a)
  }
  const grove = (x, z, size, a) => {
    add('palm', x, z, size, a, items.length % 3)
    for (let i = 0; i < 5; i++) {
      const u = x + 0.86 * cos(a + 2.4 * i), v = z + 0.78 * sin(a + 2.4 * i)
      if (beach.height(u, v) > 0.04)
        add(i === 0 ? 'rock' : i === 3 ? 'flower' : 'grass', u, v, i ? 0.78 : 1.48, a + i, i % 3)
    }
  }
  const stars = (points) => points.forEach(([x, z], i) => add('star', x, z, 1.16, i * 0.62, 0, { treasure: true }))
  if (beach.coast === 9) {
    grove(-7.98, -0.08, 1.1, 1.62)
    grove(-6.61, -3.98, 0.8, 2.3)
    grove(1.14, -5.85, 0.97, -1.42)
    grove(2.56, -5.69, 0.78, 1.8)
    grove(7.77, 2.1, 1.03, -0.32)
    grove(6.36, 3.53, 0.7, 1.32)
    rocks(-4.16, 0.83, 2.41, 0.76)
    rocks(-3.37, 2.72, 1.47, 0.15)
    rocks(-5.45, 5.84, 2.14, 2.76)
    rocks(0.21, 6.33, 1.37, 1.84)
    rocks(6.12, -2.06, 1.7, 0.33)
    add('reeds', -5.36, 1.79, 1.22, 0.71)
    add('reeds', -5.08, 2.48, 0.78, 0.51, 2)
    add('crab', 3.58, 4.49)
    add('wood', -3.38, -4.07, 1.31, -0.36)
    stars([[-6.54, 3.56], [-4.96, -4.86], [4.87, -4.07], [8.47, -0.52], [1.52, 5.03]])
    if (starter) {
      boat(1.27, 0.21, -1.05, 0)
      add('umbrella', 4.39, 4.89, 0.99, 0.76, 1)
    }
  } else if (beach.coast === 10) {
    grove(-8.75, -2.27, 1.13, -0.3)
    grove(-6.98, -3.21, 0.78, 1.84)
    grove(0.68, 1.96, 0.79, -1.84)
    grove(7.67, -1.32, 1.06, 2.11)
    grove(6.89, -2.17, 0.71, -0.3)
    rocks(-8.68, 1.18, 1.68, 2.02)
    rocks(-6.38, 1.63, 1.17, -0.42)
    rocks(1.28, 3.61, 1.49, 0.28)
    rocks(7.73, 2.91, 2.32, -1.51)
    add('reeds', -8.42, -0.27, 0.84, 0.32)
    add('reeds', -7.93, -0.61, 1.07, -1.13, 1)
    add('crab', -5.21, 0.41)
    add('crab', 5.45, 1.07, 0.89, 0.44)
    add('wood', 2.94, 0.14, 0.93, 0.31)
    stars([[-9.25, -0.42], [-5.34, -2.28], [-0.73, 2.89], [5.53, -1.42], [6.79, 1.27]])
    if (starter) {
      add('gauge', -3.22, 1.36, 0.92, 0.03)
      add('umbrella', 6.47, 0.03, 0.85, 0.77, 2)
    }
  } else {
    grove(-6.64, -3.95, 1.01, -1.02)
    grove(-1.38, -6.19, 0.86, -0.66)
    grove(5.37, -4.93, 1.14, 1.77)
    grove(8.48, -2.26, 0.87, 2.13)
    grove(8.77, 1.46, 1.04, -2.08)
    rocks(-6.41, 3.23, 2.38, 2.07)
    rocks(-4.73, 4.41, 1.67, -2.91)
    rocks(6.04, 4.01, 2.22, 2.24)
    rocks(-2.21, -2.48, 1.47, -2.66)
    add('crab', 3.05, -3.26)
    add('wood', 0.12, -3.86, 1.38, 0.11)
    stars([[-5.68, 1.54], [-6.18, -2.41], [-2.3, -4.77], [4.75, -3.04], [7.17, 2.85]])
    if (starter) {
      add('lighthouse', -4.89, 2.63, 1.13, 0.71)
      add('bridge', -4.88, -0.71, 1, Math.PI / 2, 1, { length: 4.42 })
      add('stoneDam', -2.31, 3.59, 0.68, -0.31, 0, { length: 3.24, deck: 0.05 })
      add('stoneDam', 4.26, 3.36, 0.68, 0.48, 0, { length: 3.68, deck: 0.05 })
      boat(-0.98, 0.71, 0.94, 2)
      boat(2.18, -0.56, 1.76, 0)
      add('campfire', 6.44, 0.89, 1.19)
      add('hammock', 6.4, -1.06, 0.9, -0.19)
      add('fence', 7.13, -2.44, 0.91, -0.46, 0, { length: 2.1 })
    }
  }
  // Dress the strand deterministically without burying a star or the camp.
  let seed = 5321 + beach.coast
  const rand = () => (seed = Math.imul(seed, 16807) >>> 0) / 4294967296
  const [cx, cz] = islandChests[beach.coast - 9]
  for (let i = 0; i < 162; i++) {
    const x = rand() * 21 - 10.5, z = rand() * 15 - 7.5
    const h = beach.height(x, z)
    if (h < -0.11 || h > 0.45 || hypot(cx - x, cz - z) < 0.7) continue
    if (items.some((s) => hypot(s.x - x, s.z - z) < 0.49 * s.size + 0.15)) continue
    add(i % 3 ? 'pebbles' : 'shell', x, z, 0.47 + 0.57 * rand(), rand() * 6.28, Math.floor(i / 3) % 3)
  }
  return items
}
