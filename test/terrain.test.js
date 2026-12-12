import test from 'node:test'
import assert from 'node:assert/strict'
import { Beach, HALF, N, STEP } from '../src/terrain.js'

const cell = (x, z) => (x + HALF) / STEP + ((z + HALF) / STEP) * N

test('sand, dig and smooth change only the brushed area', () => {
  const beach = new Beach()
  const start = beach.height(0, 0),
    outside = beach.height(2, 0)
  beach.sculpt('sand', 0, 0, 1, 1)
  const raised = beach.height(0, 0)
  assert.ok(raised > start)
  beach.sculpt('dig', 0, 0, 1, 1)
  const dug = beach.height(0, 0)
  assert.ok(dug < raised)
  beach.sculpt('smooth', 0, 0, 1, 1, start)
  assert.ok(Math.abs(beach.height(0, 0) - start) < Math.abs(dug - start))
  assert.equal(beach.height(2, 0), outside)
})

test('an inland pit fills only through an open channel, then retains a pool behind a dam', () => {
  const beach = new Beach(2)
  const pit = cell(-4.5, 1),
    sea = cell(-4.5, -10)
  for (let i = 0; i < 3; i++) beach.sculpt('dig', -4.5, 1, 1.1, 1)
  beach.flood(0, 0)
  assert.ok(beach.h[pit] < 0)
  assert.equal(beach.reach[sea], 1)
  assert.equal(beach.reach[pit], 0)
  assert.equal(beach.wet[pit], 0)
  assert.ok(beach.water[pit] < beach.h[pit])

  for (let z = 0.5; z >= -10; z -= 0.25) beach.sculpt('dig', -4.5, z, 0.65, 1)
  beach.flood(0.05, 0)
  assert.equal(beach.reach[pit], 1)
  assert.equal(beach.water[pit], beach.water[sea])
  assert.equal(beach.wet[pit], 1)

  for (let i = 0; i < 8; i++) beach.sculpt('sand', -4.5, -2, 1.35, 1)
  beach.flood(0.05, 0)
  assert.equal(beach.reach[pit], 0)
  const full = beach.water[pit]
  beach.flood(0, 1, false)
  assert.ok(beach.water[pit] > beach.water[sea] && beach.water[pit] < full)
})

test('sparse JSON saves restore the coast, edits and trapped water to three decimals', () => {
  const beach = new Beach(1),
    pit = cell(-4.5, 1)
  assert.deepEqual(beach.encode(), { coast: 1, edits: [], pools: [] })
  beach.sculpt('dig', -4.5, 1, 1, 2)
  beach.water[pit] = 0.0462
  beach.flood(0, 0)
  const restored = new Beach()
  restored.decode(JSON.parse(JSON.stringify(beach.encode())))
  assert.equal(restored.coast, 1)
  assert.ok(restored.h.every((value, i) => Math.abs(value - beach.h[i]) <= 0.000501))
  assert.ok(Math.abs(restored.water[pit] - beach.water[pit]) <= 0.000501)
  assert.equal(restored.reach[pit], 0)
})

test('optional erosion removes shallow added sand without cutting into the original shore', () => {
  const beach = new Beach()
  const k = beach.base.findIndex((h, i) => beach.reach[i] && h > -0.2 && h < -0.14)
  assert.ok(k >= 0)
  beach.h[k] += 0.1
  const built = beach.h[k]
  assert.equal(beach.flood(0, 1, false), false)
  assert.equal(beach.h[k], built)
  assert.equal(beach.flood(0, 1, true), true)
  assert.ok(beach.h[k] < built)
  beach.flood(0, 30, true)
  assert.equal(beach.h[k], beach.base[k])
})

test('an intact sand wall stops the tide, an arch in the same spot lets it in', () => {
  const beach = new Beach()
  const point = cell(0, 0)
  for (let z = -10; z <= 0; z += 0.125) beach.h[cell(0, z)] = -0.4
  const piece = { type: 'wall', x: 0, z: -2, rotation: 0, length: 3, size: 1 }
  beach.setStructures([piece])
  beach.flood(0.08, 0)
  assert.equal(beach.reach[point], 0)
  const reloaded = new Beach()
  reloaded.decode({ ...beach.encode(), items: [piece] })
  assert.equal(reloaded.reach[point], 0)
  beach.setStructures([{ ...piece, type: 'gate' }])
  beach.flood(0.08, 0)
  assert.equal(beach.reach[point], 1)
})
