import * as T from 'three'
import { AXIS, HALF, N, grid, width } from './grid.js'
import { makeModel } from './workshop-models.js'

const { abs, sin, cos, min, max } = Math
export const spanTypes = new Set([
  'flume',
  'pump',
  'stoneDam',
  'pileDam',
  'bagDam',
  'archBridge',
  'path',
  'fence',
])
export const workshopTypes = new Set([
  ...spanTypes,
  'waterwheel',
  'gauge',
  'stairs',
  'spiral',
  'lighthouse',
  'windmill',
  'mold',
  'campfire',
  'hammock',
])

// Sample the two ends in world space. The same hose can cross both changes
// of grid resolution, so transfers must be measured in volume, not depth.
function port(s, side) {
  const offset = (side * s.length) / 2
  const x = s.x + cos(s.rotation || 0) * offset
  const z = s.z - sin(s.rotation || 0) * offset
  if (max(abs(x), abs(z)) > HALF) return null
  const a = Math.round(grid(x)),
    b = Math.round(grid(z))
  const center = b * N + a
  const radius = min(s.length * 0.4, 0.34 * (s.size || 1))
  const cells = []
  for (let j = Math.ceil(grid(z - radius)); j <= grid(z + radius); j++) {
    for (let i = Math.ceil(grid(x - radius)); i <= grid(x + radius); i++) {
      const k = j * N + i
      const weight = 1 - ((AXIS[i] - x) ** 2 + (AXIS[j] - z) ** 2) / (radius * radius)
      if (weight > 0 || k === center)
        cells.push({ k, area: width[i] * width[j], weight: max(0.1, weight), share: 0 })
    }
  }
  if (!cells.length) cells.push({ k: center, area: width[a] * width[b], weight: 1, share: 0 })
  return { center, cells }
}

function convey(o, state, flow, dt) {
  const s = o.userData.spec
  if (s.enabled === false || !(dt > 0)) return 0
  const {
    depth,
    beach: { h, barrier },
  } = flow
  const { inlet, outlet } = state
  if (!inlet || !outlet || inlet.center === outlet.center || barrier[inlet.center] || barrier[outlet.center])
    return 0
  const pump = s.type === 'pump',
    size = s.size || 1
  let available = 0,
    head = 0
  for (const cell of inlet.cells) {
    const k = cell.k
    cell.share = barrier[k] ? 0 : depth[k] * cell.weight
    const volume = cell.share * cell.area
    head += (h[k] + depth[k]) * volume
    available += volume
  }
  if (!available) return 0
  // The flume's scoop feeds a downhill run. A powered pump can lift water
  // above the intake. A flooded outlet stalls both without reversing flow.
  head = head / available + (pump ? 2.5 * size : 0)
  let capacity = 0,
    receivingArea = 0
  for (const cell of outlet.cells) {
    const k = cell.k
    const room = min(5.5, head - h[k]) - depth[k]
    cell.share = barrier[k] ? 0 : max(0, room) * cell.weight
    capacity += cell.share * cell.area
    if (cell.share > 0) receivingArea += cell.weight * cell.area
  }
  if (!capacity) return 0
  // The receiving patch can be much larger than a nearly dry intake.
  // Share the remaining head between the two rather than draining the
  // small patch below the destination in a single step.
  const drop = capacity / receivingArea
  available = 0
  for (const cell of inlet.cells) {
    cell.share = min(cell.share, drop * cell.weight)
    available += cell.share * cell.area
  }
  const balance = (available * capacity) / (available + capacity)
  const volume = min((pump ? 0.48 : 0.33) * size * size * dt, balance)
  for (const c of inlet.cells) depth[c.k] = max(0, depth[c.k] - c.share * (volume / available))
  for (const c of outlet.cells) depth[c.k] += c.share * (volume / capacity)
  return volume / dt
}

function spinWheel(o, rotor, flow, dt) {
  const { beach, vx, vz } = flow
  const { x, y, z } = o.position
  const size = o.scale.x
  const c = cos(o.rotation.y),
    d = sin(o.rotation.y)
  // Only submerged paddles take up momentum, and only from the component
  // perpendicular to the axle. Sample across the blade to soften bank edges.
  let target = 0
  for (let i = -1; i <= 1; i++) {
    const k = beach.index(x + c * i * 0.3 * size, z - d * i * 0.3 * size)
    const immersion = (beach.water[k] - y) / size + 0.46
    const contact = max(0, min(1, immersion / 0.32, (2.05 - immersion) / 0.51))
    target -= ((vx[k] * d + vz[k] * c) * contact) / (3 * 0.93 * size)
  }
  const drag = abs(target) > abs(o.userData.speed) ? 2.8 : 1.55
  const speed = T.MathUtils.damp(o.userData.speed, target, drag, dt)
  o.userData.speed = abs(speed) < 0.0001 ? 0 : speed
  rotor.rotation.x += o.userData.speed * dt
}

function animateConduit(o, state, flow, dt, clock) {
  const { spec: s, flowRate } = o.userData
  const { rotor, lever, stream, current, ripples } = state
  lever.rotation.z = s.enabled === false ? 1.2 : -0.55
  const rate = s.enabled === false ? 0 : min(1, flowRate / (0.23 * o.scale.x ** 2))
  rotor.rotation.z -= dt * rate * 4
  if (current) {
    current.visible = ripples.visible = rate > 0.002
    ripples.position.x = (clock * 1.7) % 0.54
    ripples.position.y = (-ripples.position.x * 0.18 * o.scale.x) / s.length
  }
  stream.visible = rate > 0.002
  if (!stream.visible) return
  const k = state.outlet.center
  const surface = flow.beach.h[k] + flow.depth[k]
  const drop = stream.position.y - (surface - o.position.y) / o.scale.y
  const thickness = Math.sqrt(rate) * (0.96 + 0.04 * sin(clock * 23))
  stream.scale.set(thickness, max(0.01, drop), thickness)
}

export function createWorkshop(sand, mobile = false) {
  const painted = new T.MeshStandardMaterial({ vertexColors: true, roughness: 0.79, side: T.DoubleSide })
  const bright = new T.MeshBasicMaterial({ vertexColors: true })
  const glow = new T.MeshBasicMaterial({
    vertexColors: true,
    blending: T.AdditiveBlending,
    transparent: true,
    depthWrite: false,
    side: T.DoubleSide,
  })
  const materials = { painted, bright, glow, sand: sand || painted }
  const templates = new Map(),
    states = new WeakMap()

  function build(s) {
    // Span geometry follows the drag exactly. Only the fixed models share
    // buffers, so dragging a long bridge never fills an unbounded cache.
    let o
    if (spanTypes.has(s.type)) o = makeModel(s, mobile, materials)
    else {
      const key = [s.type, s.type === 'mold' ? (s.variant || 0) % 3 : 0, s.deck != null].join('/')
      if (!templates.has(key)) templates.set(key, makeModel(s, mobile, materials))
      o = templates.get(key).clone()
    }
    o.name = s.type
    o.scale.setScalar(s.size || 1)
    o.userData.spec = s
    const state = {}
    for (const child of o.children) {
      state[child.name] = child
      if (child.material === glow) child.raycast = () => {}
    }
    if (s.type === 'waterwheel') o.userData.speed = 0
    if (s.type === 'pump' || s.type === 'flume') {
      o.userData.flowRate = 0
      state.inlet = port(s, -1)
      state.outlet = port(s, 1)
    }
    states.set(o, state)
    return o
  }

  function release(o) {
    if (spanTypes.has(o.name)) for (const child of o.children) child.geometry.dispose()
    states.delete(o)
  }

  function transfer(objects, flow, dt) {
    for (const o of objects.children) {
      if (o.name === 'pump' || o.name === 'flume') o.userData.flowRate = convey(o, states.get(o), flow, dt)
    }
  }

  function tick(o, flow, dt, clock, night = 0, wind = 1) {
    const state = states.get(o)
    switch (o.name) {
      case 'pump':
      case 'flume':
        animateConduit(o, state, flow, dt, clock)
        break
      case 'waterwheel':
        spinWheel(o, state.rotor, flow, dt)
        break
      case 'gauge': {
        const k = flow.beach.index(o.position.x, o.position.z)
        o.userData.level = flow.depth[k]
        const y = (flow.beach.water[k] - o.position.y) / o.scale.y
        state.float.visible = o.userData.level > 0 && y > -3.5
        state.float.position.y = min(2.13, max(-3.5, y + 0.055))
        break
      }
      case 'windmill':
        state.rotor.rotation.z -= dt * max(0, min(3, wind)) * (0.86 + 0.12 * cos(clock * 1.5))
        break
      case 'lighthouse':
        state.beam.visible = night > 0.01
        state.beam.rotation.y = clock * 0.84
        state.beam.scale.setScalar(night)
        break
      case 'campfire': {
        const t = clock + o.position.x
        const k = flow.beach.index(o.position.x, o.position.z)
        const lit = flow.beach.water[k] < o.position.y + 0.2 * o.scale.y
        state.fire.visible = lit
        state.fire.scale.y = 1 + 0.12 * sin(12 * t) + 0.09 * cos(19 * t)
        state.fire.rotation.z = -0.08 * wind + 0.056 * sin(9 * t)
        state.embers.visible = lit && night > 0.01
        state.embers.scale.setScalar(night * (0.98 + 0.12 * sin(12 * t)))
        break
      }
      case 'hammock':
        state.cloth.rotation.x = 0.08 * wind * sin(1.86 * clock + o.position.z)
        break
    }
  }
  return { build, release, transfer, tick }
}
