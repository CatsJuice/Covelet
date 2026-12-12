import test from 'node:test'
import assert from 'node:assert/strict'
import { deltaScene } from '../src/estuary.js'
import { Flow } from '../src/flow.js'
import { Beach } from '../src/terrain.js'
import { AXIS, CORE, DRY, HALF, N, STEP, OUTER_STEP, FAR_STEP, SHELF, grid, width } from '../src/grid.js'

const cell = (x, z) => Math.round(grid(x)) + Math.round(grid(z)) * N
const volume = (flow) => flow.depth.reduce((sum, d, k) => sum + d * width[k % N] * width[Math.floor(k / N)], 0)

function basin() {
  const b = new Beach()
  b.barrier.fill(0)
  b.h.fill(2)
  b.water.fill(DRY)
  for (let z = -1; z <= 1; z += STEP) for (let x = -4; x <= 4; x += STEP) b.h[cell(x, z)] = 0
  return b
}

test('a dry dam stays closed and opening it produces a travelling front', () => {
  const b = basin()
  for (let z = -1; z <= 1; z += STEP) {
    for (let x = -4; x < 0; x += STEP) b.water[cell(x, z)] = 0.6
    b.barrier[cell(0, z)] = 1
  }
  const water = b.water
  const flow = new Flow(b)
  const initial = volume(flow)
  flow.step(1, 0)
  assert.equal(flow.depth[cell(0, 0)], 0)
  assert.equal(water[cell(STEP, 0)], DRY)
  assert.ok(flow.depth[cell(-1, 0)] > 0.59)

  b.barrier.fill(0)
  flow.step(0.25, 0)
  assert.equal(b.water, water)
  assert.ok(water[cell(STEP, 0)] > 0.05)
  assert.ok(flow.vx[cell(0, 0)] > 0)
  assert.equal(water[cell(2, 0)], DRY)
  flow.step(2, 0)
  assert.ok(water[cell(2, 0)] > 0.05)
  // Apart from gradual absorption, discharge through every edge is conservative.
  assert.ok(volume(flow) < initial && volume(flow) > 0.98 * initial)
  assert.ok(flow.depth.every((d) => Number.isFinite(d) && d >= 0))
})

test('pouring adds a localized pool, digging does not create water, and films dry out', () => {
  const b = basin()
  const flow = new Flow(b)
  const middle = cell(0, 0)
  const bank = cell(STEP, 0)
  b.barrier[bank] = 1
  flow.pour(0, 0, 0.8, 0.4)
  assert.ok(Math.abs(b.water[middle] - 0.4) < 0.0001)
  assert.equal(b.water[bank], DRY)
  assert.equal(b.water[cell(1, 0)], DRY)
  const initial = volume(flow)
  b.h[middle] -= 0.85
  b.h[cell(3, 0)] -= 1.1
  flow.step(0, 0)
  assert.ok(Math.abs(b.water[middle] + 0.45) < 0.001)
  assert.equal(b.water[cell(3, 0)], DRY)
  assert.equal(volume(flow), initial)
  flow.step(1.2, 0)
  assert.ok(volume(flow) <= initial)
  assert.ok(flow.depth[middle] > 0.1)

  b.water.fill(DRY)
  b.water[middle] = b.h[middle] + 0.002
  flow.reset(0)
  flow.step(1, 0)
  assert.equal(b.water[middle], DRY)
})

test('a winding river flows toward the sea, pools behind a gate and restarts after release', () => {
  const b = new Beach(3)
  const flow = new Flow(b)
  const at = (z) => cell(b.sourceX(z), z)
  flow.step(5, 0)
  for (const z of [4, 8, 12]) {
    const k = at(z)
    const speed = Math.hypot(flow.vx[k], flow.vz[k])
    assert.ok(flow.vz[k] < -0.6)
    assert.ok(speed > 0.7 && speed < 1.6)
  }
  assert.ok(flow.vx[at(8)] > 0 && flow.vx[at(12)] < 0)
  const gate = { type: 'wall', x: b.sourceX(9), z: 9, size: 1, length: 5, rotation: 0 }
  b.setStructures([gate])
  flow.step(5, 0)
  assert.equal(b.water[at(9)], DRY)
  assert.ok(b.water[at(10)] > b.water[at(8)] + 0.16)
  b.setStructures([])
  flow.step(2, 0)
  assert.ok(flow.vz[at(9)] < -0.25)
  const upstream = at(HALF - 1.5)
  const running = b.water[upstream]
  flow.step(12, 0, 0)
  assert.ok(b.water[upstream] < running - 0.1, 'switching off the inlet lets the river drain')
  flow.step(2, 0, 2.5)
  assert.ok(b.water[upstream] > running, 'strong inflow raises the headwater')
})

test('the tide enters the outer sea on the original three beaches', () => {
  for (const coast of [0, 1, 2]) {
    const b = new Beach(coast)
    const flow = new Flow(b)
    flow.step(0.1, 0.13)
    assert.ok(Math.abs(b.water[cell(0, -HALF)] - 0.13) < 0.0001)
    assert.ok(Math.abs(b.water[cell(0, 3 - HALF)]) < 0.01, 'a rising tide takes time to cross open water')
    assert.ok(flow.vz[cell(0, -HALF + FAR_STEP)] > 0)
  }
})

test('the playable estuary backs up at the angled sluice and flows under the footbridge', () => {
  const b = new Beach(3)
  const items = deltaScene(b, true)
  const gate = items.find((s) => s.type === 'sluice')
  const bridge = items.find((s) => s.type === 'bridge')
  const above = cell(b.sourceX(10), 10),
    below = cell(b.sourceX(8), 8)
  const middle = cell(gate.x, gate.z)
  b.setStructures(items)
  const flow = new Flow(b)
  flow.step(2, 0)
  assert.ok(flow.vz[cell(bridge.x, bridge.z)] < -0.35)
  assert.ok(flow.vz[middle] < -0.35)
  const running = b.water[above]
  gate.open = false
  b.setStructures(items)
  flow.step(5, 0)
  const stopped = b.water[above]
  assert.equal(flow.depth[middle], 0)
  assert.ok(stopped > running + 0.12)
  assert.ok(stopped - b.water[below] > 0.28)
  gate.open = true
  b.setStructures(items)
  flow.step(1, 0)
  assert.ok(b.water[above] < stopped - 0.05)
  assert.ok(flow.vz[middle] < -0.25)
})

test('a crest launched offshore reaches shallower water later', () => {
  const b = new Beach(3),
    flow = new Flow(b)
  const near = cell(0, -4),
    far = cell(0, -6.7)
  flow.wave()
  assert.ok(b.water[far] > 0.35 && b.water[near] < 0.01)
  flow.step(1, 0)
  assert.ok(b.water[near] > 0.1 && b.water[near] > b.water[far])
})

test('saving restores compacted banks, a dry depression and an isolated pool below sea level', () => {
  const b = new Beach(3)
  const flow = new Flow(b)
  for (const x of [-6, 6]) {
    for (let i = 0; i < 5; i++) b.sculpt('dig', x, 5, 1.4, 1)
    assert.ok(b.height(x, 5) < -0.3)
  }
  b.sculpt('press', -4, 6, 1, 1)
  flow.pour(6, 5, 0.7, 0.247)
  flow.step(0, 0)
  const copy = new Beach()
  copy.decode(JSON.parse(JSON.stringify(b.encode(flow))))
  const loaded = new Flow(copy)
  assert.equal(copy.coast, 3)
  assert.deepEqual(copy.packed, b.packed)
  assert.ok(copy.packed[cell(-4, 6)] > 0)
  assert.equal(loaded.depth[cell(-6, 5)], 0)
  assert.ok(Math.abs(loaded.depth[cell(6, 5)] - 0.247) < 0.001)
})

test('a poured pool in the far corner only wets cells inside its world-space radius', () => {
  const b = basin()
  const flow = new Flow(b)
  const x = HALF - 3,
    z = -HALF + 6
  flow.pour(x, z, 1.65, 0.4)
  assert.ok(Math.abs(flow.depth[cell(x, z)] - 0.4) < 0.0001)
  assert.ok(flow.depth[cell(x + FAR_STEP, z)] > 0.2)
  assert.equal(flow.depth[cell(x + 3 * FAR_STEP, z)], 0)
  assert.equal(flow.depth[cell(CORE, -CORE)], 0)
  flow.step(1, 0)
  assert.ok(flow.depth[cell(x + 3 * FAR_STEP, z)] > 0)
})

test('water crossing the fine-to-coarse seam conserves volume on both axes', () => {
  const b = basin()
  const flow = new Flow(b)
  flow.pour(CORE - 0.6, -CORE + 0.6, 1.1, 0.65)
  const before = volume(flow)
  flow.step(1, 0)
  assert.ok(flow.depth[cell(CORE + OUTER_STEP, -CORE)] > 0.01)
  assert.ok(flow.depth[cell(CORE, -CORE - OUTER_STEP)] > 0.01)
  assert.ok(volume(flow) > 0.97 * before && volume(flow) < before)
})

test('the river continues above the old edge and can be dammed upstream', () => {
  const b = new Beach(3),
    flow = new Flow(b)
  const z = AXIS[N - 45]
  const at = (z) => cell(b.sourceX(z), z)
  flow.step(4, 0)
  for (const k of [at(CORE), at(CORE + 0.75), at(SHELF), at(SHELF + FAR_STEP), at(z)])
    assert.ok(flow.vz[k] < -0.25)
  const gate = { type: 'sluice', x: b.sourceX(z), z, size: 1, length: 6, rotation: 0, open: false }
  b.setStructures([gate])
  flow.step(3, 0)
  assert.equal(flow.depth[at(z)], 0)
  assert.ok(b.water[at(z + 0.75)] > b.water[at(z - 0.75)] + 0.14)
  gate.open = true
  b.setStructures([gate])
  flow.step(1.2, 0)
  assert.ok(flow.vz[at(z)] < -0.2)
})

test('offshore tide reaches the inner map promptly but cannot refill a sealed basin', () => {
  const b = new Beach()
  const k = cell(0, -CORE - 6)
  for (const offset of [1, -1, N, -N]) b.barrier[k + offset] = 1
  const flow = new Flow(b)
  flow.step(2, 0.14)
  assert.ok(b.water[cell(0, -CORE + 1)] > 0.01)
  assert.ok(b.water[k] < 0, 'closed cell only loses water through gradual absorption')
})

test('a pour across both far seams remains conservative', () => {
  const b = basin(),
    flow = new Flow(b)
  flow.pour(-SHELF + 0.6, SHELF - 0.6, 1.65, 0.65)
  const before = volume(flow)
  flow.step(1, 0)
  assert.ok(flow.depth[cell(-SHELF - FAR_STEP, SHELF)] > 0.01)
  assert.ok(flow.depth[cell(-SHELF, SHELF + FAR_STEP)] > 0.01)
  assert.ok(volume(flow) > 0.97 * before && volume(flow) < before)
})

test('the tide travels around remote islands and respects a newly built enclosure', () => {
  const b = new Beach()
  const flow = new Flow(b)
  const k = cell(0, -SHELF - 1.5)
  assert.ok(b.h[k] <= -1.5)
  flow.step(0.5, 0.14)
  assert.ok(b.water[k] > 0.015)
  for (const d of [-1, 1, -N, N]) b.barrier[k + d] = 1
  const trapped = b.water[k]
  flow.step(0, 0.14)
  flow.step(0.5, 0.14)
  assert.ok(b.water[k] < trapped)
})
