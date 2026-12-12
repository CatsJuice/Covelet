import * as T from 'three'
import { Batch } from './beach.js'
import { createDrift } from './drift.js'
import { createSky } from './sky.js'
import { HALF } from './grid.js'

const { abs, max, min, sin, cos, PI } = Math
const V = (x, y, z) => new T.Vector3(x, y, z)
const color = (c) => new T.Color(c)
const butterflyColors = [0xff932c, 0xffeb42, 0x55dcff, 0xff77b6].map(color)
const strength = { sun: 0.06, rain: 0.28, storm: 0.82, wind: 1 }

function gull(b) {
  b.oval(V(0, 0, 0), 0.102, 0.099, 0.272, 0xf4f5ea)
  b.oval(V(0, 0.058, 0.218), 0.08, 0.086, 0.097, 0xfffdee)
  b.stem(V(0, 0.048, 0.291), V(0, 0.026, 0.415), 0.039, 0.008, 0xffb438)
  for (const side of [-1, 1]) {
    b.oval(V(0.069 * side, 0.083, 0.247), 0.012, 0.013, 0.014, 0x14203e)
    b.indices.push(
      b.vertex(V(0, 0, -0.15), 0xffffff),
      b.vertex(V(0.125 * side, 0, -0.4), 0xc7d9e6),
      b.vertex(V(0, 0, -0.35), 0xeeeeff),
    )
  }
}

function wing(b) {
  let prev
  for (const [x, y, z, w, tint] of [
    [0, 0, 0.02, 0.12, 0xffffff],
    [0.36, 0.118, 0.084, 0.142, 0xddeaf7],
    [0.52, 0.09, 0.048, 0.11, 0xc4d3e3],
    [0.65, 0.04, -0.02, 0.08, 0x536180],
    [0.854, -0.047, -0.174, 0.005, 0x2f3c55],
  ]) {
    const row = [b.vertex(V(x, y, z - w), tint), b.vertex(V(x, y + 0.018, z + w), tint)]
    if (prev) b.quad(prev[0], prev[1], row[1], row[0])
    prev = row
  }
}

function butterfly(b) {
  b.oval(V(0.081, 0, 0.049), 0.098, 0.019, 0.073, 0xfff9d2)
  b.oval(V(0.064, 0, -0.044), 0.071, 0.014, 0.051, 0xffd8c9)
  b.oval(V(0.113, 0.012, 0.05), 0.035, 0.014, 0.041, 0x663f47)
  b.oval(V(0, 0, 0), 0.014, 0.019, 0.079, 0x2f2124)
}

// One buffer for the warm glow at windows and the blinking dots among flowers.
function nightLights(scene) {
  const geometry = new T.BufferGeometry()
  const position = new T.BufferAttribute(new Float32Array(256 * 3), 3)
  const power = new T.BufferAttribute(new Float32Array(256), 1)
  geometry.setAttribute('position', position)
  geometry.setAttribute('power', power)
  const lights = new T.Points(
    geometry,
    new T.ShaderMaterial({
      vertexShader: `
      attribute float power;
      varying float brightness;
      void main(){
        gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);
        brightness=power;
        gl_PointSize=clamp(95.*projectionMatrix[1][1]/max(.2,gl_Position.w),4.,72.)*abs(power);
      }`,
      fragmentShader: `
      varying float brightness;
      void main(){
        vec2 d=gl_PointCoord*2.-1.;
        float r=dot(d,d);
        vec3 color=brightness>0.?vec3(1.,1.,.42):vec3(1.,.54,.079);
        gl_FragColor=vec4(color,exp(-r*5.)*.38+exp(-r*64.)*.97);
      }`,
      blending: T.AdditiveBlending,
      transparent: true,
      depthWrite: false,
    }),
  )
  let count
  lights.name = 'Fireflies and lanterns'
  lights.frustumCulled = false
  scene.add(lights)
  return {
    begin() {
      count = 0
    },
    add(x, y, z, size) {
      if (count === position.count) return
      position.setXYZ(count, x, y, z)
      power.setX(count++, size)
    },
    end() {
      lights.visible = !!count
      if (!count) return
      geometry.setDrawRange(0, count)
      position.needsUpdate = power.needsUpdate = true
    },
  }
}

export function createLife(context) {
  const { scene, overlays, objects, beach, flow, mobile } = context
  const sky = createSky(context)
  const lights = nightLights(scene)
  const models = []
  const material = new T.MeshLambertMaterial({ vertexColors: true, side: T.DoubleSide })
  const shade = new T.MeshBasicMaterial({
    color: 0x382337,
    opacity: 0.31,
    depthWrite: false,
    transparent: true,
    side: T.DoubleSide,
  })
  const pose = new T.Object3D()
  function batch(name, geometry, capacity, mat = material, parent = scene) {
    const mesh = new T.InstancedMesh(geometry, mat, capacity)
    mesh.name = name
    mesh.frustumCulled = false
    mesh.instanceMatrix.setUsage(T.DynamicDrawUsage)
    mesh.count = 0
    parent.add(mesh)
    models.push(mesh)
    return mesh
  }
  function put(mesh, x, y, z, yaw, roll, sx, sy, sz, tint) {
    if (mesh.count === mesh.instanceMatrix.count) return
    pose.position.set(x, y, z)
    pose.rotation.set(0, yaw, roll, 'YXZ')
    pose.scale.set(sx, sy, sz)
    pose.updateMatrix()
    if (tint) mesh.setColorAt(mesh.count, tint)
    mesh.setMatrixAt(mesh.count++, pose.matrix)
  }
  function model(draw) {
    const b = new Batch(true)
    draw(b)
    return b.geometry()
  }
  const drift = createDrift(context, batch)
  const birds = batch('Gulls', model(gull), 3)
  const wings = batch('Gull wings', model(wing), 6)
  const shadows = batch('Gull shadows', wings.geometry, 6, shade, overlays)
  const tracks = batch('Crab tracks', new T.CircleGeometry(1, 7).rotateX(-PI / 2), 140, shade)
  const butterflies = batch('Butterflies', model(butterfly), 8)
  const windows = batch(
    'Lamplit windows',
    new T.SphereGeometry(1, 6, 5),
    180,
    new T.MeshBasicMaterial({ color: 0xffbf55 }),
  )

  function lanterns(o, x, y, z, scale, time) {
    // Use the full tower transform so lights lean with an eroding footing.
    o.updateMatrix()
    const height = y + 1.224 * scale
    for (let i = 0; i < 6; i++) {
      if (windows.count === windows.instanceMatrix.count) break
      const a = (i * PI) / 3
      const dx = scale * sin(a),
        dz = scale * cos(a)
      pose.position.set(x + dx * 0.65, height, z + dz * 0.65)
      pose.rotation.set(0, a, 0)
      pose.scale.set(0.096 * scale, 0.252 * scale, 0.079 * scale)
      pose.updateMatrix()
      windows.setMatrixAt(windows.count++, pose.matrix.premultiply(o.matrix))
      const p = pose.position.set(x + dx * 0.736, height, z + dz * 0.736).applyMatrix4(o.matrix)
      lights.add(p.x, p.y, p.z, -1.6 - 0.19 * sin(time * 3 + i))
    }
  }

  function seagulls(time, saver) {
    for (let i = 0; i < (saver ? 1 : 3); i++) {
      const a = time * 0.241 + 0.46 * i,
        r = 7.1 + i * 0.8
      const x = r * sin(a),
        z = (beach.coast === 3 ? -3.7 : -1) + 0.65 * r * cos(a)
      const y = 4.52 + sin(a * 2 + i) * 0.62 + i * 0.37
      const yaw = Math.atan2(cos(a), -0.65 * sin(a))
      const roll = -0.17 + 0.13 * sin(a)
      const flap = sin(time * 6.3 + i) * max(0, sin(time * 0.85 + i)) * 0.64
      put(birds, x, y, z, yaw, roll, 1, 1, 1)
      const u = x - y * 0.3,
        v = z - y * 0.57
      const level = max(beach.height(u, v), beach.water[beach.index(u, v)])
      for (const side of [-1, 1]) {
        put(wings, x, y, z, yaw, roll + side * flap, side, 1, 1)
        put(shadows, u, level + 0.038, v, yaw, 0, side * cos(flap + side * roll), 0.01, 1)
      }
    }
  }

  let crabs
  const prints = [],
    insects = [],
    palms = [],
    flowers = []
  function reset() {
    crabs = new WeakMap()
    insects.length = prints.length = 0
    drift.reset()
  }
  function disturb(x, z) {
    for (const insect of insects) if ((insect.x - x) ** 2 + (insect.z - z) ** 2 < 5) insect.alarm = 1.8
  }

  function walkCrab(o, dt, time) {
    const s = o.userData.spec
    if (s.support || s.deck != null) return
    let c = crabs.get(o)
    if (!c) {
      c = { x: s.x, z: s.z, time: 0, direction: 0, step: 0 }
      crabs.set(o, c)
    }
    const wet = flow.depth[beach.index(c.x, c.z)] > 0.035
    const clear = (x, z) => {
      const k = beach.index(x, z)
      return max(abs(x), abs(z)) < HALF - 0.5 && !beach.barrier[k] && flow.depth[k] < 0.035
    }
    if ((c.time -= dt) <= 0 || (wet && c.time > 1)) {
      c.time = wet ? 0.28 : 1.8 + Math.random() * 2
      let best = -Infinity
      const turn = Math.random() * PI * 2
      for (let i = 0; i < 16; i++) {
        const a = (i * PI) / 8 + turn,
          d = wet ? 0.88 : 0.62
        const x = c.x + d * cos(a),
          z = c.z + d * sin(a)
        const k = beach.index(x, z)
        if (beach.barrier[k] || max(abs(x), abs(z)) >= HALF - 0.5) continue
        const score =
          (clear(x, z) ? 10 : -flow.depth[k]) +
          (wet ? beach.h[k] : Math.random()) -
          0.1 * ((x - s.x) ** 2 + (z - s.z) ** 2)
        if (score > best) {
          best = score
          c.direction = a
        }
      }
    }
    const distance = dt * (wet ? 1.48 : c.time > 1 ? 0.51 : 0)
    const dx = cos(c.direction),
      dz = sin(c.direction)
    const x = c.x + distance * dx,
      z = c.z + distance * dz
    if (
      distance &&
      max(abs(x), abs(z)) < HALF - 0.25 &&
      !beach.barrier[beach.index(x, z)] &&
      (wet || clear(x + dx * 0.26, z + dz * 0.26))
    ) {
      c.x = x
      c.z = z
      c.step += distance
      if (c.step > 0.172 && !wet) {
        c.step = 0
        for (const side of [-1, 1]) {
          prints.push({
            x: x - dx * 0.29 + side * dz * 0.108,
            z: z - dz * 0.29 - side * dx * 0.108,
            born: time,
          })
        }
        if (prints.length > 112) prints.splice(0, 2)
      }
    } else if (distance) c.time = 0
    const y = beach.height(c.x, c.z)
    o.position.set(c.x, y + (distance ? 0.017 * abs(sin(time * 20)) : 0), c.z)
    o.rotation.y = -c.direction
    put(tracks, c.x, y + 0.018, c.z, -c.direction, 0, 0.26 * o.scale.x, 1, 0.171 * o.scale.x)
  }

  function flutter(dt, time, saver) {
    if (!flowers.length) return
    const count = min(saver ? 2 : 4, flowers.length)
    for (let i = 0; i < count; i++) {
      const first = flowers[i]
      const b = (insects[i] ??= {
        target: first,
        wait: 0.62 + i,
        x: first.position.x,
        z: first.position.z,
        y: first.position.y + 1.7,
        alarm: 0,
        yaw: 0,
      })
      if ((b.wait -= dt) <= 0 || !b.target.parent) {
        b.wait = 6 + Math.random() * 4
        const nearby = flowers.filter(
          (o) => o !== b.target && (o.position.x - b.x) ** 2 + (o.position.z - b.z) ** 2 < 16,
        )
        b.target = nearby.length ? nearby[Math.floor(Math.random() * nearby.length)] : first
      }
      const o = b.target,
        single = o.userData.spec.type === 'flower'
      const p = pose.position
        .set(single ? 0 : 0.12, single ? 0.11 : 0.66, single ? 0 : 0.21)
        .multiplyScalar(o.scale.x)
        .applyQuaternion(o.quaternion)
        .add(o.position)
      const alarm = min(1, b.alarm)
      b.alarm = max(0, b.alarm - dt)
      const arc = min(1, max(0, b.wait - 2.8), max(0, 8 - b.wait))
      const lift = max(arc, alarm * 1.45)
      const x = p.x + lift * sin(time * 1.8 + i),
        z = p.z + lift * cos(time * 1.55 + i)
      const y = p.y + lift * (0.7 + 0.3 * sin(time * 4.9 + i))
      const dx = x - b.x,
        dz = z - b.z
      if (abs(dx) + abs(dz) > 0.08) b.yaw = Math.atan2(dx, dz)
      const amount = min(1, dt * (2.6 + alarm * 2), (dt * 2.8) / max(0.01, Math.hypot(dx, dz)))
      b.x += dx * amount
      b.z += dz * amount
      b.y += (y - b.y) * min(1, dt * 4)
      b.y = max(b.y, beach.height(b.x, b.z) + 0.07, beach.water[beach.index(b.x, b.z)] + 0.16)
      const flap = lift < 0.07 ? 0.86 + sin(time * 3) * 0.21 : 0.52 + sin(time * 23 + i) * 0.83
      for (const side of [-1, 1])
        put(butterflies, b.x, b.y, b.z, b.yaw, side * flap, side, 1, 1, butterflyColors[i])
    }
  }

  function tick(dt, clock, weather = 'sun', time = 'day', saver = false) {
    const night = time === 'night' || time === 'glow'
    const wind = strength[weather] ?? strength.sun
    sky.tick(dt, clock, weather, time, wind, saver)
    for (const mesh of models) mesh.count = 0
    lights.begin()
    palms.length = flowers.length = 0
    for (const o of objects.children) {
      const type = o.userData.spec.type
      if (type === 'palm') palms.push(o)
      if (type === 'flower') flowers.unshift(o)
      if (type === 'grass') flowers.push(o)
      if (type === 'crab') walkCrab(o, dt, clock)
      if (night && type === 'tower') lanterns(o, 0, 0, 0, 1, clock)
      if (night && type === 'keep') {
        lanterns(o, 0, 1.374, -0.098, 1.16, clock)
        for (const side of [-1, 1]) lanterns(o, side * 1.016, 0.775, 0.67, 0.635, clock)
      }
    }
    for (let i = prints.length - 1; i >= 0; i--) {
      const p = prints[i],
        age = clock - p.born
      if (age > 8 || flow.depth[beach.index(p.x, p.z)] > 0.016) {
        prints.splice(i, 1)
        continue
      }
      const r = 0.038 * min(1, (8 - age) / 3)
      put(tracks, p.x, beach.height(p.x, p.z) + 0.013, p.z, i, 0, r, 1, 0.73 * r)
    }
    if (!night && weather !== 'storm') {
      seagulls(clock, saver)
      flutter(dt, clock, saver)
    } else if (night && weather !== 'storm') {
      const n = min(saver ? 16 : 45, flowers.length * 4)
      for (let i = 0; i < n; i++) {
        const p = flowers[i % flowers.length].position,
          a = i * 8.37 + clock * 0.64
        const x = p.x + sin(a) * 0.81,
          z = p.z + cos(a * 1.18) * 0.96
        const h = max(beach.height(x, z), beach.water[beach.index(x, z)])
        lights.add(x, h + 0.91 + sin(2 * a) * 0.57, z, 0.18 + 0.88 * (0.5 + 0.5 * cos(a * 3.15)) ** 2)
      }
    }
    lights.end()
    drift.tick(dt, clock, palms, wind)
    for (const m of models) {
      m.visible = m.count > 0
      if (!m.visible) continue
      m.instanceMatrix.needsUpdate = true
      if (m.instanceColor) m.instanceColor.needsUpdate = true
    }
    return wind
  }

  reset()
  return { tick, reset, disturb, scatter: drift.scatter }
}
