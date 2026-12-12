import { footing } from './construction.js'

const { cos, sin } = Math

export function riverScene(beach, starter) {
  const { coast, sourceX, river } = beach
  const items = []
  const add = (type, x, z, size = 1, rotation = 0, variant = 0, extra) => {
    items.push({ type, x, z, size, rotation, variant, ...extra })
  }
  const build = (type, x, z, size = 1, rotation = 0, extra) => {
    if (starter) items.push(footing({ type, x, z, size, rotation, variant: 0, ...extra }, beach))
  }
  const gate = (x, z, length) => build('sluice', x, z, 1, 0, { length, open: true })
  const conduit = (type, x, z, endX, endZ) =>
    build(type, (x + endX) / 2, (z + endZ) / 2, 1, Math.atan2(z - endZ, endX - x),
      { length: Math.hypot(x - endX, z - endZ), enabled: true })
  const boat = (x, z, angle) => {
    if (starter) add('boat', x, z, 1.42, angle, 0, { moored: true })
  }
  let seed = coast * 8179
  const random = () => (seed = Math.imul(seed, 16807) >>> 0) / 4294967296
  const outcrop = (x, z, size) => {
    add('rock', x, z, size, random() * 6, 1)
    add('rock', x - 0.37 * size, z - 0.18 * size, size * 0.64, random() * 6)
    add('rock', x + 0.44 * size, z + 0.2 * size, size * 0.47, random() * 6, 2)
  }
  const palm = (x, z, size, rotation) => {
    add('palm', x, z, size, rotation, items.length % 3)
    outcrop(x - 0.35, z + 0.52, size * 1.44)
    for (let j = 0; j < 6; j++) {
      const a = 2.4 * j + rotation
      add(j === 2 ? 'flower' : 'grass', x + cos(a) * 0.9, z + sin(a) * 0.85, 0.58 + random() * 0.6, a, j % 3)
    }
  }
  let stars
  if (coast === 4) {
    gate(sourceX(10.5), 10.5, 4.2)
    build('bridge', sourceX(7.25), 7.25, 0.89, 0, { length: 4.35 })
    for (const side of [-1, 1]) {
      for (let j = 0; j < 6; j++) {
        const x = sourceX(5) + side * (1.8 + j * 1.18)
        outcrop(x, 4.56 + 0.44 * sin(1.8 * x), 2.85 + 0.88 * cos(x))
      }
      outcrop(0.57 + side * 2.92, 2.38, 2.15)
      palm(0.15 + side * 4.68, 7.24, 1.04, side * 1.3)
    }
    outcrop(-0.54, 0.67, 1.79)
    palm(6.69, 1.98, 0.93, 2.48)
    palm(-6.89, 3.6, 0.94, 0.3)
    stars = [[-3.32, 1.2], [4.28, 3], [-3.01, 7.8], [3.25, 9.62], [5.16, 0.18]]
  } else if (coast === 5) {
    const left = sourceX(2)
    gate(left, 2, 3.53)
    gate(left + 7.08, 2, 3.53)
    build('archBridge', sourceX(9.8), 9.8, 1, 0, { length: 4.37 })
    palm(-0.38, 0.12, 0.81, 2.2)
    palm(6.87, 5.15, 1.06, 2.91)
    palm(-6.93, 6.9, 0.84, 1.64)
    palm(5.6, 8.51, 0.8, 0.15)
    outcrop(0.1, 5.16, 1.36)
    boat(3.83, -4.4, 1.17)
    boat(-3.22, -3.68, 2.55)
    stars = [[-0.48, 3.7], [5.85, 0.43], [-5.94, 3.48], [3.57, 7.63], [-4.61, 9.86]]
  } else if (coast === 6) {
    gate(sourceX(4.4), 4.4, 3.3)
    build('gauge', sourceX(6) - 0.59, 6)
    build('gauge', sourceX(2.65) - 0.48, 2.65)
    boat(1.21, 9.58, -1.79)
    for (let j = 0; j < 5; j++) {
      outcrop(-3.54 - 0.59 * j, 3.65 + j * 1.72, 3.1 - j * 0.15)
      outcrop(4.39 + 0.39 * j, 3.59 + j * 1.5, 2.54 + 0.44 * sin(j))
    }
    palm(-5.15, 1.22, 0.92, 0.51)
    palm(7.07, 0.32, 0.83, 3.01)
    palm(4.09, 11.76, 0.81, 0.95)
    stars = [[-2.9, 2.24], [3.9, 2.17], [-3.08, 6.56], [3.65, 7.64], [-3.58, 11.66]]
  } else if (coast === 7) {
    build('waterwheel', sourceX(3), 3, 1.26)
    build('waterwheel', sourceX(8.49), 8.49, 1.12, -0.09)
    build('windmill', -5.6, 5.65, 1.04, 2.67)
    build('bridge', sourceX(0.4), 0.4, 0.85, 0.32, { length: 4.6 })
    conduit('pump', sourceX(6.58) + 0.49, 6.58, 3.67, 6.37)
    conduit('flume', 3.51, 5.47, sourceX(2.12) + 0.62, 2.12)
    build('gauge', 4.26, 5.68)
    palm(6.79, 7.08, 0.96, 1.24)
    palm(-6.72, 9.47, 0.86, 1.71)
    palm(-5.54, 0.74, 1.05, -0.18)
    palm(5.95, 0.15, 0.76, 2.47)
    for (let i = 0; i < 12; i++) add('flower', 5.9 + random(), 3.3 + 2.55 * random(), 0.88, i, i % 3)
    stars = [[3.9, 2.31], [-4.14, 3.24], [2.28, 8.54], [-4.84, 8.23], [1.17, 0.24]]
  } else {
    gate(-2.85, 4.86, 4.04)
    build('bridge', -2.85, 0.89, 0.91, 0, { length: 4 })
    build('gauge', -3.43, 6.37)
    if (starter) {
      for (const x of [1.57, 4.13]) add('flag', x, 7.44, 1.26, 0.31)
      add('wood', -2.92, 3.12, 1.24, 0.45)
    }
    palm(6.9, 8.71, 0.97, 0.4)
    palm(-7.58, 2.42, 1.09, 2.24)
    palm(6.14, 0.79, 0.84, 1.3)
    boat(0.01, 9.16, 1.25)
    stars = [[-5.61, 2], [0.08, 3.28], [5.76, 5.9], [-0.43, 6.69], [4.86, 9.79]]
  }
  // Leave play areas clear. Place reeds at the actual wet/dry boundary.
  for (let i = 0; i < 132; i++) {
    const x = 20 * random() - 10, z = 15 * random() - 2
    const bank = beach.height(x, z) - river.level(z)
    if (bank < -0.06 || items.some((o) => Math.hypot(x - o.x, z - o.z) < 0.56)) continue
    add(bank < 0.14 ? 'reeds' : i % 8 === 0 ? 'shell' : i % 4 ? 'pebbles' : 'grass',
      x, z, 0.34 + 0.56 * random(), random() * 6, i % 3)
  }
  for (const [x, z] of [[-6.6, -3.67], [5.44, -4.12], [7.72, -5.4]]) outcrop(x, z, 2.24 + random())
  add('crab', -5.49, -0.46, 1.16, 1.87)
  stars.forEach(([x, z], i) => add('star', x, z, 1.14, 0.58 * i, 0, { treasure: true }))
  return items
}
