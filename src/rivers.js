import { deltaHeight, riverLevel, riverX } from './estuary.js'

const { min, max, abs, sin, cos } = Math
function smooth(a, b, x) {
  const t = max(0, min(1, (x - a) / (b - a)))
  return t * t * (3 - 2 * t)
}
const hill = (x) => max(0, 1 - x * x) ** 2
const grade = (z) => 0.095 * max(0, min(10, z + 2)) + 0.05 * max(0, min(8, z - 8)) + 0.015 * max(0, z - 16)
const upstream = (z) => 0.69 * sin(0.24 * z) + 0.28 * sin(0.49 * z)
const falls = (z) => 1.43 * smooth(4.84, 5.16, z)
const split = (z) => 3.54 * (1 - smooth(2, 10, z))
const mill = (z) => -1.7 + 0.93 * sin(z * 0.54) + 1.7 * smooth(10, 17, z)
const mainCanal = (z) => -2.85 + 2.85 * smooth(10, 19, z)
const channel = (dx, radius, depth = 0.61) => depth * ((dx / radius) ** 2 - 1)

// Heights here are relative to the starting water surface. All channels
// are made of ordinary editable sand. Nothing holds the water in place
// after the initial fill except the terrain, the inlet and the tide.
function carve(id, x, z, center, level) {
  const dx = x - center
  const fringe = 1 - smooth(-3.8, 1.5, z)
  const ripple = 0.017 * sin(x * 2.4 + z) * sin(z * 2.6 - x) + 0.008 * cos(x * 6.5)
  const shore = 0.28 * (z + 2.35 + 0.58 * sin(x * 0.88) + 0.22 * cos(x * 2.3 + z))
  const dune = 0.54 + 0.065 * cos(z * 1.3 + x) + 0.07 * sin(x * 1.8 - z)
  let bed, bank = dune
  if (id === 4) {
    // A broken escarpment behind a deep plunge pool, narrowing at the lip.
    const pool = hill((z - 3) / 2.08)
    bed = channel(dx, 1.4 + 1.48 * pool + 0.5 * fringe + 0.12 * cos(z), 0.61 + 0.52 * pool)
    const ledge = falls(z + min(1, max(0, abs(dx) - 1.55)) * (0.53 * sin(x * 1.91) + 0.24 * cos(x * 3.3)))
    bank += max(-0.25, ledge - falls(z)) + 0.4 * hill((z - 6) / 2.3) * (0.7 + 0.3 * sin(x * 2))
  } else if (id === 5) {
    // A sand tongue between two independent, separately gated outlets.
    const branch = split(z)
    const radius = 1.46 - 0.44 * min(1, branch) + 0.63 * fringe
    bed = min(channel(dx, radius), channel(dx - branch * 2, radius, 0.55))
    bank = min(dune, 0.39 + 0.08 * cos(x + z * 0.7))
  } else if (id === 6) {
    // Wide headpond pinched between two high ridges. A lower saddle on
    // the east bank carries overflow around the gate to the tailrace.
    const basin = hill((z - 8.75) / 4.05)
    const notch = hill((z - 4.4) / 1.65)
    bed = channel(dx, 1.47 + 2.15 * basin - 0.52 * notch + 0.63 * fringe, 0.61 + 0.55 * basin)
    bank += (0.78 + 0.2 * cos(1.8 * z + x)) * hill((abs(dx) - 4) / 3.25) * smooth(0, 4, z)
    const bypass = 3.15 * smooth(0.3, 3, z) * (1 - smooth(5.2, 8.5, z))
    bed = min(bed, 0.39 + 0.26 * (dx - bypass) ** 2 + 0.62 * smooth(6.2, 8.4, z))
  } else if (id === 7) {
    // A dry raised garden basin. Water has to be pumped into it before
    // the gravity-fed wooden flume can carry anything downstream.
    const pond = ((x - 3.53) / 1.98) ** 2 + ((z - 5.75) / 2.52) ** 2
    bank += 0.56 * (1 - smooth(0.8, 2.2, pond))
    bed = min(channel(dx, 1.32 + 0.17 * cos(z) + 0.86 * fringe), 0.23 + 0.95 * pond)
  } else {
    // A straight working canal plus a dry side cut. Only a short earthen
    // plug separates the headpond from the start of the second channel.
    const inlet = hill((z - 9.2) / 2.05)
    bed = channel(dx, 1.3 + 0.68 * fringe - 0.48 * hill((z - 4.86) / 3.6))
    bed = min(bed, 0.55 - 1.08 * inlet + 0.5 * max(0, abs(x) - 3.3) ** 2)
    const trench = 0.035 + 0.26 * (x - 2.85) ** 2 + 0.52 * smooth(6.35, 7.45, z)
    bed = min(bed, trench)
    bank = 0.49 + 0.055 * cos(x * 1.45)
  }
  return min(4.12, level + min(shore, bank, bed) + ripple)
}

function profile(id, center, level, view, chest) {
  return { center, level, height: (x, z) => carve(id, x, z, center(z), level(z)), view, chest }
}

export const rivers = {
  3: { height: deltaHeight, center: riverX, level: riverLevel, chest: [3.37, 8.38] },
  4: profile(4, upstream, (z) => 0.75 * grade(z) + falls(z),
    { x: 0.4, y: 1.38, z: 5.54, yaw: 2.73, pitch: 0.58, zoom: 0.99 }, [-4.6, 2.05]),
  5: profile(5, (z) => upstream(z) * 0.53 - split(z), grade,
    { x: 0, y: 0.95, z: 3.1, yaw: 2.96, pitch: 1.03, zoom: 0.86 }, [0.53, 2.1]),
  6: profile(6, (z) => 0.67 * cos(z * 0.64) + 0.63 * smooth(10, 15, z), grade,
    { x: 0, y: 1.24, z: 5.96, yaw: 2.16, pitch: 0.86, zoom: 0.98 }, [-4.58, 6.38]),
  7: profile(7, mill, grade,
    { x: 0.1, y: 1.21, z: 4.38, yaw: 2.61, pitch: 0.86, zoom: 1.02 }, [4.75, 1.74]),
  8: profile(8, mainCanal, grade,
    { x: 0, y: 0.78, z: 3.8, yaw: 2.72, pitch: 1.01, zoom: 0.87 }, [-5.8, 6.4]),
}
