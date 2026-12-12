import * as T from 'three'
import { Batch } from './beach.js'

const { PI, sin, cos, ceil, max, min } = Math
const tau = 2 * PI
const V = (x, y, z) => new T.Vector3(x, y, z)
const sides = [-1, 1]
const timber = 0xb86b38,
  oak = 0xe6a358,
  bark = 0x76402d,
  cedar = 0x915230
const teal = 0x27787a,
  deep = 0x204749,
  brass = 0xf2b454,
  red = 0xe65036,
  ivory = 0xffedc9
const stones = [0x9b9184, 0xb3aca3, 0xc5bbad, 0x999597, 0xc3aa93]
const aqua = 0x40c8da,
  foam = 0xcdfff9

// One vertex-coloured mesh per moving part. Reuse the beach kit's rounded
// primitives and duplicate the corners of boards for crisp flat normals.
const cube = new T.BoxGeometry()
class Parts extends Batch {
  box(c, x, y, z, w, h, d, rz = 0, ry = 0, rx = 0) {
    const { position } = cube.attributes
    const rot = new T.Euler(rx, ry, rz, 'YXZ')
    const start = this.positions.length / 3
    const p = V(),
      center = V(x, y, z),
      scale = V(w, h, d)
    for (let i = 0; i < position.count; i++) {
      p.fromBufferAttribute(position, i).multiply(scale).applyEuler(rot).add(center)
      this.vertex(p, c)
    }
    for (const j of cube.index.array) this.indices.push(start + j)
  }

  rail(c, x, y, u, v, z, h, d = h) {
    this.box(
      c,
      (x + u) / 2,
      (y + v) / 2,
      z,
      Math.hypot(u - x, v - y) + h * 0.16,
      h,
      d,
      Math.atan2(v - y, u - x),
    )
  }

  post(c, x, z, y0, y1, r, r1 = r, n = 10) {
    this.stem(V(x, y0, z), V(x, y1, z), r, r1, c, n)
  }

  // Three rings soften the edges of masonry and filled hessian sacks.
  block(c, x, y, z, w, h, d, bevel) {
    const a = w * 0.5,
      b = d * 0.5
    const rim = [
      [-a + bevel, -b],
      [a - bevel, -b],
      [a, -b + bevel],
      [a, b - bevel],
      [a - bevel, b],
      [-a + bevel, b],
      [-a, b - bevel],
      [-a, -b + bevel],
    ]
    let low
    for (const [dy, r] of [
      [-0.5, 0.9],
      [0.22, 1],
      [0.5, 0.87],
    ]) {
      const ring = rim.map(([u, v]) => this.vertex(V(x + u * r, y + dy * h, z + v * r), c, 0.86 + 0.31 * dy))
      if (low) this.join(low, ring)
      low = ring
    }
    for (let j = 1; j < 7; j++) this.indices.push(low[0], low[j + 1], low[j])
  }
}

function waterwheel(frame, add) {
  const rotor = new Parts(frame.mobile)
  const hub = 0.6
  for (const side of sides) {
    const x = side * 0.74
    for (const foot of sides) {
      frame.post(cedar, x, foot * 0.51, -3.7, 0.13, 0.105)
      frame.stem(V(x, 0, foot * 0.51), V(x, hub, 0), 0.098, 0.082, oak)
    }
    frame.box(timber, x, 0.07, 0, 0.24, 0.16, 1.4)
    frame.box(teal, x, hub, 0, 0.23, 0.34, 0.39)
    frame.stem(V(x, hub, 0), V(side * 0.91, hub, 0), 0.134, 0.134, brass)
    const dx = side * 0.37
    for (let j = 0; j < 12; j++) {
      const a = (tau * j) / 12,
        b = a + PI / 12
      rotor.box(j % 2 ? timber : cedar, dx, 0.831 * cos(b), 0.831 * sin(b), 0.107, 0.138, 0.49, 0, 0, b)
      if (j % 2) continue
      rotor.box(oak, dx, 0.43 * cos(a), 0.43 * sin(a), 0.091, 0.86, 0.089, 0, 0, a)
      rotor.oval(V(side * 0.434, 0.82 * cos(a), 0.82 * sin(a)), 0.025, 0.048, 0.048, brass, null, 6, 3)
    }
  }
  rotor.stem(V(-0.74, 0, 0), V(0.74, 0, 0), 0.14, 0.14, deep)
  for (let i = 0; i < 12; i++) {
    const a = (i * tau) / 12
    rotor.box(i % 2 ? 0xcc813d : oak, 0, 0.994 * cos(a), 0.994 * sin(a), 0.91, 0.248, 0.073, 0, 0, a)
    rotor.box(teal, 0, 1.112 * cos(a), 1.112 * sin(a), 0.93, 0.05, 0.09, 0, 0, a)
  }
  add('rotor', rotor, 0, hub)
}

function gauge(p, add) {
  p.box(deep, 0, -0.68, 0, 0.21, 5.94, 0.15)
  for (let j = -7; j <= 3; j++) {
    const y = 0.5 * j
    p.box(j % 2 ? red : ivory, 0, y + 0.25, 0, 0.25, 0.499, 0.165)
    for (let i = 0; i < 5; i++) {
      p.box(
        j % 2 ? ivory : deep,
        -0.083 + (i ? 0 : 0.046),
        y + i / 10 + 0.02,
        0,
        i ? 0.083 : 0.17,
        0.024,
        0.176,
      )
    }
  }
  p.box(teal, 0, 2.16, 0, 0.38, 0.29, 0.25)
  p.box(brass, 0, 2.32, 0, 0.42, 0.08, 0.28)
  const float = new Parts(p.mobile)
  float.post(0xf77b30, 0, 0, -0.079, 0.072, 0.259, 0.234, 14)
  float.post(ivory, 0, 0, -0.012, 0.024, 0.26, 0.26, 14)
  add('float', float)
}

function dam(p, type, length) {
  if (type === 'pileDam') {
    const n = ceil(length / 0.35)
    for (let i = 0; i < n; i++) {
      const x = length * ((i + 0.5) / n - 0.5)
      const y = 0.766 + 0.026 * sin(i * 12.7)
      p.post([timber, cedar, 0xa76238][i % 3], x, 0, -4.2, y, 0.186, 0.186)
      p.post(oak, x, 0, y, y + 0.042, 0.185, 0.137)
      p.post(0xd38747, x, 0, y + 0.04, y + 0.046, 0.076)
    }
    for (const side of sides) {
      p.box(bark, 0, 0.54, side * 0.167, length, 0.094, 0.073)
      p.box(bark, 0, 0.12, side * 0.167, length, 0.094, 0.073)
    }
    return
  }
  const bag = type === 'bagDam'
  const depth = bag ? 0.62 : 0.68,
    height = bag ? 0.27 : 1 / 3
  const n = ceil(length / (bag ? 0.75 : 0.89)),
    step = length / n
  const colors = bag ? [0xd9b076, 0xe6be89, 0xcda479, 0xeccc8d] : stones
  p.box(bag ? 0x917046 : 0x686266, 0, -1.74, 0, length - 0.04, 4.23, depth * 0.75)
  for (let j = -2; j < (bag ? 2 : 3); j++) {
    const shift = j % 2 === 0 ? 0 : 0.5
    for (let i = 0; i < n + shift; i++) {
      const start = max(0, i - shift),
        end = min(n, i + 1 - shift)
      const x = (step * (start + end - n)) / 2
      const y = (j + 0.5) * height
      const w = (end - start) * step
      p.block(colors[(i + j + 5) % colors.length], x, y, 0, w, height * 1.04, depth, bag ? 0.12 : 0.052)
      if (bag && j >= 0) {
        p.box(0x967449, x, y, 0, 0.028, height * 1.05, depth * 0.94)
        p.oval(V(x + w * 0.425, y + 0.03, 0), 0.076, 0.085, 0.13, 0xf0d59e, null, 6, 4)
      }
    }
  }
}

function conduit(p, add, length, pump) {
  const h = length / 2,
    outlet = pump ? 0.48 : 0.91
  const rotor = new Parts(p.mobile)
  const lever = new Parts(p.mobile)
  const stream = new Parts(p.mobile)
  lever.post(deep, 0, 0, 0, 0.262, 0.033)
  lever.oval(V(0, 0.28, 0), 0.084, 0.084, 0.084, red)
  if (pump) {
    // The blue foot is the pickup. A brass spout and chevrons mark the exit.
    p.post(teal, -h, 0, -3.7, 0.53, 0.119)
    p.post(deep, -h, 0, -0.23, 0.11, 0.19)
    p.stem(V(-h - 0.07, 0.55, 0), V(h, 0.55, 0), 0.114, 0.114, deep, 12)
    p.post(brass, h, 0, 0.41, 0.61, 0.143)
    for (const i of sides) {
      p.post(teal, i * 0.31, 0, -3.1, 0.13, 0.14)
      p.oval(V(i * 0.36, 0.52, 0), 0.25, 0.35, 0.346, deep)
      p.box(brass, i * 0.57, 0.55, 0, 0.078, 0.32, 0.32)
    }
    p.box(cedar, 0, 0.085, 0, 1.31, 0.136, 0.92)
    p.box(teal, 0, 0.53, 0, 0.8, 0.78, 0.72)
    p.box(brass, 0, 0.875, 0, 0.84, 0.09, 0.75)
    p.post(deep, -0.2, 0, 0.9, 1.22, 0.12)
    p.post(red, -0.2, 0, 1.16, 1.28, 0.17)
    for (let i = 0; i < 12; i++) {
      const a = (tau * i) / 12
      rotor.box(red, 0.301 * cos(a), 0.301 * sin(a), 0, 0.065, 0.176, 0.077, a)
      if (!(i % 4)) rotor.box(brass, 0.14 * cos(a), 0.14 * sin(a), 0, 0.312, 0.057, 0.055, a)
    }
    rotor.stem(V(0, 0, -0.11), V(0, 0, 0.073), 0.097, 0.097, red)
    add('rotor', rotor, 0, 0.515, 0.431)
    add('lever', lever, 0.22, 0.938, 0)
  } else {
    const n = max(1, ceil(length / 2.1))
    for (let i = 0; i <= n; i++) {
      const f = i / n
      const x = (length - 0.47) * (f - 0.5)
      const y = 0.89 - f * 0.18
      p.box(cedar, x, y, 0, 0.131, 0.155, 0.93)
      for (const side of sides) {
        p.post(cedar, x, side * 0.33, -3.4, y, 0.078)
        p.box(bark, x, y + 0.245, side * 0.345, 0.124, 0.423, 0.043)
      }
    }
    p.rail(cedar, -h, 1, h, 0.82, 0, 0.112, 0.65)
    for (const side of sides) {
      p.rail(timber, -h, 1.128, h, 0.948, side * 0.305, 0.322, 0.086)
      p.rail(oak, -h, 1.283, h, 1.103, side * 0.305, 0.06, 0.115)
    }
    const current = new Parts(p.mobile),
      ripples = new Parts(p.mobile)
    current.rail(aqua, -h, 1.095, h, 0.915, 0, 0.077, 0.533)
    for (let x = -h + 0.13; x < h - 0.67; x += 0.54) {
      const y = 1.051 - (x * 0.18) / length
      ripples.rail(
        foam,
        x - 0.09,
        y + 0.0162 / length,
        x + 0.09,
        y - 0.0162 / length,
        sin(x * 9) * 0.15,
        0.012,
        0.047,
      )
    }
    add('current', current, 0, 0, 0, 'bright').visible = false
    add('ripples', ripples, 0, 0, 0, 'bright').visible = false
    for (let i = 0; i < 8; i++) {
      const a = (i * PI) / 4
      rotor.box(timber, cos(a) * 0.31, sin(a) * 0.31, 0, 0.69, 0.06, 0.06, a)
      rotor.box(teal, cos(a) * 0.615, sin(a) * 0.615, 0, 0.21, 0.138, 0.48, a + 0.5)
    }
    rotor.stem(V(0, 0, -0.28), V(0, 0, 0.28), 0.095, 0.095, brass)
    for (const side of sides) {
      p.post(cedar, -h, side * 0.311, -3, 0.667, 0.067)
      p.rail(oak, -h, 0.52, -h + 0.236, 0.897, side * 0.311, 0.098)
    }
    add('rotor', rotor, -h, 0.49)
    add('lever', lever, -h + 0.23, 1.304, 0.31)
    p.box(teal, h - 0.23, 1.174, 0, 0.364, 0.085, 0.78)
  }
  // A forward-pointing arrow remains visible when the mechanism is off.
  for (const side of sides) {
    p.box(ivory, pump ? 0 : h - 0.245, pump ? 0.936 : 1.224, side * 0.085, 0.24, 0.051, 0.072, 0, side * 0.79)
  }
  stream.post(aqua, 0, 0, -1, 0, 0.066, 0.094)
  stream.post(foam, 0, 0.06, -0.91, -0.12, 0.012, 0.021)
  add('stream', stream, h, outlet, 0, 'bright').visible = false
}

function archBridge(p, length) {
  const count = max(6, ceil(length / 0.4))
  const rise = min(1.48, length * 0.22)
  const arch = (i) => 0.07 + rise * (1 - ((2 * i) / count - 1) ** 2)
  for (let i = 0; i < count; i++) {
    const x = (i / count - 0.5) * length,
      next = x + length / count
    const y = arch(i),
      v = arch(i + 1)
    p.rail(i % 2 ? ivory : 0xf3d4a5, x, y, next, v, 0, 0.12, 1.18)
    for (const side of sides) {
      const z = side * 0.54
      p.rail(stones[i % 3], x, y - 0.198, next, v - 0.198, z, 0.338, 0.216)
      p.rail(cedar, x, y + 0.39, next, v + 0.39, z, 0.076, 0.086)
      if (i % 2 === 0) p.post(timber, x, z, y + 0.015, y + 0.43, 0.053)
    }
  }
  for (const side of sides) {
    const x = side * (length / 2 - 0.1)
    p.box(stones[1], x, -1.96, 0, 0.31, 4, 1.276)
    for (const z of [-0.54, 0.54]) {
      p.box(teal, x, 0.305, z, 0.165, 0.593, 0.165)
      p.post(brass, x, z, 0.59, 0.68, 0.123, 0.091)
    }
  }
}

function steps(p, spiral) {
  if (!spiral) {
    for (let i = 0; i < 7; i++) {
      const x = 0.31 * (i - 3),
        y = (i + 1) * 0.206
      p.box(0xe5d4bd, x, (y - 0.15) / 2, 0, 0.31, y + 0.15, 1.12)
      p.block(0xfffaf1, x, y, 0, 0.355, 0.114, 1.213, 0.043)
      for (const side of sides) p.block(0xf5e7d3, x, y + 0.053, side * 0.611, 0.314, 0.31, 0.18, 0.032)
    }
    return
  }
  p.post(0xe7d2bc, 0, 0, -0.13, 2.54, 0.302, 0.22, 12)
  p.post(0xfff5e6, 0, 0, 2.49, 2.68, 0.266)
  for (let i = 0; i < 15; i++) {
    const a = (-tau * i) / 15 + 1.97,
      y = i * 0.16 + 0.079
    p.box(i % 2 ? 0xe8d2bc : 0xfff9ed, 0.561 * cos(a), y, 0.561 * sin(a), 0.835, 0.16, 0.419, 0, -a)
    p.post(0xe0c7b6, 0.927 * cos(a), 0.927 * sin(a), y - 0.073, y + 0.291, 0.13)
  }
}

function lighthouse(p, add) {
  // Taper the stripes together for a continuous wall.
  const r = (y) => 0.743 - 0.107 * y
  for (let i = 0; i < 5; i++) {
    const y = i * 0.552
    p.post(i % 2 ? red : ivory, 0, 0, y, y + 0.552, r(y), r(y + 0.552), 18)
  }
  p.post(deep, 0, 0, -0.095, 0.133, 0.812, 0.787, 16)
  p.box(teal, 0, 0.381, 0.696, 0.383, 0.633, 0.112)
  p.oval(V(0, 0.691, 0.69), 0.191, 0.18, 0.066, teal)
  p.oval(V(0.119, 0.411, 0.758), 0.036, 0.036, 0.036, brass)
  for (let i = 0; i < 3; i++) {
    const a = 1.32 * (i - 1),
      y = 1.302 + 0.49 * i
    const point = (t) => V(sin(a) * (r(y) + t), y, cos(a) * (r(y) + t))
    p.stem(point(-0.039), point(0.037), 0.158, 0.158, brass, 12)
    p.stem(point(0.037), point(0.047), 0.111, 0.111, deep, 12)
  }
  p.post(deep, 0, 0, 2.678, 2.834, 0.477, 0.749, 16)
  p.post(teal, 0, 0, 2.827, 2.92, 0.751, 0.751, 16)
  for (let i = 0; i < 12; i++) {
    const a = (i * tau) / 12,
      b = a + tau / 12
    if (i % 2 === 0) p.post(deep, 0.37 * cos(a), 0.37 * sin(a), 2.92, 3.52, 0.032)
    p.post(ivory, 0.665 * cos(a), 0.665 * sin(a), 2.89, 3.164, 0.019)
    p.stem(
      V(0.666 * cos(a), 3.157, 0.666 * sin(a)),
      V(0.666 * cos(b), 3.157, 0.666 * sin(b)),
      0.021,
      0.021,
      ivory,
    )
  }
  p.post(deep, 0, 0, 3.494, 3.564, 0.51, 0.51, 12)
  p.post(red, 0, 0, 3.558, 3.875, 0.565, 0.119, 12)
  p.post(brass, 0, 0, 3.801, 4.023, 0.044)
  p.oval(V(0, 4.025, 0), 0.085, 0.085, 0.085, brass)
  const lamp = new Parts(p.mobile),
    beam = new Parts(p.mobile)
  lamp.post(0xffe996, 0, 0, 2.959, 3.447, 0.317, 0.317, 12)
  add('lamp', lamp, 0, 0, 0, 'bright')
  beam.stem(V(0.23, 0, 0), V(6, -0.8, 0), 0.205, 1.08, 0x765a28, 14, 0)
  add('beam', beam, 0, 3.22, 0, 'glow').visible = false
}

function windmill(p, add) {
  p.post(ivory, 0, 0, -0.07, 2.29, 0.859, 0.493, 14)
  p.post(cedar, 0, 0, -0.082, 0.183, 0.902, 0.877, 14)
  p.post(teal, 0, 0, 2.256, 2.327, 0.723, 0.713, 14)
  p.post(0x32767b, 0, 0, 2.327, 2.953, 0.687, 0.08, 14)
  p.oval(V(0, 2.961, 0), 0.085, 0.085, 0.085, brass)
  p.box(cedar, 0, 0.433, 0.782, 0.417, 0.754, 0.148)
  p.box(bark, 0, 0.787, 0.816, 0.517, 0.078, 0.181)
  p.stem(V(0, 1.944, 0.35), V(0, 1.944, 0.806), 0.119, 0.119, bark)
  for (const side of sides) {
    p.box(deep, side * 0.635, 1.198, 0.124, 0.114, 0.359, 0.281)
    p.box(oak, side * 0.697, 1.198, 0.124, 0.044, 0.041, 0.298)
  }
  const rotor = new Parts(p.mobile)
  for (let i = 0; i < 4; i++) {
    const a = (i * PI) / 2 + 0.63
    const blade = (c, x, y, z, w, h, d) =>
      rotor.box(c, x * cos(a) - y * sin(a), x * sin(a) + y * cos(a), z, w, h, d, a)
    blade(cedar, 0.802, 0, 0, 1.634, 0.082, 0.095)
    blade(ivory, 1.007, 0.209, -0.047, 1.133, 0.396, 0.049)
    blade(red, 1.409, 0.21, -0.014, 0.14, 0.39, 0.027)
    for (let j = 0; j < 6; j++) blade(timber, 0.446 + j * 0.228, 0.204, 0.004, 0.037, 0.439, 0.043)
    blade(oak, 1.007, 0.409, -0.006, 1.204, 0.04, 0.043)
  }
  rotor.stem(V(0, 0, -0.11), V(0, 0, 0.11), 0.185, 0.183, teal)
  rotor.oval(V(0, 0, 0.125), 0.113, 0.113, 0.089, brass)
  add('rotor', rotor, 0, 1.944, 0.937)
}

// All three moulds use the active sand grain and tone, with darker sand
// pressed into the seams and a lighter dry crest on each relief.
function mold(p, variant) {
  const pale = 0xfff9ee,
    damp = 0xd6bfa8,
    pressed = 0x776454
  if (variant === 1) {
    // Leaping dolphin with a raised rostrum and a tapering, curved tail.
    p.oval(V(0, 0.046, 0), 1.16, 0.197, 0.601, damp, null, 18, 7)
    const spine = [V(-0.895, 0.171, 0), V(-0.638, 0.548, 0), V(-0.266, 0.801, 0), V(0.33, 0.94, 0)]
    const radius = [0.101, 0.19, 0.315, 0.354]
    for (let i = 0; i < 3; i++) {
      p.stem(spine[i], spine[i + 1], radius[i], radius[i + 1], pale, 14)
      p.oval(spine[i], radius[i], radius[i], radius[i], pale, null, 14, 7)
    }
    p.oval(spine[3], 0.419, 0.362, 0.355, pale, null, 16, 8)
    p.oval(V(0.788, 0.868, 0), 0.337, 0.112, 0.175, pale, new T.Euler(0, 0, 0.12))
    p.stem(V(-0.178, 1.011, 0), V(-0.502, 1.472, 0), 0.197, 0.026, damp)
    for (const side of sides) {
      p.oval(V(0.506, 1.009, side * 0.316), 0.048, 0.049, 0.028, pressed)
      p.oval(V(-0.154, 0.649, side * 0.36), 0.365, 0.081, 0.161, damp, new T.Euler(0, -side * 0.55, 0.404))
      p.oval(
        V(-0.939, 0.195, side * 0.215),
        0.154,
        0.079,
        0.394,
        pale,
        new T.Euler(-side * 0.308, -side * 0.548, 0),
      )
    }
  } else if (variant === 2) {
    p.oval(V(0, 0.095, 0), 0.944, 0.29, 0.829, damp, null, 16, 7)
    const n = p.mobile ? 36 : 90,
      m = p.mobile ? 8 : 14
    // A single tapering whorl joins the shell opening to its spire.
    let previous
    for (let i = 0; i <= n; i++) {
      const t = i / n,
        a = -tau * t * 3
      const r = 0.377 - 0.363 * t
      const ring = []
      for (let j = 0; j < m; j++) {
        const b = (tau * j) / m
        const radial = 0.71 * (1 - t) + r * cos(b)
        ring.push(
          p.vertex(
            V(radial * cos(a), 0.303 + t * 1.074 + r * sin(b), radial * sin(a)),
            pale,
            0.96 + 0.047 * cos(i * 2.1),
          ),
        )
      }
      if (previous) p.join(previous, ring)
      previous = ring
    }
    p.oval(V(0.71, 0.303, 0), 0.379, 0.377, 0.107, damp, null, 20, 10)
    p.oval(V(0.71, 0.303, 0.047), 0.276, 0.276, 0.073, pressed, null, 18, 10)
  } else {
    p.oval(V(0, 0.153, 0), 0.878, 0.27, 0.711, damp, null, 16, 7)
    p.oval(V(0, 0.202, 0), 0.84, 0.532, 0.687, pale, null, 16, 8)
    p.oval(V(0.919, 0.245, 0), 0.35, 0.284, 0.322, pale)
    p.oval(V(-0.879, 0.1, 0), 0.289, 0.112, 0.139, damp)
    for (const side of sides) {
      p.oval(V(1.103, 0.327, side * 0.245), 0.065, 0.063, 0.052, pressed)
      p.oval(V(0.458, 0.084, side * 0.73), 0.433, 0.145, 0.228, pale, new T.Euler(0, side * 0.693, 0))
      p.oval(V(-0.565, 0.066, side * 0.529), 0.351, 0.126, 0.214, pale, new T.Euler(0, side * 0.485, 0))
    }
    p.post(damp, 0, 0, 0.671, 0.759, 0.369, 0.274, 6)
    for (let i = 0; i < 6; i++) {
      const a = (i * PI) / 3
      p.oval(
        V(0.465 * cos(a), 0.61, 0.387 * sin(a)),
        0.226,
        0.067,
        0.156,
        damp,
        new T.Euler(0, -a, -0.412, 'YXZ'),
      )
    }
  }
}

function path(p, length) {
  const n = ceil(length / 0.54),
    step = length / n
  for (let i = 0; i < n; i++) {
    const large = 0.522 + 0.062 * sin(i * 31.1)
    const x = (i + 0.5) * step - length / 2
    for (const side of sides) {
      const w = side === 1 ? large : 0.9 - large
      p.block(
        stones[(2 * i + side + 1) % stones.length],
        x,
        -0.039,
        side * (0.467 - w / 2),
        step,
        0.216,
        w,
        0.074,
      )
    }
  }
}

function fence(p, length) {
  const n = max(1, ceil(length / 1.44))
  for (let i = 0; i <= n; i++) {
    const x = length * (i / n - 0.5)
    p.box(timber, x, 0.142, 0, 0.143, 1.33, 0.143)
    p.post(oak, x, 0, 0.805, 0.886, 0.104, 0.038, 4)
    for (const y of [0.286, 0.611]) p.oval(V(x, y, 0.155), 0.032, 0.032, 0.016, deep, null, 6, 3)
  }
  for (const y of [0.286, 0.611]) p.box(oak, 0, y, 0.105, length + 0.165, 0.118, 0.082)
}

function campfire(p, add) {
  p.post(0x523c35, 0, 0, -0.061, 0.048, 0.57, 0.541, 12)
  for (let i = 0; i < 11; i++) {
    const a = (i * tau) / 11
    p.oval(
      V(0.581 * cos(a), 0.057, 0.581 * sin(a)),
      0.166,
      0.116 + 0.035 * sin(i * 17),
      0.16,
      stones[i % 5],
      null,
      7,
      4,
    )
  }
  const fire = new Parts(p.mobile),
    glow = new Parts(p.mobile)
  for (let i = 0; i < 5; i++) {
    const a = (i * tau) / 5
    p.stem(
      V(0.441 * cos(a), 0.129, 0.441 * sin(a)),
      V(0.126 * cos(a), 0.499, 0.126 * sin(a)),
      0.096,
      0.079,
      cedar,
      7,
      bark,
    )
    p.stem(
      V(0.462 * cos(a), 0.111, 0.462 * sin(a)),
      V(0.44 * cos(a), 0.129, 0.44 * sin(a)),
      0.077,
      0.076,
      oak,
    )
    fire.stem(
      V(0.188 * cos(a), 0.331, 0.188 * sin(a)),
      V(0.268 * cos(a), 0.662 + 0.115 * sin(i * 26), 0.268 * sin(a)),
      0.138,
      0.008,
      0xffdb4e,
      7,
      0xf6471b,
    )
  }
  fire.stem(V(0, 0.206, 0), V(-0.058, 1.042, 0.061), 0.247, 0.014, 0xfffb9e, 11, 0xff9324)
  for (let i = 0; i < 5; i++)
    fire.oval(
      V(sin(i * 17) * 0.19, 0.802 + i * 0.109, cos(i * 17) * 0.174),
      0.019,
      0.042,
      0.022,
      0xffc438,
      null,
      5,
      3,
    )
  const center = glow.vertex(V(0, 0.118, 0), 0xff8b24)
  const rim = []
  for (let i = 0; i < 20; i++)
    rim.push(glow.vertex(V(1.731 * cos((i * tau) / 20), 0.017, 1.731 * sin((i * tau) / 20)), 0))
  for (let i = 0; i < rim.length; i++) glow.indices.push(center, rim[i], rim[(i + 1) % rim.length])
  add('fire', fire, 0, 0, 0, 'bright')
  add('embers', glow, 0, 0, 0, 'glow').visible = false
}

function hammock(p, add) {
  const cloth = new Parts(p.mobile)
  const stripe = [
    teal,
    0x48bbac,
    ivory,
    0xffaf46,
    red,
    ivory,
    teal,
    ivory,
    red,
    0xffaf46,
    ivory,
    0x48bbac,
    teal,
  ]
  const point = (i, j) => {
    const u = i / 8 - 1,
      v = (j / stripe.length) * 2 - 1
    return V(1.251 * u, -0.889 + 0.569 * u * u + 0.095 * v * v, v * (0.498 - u * u * 0.141))
  }
  for (let j = 0; j < stripe.length; j++) {
    let left, right
    for (let i = 0; i <= 16; i++) {
      const a = cloth.vertex(point(i, j), stripe[j]),
        b = cloth.vertex(point(i, j + 1), stripe[j])
      if (i) cloth.quad(left, right, b, a)
      left = a
      right = b
    }
  }
  for (const side of sides) {
    const end = V(side * 1.67, 0, 0)
    p.stem(V(side * 1.481, -0.31, 0), V(side * 1.703, 1.572, 0), 0.093, 0.072, timber)
    p.post(cedar, side * 1.667, 0, 1.265, 1.414, 0.101)
    for (let j = 0; j <= 4; j++)
      cloth.stem(end, point(side < 0 ? 0 : 16, (stripe.length * j) / 4), 0.014, 0.014, ivory, 5)
    cloth.stem(V(1.251 * side, -0.259, -0.391), V(1.251 * side, -0.259, 0.391), 0.03, 0.03, oak)
  }
  cloth.oval(V(-0.796, -0.511, 0), 0.227, 0.081, 0.309, ivory, new T.Euler(0, 0, -0.489))
  add('cloth', cloth, 0, 1.349)
}

export function makeModel(s, mobile, materials) {
  const o = new T.Group()
  function add(name, parts, x = 0, y = 0, z = 0, finish = 'painted') {
    const geometry = parts.geometry()
    if (finish === 'glow') {
      // Fade the light at the beam tip and firelight rim in alpha too, so
      // additive blending doesn't clip to white on pale sand at dusk.
      const { color } = geometry.attributes
      const values = new T.Float32BufferAttribute(new Float32Array(color.count * 4), 4)
      for (let i = 0; i < color.count; i++) {
        const r = color.getX(i)
        values.setXYZW(i, r, color.getY(i), color.getZ(i), r > 0 ? 0.65 : 0)
      }
      geometry.setAttribute('color', values)
    }
    const m = new T.Mesh(geometry, materials[finish])
    m.name = name
    m.position.set(x, y, z)
    m.castShadow = m.receiveShadow = finish === 'painted' || finish === 'sand'
    o.add(m)
    return m
  }

  const p = new Parts(mobile)
  const length = (s.length || 3) / (s.size || 1)
  let finish = 'painted'
  switch (s.type) {
    case 'waterwheel':
      waterwheel(p, add)
      break
    case 'gauge':
      gauge(p, add)
      break
    case 'stoneDam':
    case 'pileDam':
    case 'bagDam':
      dam(p, s.type, length)
      break
    case 'flume':
    case 'pump':
      conduit(p, add, length, s.type === 'pump')
      break
    case 'archBridge':
      archBridge(p, length)
      break
    case 'stairs':
    case 'spiral':
      finish = 'sand'
      steps(p, s.type === 'spiral')
      break
    case 'lighthouse':
      lighthouse(p, add)
      break
    case 'windmill':
      windmill(p, add)
      break
    case 'mold':
      finish = 'sand'
      mold(p, (s.variant || 0) % 3)
      break
    case 'path':
      path(p, length)
      break
    case 'fence':
      fence(p, length)
      break
    case 'campfire':
      campfire(p, add)
      break
    case 'hammock':
      hammock(p, add)
      break
  }
  add('frame', p, 0, 0, 0, finish)
  if (
    s.deck != null &&
    ['lighthouse', 'windmill', 'stairs', 'spiral', 'mold', 'campfire', 'hammock', 'path', 'fence'].includes(
      s.type,
    )
  ) {
    const base = new Parts(mobile)
    if (s.type === 'path' || s.type === 'fence')
      base.box(0xd2b89c, 0, -2, 0, length, 4.03, s.type === 'path' ? 0.78 : 0.31)
    else if (s.type === 'hammock') for (const i of sides) base.post(0xe4d3bf, 1.5 * i, 0, -4, 0, 0.811, 0.241)
    else base.post(0xf5e7d2, 0, 0, -4, 0, 1.707, s.type === 'campfire' ? 0.694 : 0.904)
    add('base', base, 0, 0, 0, 'sand').layers.set(1)
  }
  return o
}
