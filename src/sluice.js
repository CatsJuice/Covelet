import * as T from 'three'
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js'
import { mergeVertices } from 'three/addons/utils/BufferGeometryUtils.js'

const { sin, cos, PI } = Math
const teal = 0x206361,
  deep = 0x1b4547,
  brass = 0xefaf53,
  red = 0xec4434
const timber = 0xb77139,
  grain = 0x91502d
const cube = new T.BoxGeometry()
const bevel = new RoundedBoxGeometry(1, 1, 1, 1, 0.1)
bevel.deleteAttribute('uv')
const rounded = mergeVertices(bevel)
const cylinder = new T.CylinderGeometry(1, 1, 1, 16)
const hex = new T.CylinderGeometry(1, 1, 1, 6)
const screw = new T.CatmullRomCurve3(
  Array.from(
    { length: 145 },
    (_, i) => new T.Vector3(0.069 * cos((i * PI) / 6), 0.61 + i * 0.015, 0.069 * sin((i * PI) / 6)),
  ),
)
const fittings = new Map()
function wheelParts(mobile) {
  if (!fittings.has(mobile)) {
    fittings.set(mobile, {
      rim: new T.TorusGeometry(0.55, 0.073, mobile ? 6 : 10, mobile ? 24 : 48).rotateX(PI / 2),
      thread: new T.TubeGeometry(screw, mobile ? 72 : 180, 0.014, mobile ? 3 : 5),
    })
  }
  return fittings.get(mobile)
}

// Bake the fittings into the rigid body they move with. Keep the bevel radius
// independent of plank length, even for a gate across a very wide channel.
class Parts {
  constructor(mobile) {
    this.mobile = mobile
  }

  positions = []
  normals = []
  colors = []
  indices = []

  add(shape, color, x, y, z, w = 1, h = 1, d = 1, radius = 0, rotation) {
    const offset = this.positions.length / 3
    const { position, normal } = shape.attributes
    const p = new T.Vector3(),
      n = new T.Vector3(),
      c = new T.Color(color)
    for (let i = 0; i < position.count; i++) {
      p.fromBufferAttribute(position, i)
      n.fromBufferAttribute(normal, i)
      if (radius) {
        p.set(
          Math.sign(p.x) * (w / 2 - radius),
          Math.sign(p.y) * (h / 2 - radius),
          Math.sign(p.z) * (d / 2 - radius),
        ).addScaledVector(n, radius)
      } else p.set(p.x * w, p.y * h, p.z * d)
      if (rotation) {
        p.applyEuler(rotation)
        n.applyEuler(rotation)
      }
      this.positions.push(x + p.x, y + p.y, z + p.z)
      this.normals.push(n.x, n.y, n.z)
      this.colors.push(c.r, c.g, c.b)
    }
    for (const index of shape.index.array) this.indices.push(offset + index)
  }

  box(color, x, y, z, w, h, d, radius = 0, rotZ = 0) {
    if (this.mobile && radius < 0.03) radius = 0
    this.add(radius ? rounded : cube, color, x, y, z, w, h, d, radius, rotZ && new T.Euler(0, 0, rotZ))
  }

  rod(color, x, y, z, r, h, bolt = false, rotX = 0) {
    this.add(bolt ? hex : cylinder, color, x, y, z, r, h, r, 0, rotX && new T.Euler(rotX, 0, 0))
  }

  mesh(name, metalness = 0.06) {
    const geo = new T.BufferGeometry()
    geo.setAttribute('position', new T.Float32BufferAttribute(this.positions, 3))
    geo.setAttribute('normal', new T.Float32BufferAttribute(this.normals, 3))
    geo.setAttribute('color', new T.Float32BufferAttribute(this.colors, 3))
    geo.setIndex(this.indices)
    const mesh = new T.Mesh(
      geo,
      new T.MeshStandardMaterial({
        vertexColors: true,
        metalness,
        roughness: 0.78 - metalness,
      }),
    )
    mesh.name = name
    mesh.castShadow = mesh.receiveShadow = true
    return mesh
  }
}

function buildFrame(half, mobile) {
  const frame = new Parts(mobile)
  for (const side of [-1, 1]) {
    const x = half * side
    frame.box(0x774631, x, -0.8, 0, 0.39, 1.6, 0.54, 0.035)
    frame.box(timber, x, 1.47, 0, 0.37, 2.94, 0.5, 0.042)
    frame.box(deep, x, 0.09, 0, 0.57, 0.18, 0.73, 0.04)
    frame.box(teal, x, 0.26, 0, 0.46, 0.26, 0.6, 0.03)
    frame.box(brass, x, 0.37, 0, 0.47, 0.044, 0.61, 0.013)
    frame.box(teal, x, 2.95, 0, 0.46, 0.38, 0.59, 0.032)
    frame.box(0xcf9150, x, 3.16, 0, 0.38, 0.12, 0.5, 0.034)
    frame.rod(brass, x, 3.24, 0, 0.085, 0.065, true)
    for (const face of [-1, 1]) {
      // Vertical slide guides, plus fine dark streaks on the exposed timber.
      frame.box(deep, x - side * 0.204, 0.57, face * 0.18, 0.11, 4.32, 0.085)
      frame.box(grain, x + face * 0.081, 1.53, face * 0.25, 0.023, 1.65, 0.008)
      frame.box(0xce8a4d, x + side * 0.185, 1.67, face * 0.107, 0.01, 1.63, 0.031)
      for (const y of [0.25, 2.95]) frame.rod(brass, x, y, face * 0.311, 0.066, 0.064, true, PI / 2)
    }
    for (const y of [0.68, 2.44]) frame.box(0x75422c, x, y, 0, 0.4, 0.078, 0.53, 0.016)
  }
  frame.box(0xa96031, 0, 2.94, 0, 2 * half + 0.63, 0.32, 0.41, 0.032)
  frame.box(0xe09a55, 0, 3.08, 0, 2 * half + 0.65, 0.071, 0.45, 0.024)
  frame.box(teal, 0, 2.95, 0, 0.68, 0.415, 0.53, 0.042)
  for (const face of [-1, 1]) {
    for (const x of [-0.23, 0.23]) frame.rod(brass, x, 2.95, face * 0.275, 0.047, 0.053, true, PI / 2)
  }
  frame.rod(deep, 0, 3.18, 0, 0.225, 0.12)
  frame.rod(brass, 0, 3.24, 0, 0.183, 0.08)
  return frame.mesh('Sluice frame')
}

function buildPanel(half, mobile) {
  const panel = new Parts(mobile),
    width = half * 2 - 0.36
  const planks = [0x80412b, 0x95532f, 0xab6232, 0xbd763d, 0xce8844]
  panel.box(0x663924, 0, -0.6, 0, width, 1.97, 0.2)
  planks.forEach((color, i) => {
    const y = -1.4 + i * 0.4
    panel.box(color, 0, y, 0, width, 0.4, 0.26, 0.028)
    for (const face of [-1, 1]) {
      panel.box(
        new T.Color(color).multiplyScalar(0.77),
        sin(i * 8) * width * 0.16,
        y + 0.085,
        face * 0.131,
        width * 0.49,
        0.021,
        0.006,
      )
    }
  })
  for (const face of [-1, 1]) {
    const end = half - 0.36
    for (const x of [-end, 0, end]) {
      panel.box(x ? teal : deep, x, -0.6, face * 0.151, x ? 0.15 : 0.23, 1.98, 0.065, 0.017)
      for (const y of [-1.4, -0.6, 0.2]) panel.rod(brass, x, y, face * 0.189, 0.045, 0.036, true, PI / 2)
    }
    for (const side of [-1, 1]) {
      const run = end - 0.18
      panel.box(
        0x95512d,
        (side * end) / 2,
        -0.6,
        face * 0.16,
        Math.hypot(run, 1.55),
        0.15,
        0.07,
        0.016,
        side * Math.atan2(1.55, run),
      )
    }
  }
  panel.box(teal, 0, 0.33, 0, 0.45, 0.14, 0.43, 0.025)
  return panel.mesh('Sluice panel')
}

function buildWheel(mobile) {
  const { rim, thread } = wheelParts(mobile)
  const wheel = new Parts(mobile),
    y = 3.49
  // A non-rising screw turns inside the threaded pocket of the sliding gate.
  wheel.rod(0x61442d, 0, 2.02, 0, 0.069, 2.86)
  wheel.add(thread, brass, 0, 0, 0)
  wheel.rod(teal, 0, 3.41, 0, 0.124, 0.35)
  wheel.add(rim, red, 0, y, 0)
  for (let i = 0; i < 5; i++) {
    const a = (2 * PI * i) / 5
    wheel.add(
      cylinder,
      brass,
      0.31 * cos(a),
      y,
      0.31 * sin(a),
      0.041,
      0.47,
      0.041,
      0,
      new T.Euler(0, -a, -PI / 2, 'YXZ'),
    )
  }
  wheel.rod(red, 0, y, 0, 0.164, 0.141)
  wheel.rod(brass, 0, y + 0.087, 0, 0.106, 0.074, true)
  wheel.rod(0x883220, 0.55, y + 0.055, 0, 0.094, 0.155)
  wheel.rod(red, 0.55, y + 0.189, 0, 0.079, 0.21)
  wheel.rod(brass, 0.55, y + 0.296, 0, 0.052, 0.025)
  return wheel.mesh('Sluice handwheel', 0.23)
}

export function buildSluice(spec, mobile = false) {
  const half = (spec.length ?? 3) / 2
  const group = new T.Group(),
    panel = buildPanel(half, mobile),
    wheel = buildWheel(mobile)
  group.add(buildFrame(half, mobile), panel, wheel)
  let target = spec.aperture ?? Number(!!spec.open),
    phase = target
  function pose() {
    const lift = phase
    panel.position.y = 2.16 * lift
    wheel.rotation.y = -3.5 * PI * lift
  }
  group.userData.setAperture = (value) => {
    phase = target = value
    pose()
  }
  group.userData.setOpen = (open) => {
    target = open ? 1 : 0
  }
  group.userData.tick = (dt) => {
    if (phase === target || !(dt > 0)) return false
    phase += T.MathUtils.clamp(target - phase, -dt / 0.96, dt / 0.96)
    pose()
    return true
  }
  pose()
  return group
}
