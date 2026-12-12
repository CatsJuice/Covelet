import * as T from 'three'

const { sin, cos, min, max, PI } = Math
const TAU = 2 * PI

// Build each silhouette once. Instances share the same geometry across resets.
function shape(draw, mobile = false) {
  const positions = [],
    colors = [],
    indices = []
  function vertex(x, y, z, c) {
    positions.push(x, y, z)
    const color = new T.Color(c)
    colors.push(color.r, color.g, color.b)
    return positions.length / 3 - 1
  }
  function strip(a, b, closed = true) {
    const n = a.length
    for (let j = 0; j < n - (closed ? 0 : 1); j++) {
      const k = (j + 1) % n
      indices.push(a[j], b[j], a[k], a[k], b[j], b[k])
    }
  }
  draw(vertex, strip, indices, mobile)
  const geometry = new T.BufferGeometry()
  geometry.setAttribute('position', new T.Float32BufferAttribute(positions, 3))
  geometry.setAttribute('color', new T.Float32BufferAttribute(colors, 3))
  geometry.setIndex(indices)
  geometry.computeVertexNormals()
  return geometry
}

function branchingCoral(vertex, strip, indices, mobile) {
  const sides = mobile ? 4 : 7
  function arm(x, y, z, dx, dy, dz, r) {
    let last
    for (const [t, w, color] of [
      [0, 1, '#d94d45'],
      [0.46, 0.84, '#ff6751'],
      [0.91, 0.78, '#ff9161'],
      [0.975, 0.5, '#ffbc85'],
      [1, 0, '#ffddad'],
    ]) {
      const ring = Array.from({ length: sides }, (_, i) => {
        const a = (TAU * i) / sides
        const u = t * (1.53 - 0.53 * t)
        return vertex(x + dx * u + r * w * cos(a), y + dy * t, z + dz * u + r * w * sin(a), color)
      })
      if (last) strip(last, ring)
      last = ring
    }
  }
  arm(0, -0.065, 0, -0.026, 0.536, 0.043, 0.078)
  for (const sign of [-1, 1]) {
    arm(0, 0.038, 0, sign * 0.192, 0.305, -0.024, 0.054)
    arm(sign * 0.137, 0.196, -0.017, sign * 0.162, 0.107, 0.04, 0.038)
    arm(sign * 0.094, 0.141, -0.01, sign * 0.05, 0.217, -0.105, 0.037)
    arm(-0.008, 0.205, 0.036, sign * 0.079, 0.18, 0.058, 0.038)
  }
  arm(-0.01, 0.081, 0, -0.051, 0.245, -0.188, 0.043)
}

function ribbonGrass(vertex, strip, indices, mobile) {
  for (let i = 0; i < 11; i++) {
    const a = i * 2.4
    let prev
    for (let j = 0; j <= 5; j++) {
      if (mobile && (j === 1 || j === 3)) continue
      const t = j / 5,
        r = 0.023 + (i * 0.015 + 0.02) * t ** 1.56
      const w = 0.035 * (1 - t ** 3)
      const h = (0.298 + 0.105 * cos(i * 4.3)) * (t - 0.14)
      const tint = ['#116d62', '#148265', '#269961', '#63b962', '#92cc56', '#b9e462'][j]
      const row = [-1, 1].map((s) =>
        vertex(r * cos(a) - s * w * sin(a) + 0.057 * sin(4 * t + a) * t, h, r * sin(a) + s * w * cos(a), tint),
      )
      if (prev) strip(prev, row, false)
      prev = row
    }
  }
}

function fishBody(vertex, strip, indices) {
  // The head points along local +Z. Each school tints the pearl scales.
  let prev
  for (const [z, w, c] of [
    [-0.134, 0.014, '#6b8d9c'],
    [-0.056, 0.052, '#466073'],
    [-0.032, 0.062, '#fffada'],
    [0.006, 0.068, '#fffde3'],
    [0.012, 0.068, '#495766'],
    [0.065, 0.063, '#92b0ba'],
    [0.112, 0.042, '#cfdbd1'],
    [0.142, 0.006, '#e4e7c4'],
  ]) {
    const ring = Array.from({ length: 10 }, (_, i) => {
      const a = (TAU * i) / 10
      return vertex(w * cos(a), -w * sin(a) * 1.15, z, c)
    })
    if (prev) strip(prev, ring)
    prev = ring
  }
  for (const s of [-1, 1]) {
    indices.push(
      vertex(s * 0.047, 0, 0.042, '#98a9a3'),
      vertex(s * 0.106, 0, -0.032, '#ffeb96'),
      vertex(s * 0.048, 0.003, -0.04, '#a2b8b7'),
    )
    const eye = Array.from({ length: 6 }, (_, i) => {
      const a = (TAU * i) / 6
      return vertex(s * (0.045 + 0.006 * sin(a)), 0.04 - 0.009 * sin(a), 0.09 + 0.01 * cos(a), '#172b39')
    })
    for (let i = 1; i < 5; i++) indices.push(eye[0], eye[i], eye[i + 1])
  }
}

function forkedTail(vertex, strip, indices) {
  for (const s of [-1, 1]) {
    indices.push(
      vertex(0, 0.011, 0.007, '#7c8ba2'),
      vertex(0.092 * s, s * 0.025, -0.112, '#f8c669'),
      vertex(0, -0.008, -0.064, '#ecb776'),
    )
  }
}

// Each path follows the local shelf. The delta's first school follows the bend
// of the river instead of an ellipse, turning before the sandy spit.
const routes = [
  [
    [-2.88, -7.58, 0.12],
    [7.36, -5.67, 0.28],
    [-13.44, 1.82, 1.55],
  ],
  [
    [1.82, -3.1, 0.37],
    [13.32, -3.8, 0.82],
    [-7.9, -8, -0.63],
  ],
  [
    [-3.5, -8.57, 0.25],
    [10.76, -7.62, 0.99],
    [3.5, 7.36, 0.13],
  ],
  [
    [-1.58, -3.35, 0],
    [8.6, -6.71, 0.73],
    [-5.1, -5.79, -0.25],
  ],
]

export function createReef(scene, beach, mobile = false) {
  const material = new T.MeshLambertMaterial({ vertexColors: true, side: T.DoubleSide })
  const stones = new T.MeshLambertMaterial()
  function instances(name, geometry, capacity, mat = material) {
    const m = new T.InstancedMesh(geometry, mat, capacity)
    m.name = name
    m.userData.underwater = true
    m.frustumCulled = false
    m.raycast = () => {}
    m.count = 0
    m.instanceMatrix.setUsage(T.DynamicDrawUsage)
    scene.add(m)
    return m
  }
  const coral = instances('Sea fans', shape(branchingCoral, mobile), 18)
  const grass = instances('Eelgrass', shape(ribbonGrass, mobile), 100)
  const pebble = mobile ? new T.OctahedronGeometry(1) : new T.IcosahedronGeometry(1, 1)
  const pebbles = instances('Submerged pebbles', pebble, 330, stones)
  const fish = instances('Shoals', shape(fishBody), 12)
  const tails = instances('Tail fins', shape(forkedTail), 12)
  const bed = [coral, grass, pebbles]
  const pose = new T.Object3D()
  const schools = ['#ff913b', '#388b93', '#ffbf44'].map((hex) => new T.Color(hex))
  const palette = ['#93a29e', '#707c85', '#b7aba1', '#bbc5ba'].map((hex) => new T.Color(hex))
  const scatter = []
  let nextCheck = 0

  function add(mesh, x, y, z, a, sx, sy, sz, color) {
    pose.position.set(x, y, z)
    pose.rotation.set(0, a, 0)
    pose.scale.set(sx, sy, sz)
    pose.updateMatrix()
    mesh.setMatrixAt(mesh.count, pose.matrix)
    if (color) mesh.setColorAt(mesh.count, color)
    mesh.count++
  }
  function commit(mesh) {
    mesh.instanceMatrix.needsUpdate = true
    if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true
  }

  function placeBed() {
    for (const m of bed) m.count = 0
    for (const { m, x, z, a, size, tint } of scatter) {
      const k = beach.index(x, z),
        y = beach.height(x, z)
      if (y > -0.22 || y < -1.65 || beach.barrier?.[k]) continue
      const room = beach.water[k] - y - 0.065
      if (room < 0.06) continue
      if (m === pebbles) {
        const r = min(size, room)
        add(m, x, y, z, a, r, 0.57 * r, 0.78 * r, tint)
      } else {
        const s = min(size, room / (m === coral ? 0.47 : 0.35))
        if (s > 0.25) add(m, x, y, z, a, s, s, s)
      }
    }
    for (const m of bed) commit(m)
  }

  function reset() {
    let seed = 45229 + 293 * beach.coast
    const random = () => (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296
    const delta = beach.coast === 3
    scatter.length = 0
    // Select clusters on the untouched bed, then conform them to current
    // terrain. Undoing one brush stroke won't reshuffle the entire reef.
    const anchors = []
    const cluster = (x, z, fan = false, tuft = false) => {
      const k = beach.index(x, z),
        h = beach.base?.[k] ?? beach.h[k]
      if (h > (fan ? -0.51 : -0.22) || h < -1.65 || anchors.some((p) => (x - p.x) ** 2 + (z - p.z) ** 2 < 1.92))
        return false
      anchors.push({ x, z })
      const scatterOne = (m, reach, size, tint) => {
        const a = TAU * random(),
          d = reach * Math.sqrt(random())
        scatter.push({ m, x: x + d * cos(a), z: z + d * sin(a), a: TAU * random(), size, tint })
      }
      if (fan) scatterOne(coral, 0, 0.77 + random() * 0.48)
      if (tuft || fan) {
        scatterOne(grass, 0.32, 0.76 + random() * 0.49)
        scatterOne(grass, 0.53, 0.52 + random() * 0.48)
      }
      for (let j = 0; j < 5; j++) scatterOne(pebbles, 0.64, 0.046 + random() ** 2 * 0.16, palette[j % 4])
      return true
    }
    if (delta) {
      cluster(-6.46, -5.43, true)
      cluster(1.05, -4.06, true)
      cluster(8.32, -6.29, true)
      for (const z of [-3.42, -1.64, 0.5, 2.55, 4.85, 7.36, 9.52]) {
        cluster(beach.sourceX(z) + 0.43 * sin(z * 2.1), z, false, true)
      }
    }
    const goal = mobile ? 18 : delta ? 39 : 59
    for (let i = 0; i < 1800 && anchors.length < goal; i++) {
      const x = random() * 29 - 14.5,
        z = delta ? -9.35 + random() * 6.86 : random() * 29 - 14.5
      cluster(x, z, anchors.length % 5 === 0, anchors.length % 3 === 1)
    }
    nextCheck = 0
    fish.count = tails.count = 0
    placeBed()
  }

  const p = new T.Vector2(),
    q = new T.Vector2()
  function path(out, route, river, t, lane) {
    const [x, z, a] = route
    if (river) {
      const v = z + sin(t) * 2.36
      return out.set(beach.sourceX(max(-4.27, v)) + (0.33 + lane * 0.58) * cos(t), v)
    }
    const u = (1.62 + lane) * cos(t),
      v = (0.61 + lane * 0.74) * sin(t)
    return out.set(x + u * cos(a) - v * sin(a), z + u * sin(a) + v * cos(a))
  }

  function tick(time, saver = false) {
    for (const m of bed) m.visible = !saver
    if (!saver && (time >= nextCheck || time < nextCheck - 0.25)) {
      nextCheck = time + 0.24
      placeBed()
    }
    fish.count = tails.count = 0
    for (let i = 0; i < 3; i++) {
      const route = routes[beach.coast][i],
        river = beach.coast === 3 && i === 0
      for (let j = 0; j < 4; j++) {
        const t = time * (0.316 + 0.044 * i) + i * 2.2 - j * 0.342 + 0.04 * sin(time + j)
        const lane = [0, 0.228, -0.22, 0.108][j]
        path(p, route, river, t, lane)
        path(q, route, river, t + 0.022, lane)
        const x = p.x,
          z = p.y,
          k = beach.index(x, z)
        const angle = Math.atan2(q.x - x, q.y - z)
        const fx = sin(angle),
          fz = cos(angle)
        const y = (river ? -0.361 : -0.394) + 0.052 * sin(t * 3 + j * 1.73)
        let gap = 0.18
        for (const d of [-0.22, 0, 0.14]) {
          const u = x + d * fx,
            v = z + d * fz,
            key = d === 0 ? k : beach.index(u, v)
          if (beach.barrier?.[key]) {
            gap = 0
            break
          }
          gap = min(gap, beach.water[key] - y, y - beach.height(u, v))
        }
        if (gap <= 0.025) continue
        const s = (1.14 - j * 0.09) * min(1, (gap - 0.025) * 7.5)
        const flick = sin(time * 10 + j * 2.4 + i)
        const tint = schools[i]
        add(fish, x, y, z, angle - 0.037 * flick, s, s, s, tint)
        add(tails, x - 0.128 * s * fx, y, z - 0.128 * s * fz, angle + 0.43 * flick, s, s, s, tint)
      }
    }
    commit(fish)
    commit(tails)
  }
  return { reset, tick }
}
