import test from 'node:test'
import assert from 'node:assert/strict'
import * as T from 'three'
import { createCoast } from '../src/coast.js'
import { mobileProfiles } from '../src/performance.js'
import { Beach } from '../src/terrain.js'
import { fitView, LOOK_HEIGHT, MIN_ZOOM } from '../src/view.js'

function overview(x, z, segments) {
  const beach = new Beach(3)
  globalThis.document = { createElement: () => ({}) }
  let coast
  try {
    coast = createCoast(new T.Scene(), beach, true)
  } finally {
    delete globalThis.document
  }
  const view = { x, z, y: LOOK_HEIGHT, zoom: MIN_ZOOM, yaw: 1.326, pitch: 0.95 }
  coast.frame(view, fitView(view, 2853 / 2039), segments)

  // A top-down ray measures the triangles actually drawn at this zoom.
  const ray = new T.Raycaster(new T.Vector3(), new T.Vector3(0, -1, 0))
  function height(x, z) {
    ray.ray.origin.set(x, 10, z)
    const [hit] = ray.intersectObject(coast.ground)
    assert.ok(hit, `No sand at (${x}, ${z})`)
    return hit.point.y
  }
  return { beach, height, update: coast.updateTerrain, geometry: coast.ground.geometry }
}

test('the foot of a mobile sand pile darkens and clears when its edits are undone', () => {
  const { beach, geometry, update } = overview(0, 0, mobileProfiles[0].segments)
  const before = beach.encode()
  const { color, position } = geometry.attributes
  beach.sculpt('sand', 0, 0, 0.55, 1)
  update()
  let top = 0, foot = 1
  for (const i of geometry.index.array.subarray(0, geometry.drawRange.count)) {
    const distance = Math.hypot(position.getX(i), position.getZ(i))
    if (!distance) top = color.getY(i)
    if (distance > 0.25 && distance < 0.75) foot = Math.min(foot, color.getY(i))
    if (distance > 1.2) assert.equal(color.getY(i), 1)
  }
  assert.ok(top > foot + 0.05, `Crest ${top} and foot ${foot} should be distinct`)
  beach.decode(before)
  update()
  for (const i of geometry.index.array.subarray(0, geometry.drawRange.count)) assert.equal(color.getY(i), 1)
})

for (const { segments } of mobileProfiles) {
  for (const [x, z] of [[-12.61, 9.44], [-17.682, 19.91]]) {
    test(`mobile overview shows one small sand tap at (${x}, ${z}) with ${segments} segments`, () => {
      const { beach, height, update } = overview(x, z, segments)
      update()
      const before = height(x, z)
      const base = beach.height(x, z)
      beach.sculpt('sand', x, z, 0.55, 1)
      update()
      const top = height(x, z)
      const rise = beach.height(x, z) - base
      const visible = top - before
      assert.ok(rise > 0.2)
      assert.ok(visible > rise * 0.5, `Visible rise ${visible}, simulated rise ${rise}`)
      assert.ok(Math.abs(top - beach.height(x, z)) < 0.08)
    })
  }

  test(`mobile overview preserves the bank crest across grid seams with ${segments} segments`, () => {
    const { beach, height, update } = overview(-16, 15, segments)
    const original = beach.height(-16, 15)
    const radius = 1.02
    for (let d = 0; d <= 14; d += radius * 0.245 / Math.SQRT2)
      beach.sculpt('sand', -9 - d, 22 - d, radius, d ? 0.53 : 1)
    beach.decode(beach.encode())
    assert.ok(beach.height(-16, 15) - original > 0.5)
    update()
    for (let d = 1; d <= 13; d += 0.25) {
      const x = -9 - d, z = 22 - d
      const error = Math.abs(height(x, z) - beach.height(x, z))
      assert.ok(error < 0.2, `Crest error ${error} at (${x}, ${z})`)
    }
  })
}
