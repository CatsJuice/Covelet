import test from 'node:test'
import assert from 'node:assert/strict'
import * as T from 'three'
import { Beach, N, CORE, OUTER_STEP, grid, width, STEP, DRY } from '../src/terrain.js'
import { Flow } from '../src/flow.js'
import { createOcean } from '../src/water.js'
import { restoreTerrainLayers } from '../src/storage.js'

function trench() {
  const beach = new Beach()
  beach.water.fill(DRY)
  beach.h.fill(2)
  for (let z = -1; z <= 1; z += STEP)
    for (let x = -4; x <= 4; x += STEP) beach.h[beach.index(x, z)] = 0
  beach.base.set(beach.h)
  return beach
}

function transferred(type, aperture, height = 0.5) {
  const beach = trench()
  const gate = { type, x: 0, z: 0, deck: 0, rotation: Math.PI / 2, size: 1, length: 2, aperture }
  beach.setStructures([gate])
  for (let z = -1; z <= 1; z += STEP)
    for (let x = -4; x < 0; x += STEP) beach.water[beach.index(x, z)] = height
  const flow = new Flow(beach)
  flow.step(0.4, 0)
  let passed = 0
  for (let z = -1; z <= 1; z += STEP)
    for (let x = STEP; x <= 4; x += STEP) passed += flow.depth[beach.index(x, z)]
  return passed
}

test('partial sluice openings throttle discharge between shut and fully open', () => {
  const discharge = [0, 0.25, 0.5, 0.8, 1].map(a => transferred('sluice', a))
  assert.equal(discharge[0], 0)
  for (let i = 1; i < discharge.length; i++) assert.ok(discharge[i] > discharge[i - 1])
})

test('stone holds below its crest, while bags and timber allow different amounts of seepage', () => {
  assert.equal(transferred('stoneDam'), 0)
  assert.ok(transferred('stoneDam', undefined, 1.5) > 0)
  const bags = transferred('bagDam')
  assert.ok(bags > 0 && bags < transferred('pileDam'))
})

test('upper storeys do not obstruct water flowing underneath', () => {
  const beach = trench()
  beach.setStructures([{ type: 'wall', length: 3, x: 0, z: 0, rotation: 0, support: { type: 'bridge' } }])
  assert.ok(!beach.barrier.some(Boolean))
})

test('rain collects in excavations, wets high sand and dries more slowly at dusk', () => {
  const beach = trench()
  const k = beach.index(0, 0)
  beach.h[k] = -0.3
  const flow = new Flow(beach)
  flow.step(0.5, 0, 0, 1)
  const high = beach.index(0, 4)
  assert.ok(flow.depth[k] > 0.01)
  assert.equal(flow.depth[high], 0)
  assert.ok(beach.wet[high] > 0)
  const soaked = beach.wet[high]
  beach.weather(1, flow, false, true)
  const evening = beach.wet[high]
  beach.weather(1, flow, false, false)
  assert.ok(evening < soaked && evening - beach.wet[high] > soaked - evening)
})

test('transport across a resolution seam preserves sand volume and settles after the water drains', () => {
  const beach = new Beach()
  const flow = new Flow(beach)
  const k = beach.index(CORE, 0), next = beach.index(CORE + OUTER_STEP, 0)
  flow.depth.fill(0)
  beach.h[k] = beach.base[k] + 0.2
  const a = beach.h[k], b = beach.h[next]
  flow.depth[k] = flow.depth[next] = 0.2
  flow.vx[k] = 1.75
  flow.east[k] = 0.35
  beach.weather(0.1, flow, false, false)
  assert.equal(beach.h[k], a)
  beach.weather(0.1, flow, true, false)
  assert.ok(beach.h[k] < a && beach.sediment[next] > 0)
  const cloud = beach.turbidity[k]
  assert.ok(cloud > 0)
  const copy = new Beach()
  copy.decode(beach.encode(flow))
  assert.ok(Math.abs(copy.sediment[next] - beach.sediment[next]) < 0.0001)
  flow.depth.fill(0)
  beach.weather(3, flow, true, false)
  assert.ok(beach.turbidity[k] < cloud && beach.h[next] > b)
  const lost = (a - beach.h[k]) * width[k % N]
  const gained = (beach.h[next] - b) * width[next % N]
  assert.ok(Math.abs(lost - gained) < 0.000001)
})

test('compaction protects native sand from a fast current', () => {
  const b = trench(), f = new Flow(b)
  const a = b.index(-1, 0), c = b.index(1, 0)
  f.depth[a] = f.depth[c] = 0.3
  f.vx[a] = f.vx[c] = 1.9
  b.packed[c] = 255
  b.weather(0.5, f, true, false)
  assert.ok(b.h[a] < b.h[c] && b.h[c] < 0)
})

test('a fast channel widens at loose banks and carries away sediment from exposed footings', () => {
  const b = trench(), f = new Flow(b)
  const k = b.index(0, 0)
  b.h[k] = -0.31
  f.depth[k] = 0.34
  b.water[k] = b.h[k] + f.depth[k]
  f.vz[k] = -1.4
  b.barrier[k + 1] = 1
  b.weather(0.5, f, true, false)
  assert.ok(b.h[k - 1] < 0 && b.h[k + 1] < 0)
  assert.ok(b.sediment[k] > 0 && !f.depth[k + 1])
})

test('large terrain changes and suspended sediment use bounded compressed layers', () => {
  const b = new Beach(3)
  b.h.fill(-0.348, 1200, 12000)
  b.sediment.fill(0.0256, 4000, 7000)
  const save = b.encode()
  assert.deepEqual(save.edits, [])
  assert.ok(save.relief.length < 200 && save.silt.length < 200)
  const copy = new Beach(3)
  copy.decode(save)
  assert.equal(copy.h[2000], b.h[2000])
  assert.equal(copy.h[17000], b.h[17000])
  assert.equal(copy.sediment[6000], b.sediment[6000])
  assert.throws(() => restoreTerrainLayers(copy, { relief: save.silt.slice(0, 4) }))
  assert.throws(() => restoreTerrainLayers(copy, { silt: '' }))
})

test('fast-forward advances the river and respects a closed gate', () => {
  const b = new Beach(3)
  const f = new Flow(b)
  const x = b.sourceX(9)
  b.setStructures([{ type: 'sluice', x, z: 9, rotation: 0, length: 5, open: false }])
  f.step(0, 0)
  const up = b.index(b.sourceX(10), 10)
  const before = b.water[up]
  for (let i = 0; i < 3; i++) f.step(10 / 30, 0, 1, 0, 10)
  assert.ok(b.water[up] > before + 0.05)
  assert.equal(f.depth[b.index(x, 9)], 0)
  assert.ok(f.depth.every(d => d >= 0 && Number.isFinite(d)))
})

test('drops, rocks, silt and rotating currents drive separate water effects', () => {
  const b = trench(), f = new Flow(b)
  b.setStructures([{ type: 'rock', x: 0, z: 0, size: 1, rotation: 0 }])
  const m = grid(0), k = b.index(0, 0)
  const fieldWindow = { value: new T.Vector4() }
  const base = { clock: { value: 0 }, field: { value: null }, fieldWindow }
  const region = { x0: m - 6, x1: m + 6, z0: m - 6, z1: m + 6 }
  const ocean = createOcean(b, base, '', new T.Mesh(), region)
  b.water[k] = f.depth[k] = 0.34
  b.water[k + 1] = f.depth[k + 1] = 0.1
  f.vx[k] = 1.2
  b.turbidity[k] = 0.4
  f.vz[k + 2] = f.vx[k - N * 2] = 0.55
  f.vz[k - 2] = f.vx[k + N * 2] = -0.55
  b.water[k + 3] = f.depth[k + 3] = 0.09
  const spray = []
  ocean.update(f, (...args) => spray.push(args))
  const { data, width } = ocean.uniforms.sedimentField.value.image
  const pixel = (6 * width + 6) * 2
  assert.ok(data[pixel] > 90 && data[pixel + 1] > 200)
  assert.ok(data[pixel + 7] > 0)
  assert.ok(spray.length > 0)
  assert.ok(ocean.uniforms.eddies.value.some(point => point.w > 0))
})

test('bridge pilings shed rotating surface wakes while the channel stays open', () => {
  const b = trench()
  b.setStructures([{ type: 'bridge', length: 3, x: 0, z: 0, rotation: Math.PI / 2, size: 1 }])
  const f = new Flow(b)
  f.depth.fill(0.3)
  f.east.fill(0.36)
  f.publish()
  assert.equal(b.barrier[b.index(0, 0)], 0)
  const post = b.piers.find(p => Math.abs(p.z) < 0.1 && p.x > 0)
  const near = b.index(post.x + 0.25, 0)
  const far = b.index(post.x + 0.65, 0)
  assert.ok(f.vz[near] * f.vz[far] < 0)
  assert.equal(f.east[near], f.east[b.index(3, 0)])
  b.setStructures([])
  f.publish()
  assert.equal(f.vz[near], 0)
})
