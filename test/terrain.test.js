import test from 'node:test'
import assert from 'node:assert/strict'
import { AXIS, Beach, CORE, DRY, HALF, N, grid, SHELF, FAR_STEP, brushRadius } from '../src/terrain.js'

const cell = (x, z) => Math.round(grid(x)) + Math.round(grid(z)) * N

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
  assert.deepEqual(beach.encode(), { gridSize: N, coast: 1, edits: [], pools: [] })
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

test('brushes cover outer land and offshore sand without changing the old map edge', () => {
  const b = new Beach(3)
  for (const [x, z] of [
    [-44.65, -40.65],
    [37.32, -28.68],
    [21.7, 37.7],
    [-33.5, 44.1],
    [2, -40],
    [29, 5],
  ]) {
    const height = b.height(x, z)
    const oldEdge = b.height(Math.sign(x) * CORE, Math.sign(z) * CORE)
    b.sculpt('dig', x, z, 0.55, 1)
    assert.ok(b.height(x, z) < height - 0.06)
    if (z < -20) assert.ok(b.height(x, z) < -1.8)
    b.sculpt('sand', x, z, 1, 2)
    assert.ok(b.height(x, z) > height)
    b.sculpt('press', x, z, 0.55, 1)
    assert.ok(b.packed[b.index(x, z)] > 0)
    assert.equal(b.height(Math.sign(x) * CORE, Math.sign(z) * CORE), oldEdge)
  }
  const copy = new Beach()
  copy.decode(b.encode())
  assert.ok(copy.h.every((v, i) => Math.abs(v - b.h[i]) < 0.00051))
  assert.deepEqual(copy.packed, b.packed)
})

test('world coordinates are continuous across both resolution seams', () => {
  const b = new Beach()
  for (let i = 0; i < N; i++) {
    assert.equal(grid(AXIS[i]), i)
    assert.equal(b.height(AXIS[i], HALF), b.h[i + N * (N - 1)])
  }
  b.sculpt('dig', CORE, CORE, 1, 0.5)
  const a = cell(CORE - 0.375, CORE),
    c = cell(CORE + 0.375, CORE)
  assert.equal(b.h[a], b.h[c])
  assert.ok(b.h[c] < b.base[c])
  assert.ok(Math.abs(b.height(CORE + 0.1875, CORE) - (b.h[c] + b.height(CORE, CORE)) / 2) < 1e-6)
})

test('a deck remains above deep water and an angled sluice spans the coarse grid', () => {
  const b = new Beach(3)
  const gate = { type: 'sluice', x: 29.61, z: -37.18, length: 5.9, size: 1, rotation: 0.32, deck: 0.1 }
  assert.equal(b.foundation(gate), 0.1)
  b.setStructures([gate])
  for (let i = Math.ceil(grid(gate.x - 2)); i <= Math.floor(grid(gate.x + 2)); i++) {
    const z = gate.z - Math.tan(gate.rotation) * (AXIS[i] - gate.x)
    assert.equal(b.barrier[b.index(AXIS[i], z)], 1)
  }
  b.setStructures([{ ...gate, open: true }])
  assert.equal(b.barrier[b.index(gate.x, gate.z)], 0)
})

test('legacy saves with raw little-endian depths, dry holes and hard sand migrate to their original coordinates', () => {
  const b = new Beach(3)
  const oldCell = (x, z) => 128 + x * 8 + 257 * (128 + z * 8)
  const k = oldCell(-6, 7)
  const bytes = new Uint8Array(257 * 257 * 2)
  bytes[k * 2] = 0x02
  bytes[k * 2 + 1] = 0x01
  let raw = ''
  for (let i = 0; i < bytes.length; i += 8192) raw += String.fromCharCode(...bytes.subarray(i, i + 8192))
  b.decode({ coast: 3, edits: [k, -430, 0, -1150, 257 * 257 - 1, 700], hard: [k, 214], liquid: btoa(raw) })
  assert.equal(b.height(-6, 7), Math.fround(-0.43))
  assert.ok(Math.abs(b.water[cell(-6, 7)] - (-0.43 + 0.258)) < 0.0001)
  assert.equal(b.packed[cell(-6, 7)], 214)
  assert.equal(b.height(-16, -16), Math.fround(-1.15))
  assert.equal(b.height(16, 16), Math.fround(0.7))
  assert.equal(b.water[cell(3, -14)], DRY)
  assert.ok(b.water[cell(3, -30)] > b.h[cell(3, -30)])
  assert.ok(b.water[b.index(b.sourceX(31), 31)] > 0)
  b.decode({ coast: 0, edits: [k, -500], pools: [k, -120] })
  assert.equal(b.water[cell(-6, 7)], Math.fround(-0.12))
})

test('compressed liquid snapshots preserve long runs, single samples and dry pits', () => {
  const b = new Beach(3)
  const depth = new Float32Array(N * N)
  depth.fill(1.8, 0, 90000)
  depth[17] = 2.428
  depth[18] = 0.3
  depth[19] = 0.3
  depth[depth.length - 1] = 2.193
  const encoded = b.encode({ depth })
  assert.ok(encoded.liquid.length < 100)
  b.decode(encoded)
  assert.ok(depth.every((d, i) => (d ? Math.abs(b.water[i] - b.h[i] - d) < 0.00051 : b.water[i] === DRY)))
})

test('all maps allow underwater construction, removal and digging at all four extremes', () => {
  for (const coast of [0, 1, 2, 3]) {
    const b = new Beach(coast)
    for (const x of [-48.95, 48.95])
      for (const z of [-48.95, 48.95]) {
        const was = b.height(x, z)
        b.sculpt('dig', x, z, 0.55, 1)
        const dug = b.height(x, z)
        assert.ok(dug < was)
        const tower = { type: 'tower', x, z, size: 1, rotation: 0, deck: 0.22 }
        b.setStructures([tower])
        assert.ok(b.foundation(tower) >= tower.deck)
        assert.equal(b.barrier[b.index(x, z)], 1)
        b.setStructures([])
        assert.equal(b.barrier[b.index(x, z)], 0)
        assert.equal(b.height(x, z), dug)
      }
  }
})

test('449 saves preserve the shelf boundary, RLE depth, a dry hole and hardened terrain', () => {
  const b = new Beach(3)
  const size = 449,
    cells = size * size
  const oldIndex = (x, z) => Math.round(grid(x)) - 80 + (Math.round(grid(z)) - 80) * size
  const k = oldIndex(25, -30),
    dry = oldIndex(-10, -5)
  // Original two-byte run words, including a singleton between long spans.
  const words = []
  function run(count, mm) {
    while (count > 0) {
      const n = Math.min(count, 32767)
      words.push(0x8000 | n, mm)
      count -= n
    }
  }
  run(k, 1777)
  words.push(2431)
  run(dry - k - 1, 1777)
  words.push(0)
  run(cells - dry - 1, 1777)
  const liquid = btoa(String.fromCharCode(...words.flatMap((n) => [n & 255, n >> 8])))
  b.decode({ coast: 3, gridSize: size, liquid, edits: [0, -1200, cells - 1, 913, k, -2189], hard: [k, 144] })
  assert.equal(b.height(-SHELF, -SHELF), Math.fround(-1.2))
  assert.equal(b.height(SHELF, SHELF), Math.fround(0.913))
  assert.equal(b.h[cell(25, -30)], Math.fround(-2.189))
  assert.equal(b.packed[cell(25, -30)], 144)
  assert.ok(Math.abs(b.water[cell(25, -30)] - 0.242) < 0.0001)
  assert.equal(b.water[cell(-10, -5)], DRY)
  assert.ok(b.water[cell(0, -90)] > b.h[cell(0, -90)])
  assert.ok(b.water[b.index(b.sourceX(96), 96)] > 0)
})

test('the smallest brush still edits the centres of far quads on every map', () => {
  const far = SHELF + 74.5 * FAR_STEP
  assert.equal(brushRadius(CORE, 0, 0.55), 0.55)
  assert.ok(brushRadius(far, far, 0.55) > 0.8)
  assert.equal(brushRadius(far, far, 1.65), 1.65)
  for (const map of [0, 1, 2, 3]) {
    const b = new Beach(map)
    for (const [x, z] of [
      [far, far],
      [-far, -far],
      [far, -far],
      [-far, far],
      [SHELF + 0.375, 12],
      [2, -far],
    ]) {
      const height = b.height(x, z)
      b.sculpt('dig', x, z, 0.55, 1)
      assert.ok(b.height(x, z) < height - 0.09)
      b.sculpt('press', x, z, 0.55, 1)
      assert.ok(b.packed[b.index(x, z)] > 0)
      b.sculpt('sand', x, z, 0.55, 2)
      assert.ok(b.height(x, z) > height)
    }
  }
})

test('short walls and small arches have separate solid and open footprints in outer water', () => {
  const b = new Beach()
  const x = 97.359,
    z = -88.391
  const middle = b.index(x, z)
  for (const rotation of [0, 0.32, 0.78, 1.11, 2.4]) {
    const piece = { x, z, deck: 0.2, size: 0.7, length: 0.4, rotation }
    b.setStructures([{ ...piece, type: 'wall' }])
    assert.equal(b.barrier[middle], 1)
    b.setStructures([{ ...piece, type: 'gate' }])
    assert.equal(b.barrier[middle], 0)
    assert.ok(b.barrier.reduce((sum, d) => sum + d, 0) >= 2)
    b.setStructures([{ ...piece, type: 'sluice', length: 6.5 }])
    assert.equal(b.barrier[middle], 1)
    b.setStructures([{ ...piece, type: 'sluice', length: 6.5, open: true }])
    assert.equal(b.barrier[middle], 0)
  }
})

test('609 depth coding preserves signed steps, repeats, absolute values and wet cells', () => {
  const b = new Beach()
  const depth = new Float32Array(N * N)
  depth.set([0.06, 0.123, 0.059, 0.124, 0.124, 0.124, 0, 0.15, 16.384, 1.18])
  for (let i = 10000; i < 180000; i++) depth[i] = 1.8 + 0.02 * Math.sin(i * 0.12)
  const snap = b.encode({ depth })
  assert.ok(snap.liquid.length < 250000)
  b.decode(snap)
  assert.ok(
    depth.every((d, i) =>
      d ? Math.abs(b.water[i] - b.h[i] - d) < 0.00051 && b.wet[i] === 1 : b.water[i] === DRY && b.wet[i] === 0,
    ),
  )
})
