import * as THREE from 'three'

const { PI, sin, cos } = Math
const TAU = PI * 2
const V = (x, y, z) => new THREE.Vector3(x, y, z)
const color = (c) => (c instanceof THREE.Color ? c : new THREE.Color(c))
const mix = (a, b, t) => color(a).clone().lerp(color(b), t)
const random = (seed) => () => (seed = (Math.imul(1664525, seed) + 1013904223) >>> 0) / 4294967296

// Bake all the little pieces of each rigid part into one vertex-coloured mesh.
export class Batch {
  constructor(mobile = false) {
    this.mobile = mobile
  }

  positions = []
  colors = []
  indices = []

  vertex(p, c, light = 1) {
    const { r, g, b } = color(c)
    this.positions.push(p.x, p.y, p.z)
    this.colors.push(r * light, g * light, b * light)
    return this.positions.length / 3 - 1
  }

  quad(a, b, c, d) {
    this.indices.push(a, b, d, b, c, d)
  }

  // Rings are wound from +X to +Z. Join them from bottom to top.
  join(low, high) {
    for (let j = 0; j < low.length; j++) {
      const k = (j + 1) % low.length
      this.quad(low[j], high[j], high[k], low[k])
    }
  }

  oval(p, rx, ry, rz, c, rot = null, n = 10, rows = 6) {
    if (this.mobile) {
      n = Math.max(4, Math.ceil(n * 0.55))
      rows = Math.max(2, Math.ceil(rows * 0.5))
    }
    let low
    for (let i = 0; i <= rows; i++) {
      const a = PI * (i / rows - 0.5),
        ring = []
      for (let j = 0; j < n; j++) {
        const b = (TAU * j) / n
        const q = V(rx * cos(a) * cos(b), ry * sin(a), rz * cos(a) * sin(b))
        if (rot) q.applyEuler(rot)
        ring.push(this.vertex(q.add(p), c, 0.88 + 0.16 * sin(a)))
      }
      if (low) this.join(low, ring)
      low = ring
    }
  }

  stem(a, b, r0, r1, c, n = 8, tip = c) {
    if (this.mobile) n = Math.min(n, 5)
    const orient = new THREE.Quaternion().setFromUnitVectors(V(0, 1, 0), b.clone().sub(a).normalize())
    const ring = (center, radius, tint) =>
      Array.from({ length: n }, (_, j) => {
        const angle = (TAU * j) / n
        return this.vertex(
          V(cos(angle) * radius, 0, sin(angle) * radius)
            .applyQuaternion(orient)
            .add(center),
          tint,
        )
      })
    const low = ring(a, r0, c),
      high = ring(b, r1, tip)
    this.join(low, high)
    // Do not smooth the flat end caps into the sides.
    const start = ring(a, r0, c),
      end = ring(b, r1, tip)
    for (let j = 1; j < n - 1; j++) {
      this.indices.push(start[0], start[j], start[j + 1], end[0], end[j + 1], end[j])
    }
  }

  geometry() {
    const g = new THREE.BufferGeometry()
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.positions, 3))
    g.setAttribute('color', new THREE.Float32BufferAttribute(this.colors, 3))
    g.setIndex(this.indices)
    g.computeVertexNormals()
    return g
  }
}

const stones = [
  ['#958d92', '#a8a4a4', '#d3c5b8', '#eee1ce'],
  ['#ad8b81', '#cfa48c', '#efd1aa', '#ffedd2'],
  ['#707987', '#8a979a', '#aeb4b5', '#d7d5c8'],
]

function rock(batch, p, s, tint, rand) {
  const angle = rand() * TAU
  if (batch.mobile && s < 0.12) {
    // A tiny scattered pebble occupies only a few pixels at normal zoom.
    const top = batch.vertex(p.clone().add(V(0, s * 0.8, 0)), tint)
    const rim = Array.from({ length: 5 }, (_, i) => {
      const a = angle + (TAU * i) / 5
      return batch.vertex(p.clone().add(V(cos(a) * s, -0.01, sin(a) * s * 0.8)), tint, 0.75)
    })
    for (let j = 0; j < 5; j++) batch.indices.push(top, rim[(j + 1) % 5], rim[j])
    return
  }
  const outline = Array.from({ length: 8 }, (_, i) => {
    const a = angle + (TAU * (i + rand() * 0.3)) / 8
    return V(cos(a), (rand() - 0.5) * 0.22, sin(a)).multiplyScalar(0.84 + rand() * 0.22)
  })
  let low
  for (const [height, radius, gain] of [
    [-0.38, 0.76, 0.5],
    [0.22, 1, 0.78],
    [0.7, 0.81, 0.99],
    [0.95, 0.53, 1.06],
  ]) {
    const high = outline.map((q) => {
      const x = s * (q.x * radius + height * 0.19),
        z = s * q.z * radius * 0.79
      return batch.vertex(p.clone().add(V(x, s * (q.y + height) * 0.75, z)), tint, gain)
    })
    if (low) batch.join(low, high)
    low = high
  }
  const top = batch.vertex(p.clone().add(V(s * 0.12, s * 0.8, 0)), tint, 1.1)
  for (let j = 0; j < 8; j++) batch.indices.push(top, low[(j + 1) % 8], low[j])
}

function pebbleCluster(batch, variant, rand) {
  const tints = stones[variant]
  for (let i = 0; i < 7; i++) {
    const a = i * 2.4 + variant,
      r = i * 0.081
    rock(batch, V(cos(a) * r, 0, 0.69 * sin(a) * r), 0.045 + rand() * 0.069, tints[(i + 2) % 4], rand)
  }
}

function flower(batch, p, s, tint) {
  if (batch.mobile) {
    const center = batch.vertex(p, '#ffb336')
    for (let j = 0; j < 5; j++) {
      const a = (j * TAU) / 5
      const petal = (t) => batch.vertex(p.clone().add(V(cos(t) * s, s * 0.28, sin(t) * s)), tint)
      batch.indices.push(center, petal(a + 0.51), petal(a - 0.51))
    }
    return
  }
  for (let j = 0; j < 5; j++) {
    const a = (j * TAU) / 5
    const q = p.clone().add(V(cos(a) * s * 0.48, s * 0.1, sin(a) * s * 0.48))
    batch.oval(q, 0.55 * s, 0.17 * s, 0.34 * s, tint, new THREE.Euler(0, -a, 0.22, 'YXZ'), 7, 4)
  }
  batch.oval(p.clone().add(V(0, 0.23 * s, 0)), 0.35 * s, 0.26 * s, 0.35 * s, '#ffb336', null, 7, 4)
}

function grass(batch, p, s, rand, variant, flowering = true) {
  const tints = [
    ['#287e57', '#70bb47', '#b2df4d'],
    ['#319480', '#50bf80', '#a9d952'],
    ['#698f31', '#a4cc46', '#e8e666'],
  ][variant]
  for (let i = 0; i < 19; i++) {
    const a = (i + rand() * 0.56) * 2.4,
      d = 0.24 + 0.74 * (i / 19)
    const len = (0.63 + rand() * 0.38) * s
    const width = (0.045 + rand() * 0.074) * s
    const tint = mix(tints[1], tints[2], rand() * 0.93)
    if (batch.mobile && i % 2) continue
    let last
    const steps = batch.mobile ? 2 : 5
    for (let k = 0; k <= steps; k++) {
      const t = k / steps,
        r = (0.15 + 0.56 * t ** 1.45) * len * d
      const h = len * (-0.083 + t * (1.05 - d * t * 0.81))
      const w = width * sin((0.08 + t * 0.92) * PI) ** 0.64
      const row = (batch.mobile ? [-1, 1] : [-1, 0, 1]).map((side) => {
        const q = V(
          cos(a) * r - side * sin(a) * w,
          h - Math.abs(side) * w * 0.4,
          sin(a) * r + side * cos(a) * w,
        )
        return batch.vertex(q.add(p), mix(tints[0], tint, t ** 0.68), 1 + 0.1 * side)
      })
      if (last) for (let j = 0; j < row.length - 1; j++) batch.quad(last[j], last[j + 1], row[j + 1], row[j])
      last = row
    }
  }
  if (!flowering) return
  for (const [x, y, z] of [
    [-0.27, 0.38, 0.16],
    [0.12, 0.57, 0.21],
    [0.32, 0.33, -0.12],
  ]) {
    const q = V(x * s, y * s, z * s).add(p)
    batch.stem(p, q, s * 0.018, s * 0.012, '#85af3e', batch.mobile ? 3 : 5)
    flower(batch, q, s * 0.111, ['#fff8de', '#ff8c77', '#fff6b6'][variant])
  }
}

// A folded, arched blade. The cuts on either side are offset so each frond
// has a different silhouette, with a continuous midrib all the way to its tip.
function frond(batch, p, a, length, drop, arch, w, tint, rand) {
  const twist = rand() * 0.55 - 0.275
  const curve = rand() * 0.65 - 0.325
  const point = (t, side) => {
    const wave = sin(PI * t)
    const lateral = side * w * wave ** 0.72
    const u = t + Math.abs(side) * 0.092 * wave
    const y = arch * sin(PI * u) + drop * u - Math.abs(lateral) * 0.56 + twist * lateral
    const r = length * u,
      z = lateral + curve * t * t
    return V(cos(a) * r - sin(a) * z, y, sin(a) * r + cos(a) * z).add(p)
  }
  for (const side of [-1, 1]) {
    const knots = [
      [0, 0.06],
      [0.07, 0.92],
      [0.16, 1],
    ]
    const count = batch.mobile ? 1 : length > 2 ? 4 : 2
    for (let i = 0; i < count; i++) {
      const t = 0.25 + ((i + rand() * 0.48) * 0.62) / count
      knots.push([t - 0.016, 1], [t, 0.26 + rand() * 0.44], [t + 0.018, 1])
    }
    knots.push([0.9, 0.92], [0.96, 0.74], [1, 0])
    let last
    for (const [t, f] of knots) {
      const c = mix(tint, '#dced57', 0.23 * t ** 2)
      const g = 0.67 + 0.37 * sin(t * PI * 0.73)
      const seam = point(t, side * 0.038)
      const rib = mix(c, '#eeec64', 0.32)
      // On small screens shade the midrib at the fold instead of drawing
      // a second, sub-pixel ribbon on both sides of every leaf.
      const row = [batch.vertex(point(t, 0), rib, g * 1.16)]
      if (!batch.mobile) row.push(batch.vertex(seam, rib, g), batch.vertex(seam, c, g * 1.13))
      row.push(batch.vertex(point(t, side * f), c, g * (0.86 + side * 0.07)))
      if (last)
        for (let j = 0; j < row.length; j += 2) {
          if (side > 0) batch.quad(last[j], last[j + 1], row[j + 1], row[j])
          else batch.quad(last[j + 1], last[j], row[j], row[j + 1])
        }
      last = row
    }
  }
}

function palm(batch, variant, rand) {
  const bend = [0.95, 1.22, 0.69][variant]
  const trunk = (t) => V(bend * (0.26 * t + 0.74 * t * t), 4.14 * t, 0.092 * sin(t * PI))
  const radius = (t) => 0.218 - t * 0.072 + 0.13 * Math.exp(-t * 12)
  for (let j = 0; j < 15; j++) {
    const t = j / 15,
      u = (j + 1) / 15,
      v = u - 0.011
    const base = mix('#925236', '#c77b40', rand() * 0.74)
    batch.stem(trunk(t - 0.009), trunk(v), radius(t), radius(v) + 0.017, base, 12, '#e6ab64')
    batch.stem(trunk(v - 0.002), trunk(u), radius(v) + 0.021, radius(u), '#c18248', 12, '#975735')
  }
  for (let i = 0; i < 3; i++) {
    const a = i * 2.4
    rock(batch, V(0.37 * cos(a), 0, 0.34 * sin(a)), 0.22 + rand() * 0.16, stones[variant][i], rand)
  }
  grass(batch, V(-0.33, 0, 0.02), 0.98, rand, variant, false)
  grass(batch, V(0.27, 0, 0.28), 0.72, rand, 0)
  const p = trunk(1)
  const crown = new Batch(batch.mobile)
  crown.oval(V(0, -0.13, 0), 0.31, 0.33, 0.31, '#809635')
  for (let i = 0; i < 5; i++) {
    const a = (i * TAU) / 5 + 0.35
    const q = V(0.317 * cos(a), -0.26 - rand() * 0.21, 0.317 * sin(a))
    crown.oval(q, 0.207, 0.24, 0.209, i % 2 ? '#97512a' : '#b06930', new THREE.Euler(0.17, a, 0.35))
  }
  const leaves = [
    ['#228450', '#239954', '#47af42', '#70c73b', '#a2d735'],
    ['#147e5c', '#1a9668', '#2bb970', '#5dc857', '#9ddb49'],
    ['#339345', '#54a436', '#79c036', '#99cf3a', '#c6da49'],
  ][variant]
  const phase = rand() * PI
  for (let i = 0; i < 7; i++) {
    const a = phase + ((i + rand() * 0.17) * TAU) / 7
    frond(
      crown,
      V(0, -0.12, 0),
      a,
      2.28 + rand() * 0.54,
      -0.98 - rand() * 0.95,
      0.87 + rand() * 0.43,
      0.54 + rand() * 0.1,
      leaves[i % 3],
      rand,
    )
  }
  for (let i = 0; i < 5; i++) {
    const a = phase + 0.46 + ((i + rand() * 0.14) * TAU) / 5
    frond(
      crown,
      V(0, 0, 0),
      a,
      1.82 + rand() * 0.53,
      rand() * 0.54 - 0.4,
      0.89 + rand() * 0.33,
      0.47 + rand() * 0.12,
      leaves[2 + (i % 2)],
      rand,
    )
  }
  for (let i = 0; i < 3; i++) {
    frond(
      crown,
      V(0, 0, 0),
      phase + (i * TAU) / 3,
      0.89 + rand() * 0.63,
      0.92 + rand() * 0.48,
      0.53,
      0.31,
      leaves[3 + (i % 2)],
      rand,
    )
  }
  return {
    batch: crown,
    pivot: p,
    animate(mesh, time, wind) {
      const gust = wind * (0.21 + 0.08 * sin(time * 3.25 + phase))
      const direction = mesh.parent.rotation.y + 0.34
      mesh.rotation.z = 0.028 * sin(time * 1.33 + phase) + 0.009 * cos(time * 2.71) - gust * cos(direction)
      mesh.rotation.x = 0.014 * sin(time * 1.9 + phase) + gust * sin(direction)
    },
  }
}

export function shell(batch, variant) {
  const [base, tip] = [
    ['#f39767', '#ffd9b7'],
    ['#be7992', '#ffb8c7'],
    ['#f5ba78', '#fff0d7'],
  ][variant]
  // A fluted fan with a rolled lip. Curling the rim down gives it substance
  // even when the camera is at sand level.
  let last
  const stride = batch.mobile ? 3 : 1
  for (let i = 0; i <= 10; i += i === 9 ? 1 : stride) {
    const row = []
    const t = Math.min(1, i / 9)
    for (let j = 0; j <= 54; j += stride) {
      const a = (j / 27 - 1) * 0.94
      const ridge = 0.5 - 0.5 * cos((j * TAU) / 6)
      const r = t * (0.356 + 0.018 * ridge - a * a * 0.054)
      const h = 0.018 + (0.096 - a * a * 0.068) * sin(PI * t) ** 0.67 + 0.026 * t * ridge
      const c = mix(base, tip, 0.65 * t + 0.27 * ridge)
      const tint = i === 9 ? '#fff4d7' : i === 10 ? base : c
      row.push(
        batch.vertex(V(sin(a) * r, i === 10 ? -0.008 : h, cos(a) * r - 0.157), tint, 0.76 + 0.24 * ridge),
      )
    }
    if (last) for (let j = 0; j < row.length - 1; j++) batch.quad(last[j], row[j], row[j + 1], last[j + 1])
    last = row
  }
  batch.oval(V(0, 0.014, -0.031), 0.156, 0.05, 0.139, base)
  for (const s of [-1, 1]) batch.oval(V(s * 0.046, 0.024, -0.153), 0.057, 0.029, 0.042, tip)
}

function star(batch, variant) {
  const [base, top, dots] = [
    ['#ee5b20', '#ff963b', '#ffdd99'],
    ['#db3d36', '#ff7757', '#ffd592'],
    ['#f08018', '#ffb32c', '#ffe9a6'],
  ][variant]
  const curve = new THREE.CubicBezierCurve3(
    V(0.34, 0, 0),
    V(0.34, 0, 0.047),
    V(0.159, 0, 0.043),
    V(0.12135, 0, 0.08817),
  )
  const outline = []
  for (let i = 0; i < 5; i++) {
    const a = (TAU * i) / 5 - PI / 2
    for (let j = -6; j < 6; j += batch.mobile ? 2 : 1) {
      const q = curve.getPoint(Math.abs(j / 6))
      const z = Math.sign(j) * q.z + 0.017 * (q.x / 0.34) ** 3
      outline.push(V(q.x * cos(a) - z * sin(a), 0, q.x * sin(a) + z * cos(a)))
    }
  }
  let low
  for (const [r, h] of [
    [0.89, -0.011],
    [1, 0.022],
    [0.89, 0.064],
    [0.63, 0.098],
    [0.37, 0.115],
    [0.19, 0.121],
  ]) {
    const high = outline.map((p) => {
      const y = h * (1 - (0.52 * r * p.length()) / 0.34)
      return batch.vertex(V(p.x * r, y, p.z * r), mix(base, top, Math.min(1, y * 10)))
    })
    if (low) batch.join(low, high)
    low = high
  }
  const center = batch.vertex(V(0, 0.123, 0), top)
  for (let i = 0; i < low.length; i++) batch.indices.push(center, low[(i + 1) % low.length], low[i])
  for (let i = 0; i < 5; i++) {
    const a = (TAU * i) / 5 - PI / 2
    for (const [d, y, r] of [
      [0.069, 0.112, 0.021],
      [0.145, 0.087, 0.017],
      [0.216, 0.064, 0.013],
      [0.276, 0.043, 0.009],
    ]) {
      batch.oval(V(d * cos(a), y, d * sin(a)), r, r * 0.73, r, dots, null, 6, 3)
    }
  }
}

function crab(batch, variant) {
  const red = ['#f04024', '#f45b32', '#ee3949'][variant]
  const dark = '#aa2e26'
  const arms = []
  batch.oval(V(0, 0.161, 0), 0.209, 0.126, 0.166, red, null, 16, 9)
  batch.oval(V(0, 0.103, 0.031), 0.164, 0.072, 0.129, '#ffb66b')
  for (const s of [-1, 1]) {
    for (let j = 0; j < 3; j++) {
      const z = 0.052 - j * 0.076,
        reach = 0.301 - j * 0.017
      const knee = V(s * (reach - 0.048), 0.124, z)
      batch.stem(V(s * 0.122, 0.095, z), knee, 0.027, 0.025, dark)
      batch.stem(knee, V(s * reach, -0.002, 1.48 * z), 0.031, 0.009, red, 7, '#ff8d43')
    }
    batch.stem(V(s * 0.078, 0.225, 0.058), V(s * 0.092, 0.311, 0.068), 0.034, 0.028, dark)
    batch.oval(V(s * 0.092, 0.316, 0.076), 0.054, 0.061, 0.054, '#fff4cf')
    batch.oval(V(s * 0.091, 0.327, 0.109), 0.034, 0.042, 0.032, '#362732')
    batch.oval(V(s * 0.091 - 0.008, 0.345, 0.134), 0.012, 0.011, 0.01, '#ffffff', null, 6, 4)
    batch.oval(V(s * 0.119, 0.177, 0.134), 0.032, 0.015, 0.013, '#ff9971')
    batch.stem(V(0, 0.161, 0.165), V(s * 0.039, 0.174, 0.164), 0.007, 0.007, dark, 5)
    const claw = new Batch(batch.mobile)
    claw.stem(V(0, 0, 0), V(s * 0.137, 0.085, 0.043), 0.037, 0.036, dark)
    claw.oval(V(s * 0.153, 0.113, 0.062), 0.086, 0.085, 0.069, red)
    claw.oval(V(s * 0.192, 0.18, 0.06), 0.045, 0.079, 0.048, red, new THREE.Euler(0, 0, s * 0.18))
    claw.oval(V(s * 0.106, 0.163, 0.066), 0.036, 0.06, 0.042, red, new THREE.Euler(0, 0, s * 0.39))
    arms.push({
      batch: claw,
      pivot: V(s * 0.158, 0.137, 0.061),
      animate(mesh, time) {
        const wave = Math.max(0, cos(time * 1.39 + variant + s)) ** 3
        mesh.rotation.z = s * (0.064 * sin(time * 3.8) + 0.26 * sin(time * 9) * wave)
      },
    })
  }
  return arms
}

function umbrella(batch, variant) {
  const tint = ['#eb5038', '#25b5aa', '#f5a122'][variant]
  batch.stem(V(0, -0.18, 0), V(0, 2.28, 0), 0.048, 0.045, '#c18a51', 12, '#ffda9d')
  batch.stem(V(0, 1.61, 0), V(0, 1.73, 0), 0.066, 0.072, '#df9b4b')
  const panels = 10,
    rings = batch.mobile ? 3 : 7,
    spans = batch.mobile ? 4 : 8
  for (let i = 0; i < panels; i++) {
    const a = (TAU * i) / panels,
      c = i % 2 === 0 ? tint : '#fff3d9'
    batch.stem(V(0, 1.72, 0), V(0.68 * cos(a), 2.105, 0.68 * sin(a)), 0.016, 0.01, '#f2c886', 5)
    batch.stem(
      V(0.65 * cos(a), 2.105, 0.65 * sin(a)),
      V(1.3 * cos(a), 1.824, 1.3 * sin(a)),
      0.016,
      0.012,
      '#e8bc85',
      5,
    )
    let last
    for (let k = 0; k <= rings + 1; k++) {
      const row = []
      for (let j = 0; j <= spans; j++) {
        const u = j / spans,
          b = a + (TAU * u) / panels,
          bulge = sin(PI * u)
        const t = Math.min(k / rings, 1),
          skirt = k > rings
        const r = t * (1.3 - 0.037 * bulge)
        const y = 2.304 - 0.48 * t ** 1.59 + 0.049 * t * bulge - (skirt ? 0.06 + 0.155 * bulge : 0)
        row.push(batch.vertex(V(cos(b) * r, y, sin(b) * r), c, (0.89 + 0.11 * bulge) * (skirt ? 0.91 : 1)))
      }
      if (last) for (let j = 0; j < spans; j++) batch.quad(last[j], last[j + 1], row[j + 1], row[j])
      last = row
    }
  }
  batch.oval(V(0, 2.313, 0), 0.084, 0.085, 0.084, '#ffde99')
}

export function driftwood(batch, variant) {
  const pale = ['#deb582', '#ead4a7', '#bd8664'][variant]
  const a = V(-0.61, 0.081, -0.079),
    b = V(0.01, 0.065, 0.033),
    c = V(0.63, 0.056, 0.007)
  batch.stem(a, b, 0.107, 0.085, pale, 9, '#bd8c61')
  batch.stem(b, c, 0.088, 0.052, '#be9365', 9, pale)
  batch.stem(V(-0.13, 0.09, 0), V(0.12, 0.169, -0.21), 0.061, 0.033, '#ae7750', 7, pale)
  batch.stem(V(-0.62, 0.081, -0.079), a, 0.069, 0.069, '#b38159')
  batch.stem(V(-0.52, 0.17, -0.066), V(-0.2, 0.153, 0.011), 0.011, 0.005, '#996c4a', 5)
}

const up = V(0, 1, 0)
const bedNormal = V(0, 1, 0)

// Placed driftwood stays where the player put it. As the water lifts its
// centre off the bottom, ease out the slope until the log floats level.
export function alignLooseProp(obj, { type, x, z, rotation = 0, size = 1 }, beach) {
  const bed = beach.height(x, z)
  const lift = type === 'wood' ? Math.max(0, beach.water[beach.index(x, z)] - bed - 0.055 * size) : 0
  obj.position.set(x, bed + lift, z)
  const tilt = Math.max(0, 1 - lift / (0.12 * size))
  if (!tilt) {
    obj.rotation.set(0, rotation, 0)
    return
  }
  const slopeX = (beach.height(x + 0.1, z) - beach.height(x - 0.1, z)) * 5
  const slopeZ = (beach.height(x, z + 0.1) - beach.height(x, z - 0.1)) * 5
  obj.quaternion.setFromUnitVectors(up, bedNormal.set(-slopeX * tilt, 1, -slopeZ * tilt).normalize())
  obj.rotateY(rotation)
}

// A plank cut across the grain. The top and bottom faces follow the deck's
// slope, but the end cuts remain vertical so the joints have even gaps.
function plank(batch, center, w, h, d, tint, slope = 0) {
  const r = Math.min(0.018, w * 0.12, h * 0.24, d * 0.1)
  const row = (y, inset, light) => {
    const a = w / 2 - inset,
      b = d / 2 - inset
    return [
      [a, b],
      [-a, b],
      [-a, -b],
      [a, -b],
    ].map(([x, z]) => batch.vertex(V(x, y + x * slope, z).add(center), tint, light))
  }
  const bottom = row(-h / 2, 0, 0.65)
  const edge = row(h / 2 - r, 0, 0.89)
  const bevel = row(h / 2 - r, 0, 0.91)
  const top = row(h / 2, r, 1.05)
  batch.join(bottom, edge)
  batch.join(bevel, top)
  batch.quad(...row(-h / 2, 0, 0.68))
  batch.quad(...row(h / 2, r, 1).reverse())
}

function bridge(batch, length, variant, rand) {
  const [light, dark, wrap] = [
    ['#df995b', '#965032', '#bc4834'],
    ['#ca7148', '#733929', '#298f8a'],
    ['#d8996b', '#815544', '#54658d'],
  ][variant]
  const rope = '#ffda99'
  const count = length * 4
  const step = length / count
  const rise = Math.min(0.6, 0.116 * length)
  const deck = (x) => 0.085 + rise * (1 - ((2 * x) / length) ** 2)
  const spans = Math.max(2, Math.round(length / 1.42))
  const postX = (i) => (length - 0.27) * (i / spans - 0.5)

  for (let i = 0; i < count; i++) {
    const x = (i + 0.5) * step - length / 2,
      y = deck(x)
    const slope = (-8 * rise * x) / (length * length)
    const c = mix(light, dark, 0.02 + rand() * 0.39)
    plank(batch, V(x, y - 0.051, 0), step - 0.012, 0.102, 1.264 + rand() * 0.04, c, slope)
    for (const sign of [-1, 1]) {
      const z = sign * 0.436
      plank(batch, V(x, y - 0.156, z), step, 0.132, 0.15, dark, slope)
      batch.stem(V(x, y - 0.014, z), V(x, y + 0.004, z), 0.018, 0.02, '#7b4d36', 6)
      // A thin, tapered mark following the grain of each hand-cut board.
      const dx = (rand() - 0.5) * 0.16
      const p = V(x + dx, y + slope * dx + 0.002, sign * (0.24 + rand() * 0.32))
      const q = p.clone().add(V(0, 0, -sign * (0.13 + 0.33 * rand())))
      const ridge = mix(c, dark, 0.42)
      batch.indices.push(
        batch.vertex(p, ridge),
        batch.vertex(p.clone().add(V(0.012, slope * 0.012, 0)), ridge),
        batch.vertex(q, ridge),
      )
    }
  }

  for (const sign of [-1, 1]) {
    const z = sign * 0.551
    for (let i = 0; i <= spans; i++) {
      const x = postX(i),
        y = deck(x)
      const end = i === 0 || i === spans
      const r = end ? 0.084 : 0.066
      const post = (a, b, radius, c, top = c) =>
        batch.stem(V(x, y + a, z), V(x, y + b, z), radius, radius, c, 10, top)
      post(-3.8, 0.553, r, dark, mix(light, dark, 0.41))
      post(0.552, 0.565, r * 0.9, '#efb875')
      post(0.355, 0.414, r + 0.006, wrap)
      post(0.42, 0.451, r + 0.011, '#deb16e')
      post(0.453, 0.489, r + 0.012, rope)
      if (!i) continue
      const x0 = postX(i - 1)
      const line = (t) => {
        const u = x0 + (x - x0) * t
        return V(u, deck(u) + 0.452 - 0.119 * sin(t * PI), z)
      }
      let prev
      for (let j = 0; j <= 8; j++) {
        const center = line(j / 8)
        const ring = Array.from({ length: 6 }, (_, k) => {
          const a = (TAU * k) / 6
          return batch.vertex(V(0, sin(a) * 0.027, cos(a) * 0.027).add(center), rope)
        })
        if (prev) batch.join(prev, ring)
        prev = ring
      }
    }
  }
}

function reeds(batch, variant, rand) {
  const [shade, tip] = [
    ['#267b4a', '#c2da48'],
    ['#247962', '#75dc7a'],
    ['#718235', '#f7cd55'],
  ][variant]
  for (let i = 0; i < 27; i++) {
    const a = i * 2.4 + rand() * 0.4
    const reach = 0.11 + 0.36 * rand(),
      height = 0.47 + 0.31 * rand()
    if (batch.mobile && i % 2) continue
    let last
    const steps = batch.mobile ? 2 : 6
    for (let j = 0; j <= steps; j++) {
      const t = j / steps
      const r = 0.08 + reach * t ** 2.35
      const y = -0.15 + height * t * 1.25 - reach * 0.84 * t ** 4
      const width = 0.034 * (1 - t ** 2.8)
      const c = mix(shade, tip, t * (0.58 + (0.42 * (i % 3)) / 2))
      const row = [-1, 1].map((s) =>
        batch.vertex(V(cos(a) * r - s * sin(a) * width, y, sin(a) * r + s * cos(a) * width), c, 1 + 0.14 * s),
      )
      if (last) batch.quad(last[0], last[1], row[1], row[0])
      last = row
    }
  }
  for (let j = 0; j < (batch.mobile ? 2 : 4); j++) {
    const a = (TAU * j) / 4 + 0.27 + variant * 0.8
    const reach = 0.128 + rand() * 0.139
    const height = 0.63 + rand() * 0.23
    const point = (h) => V(cos(a) * reach * (0.55 + h), h, sin(a) * reach * (0.55 + h))
    const stem = (a, b, r, s, c) => batch.stem(point(height + a), point(height + b), r, s, c, 7)
    batch.stem(point(-0.14), point(height + 0.206), 0.015, 0.009, shade, 6, '#ffe072')
    stem(-0.012, 0.011, 0.014, 0.036, '#92522f')
    stem(0.011, 0.146, 0.036, 0.031, '#ac5e2e')
    stem(0.146, 0.169, 0.031, 0.011, '#d08839')
  }
}

function boat(batch, variant) {
  const [paint, stripe] = [
    ['#f24735', '#b82e27'],
    ['#1db7ae', '#126f85'],
    ['#f8ab21', '#e46225'],
  ][variant]
  const cream = '#fff3d7'
  const quad = (a, b, c, d, tint) => batch.quad(...[a, b, c, d].map((p) => batch.vertex(p, tint)))
  // A folded paper hull with a raised prow and a coloured stripe at the rim.
  for (const sign of [-1, 1]) {
    let last
    for (const [z, width, lift] of [
      [-0.46, 0, 0.081],
      [-0.22, 0.176, 0],
      [0.19, 0.16, 0],
      [0.47, 0, 0.102],
    ]) {
      const p = (t, y) => V(width * sign * t, y + lift, z * (0.72 + 0.28 * t))
      const row = [p(0.24, -0.118), p(0.84, 0.077), p(1, 0.142), p(0.71, 0.083), p(0, 0.05)]
      if (last) {
        quad(last[0], last[1], row[1], row[0], cream)
        quad(last[1], last[2], row[2], row[1], paint)
        quad(last[2], last[3], row[3], row[2], cream)
        quad(last[3], last[4], row[4], row[3], '#ebbd80')
      }
      last = row
    }
  }
  batch.stem(V(0, 0.048, 0.027), V(0, 0.906, 0.027), 0.017, 0.012, '#995439', 8, '#dd984b')
  batch.oval(V(0, 0.905, 0.027), 0.026, 0.026, 0.026, '#ffb72a', null, 7, 4)
  batch.indices.push(
    ...[V(0, 0.891, 0.027), V(0, 0.808, 0.027), V(-0.085, 0.834, -0.172)].map((p) => batch.vertex(p, stripe)),
  )
  for (const sign of [-1, 1]) {
    const main = sign < 0
    const peak = main ? 0.797 : 0.704
    const corner = main ? V(-0.147, 0.251, -0.408) : V(-0.096, 0.271, 0.432)
    const point = (x, t) => {
      const q = V(0, 0.218, 0.027 + sign * 0.026).lerp(corner, x)
      q.x += 0.078 * sin(PI * x)
      return q.lerp(V(0, peak, 0.027 + sign * 0.023), t)
    }
    const stops = [0, 0.137, 0.32, 1]
    const colors = main ? [paint, cream, paint] : [cream, paint, cream]
    for (let j = 0; j < 3; j++) {
      const t = stops[j],
        u = stops[j + 1]
      for (let k = 0; k < 5; k++) {
        const x = k / 5,
          next = (k + 1) / 5
        quad(point(x, t), point(next, t), point(next, u), point(x, u), colors[j])
      }
    }
  }
}

function chest(batch, open, rand) {
  const gold = '#ffb62b',
    edge = '#ffda66',
    dark = '#693229',
    wood = '#ac4e29'
  plank(batch, V(0, 0.141, 0), 0.674, 0.276, 0.394, dark)
  for (let i = 0; i < 3; i++) {
    plank(batch, V(0, 0.067 + i * 0.081, 0), 0.681, 0.077, 0.41, i === 1 ? '#c66934' : wood)
  }
  plank(batch, V(0, 0.036, 0), 0.71, 0.051, 0.434, gold)
  plank(batch, V(0, 0.274, 0), 0.71, 0.043, 0.434, edge)
  plank(batch, V(0, 0.293, 0), 0.593, 0.018, 0.33, dark)
  for (const s of [-1, 1]) {
    plank(batch, V(s * 0.239, 0.158, 0), 0.064, 0.244, 0.427, gold)
    for (const y of [0.083, 0.216]) batch.oval(V(s * 0.239, y, 0.216), 0.014, 0.014, 0.009, edge, null, 6, 4)
    batch.stem(V(s * 0.335, 0.158, 0), V(s * 0.377, 0.158, 0), 0.051, 0.05, gold, 9)
  }
  plank(batch, V(0, 0.23, 0.224), 0.134, 0.111, 0.036, edge)
  batch.oval(V(0, 0.241, 0.244), 0.027, 0.024, 0.009, dark, null, 8, 5)
  plank(batch, V(0, 0.215, 0.245), 0.024, 0.034, 0.011, dark)

  // Rotate a semicircular slatted lid around its back edge.
  const lid = (x, y, z) => {
    const p = V(x, y, z + 0.207)
    if (open) p.applyAxisAngle(V(1, 0, 0), -1.91)
    return p.add(V(0, 0.291, -0.207))
  }
  const arch = (x, a, r) => lid(x, 0.81 * r * sin(a), r * cos(a))
  const panels = 10
  for (let i = 0; i < panels; i++) {
    const a = (PI * i) / panels,
      b = (PI * (i + 1)) / panels
    for (const [x, w, r, c] of [
      [0, 0.68, 0.207, i % 2 ? wood : '#ce7538'],
      [-0.239, 0.068, 0.223, gold],
      [0.239, 0.068, 0.223, gold],
    ]) {
      const v = (s, t) => batch.vertex(arch(x + (s * w) / 2, t, r), c)
      batch.quad(v(-1, a), v(-1, b), v(1, b), v(1, a))
    }
    for (const s of [-1, 1]) {
      const x = s * 0.34
      batch.indices.push(
        batch.vertex(lid(x, 0, 0), wood),
        batch.vertex(arch(x, a, 0.207), wood),
        batch.vertex(arch(x, b, 0.207), wood),
      )
    }
  }
  const band = (x0, x1, z0, z1, c) =>
    batch.quad(
      ...[lid(x0, 0, z0), lid(x1, 0, z0), lid(x1, 0, z1), lid(x0, 0, z1)].map((p) => batch.vertex(p, c)),
    )
  band(-0.3, 0.3, -0.169, 0.169, dark)
  for (const s of [-1, 1]) {
    band(s * 0.3, s * 0.34, -0.207, 0.207, edge)
    band(-0.3, 0.3, s * 0.169, s * 0.207, edge)
  }
  if (!open) return
  // The three rows of coins and gems remain readable at small scales.
  for (let i = 0; i < 21; i++) {
    const x = ((i % 7) - 3) * 0.077 + (rand() - 0.5) * 0.027
    const z = (Math.floor(i / 7) - 1) * 0.09 + (rand() - 0.5) * 0.02
    const h = 0.335 + 0.086 * (1 - Math.abs(x) / 0.255) * rand()
    batch.stem(V(x, 0.294, z), V(x, h, z), 0.048, 0.048, gold, 8, i % 3 ? '#ffe471' : '#ffcb36')
  }
  for (const [x, z, c] of [
    [0.091, -0.058, '#2accc4'],
    [-0.15, 0.043, '#ef4655'],
  ]) {
    batch.stem(V(x, 0.347, z), V(x, 0.399, z), 0.012, 0.055, c, 6)
    batch.stem(V(x, 0.399, z), V(x, 0.433, z), 0.055, 0.028, c, 6, mix(c, '#fffbe0', 0.31))
  }
}

function model(type, variant, length, mobile) {
  const batch = new Batch(mobile)
  const rand = random(8325 + variant * 6843)
  const parts = [{ batch }]
  switch (type) {
    case 'bridge':
      bridge(batch, length, variant, rand)
      break
    case 'reeds':
      reeds(batch, variant, rand)
      break
    case 'boat':
      boat(batch, variant)
      parts[0].animate = (mesh, time) => {
        mesh.rotation.z = 0.056 * sin(time * 2.12 + variant)
        mesh.rotation.x = 0.034 * sin(time * 1.61 + variant)
      }
      break
    case 'chest':
      chest(batch, variant === 1, rand)
      break
    case 'palm':
      parts.push(palm(batch, variant, rand))
      break
    case 'grass':
      grass(batch, V(0, 0, 0), 1, rand, variant)
      break
    case 'flower':
      flower(batch, V(0, 0.03, 0), 0.18, ['#fff8de', '#ff8e8e', '#ffe554'][variant])
      break
    case 'pebbles':
      pebbleCluster(batch, variant, rand)
      break
    case 'rock':
      rock(batch, V(-0.076, 0, -0.064), 0.42, stones[variant][0], rand)
      rock(batch, V(0.298, 0, 0.074), 0.24, stones[variant][1], rand)
      rock(batch, V(-0.15, 0, 0.25), 0.142, stones[variant][2], rand)
      break
    case 'star':
      star(batch, variant)
      break
    case 'shell':
      shell(batch, variant)
      break
    case 'wood':
      driftwood(batch, variant)
      break
    case 'crab':
      parts.push(...crab(batch, variant))
      break
    case 'umbrella':
      umbrella(batch, variant)
      break
    default:
      throw new Error('Unknown beach prop ' + type)
  }
  return parts.map(({ batch, pivot, animate }) => ({ geometry: batch.geometry(), pivot, animate }))
}

// At the lowest tier keep one small silhouette per kind. Picking still uses
// the original meshes, and returning to balanced restores every variant.
function saverModel(type) {
  const b = new Batch(true)
  if (type === 'palm') {
    const head = V(0.95, 4.14, 0)
    b.stem(V(0, -0.04, 0), V(0.3, 2.1, 0), 0.27, 0.19, '#985830', 5, '#c77b40')
    b.stem(V(0.3, 2.1, 0), head, 0.2, 0.15, '#ab6038', 5, '#e6ab64')
    for (let i = 0; i < 11; i++) {
      const a = (TAU * i) / 11
      const tip = i % 2 ? '#70c73b' : '#239954'
      const point = (d, w, h) =>
        b.vertex(V(d * cos(a) - w * sin(a), h, d * sin(a) + w * cos(a)).add(head), tip)
      b.quad(
        point(0, 0, 0),
        point(1.3, 0.52, 0.55),
        point(2.44, 0, i % 2 ? -1.3 : -0.45),
        point(1.3, -0.52, 0.55),
      )
    }
  } else if (type === 'grass' || type === 'reeds') {
    const tall = type === 'reeds'
    for (let i = 0; i < 13; i++) {
      const a = i * 2.4,
        reach = 0.16 + i * 0.025
      const side = (s) => b.vertex(V(s * cos(a), -0.05, s * sin(a)), '#287e57')
      const tip = V(-reach * sin(a), (tall ? 1.05 : 0.76) - reach, reach * cos(a))
      b.indices.push(side(0.12), side(-0.12), b.vertex(tip, '#b2df4d'))
    }
    if (!tall) flower(b, V(0, 0.48, 0), 0.13, '#fff8de')
  } else if (type === 'shell') {
    b.oval(V(0, 0.04, 0), 0.22, 0.085, 0.18, '#ffb58e')
  } else if (type === 'rock') {
    b.oval(V(0, 0.04, 0), 0.48, 0.31, 0.39, '#ab9990')
  } else if (type === 'star') {
    const center = b.vertex(V(0, 0.13, 0), '#ffb32c')
    const rim = Array.from({ length: 10 }, (_, i) => {
      const a = (TAU * i) / 10 - PI / 2,
        r = i % 2 ? 0.14 : 0.34
      return b.vertex(V(cos(a) * r, 0.024, sin(a) * r), '#ee5b20')
    })
    for (let i = 0; i < 10; i++) b.indices.push(center, rim[(i + 1) % 10], rim[i])
  } else if (type === 'pebbles') pebbleCluster(b, 0, random(8325))
  else flower(b, V(0, 0.03, 0), 0.18, '#fff8de')
  return b.geometry()
}

export function createBeachKit(mobile = false) {
  const cache = new Map()
  const material = new THREE.MeshStandardMaterial({
    vertexColors: true,
    roughness: 0.88,
    side: THREE.DoubleSide,
  })
  let time = 0, wind = 0

  // The originals stay in the object tree for per-item picking and undo.
  // Batch rigid props, plus the simplified palms and stars in battery saver.
  // Driftwood follows the water and crabs move, so leave both out of static batches.
  const repeatable = new Set(['pebbles', 'rock', 'shell', 'grass', 'reeds', 'flower'])
  const batches = new Map()
  const simple = new Map()
  const frustum = new THREE.Frustum()
  const clip = new THREE.Matrix4()
  function syncInstances(scene, objects, camera, saver = false) {
    // Cull before batching so a single visible shell does not draw the
    // entire island. Reflected scenes also need off-camera objects.
    if (camera) {
      clip.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse)
      frustum.setFromProjectionMatrix(clip)
    }
    for (const batch of batches.values()) batch.parts.length = 0
    for (const group of objects.children) {
      const type = group.name
      if (group.children.length !== (type === 'palm' ? 2 : 1)) continue
      if (type === 'palm' || type === 'star') {
        group.visible = !saver
        if (!saver) continue
      } else if (!repeatable.has(type)) continue
      else group.children[0].visible = false
      const part = group.children[0]
      if (camera && type !== 'palm' && !frustum.intersectsObject(part)) continue
      if (saver && !simple.has(type)) simple.set(type, saverModel(type))
      const geometry = saver ? simple.get(type) : part.geometry
      if (!batches.has(geometry)) batches.set(geometry, { parts: [] })
      batches.get(geometry).parts.push(part)
    }
    for (const [geometry, batch] of batches) {
      const { parts } = batch
      let mesh = batch.mesh
      if (!mesh || mesh.instanceMatrix.count < parts.length) {
        if (mesh) {
          scene.remove(mesh)
          mesh.dispose()
        }
        const capacity = 2 ** Math.ceil(Math.log2(parts.length))
        mesh = batch.mesh = new THREE.InstancedMesh(geometry, material, capacity)
        mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage)
        mesh.receiveShadow = true
        scene.add(mesh)
      }
      mesh.count = parts.length
      mesh.visible = mesh.count > 0
      for (let i = 0; i < parts.length; i++) mesh.setMatrixAt(i, parts[i].matrixWorld)
      mesh.instanceMatrix.needsUpdate = true
      mesh.boundingSphere = null
    }
  }

  // Only live objects read the clock. Removed objects need no deregistration.
  class MovingPart extends THREE.Mesh {
    updateMatrix() {
      this.animate?.(this, time, wind)
      super.updateMatrix()
    }
  }

  return {
    build({ type, variant = 0, size = 1, length = 4 }) {
      const v = Math.abs(variant | 0) % 3
      // Cache whole spans only. Fine adjustments during dragging use local X scale.
      const span = type === 'bridge' ? THREE.MathUtils.clamp(Number(length) || 4, 2, 10) : 1
      const bucket = Math.round(span)
      const key = type + v + '/' + bucket
      if (!cache.has(key)) cache.set(key, model(type, v, bucket, mobile))
      const group = new THREE.Group()
      group.name = type
      group.scale.setScalar(size)
      for (const { geometry, pivot, animate } of cache.get(key)) {
        const Part = animate ? MovingPart : THREE.Mesh
        const mesh = new Part(geometry, material)
        mesh.scale.x = span / bucket
        if (pivot) mesh.position.copy(pivot)
        if (animate) mesh.animate = animate
        // Moving shadows would stick in the cached terrain shadow map.
        // Crabs carry a contact shadow and logs keep their mark on the bed.
        mesh.castShadow = type !== 'crab' && type !== 'wood'
        mesh.receiveShadow = true
        group.add(mesh)
      }
      return group
    },
    syncInstances,
    update(seconds, strength = 0) {
      time = seconds
      wind = strength
    },
    dispose() {
      for (const { mesh } of batches.values()) {
        mesh.removeFromParent()
        mesh.dispose()
      }
      batches.clear()
      for (const geometry of simple.values()) geometry.dispose()
      simple.clear()
      for (const parts of cache.values()) for (const { geometry } of parts) geometry.dispose()
      cache.clear()
      material.dispose()
    },
  }
}
