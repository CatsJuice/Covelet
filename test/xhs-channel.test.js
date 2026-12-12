import test from 'node:test'
import assert from 'node:assert/strict'
import * as T from 'three'
import { createCoast } from '../src/coast.js'
import { riverX } from '../src/estuary.js'
import { Flow } from '../src/flow.js'
import { grid, N } from '../src/grid.js'
import { mobileProfiles } from '../src/performance.js'
import { Beach } from '../src/terrain.js'
import { fitView, LOOK_HEIGHT } from '../src/view.js'

function mobileCoast(beach) {
  globalThis.document = { createElement: () => ({}) }
  try {
    return createCoast(new T.Scene(), beach, true)
  } finally {
    delete globalThis.document
  }
}

function pixelAt(coast, i) {
  const p = coast.ground.geometry.attributes.position
  const offset = coast.uniforms.fieldWindow.value
  const col = Math.round(grid(p.getX(i)) + offset.x - N / 2)
  const row = Math.round(grid(p.getZ(i)) + offset.y - N / 2)
  return 4 * (row * coast.uniforms.field.value.image.width + col)
}

// Project each drawn triangle onto the ground plane. The sand uses vertex
// heights and the water shader reads the blue channel at the same vertices.
function surfaces(coast, x, z) {
  const { attributes, drawRange, index } = coast.ground.geometry
  const p = attributes.position
  const { data } = coast.uniforms.field.value.image
  const level = (i) => T.DataUtils.fromHalfFloat(data[pixelAt(coast, i) + 2])
  const point = new T.Vector3(x, 0, z), weights = new T.Vector3()
  const a = new T.Vector3(), b = new T.Vector3(), c = new T.Vector3()
  for (let i = drawRange.start; i < drawRange.start + drawRange.count; i += 3) {
    const u = index.getX(i), v = index.getX(i + 1), w = index.getX(i + 2)
    a.set(p.getX(u), 0, p.getZ(u))
    b.set(p.getX(v), 0, p.getZ(v))
    c.set(p.getX(w), 0, p.getZ(w))
    if (!T.Triangle.getBarycoord(point, a, b, c, weights)) continue
    if (Math.min(weights.x, weights.y, weights.z) < -1e-7) continue
    return {
      sand: weights.x * p.getY(u) + weights.y * p.getY(v) + weights.z * p.getY(w),
      water: weights.x * level(u) + weights.y * level(v) + weights.z * level(w),
    }
  }
  assert.fail(`No triangle covers (${x}, ${z})`)
}

for (const [name, x0, z0, x1, z1] of [
  ['a diagonal cut from the estuary', riverX(26), 26, -28, 0],
  ['a channel crossing the grid seam', 17.5, 22, 17.5, 10],
]) {
  test(`mobile sand and water follow ${name} at overview zoom`, async (t) => {
    const beach = new Beach(3)
    const flow = new Flow(beach)
    const coast = mobileCoast(beach)
    const view = { x: (x0 + x1) / 2, y: LOOK_HEIGHT, z: (z0 + z1) / 2, yaw: 1.33, pitch: 0.95, zoom: 0.4 }
    const bounds = fitView(view, 2853 / 2039)
    const length = Math.hypot(x1 - x0, z1 - z0)
    const point = (d) => [x0 + (x1 - x0) * d / length, z0 + (z1 - z0) * d / length]
    const radius = 1.02
    for (let d = 0; d < length; d += radius * 0.245)
      beach.sculpt('dig', ...point(d), radius, d ? 0.73 : 1)

    for (const { segments } of mobileProfiles) {
      await t.test(`${segments} segments`, () => {
        flow.depth.fill(0)
        flow.publish()
        coast.frame(view, bounds, segments)
        coast.updateTerrain()
        // Fill the bottom of the cut without changing the dry terrain mesh.
        for (let k = 0; k < flow.depth.length; k++)
          flow.depth[k] = Math.max(0, beach.base[k] - beach.h[k] - 0.95)
        flow.publish()
        coast.ocean.update(flow)
        assert.ok(coast.ground.geometry.drawRange.count / 3 <= 2 * segments ** 2)
        let error = 0, blocked = 0
        for (let d = 1; d < length - 1; d += 0.25) {
          const [x, z] = point(d)
          assert.ok(flow.depth[beach.index(x, z)] > 0.15)
          const { sand, water } = surfaces(coast, x, z)
          error = Math.max(error, Math.abs(sand - beach.height(x, z)))
          if (water <= sand) blocked++
        }
        assert.ok(error < 0.3 && !blocked, `bed error ${error.toFixed(3)}, ${blocked} submerged samples hidden`)
      })
    }
  })
}

test('a level pool stays flat where coarse triangles span the bank, even after panning', () => {
  const beach = new Beach(3)
  beach.h.fill(1)
  beach.base.fill(1)
  const flow = new Flow(beach)
  const coast = mobileCoast(beach)
  for (let d = -8; d < 8; d += 0.25) beach.sculpt('dig', d, 0.7 * d, 1.02, 0.73)
  const level = -0.125
  for (let k = 0; k < beach.h.length; k++) flow.depth[k] = Math.max(0, level - beach.h[k])
  flow.publish()
  for (const x of [0, 5]) {
    coast.frame({ x, z: 0 }, { left: -19, right: 19, top: -19, bottom: 19 }, 64)
    coast.updateTerrain()
    coast.ocean.update(flow)
    const { attributes, index, drawRange } = coast.ground.geometry
    const { data } = coast.uniforms.field.value.image
    let banks = 0
    for (let i = 0; i < drawRange.count; i += 3) {
      const corners = [i, i + 1, i + 2].map((j) => pixelAt(coast, index.getX(j)))
      if (!corners.some((k) => data[k + 3]) || !corners.some((k) => !data[k + 3])) continue
      banks++
      for (const k of corners) assert.ok(T.DataUtils.fromHalfFloat(data[k + 2]) <= level)
    }
    assert.ok(banks > 0)
    const { color, position } = attributes
    for (const i of index.array.subarray(0, drawRange.count)) {
      if (position.getY(i) < level) assert.ok(color.getY(i) < 0.75)
      if (position.getY(i) === 1) assert.equal(color.getY(i), 1)
    }
  }
})
