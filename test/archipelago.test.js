import test from 'node:test'
import assert from 'node:assert/strict'
import { islandChests, islandScene } from '../src/archipelago.js'
import { Flow } from '../src/flow.js'
import { Beach } from '../src/terrain.js'

test('each new island keeps five collectible stars and a dig site above high tide after a reset', () => {
  for (const coast of [9, 10, 11]) {
    const beach = new Beach(coast)
    assert.ok(beach.height(...islandChests[coast - 9]) > 0.18)
    const sample = islandScene(beach, true)
    const natural = islandScene(beach, false)
    assert.deepEqual(islandScene(beach, true), sample)
    assert.ok(sample.length > natural.length)
    const treasures = (items) => items.filter((s) => s.treasure)
    const stars = treasures(sample)
    assert.equal(stars.length, 5)
    assert.deepEqual(treasures(natural), stars)
    for (const star of stars) {
      assert.equal(star.type, 'star')
      assert.ok(beach.height(star.x, star.z) > 0.18)
    }
    for (const boat of sample.filter((s) => s.type === 'boat')) {
      assert.ok(boat.moored)
      assert.ok(beach.height(boat.x, boat.z) < -0.2)
      assert.equal(beach.reach[beach.index(boat.x, boat.z)], 1)
    }
  }
})

test('the reef has one narrow tidal pass that can be closed and reopened', () => {
  const beach = new Beach(9)
  const lake = beach.index(0, 0)
  assert.equal(beach.reach[lake], 1)
  beach.setStructures([{ type: 'wall', x: -1.48, z: 5.2, size: 1, rotation: 0, length: 5 }])
  beach.flood(0, 0)
  assert.equal(beach.reach[lake], 0)
  assert.ok(beach.water[lake] > beach.h[lake])
  beach.setStructures([])
  beach.flood(0, 0)
  assert.equal(beach.reach[lake], 1)
})

test('high tide covers both causeways and falling tide strands a pool', () => {
  const beach = new Beach(10)
  const pool = beach.index(-7.18, 0.55)
  const bars = [beach.index(-2.8, 0.65), beach.index(2.9, 0.25)]
  assert.equal(beach.reach[pool], 1)
  beach.setStructures(islandScene(beach, true))
  const flow = new Flow(beach)
  for (const k of bars) assert.equal(flow.depth[k], 0)
  // Use the actual tidal boundary. A static flood also passes if the ocean
  // is so distant that the tidal signal never reaches the sandbars in play.
  flow.step(8, 0.12, 1, 0, 10)
  for (const k of bars) assert.ok(flow.depth[k] > 0.06)
  flow.step(10, -0.12, 1, 0, 10)
  for (const k of bars) assert.equal(flow.depth[k], 0)
  assert.ok(flow.depth[pool] > 0.35)
  beach.flood(-0.12, 0)
  assert.equal(beach.reach[pool], 0)
})

test('harbour footbridge links the island to land, leaving open water between the breakwaters', () => {
  const beach = new Beach(11)
  const sample = islandScene(beach, true)
  const bridge = sample.find((s) => s.type === 'bridge')
  assert.ok(beach.height(bridge.x, bridge.z) < 0)
  for (const sign of [-1, 1]) {
    const u = sign * bridge.length / 2
    assert.ok(beach.height(bridge.x + u * Math.cos(bridge.rotation), bridge.z - u * Math.sin(bridge.rotation)) > 0.18)
  }
  assert.equal(sample.filter((s) => s.type === 'stoneDam').length, 2)
  beach.setStructures(sample)
  assert.ok(beach.controls.length > 0)
  for (const z of [0, 1, 2, 3, 4, 5]) assert.ok(beach.height(0, z) < -0.2)
  for (const s of sample.filter((s) => ['lighthouse', 'campfire', 'hammock'].includes(s.type))) {
    assert.ok(beach.height(s.x, s.z) > 0.18)
  }
})
