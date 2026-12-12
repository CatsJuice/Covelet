import { workshopTypes } from './workshop.js'
import { AXIS, grid, N } from './grid.js'

export const sandBuildings = new Set([
  'keep',
  'tower',
  'gate',
  'wall',
  'stairs',
  'spiral',
  'mold',
  'windmill',
  'lighthouse',
])
export const stackable = new Set([...sandBuildings, 'flag', 'shell', 'flower', 'star', 'campfire', 'fence'])

// Only buildings and waterworks need a raised deck. Placing decor in a
// flooded area should leave the bed and the space above it unobstructed.
const deckTypes = new Set([
  ...sandBuildings,
  'bridge',
  'archBridge',
  'sluice',
  'waterwheel',
  'gauge',
  'flume',
  'pump',
  'stoneDam',
  'pileDam',
  'bagDam',
])
const usesDeck = (s) => !s.support && deckTypes.has(s.type)

export const matchesSupport = (s, parent) =>
  s &&
  s.type === parent.type &&
  s.x === parent.x &&
  s.z === parent.z &&
  s.rotation === parent.rotation &&
  (s.tier || 0) === (parent.tier || 0)

function reference({ type, x, z, size, rotation, length, tier }) {
  return { type, x, z, size, rotation, length, tier }
}

// One flat reference per floor, even for a tower with many storeys.
export function onRoof(spec, hit, point) {
  const parent = hit.userData.spec
  if (!stackable.has(spec.type) || !sandBuildings.has(parent.type) || point.y < hit.position.y + 0.18) return
  spec.support = reference(parent)
  spec.tier = (parent.tier || 0) + 1
  spec.lift = point.y - hit.position.y - 0.035
  spec.x = point.x
  spec.z = point.z
}

// A copied tower needs a new foundation even when the original stood on dry land.
export function footing(s, beach) {
  delete s.deck
  if (!usesDeck(s)) return s
  const water = beach.water[beach.index(s.x, s.z)]
  if (['flume', 'pump'].includes(s.type)) {
    const surface = (x, z) => Math.max(beach.height(x, z), beach.water[beach.index(x, z)])
    const dx = (Math.cos(s.rotation) * s.length) / 2,
      dz = (-Math.sin(s.rotation) * s.length) / 2
    s.deck = Math.max(surface(s.x, s.z), surface(s.x + dx, s.z + dz), surface(s.x - dx, s.z - dz)) + 0.08
  } else if (water > beach.foundation(s) + 0.02) {
    s.deck = workshopTypes.has(s.type) ? water + 0.08 : Math.max(0.22, water + 0.16)
  }
  return s
}

export function rebase(s, parent, beach) {
  const copy = { ...s }
  if (parent) {
    copy.support = reference(parent)
    copy.tier = (parent.tier || 0) + 1
  } else {
    delete copy.support
    delete copy.tier
    delete copy.lift
  }
  return footing(copy, beach)
}

// Store original soil *under* the building. A slope present on placement
// is safe. Only losing the material that used to bear weight causes a slip.
function samples(s, beach, visit) {
  const span = s.type === 'wall' || s.type === 'gate'
  const r = (s.type === 'keep' ? 1.45 : 0.87) * (s.size || 1)
  const c = Math.cos(s.rotation),
    d = Math.sin(s.rotation)
  for (let i = 0; i < 9; i++) {
    const a = (i % 3) - 1,
      b = Math.floor(i / 3) - 1
    const u = a * (span ? (s.length || 2 * r) * 0.46 : r * (b ? 0.71 : 1))
    const v = b * (span ? 0.44 * (s.size || 1) : r * (a ? 0.71 : 1))
    const x = c * u + d * v,
      z = c * v - d * u
    visit(i, beach.height(s.x + x, s.z + z), x, z)
  }
}
export function grounded(s, beach) {
  // Saves, blueprints and undo can still contain the old prop platforms.
  // Never mutate the saved spec or recalculate a building's original deck.
  if (s.deck != null && !usesDeck(s)) {
    s = { ...s }
    delete s.deck
  }
  if (s.support) return s.tier ? s : { ...s, tier: 1 }
  if (!sandBuildings.has(s.type) || s.soil) return s
  const soil = []
  samples(s, beach, (i, h) => {
    soil[i] = Math.round(h * 1000)
  })
  return { ...s, soil }
}

export function undermined(s, beach) {
  let lost = 0,
    x = 0,
    z = 0
  const resistance = s.fortified ? 0.88 : 0.49
  samples(s, beach, (i, h, dx, dz) => {
    const drop = Math.max(0, Math.min(1, (s.soil[i] / 1000 - h - 0.06) / resistance))
    lost += drop
    x += drop * dx
    z += drop * dz
  })
  return { lost: lost / 9, angle: Math.atan2(z, x) }
}

export function reinforce(s, beach) {
  const radius = (s.type === 'keep' ? 1.87 : 1.3) * (s.size || 1)
  const half = (s.length || 0) / 2
  const c = Math.cos(s.rotation),
    d = Math.sin(s.rotation)
  const reach = half + radius
  for (let j = Math.floor(grid(s.z - reach)); j <= grid(s.z + reach); j++) {
    for (let i = Math.floor(grid(s.x - reach)); i <= grid(s.x + reach); i++) {
      const x = AXIS[i] - s.x,
        z = AXIS[j] - s.z
      if (Math.hypot(Math.max(0, Math.abs(x * c - z * d) - half), x * d + z * c) > radius) continue
      const k = j * N + i
      beach.packed[k] = 255
      beach.wet[k] = 1
    }
  }
  return { ...s, fortified: true }
}

export function pivot(specs) {
  const x = specs.map((s) => s.x),
    z = specs.map((s) => s.z)
  return { x: (Math.min(...x) + Math.max(...x)) / 2, z: (Math.min(...z) + Math.max(...z)) / 2 }
}

export function transformGroup(specs, point, angle, beach) {
  const center = pivot(specs)
  const c = Math.cos(angle),
    d = Math.sin(angle)
  const result = []
  for (const s of specs) {
    const dx = s.x - center.x,
      dz = s.z - center.z
    const x = point.x + dx * c + dz * d,
      z = point.z + dz * c - dx * d
    const copy = { ...s, x, z, rotation: (s.rotation || 0) + angle }
    delete copy.soil
    const parent = s.support && result[specs.findIndex((p) => matchesSupport(s.support, p))]
    result.push(rebase(copy, parent, beach))
  }
  return result
}
