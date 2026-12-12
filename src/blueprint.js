import { validCoast } from './presets.js'
import { N, HALF, MIN_HEIGHT, MAX_HEIGHT } from './grid.js'
import { restoreDepth, restoreTerrainLayers } from './storage.js'
import { matchesSupport, sandBuildings, stackable } from './construction.js'
import { workshopTypes, spanTypes } from './workshop.js'

const types = new Set([
  ...workshopTypes,
  ...sandBuildings,
  'flag',
  'boat',
  'sluice',
  'bridge',
  'chest',
  'palm',
  'umbrella',
  'star',
  'grass',
  'crab',
  'shell',
  'pebbles',
  'flower',
  'reeds',
  'wood',
  'rock',
])
export const times = ['day', 'dusk', 'night', 'glow']
export const weatherTypes = ['sun', 'rain', 'storm', 'wind']
export const maxFileSize = 20 * 1024 * 1024

export function blueprint(snapshot, { time, weather }) {
  return { format: 'Covelet/1', saved: Date.now(), time, weather, map: snapshot }
}
function check(condition) {
  if (!condition) throw new Error('无效的海滩蓝图')
}
function range(value, lo, hi) {
  check(Number.isFinite(value) && value >= lo && value <= hi)
  return value
}
function pairs(list, lo, hi) {
  check(Array.isArray(list) && list.length <= 2 * N * N && list.length % 2 === 0)
  for (let i = 0; i < list.length; i += 2) {
    check(Number.isInteger(list[i]) && Number.isInteger(list[i + 1]))
    range(list[i], 0, N * N - 1)
    range(list[i + 1], lo, hi)
  }
  return list
}
function piece(o, parent = false) {
  check(o && types.has(o.type))
  const s = {
    type: o.type,
    x: range(o.x, -HALF, HALF),
    z: range(o.z, -HALF, HALF),
    rotation: range(o.rotation ?? 0, -1e6, 1e6),
    size: range(o.size ?? 1, 0.1, 5),
  }
  if (spanTypes.has(s.type) || ['wall', 'bridge', 'sluice'].includes(s.type)) {
    s.length = range(o.length, 0.1, s.type === 'wall' ? 22 : 14)
    check(s.size >= 0.4 && s.length / s.size <= 32)
  }
  if (o.tier != null) {
    s.tier = range(o.tier, 0, 3000)
    check(Number.isInteger(s.tier))
  }
  for (const field of ['deck', 'buried', 'lift']) {
    if (o[field] !== undefined) s[field] = range(o[field], -12, 64)
  }
  if (parent) {
    check(sandBuildings.has(s.type) && !o.support)
    return s
  }
  s.variant = range(o.variant ?? 0, 0, 2)
  check(Number.isInteger(s.variant))
  if (s.type === 'chest') check(Number.isFinite(s.buried))
  if (s.type === 'sluice') s.aperture = range(o.aperture ?? Number(!!o.open), 0, 1)
  for (const field of ['enabled', 'open', 'moored', 'fortified']) {
    if (typeof o[field] === 'boolean') s[field] = o[field]
  }
  if (o.treasure) {
    check(o.type === 'star')
    s.treasure = true
  }
  if (o.support) {
    check(stackable.has(s.type) && Number.isFinite(s.lift))
    s.support = piece(o.support, true)
    s.tier ??= 1
    check(s.tier === (s.support.tier || 0) + 1)
  }
  if (o.soil) {
    check(!s.support && sandBuildings.has(o.type) && Array.isArray(o.soil) && o.soil.length === 9)
    s.soil = o.soil.map((v) => range(v, -5000, 5000))
  }
  return s
}

// Decode into scratch buffers first. Malformed data must never partially
// reset the live beach, take over a save slot or allocate arbitrary geometry.
export function readBlueprint(input) {
  if (typeof input === 'string') {
    check(input.length <= maxFileSize)
    input = JSON.parse(input)
  }
  check(input?.format === 'Covelet/1' && times.includes(input.time) && weatherTypes.includes(input.weather))
  const data = input.map
  check(data?.gridSize === N && validCoast(data.coast))
  check(Array.isArray(data.items) && data.items.length <= 3000)
  check(typeof data.liquid === 'string' && data.liquid.length <= N * N * 4)
  const scratch = new Float32Array(N * N)
  restoreDepth({ h: scratch, water: scratch, wet: new Uint8Array(N * N) }, data.liquid, N)
  check(!scratch.some((v) => !Number.isFinite(v) || v > 12))
  const items = data.items.map((o) => piece(o))
  let spans = 0
  for (const [index, item] of items.entries()) {
    if (item.length) spans += item.length / item.size
    if (item.support) check(items.some((base, i) => i < index && matchesSupport(item.support, base)))
    else check(!item.tier)
  }
  check(spans <= 6000)
  check(items.filter((s) => s.treasure).length <= 5 && items.filter((s) => s.type === 'chest').length === 1)
  const map = {
    coast: data.coast,
    gridSize: N,
    tideTime: range(data.tideTime, 0, 1e10),
    raisedEstuary: true,
    edits: pairs(data.edits, MIN_HEIGHT * 1000, MAX_HEIGHT * 1000),
    hard: pairs(data.hard ?? [], 0, 255),
    pools: [],
    liquid: data.liquid,
    items,
    hunt: true,
  }
  for (const field of ['relief', 'silt']) {
    if (data[field] == null) continue
    check(typeof data[field] === 'string' && data[field].length <= N * N * 4)
    map[field] = data[field]
  }
  restoreTerrainLayers({ h: scratch, sediment: scratch }, map)
  return { map, weather: input.weather, time: input.time }
}
