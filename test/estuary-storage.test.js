import test from 'node:test'
import assert from 'node:assert/strict'
import { riverLift } from '../src/estuary.js'
import { encodeDepth, migrateEstuary } from '../src/storage.js'
import { Beach, CORE, SHELF, HALF, MAX_HEIGHT, N } from '../src/terrain.js'

test('old estuary elevations use the world coordinates of each saved grid', () => {
  const beach = new Beach(3)
  for (const [size, z] of [
    [257, CORE],
    [449, SHELF],
    [N, HALF],
  ]) {
    const k = size * (size - 1) + (size - 1) / 2
    const saved = {
      coast: 3,
      edits: [0, -730, k, 2900, k + 1, 4200],
      pools: [k, 3400],
      hard: [k, 157],
      items: [],
    }
    if (size !== 257) saved.gridSize = size
    const data = migrateEstuary(saved, riverLift)
    beach.decode(data)
    const i = beach.index(0, z)
    assert.ok(Math.abs(beach.h[i] - 2.9 - riverLift(z)) < 0.00051)
    assert.ok(Math.abs(beach.water[i] - beach.h[i] - 0.5) < 0.00001)
    assert.equal(beach.packed[i], 157)
    assert.equal(beach.h[i + 1], Math.fround(MAX_HEIGHT))
    assert.equal(beach.height(-z, -z), Math.fround(-0.73))
    assert.equal(migrateEstuary(data, riverLift), data)
  }
})

test('migration preserves water depth, relative decorations and the original scene', () => {
  const beach = new Beach(3)
  const k = beach.index(6, 8)
  const depth = new Float32Array(N * N)
  depth[k] = 0.245
  const tower = { type: 'tower', x: 2, z: 5, deck: 0.3 }
  const saved = {
    coast: 3,
    gridSize: N,
    edits: [k, -340],
    liquid: encodeDepth(depth),
    items: [
      tower,
      { type: 'flag', x: 2, z: 4.7, lift: 2, support: tower },
      { type: 'chest', x: 4, z: 8, buried: 0 },
    ],
  }
  const original = structuredClone(saved)
  const data = migrateEstuary(saved, riverLift)
  beach.decode(data)
  assert.ok(Math.abs(beach.water[k] - beach.h[k] - 0.245) < 0.00001)
  assert.equal(data.items[0].deck, 0.3 + riverLift(5))
  assert.deepEqual(data.items[1].support, data.items[0])
  assert.equal(data.items[1].lift, 2)
  assert.equal(data.items[2].buried, riverLift(8))
  assert.deepEqual(saved, original)
  for (const coast of [0, 1, 2]) {
    const island = { ...saved, coast }
    assert.equal(migrateEstuary(island, riverLift), island)
  }
})
