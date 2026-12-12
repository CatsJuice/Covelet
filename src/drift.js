import * as T from 'three'
import { Batch, driftwood, shell } from './beach.js'
import { clamp, HALF } from './terrain.js'

const { cos, sin, min, max, abs } = Math
const V = (x, y, z) => new T.Vector3(x, y, z)
const leafTints = [0xf1d242, 0x95cc44, 0xfe9028, 0xcfe14f].map((c) => new T.Color(c))
function leaf(b) {
  const stem = b.vertex(V(-0.16, 0.011, 0), 0xa98340)
  const vein = b.vertex(V(0, 0.022, 0), 0xffffce)
  const tip = b.vertex(V(0.17, 0.035, 0), 0xffffff)
  for (const side of [-1, 1]) {
    const a = b.vertex(V(-0.078, 0, side * 0.071), 0xcac897)
    const c = b.vertex(V(0.03, 0, side * 0.087), 0xffffff)
    b.indices.push(stem, a, vein, vein, a, c, c, tip, vein)
  }
  b.stem(V(-0.19, 0.02, 0), V(0.11, 0.037, 0), 0.013, 0.004, 0xb6925e, 4)
}

function bottle(b) {
  const band = (from, to, r, s, color) => b.stem(V(from, 0, 0), V(to, 0, 0), r, s, color)
  band(-0.27, 0.071, 0.112, 0.119, 0x58d8bb)
  band(-0.28, -0.25, 0.099, 0.116, 0x197d84)
  band(0.07, 0.15, 0.12, 0.059, 0x36aa9c)
  band(0.15, 0.24, 0.059, 0.055, 0x4ed6ae)
  band(0.213, 0.25, 0.072, 0.071, 0xa5f4d7)
  band(0.25, 0.304, 0.048, 0.053, 0xcf8450)
  band(-0.19, -0.027, 0.12, 0.123, 0xffefb3)
  b.oval(V(-0.103, 0.122, 0), 0.051, 0.016, 0.047, 0xe84e3c)
  b.stem(V(-0.22, 0.083, 0.081), V(0.054, 0.085, 0.088), 0.009, 0.006, 0xe2fff4)
}

function coconut(b) {
  b.oval(V(0, 0, 0), 0.19, 0.17, 0.18, 0xa25930)
  for (let i = 0; i < 3; i++) {
    b.oval(V(0.17, 0.051 * sin(i * 2.1), 0.051 * cos(i * 2.1)), 0.024, 0.025, 0.026, 0x452419)
  }
}

// These are transient visitors. Their motion never edits the player's
// placements, foundations or save file, and the oldest ones fade away.
export function createDrift({ beach, flow, ocean, mobile }, batch) {
  const mesh = (name, draw, capacity) => {
    const b = new Batch(mobile)
    draw(b, 0)
    return batch(name, b.geometry(), capacity)
  }
  const leaves = mesh('Floating leaves', leaf, 64)
  const nuts = mesh('Fallen coconuts', coconut, 8)
  const gifts = [
    mesh('Sea glass bottles', bottle, 4),
    mesh('Beached shells', shell, 4),
    mesh('Driftwood', driftwood, 4),
  ]
  const visitors = [],
    pose = new T.Object3D()
  let nextGift, nextNut, gift, nut
  function reset() {
    visitors.length = gift = nut = 0
    nextGift = 1
    nextNut = 4
  }
  function spawn(mesh, x, z, y, life, size, offset, color) {
    if (visitors.filter((v) => v.mesh === mesh).length >= mesh.instanceMatrix.count) return
    const p = {
      mesh,
      x,
      y,
      z,
      life,
      size,
      offset,
      color,
      a: Math.random() * 6.28,
      vx: 0,
      vy: 0,
      vz: 0,
      age: 0,
    }
    visitors.push(p)
    return p
  }
  function scatter(x, z) {
    let placed = 0
    for (let i = 0; i < 8; i++) {
      const r = i * 0.079
      const u = x + r * sin(2.4 * i),
        v = z + r * cos(2.4 * i)
      const k = beach.index(u, v)
      if (flow.depth[k] < 0.015 || beach.barrier[k]) continue
      const p = spawn(
        leaves,
        u,
        v,
        beach.water[k] + 0.075 + r,
        20,
        0.87 + Math.random() * 0.37,
        0.031,
        leafTints[i % 4],
      )
      if (p) placed++
    }
    return placed
  }

  // A short onshore swell brings flotsam from open water. Once beached
  // it stays put until the next tide reaches it.
  function shoreGift() {
    for (let i = 0; i < 18; i++) {
      const a = (gift * 0.96 + i * 2.399) % 6.28
      const delta = beach.coast === 3
      const vx = delta ? 0 : -sin(a),
        vz = delta ? 1 : -cos(a)
      const x0 = delta ? 8.4 * cos(a + 0.6) : -12 * vx
      const z0 = delta ? -5.7 : -12 * vz
      for (let d = 0.3; d <= 9; d += 0.24) {
        const x = x0 + vx * d,
          z = z0 + vz * d
        if (flow.depth[beach.index(x, z)] > 0.025) continue
        const u = x - vx * 1.39,
          v = z - vz * 1.39
        const k = beach.index(u, v)
        if (flow.depth[k] < 0.07 || beach.barrier[k]) break
        const kind = gift++ % 3
        const p = spawn(gifts[kind], u, v, beach.water[k], 76, kind === 2 ? 0.72 : 1, kind ? 0.025 : 0.088)
        if (p) {
          p.vx = vx * 0.37
          p.vz = vz * 0.37
        }
        return
      }
    }
  }
  function fall(palm, wind) {
    const head = palm.children[1].position
      .clone()
      .applyQuaternion(palm.quaternion)
      .multiplyScalar(palm.scale.x)
      .add(palm.position)
    const p = spawn(nuts, head.x, head.z, head.y - 0.31, 53, palm.scale.x, 0.15 * palm.scale.x)
    if (p) {
      p.vx = 0.55 * cos(p.a) + wind
      p.vz = 0.55 * sin(p.a) + wind * 0.35
    }
  }
  function tick(dt, clock, palms, wind) {
    if ((nextGift -= dt) <= 0) {
      shoreGift()
      nextGift = 11 - 4 * wind
    }
    if (palms.length && (nextNut -= dt) <= 0) {
      fall(palms[nut++ % palms.length], wind)
      nextNut = 15 - 9 * wind
    }
    for (let i = visitors.length - 1; i >= 0; i--) {
      const p = visitors[i]
      p.age += dt
      if (p.age > p.life || abs(p.x) > HALF - 0.1 || abs(p.z) > HALF - 0.1) {
        visitors.splice(i, 1)
        continue
      }
      const k = beach.index(p.x, p.z)
      const wet = flow.depth[k] > 0.023
      const ground = beach.height(p.x, p.z)
      const surface = max(ground, beach.water[k])
      const y = surface + p.offset * (wet && p.mesh === nuts ? 0.48 : 1)
      let dx = p.vx,
        dz = p.vz
      if (p.y > y + 0.04 || p.vy > 0) {
        p.vy -= dt * 10
        p.y += p.vy * dt
        if (p.y <= y + 0.04) {
          if (wet && p.mesh === nuts && p.vy < -1) ocean.ripple(p.x, p.z, 0.7)
          p.vy = !wet && p.vy < -1 && p.mesh === nuts ? -p.vy * 0.29 : 0
          p.y = y
        }
      } else if (wet) {
        const breeze = p.mesh === leaves ? 0 : 0.08 * wind
        dx += flow.vx[k] + breeze
        dz += flow.vz[k] + breeze * 0.35
        p.a += dt * (0.32 + 0.52 * sin(clock + i))
        p.y = y + 0.017 * sin(clock * 3.1 + i)
        if (p.mesh === nuts || p.age > 5.6) {
          p.vx *= Math.exp(-3 * dt)
          p.vz *= Math.exp(-3 * dt)
        }
      } else {
        p.y = y
        if (p.mesh === nuts) {
          p.vx = dx = (dx + (ground - beach.height(p.x + 0.08, p.z)) * 66 * dt) * Math.exp(-3 * dt)
          p.vz = dz = (dz + (ground - beach.height(p.x, p.z + 0.08)) * 66 * dt) * Math.exp(-3 * dt)
        } else p.vx = p.vz = dx = dz = 0
      }
      // Do not step over a one-cell sluice on a slow frame.
      const n = max(1, Math.ceil((dt * Math.hypot(dx, dz)) / 0.08))
      for (let j = 0; j < n; j++) {
        const x = p.x + (dx * dt) / n,
          z = p.z + (dz * dt) / n
        if (beach.barrier[beach.index(x, z)] || beach.height(x, z) > p.y + 0.13) break
        p.x = x
        p.z = z
      }
      const size = p.size * clamp((p.life - p.age) * 0.6, 0, 1)
      pose.position.set(p.x, p.y, p.z)
      pose.rotation.set(wet ? 0.19 * sin(clock + i) : 0, p.a, p.mesh === nuts ? p.age * 2 : 0)
      pose.scale.setScalar(size)
      pose.updateMatrix()
      if (p.color) p.mesh.setColorAt(p.mesh.count, p.color)
      p.mesh.setMatrixAt(p.mesh.count++, pose.matrix)
    }
  }
  return { reset, tick, scatter }
}
