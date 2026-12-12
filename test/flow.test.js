import test from 'node:test'
import assert from 'node:assert/strict'
import { deltaScene } from '../src/estuary.js'
import { Flow } from '../src/flow.js'
import { Beach, HALF, N, STEP } from '../src/terrain.js'

const cell = (x, z) => Math.round((x + HALF) / STEP) + Math.round((z + HALF) / STEP) * N
const volume = (flow) => flow.depth.reduce((sum, d) => sum + d, 0) * STEP ** 2

function basin() {
  const b = new Beach()
  b.barrier.fill(0)
  b.h.fill(2)
  b.water.fill(-2)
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
  assert.equal(water[cell(STEP, 0)], -2)
  assert.ok(flow.depth[cell(-1, 0)] > 0.59)

  b.barrier.fill(0)
  flow.step(0.25, 0)
  assert.equal(b.water, water)
  assert.ok(water[cell(STEP, 0)] > 0.05)
  assert.ok(flow.vx[cell(0, 0)] > 0)
  assert.equal(water[cell(2, 0)], -2)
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
  assert.equal(b.water[bank], -2)
  assert.equal(b.water[cell(1, 0)], -2)
  const initial = volume(flow)
  b.h[middle] -= 0.85
  b.h[cell(3, 0)] -= 1.1
  flow.step(0, 0)
  assert.ok(Math.abs(b.water[middle] + 0.45) < 0.001)
  assert.equal(b.water[cell(3, 0)], -2)
  assert.equal(volume(flow), initial)
  flow.step(1.2, 0)
  assert.ok(volume(flow) <= initial)
  assert.ok(flow.depth[middle] > 0.1)

  b.water.fill(-2)
  b.water[middle] = b.h[middle] + 0.002
  flow.reset(0)
  flow.step(1, 0)
  assert.equal(b.water[middle], -2)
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
  assert.equal(b.water[at(9)], -2)
  assert.ok(b.water[at(10)] > b.water[at(8)] + 0.16)
  b.setStructures([])
  flow.step(2, 0)
  assert.ok(flow.vz[at(9)] < -0.25)
  flow.step(12, 0, 0)
  assert.ok(b.water[at(15.5)] < 0.29, 'switching off the inlet lets the river drain')
})

test('the tide drives only ocean boundaries on the original three beaches', () => {
  for (const coast of [0, 1, 2]) {
    const b = new Beach(coast)
    const flow = new Flow(b)
    flow.step(0.1, 0.13)
    assert.ok(Math.abs(b.water[cell(0, -16)] - 0.13) < 0.0001)
    assert.ok(Math.abs(b.water[cell(0, -13)]) < 0.01, 'a rising tide takes time to cross open water')
    assert.ok(flow.vz[cell(0, -15.875)] > 0)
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
