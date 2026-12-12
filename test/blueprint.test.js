import test from 'node:test'
import assert from 'node:assert/strict'
import { blueprint, readBlueprint } from '../src/blueprint.js'
import { Beach } from '../src/terrain.js'
import { Flow } from '../src/flow.js'
import { grounded, onRoof } from '../src/construction.js'
import { openStorage } from '../src/xhs/storage.js'

function makePlan() {
  const beach = new Beach(3)
  const flow = new Flow(beach)
  const tower = grounded({ type: 'tower', x: 3, z: 7, size: 1, rotation: 1 }, beach)
  const flag = { type: 'flag', size: 1, rotation: 0 }
  onRoof(flag, { userData: { spec: tower }, position: { y: 1 } }, { x: 3.2, y: 3.1, z: 7.1 })
  beach.sediment[234] = 0.125
  beach.packed[427] = 230
  beach.h[421] = -1
  const items = [
    tower,
    flag,
    { type: 'chest', x: 1, z: 0, buried: -0.4 },
    { type: 'sluice', aperture: 0.75, x: 1, z: 8, length: 4.5, open: true },
  ]
  return blueprint({ ...beach.encode(flow), tideTime: 12, items }, { time: 'glow', weather: 'storm' })
}

test('blueprints round-trip water, terrain, compaction, transported sand, weather and gates', () => {
  const plan = makePlan()
  const { map, time, weather } = readBlueprint(JSON.stringify(plan))
  assert.equal(time, 'glow')
  assert.equal(weather, 'storm')
  assert.equal(map.items.at(-1).aperture, 0.75)
  assert.equal(map.items[1].tier, 1)
  assert.equal(map.liquid, plan.map.liquid)
  const beach = new Beach()
  beach.decode(map)
  assert.equal(beach.coast, 3)
  assert.equal(beach.h[421], -1)
  assert.equal(beach.packed[427], 230)
  assert.equal(beach.sediment[234], 0.125)
})

test('old saves and blueprints drop prop platforms without changing undo data, roofs or building decks', () => {
  const plan = makePlan()
  plan.map.items[0].deck = 1.5
  plan.map.items[1].deck = 2
  for (const type of ['crab', 'rock', 'flower', 'wood', 'pebbles', 'campfire', 'star'])
    plan.map.items.push({ type, x: 1, z: 2, deck: 0.9 })
  const beach = new Beach()
  for (const map of [plan.map, readBlueprint(plan).map]) {
    beach.decode(map)
    const items = map.items.map((s) => grounded(Object.freeze(s), beach))
    assert.equal(items[0].deck, 1.5)
    assert.equal(items[1].support, map.items[1].support)
    assert.equal(items[1].lift, map.items[1].lift)
    for (const s of items.slice(1)) assert.equal(s.deck, undefined, s.type)
    assert.equal(map.items.at(-1).deck, 0.9)
  }
})

test('corrupt or oversized data and impossible support chains are rejected before load', () => {
  const plan = makePlan()
  for (const change of [
    (s) => {
      s.map.edits = [-1, 0]
    },
    (s) => {
      s.map.liquid = s.map.liquid.slice(0, 42)
    },
    (s) => {
      s.map.items[0].type = 'other'
    },
    (s) => {
      s.map.items[1].support.x++
    },
    (s) => {
      s.map.items[1].support.support = {}
    },
    (s) => {
      s.map.items[3].length = 1e9
    },
    (s) => {
      s.map.items[3].aperture = 2
    },
    (s) => {
      s.map.silt = 'invalid'
    },
    (s) => {
      s.weather = 'invalid'
    },
  ]) {
    const candidate = structuredClone(plan)
    change(candidate)
    assert.throws(() => readBlueprint(candidate))
  }
  assert.equal(plan.map.items.length, 4)
})

test('three manual saves are independent of the host auto-save slot', async () => {
  const storage = await openStorage(null, 0, () => {})
  const plan = makePlan()
  storage.write('beach3', plan.map)
  for (let i = 0; i < 3; i++) storage.write('slot' + i, { ...plan, saved: i })
  for (let i = 0; i < 3; i++) assert.equal(storage.read('slot' + i).saved, i)
  assert.equal(storage.read('beach3'), plan.map)
})

test('scene IDs remain compatible with old saves and multi-digit blueprints', () => {
  const plan = makePlan()
  for (const coast of [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11]) {
    plan.map.coast = coast
    assert.equal(readBlueprint(plan).map.coast, coast)
  }
  for (const coast of [-1, 0.3, '10', 12, null]) {
    plan.map.coast = coast
    assert.throws(() => readBlueprint(plan))
  }
})
