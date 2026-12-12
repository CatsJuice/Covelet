import test from 'node:test'
import assert from 'node:assert/strict'
import { Beach } from '../src/terrain.js'
import { Flow, waterStep } from '../src/flow.js'
import { mouthZ } from '../src/estuary.js'
import { riverScene } from '../src/river-scenes.js'
import { createWorkshop, workshopTypes } from '../src/workshop.js'

function play(coast) {
  const beach = new Beach(coast)
  const items = riverScene(beach, true)
  beach.setStructures(items)
  const flow = new Flow(beach)
  const cell = ({ x, z }) => beach.index(x, z)
  const advance = (dt) => flow.step(dt, 0, 1, 0, 10)
  const toggle = (gate) => {
    gate.open = !gate.open
    gate.aperture = Number(gate.open)
    beach.setStructures(items)
    advance(0)
  }
  return { beach, items, flow, cell, advance, toggle }
}

test('the two delta gates independently stop and release their respective branches', () => {
  const { items, flow, cell, advance, toggle } = play(5)
  const gates = items.filter((s) => s.type === 'sluice')
  assert.equal(gates.length, 2)
  advance(2)
  for (const gate of gates) assert.ok(flow.south[cell(gate)] < -0.2)
  for (const gate of gates) {
    toggle(gate)
    advance(2)
    assert.equal(flow.depth[cell(gate)], 0)
    const other = gates.find((s) => s !== gate)
    assert.ok(flow.south[cell(other)] < -0.15)
    toggle(gate)
  }
  advance(1)
  for (const gate of gates) assert.ok(flow.south[cell(gate)] < -0.15)
})

test('reservoir gauges diverge before water spills through the east saddle', () => {
  const { beach, items, flow, cell, advance, toggle } = play(6)
  const gate = items.find((s) => s.type === 'sluice')
  const [upper, lower] = items.filter((s) => s.type === 'gauge').sort((a, b) => b.z - a.z).map(cell)
  const spillway = beach.index(gate.x + 3.15, gate.z)
  advance(2)
  const above = flow.depth[upper], below = flow.depth[lower]
  assert.equal(flow.depth[spillway], 0)
  toggle(gate)
  advance(1)
  assert.ok(flow.depth[upper] > above + 0.05)
  assert.ok(flow.depth[lower] < below - 0.1)
  assert.equal(flow.depth[spillway], 0)
  advance(6)
  assert.equal(flow.depth[cell(gate)], 0)
  assert.ok(flow.depth[spillway] > 0.05 && flow.vz[spillway] < -0.2)
  const high = flow.depth[upper], low = flow.depth[lower]
  toggle(gate)
  advance(1)
  assert.ok(flow.depth[upper] < high && flow.depth[lower] > low)
})

test('both mill wheels turn while the pump feeds a dry garden and the flume returns water', () => {
  const { beach, items, flow, cell, advance } = play(7)
  const kit = createWorkshop()
  const children = items.filter((s) => workshopTypes.has(s.type)).map((s) => {
    const o = kit.build(s)
    o.position.set(s.x, beach.foundation(s), s.z)
    o.rotation.y = s.rotation
    return o
  })
  const pump = children.find((o) => o.name === 'pump')
  const flume = children.find((o) => o.name === 'flume')
  const wheels = children.filter((o) => o.name === 'waterwheel')
  const pond = cell(items.find((s) => s.type === 'gauge'))
  const dt = waterStep * 10
  const tick = (time) => {
    kit.transfer({ children }, flow, dt)
    advance(dt)
    for (const o of children) kit.tick(o, flow, dt, time)
  }
  assert.equal(flow.depth[pond], 0)
  for (let i = 1; i <= 12; i++) tick(i * dt)
  assert.equal(wheels.length, 2)
  for (const wheel of wheels) assert.ok(wheel.userData.speed > 0.1)
  assert.ok(flow.depth[pond] > 0.04)
  assert.ok(pump.userData.flowRate > 0.1 && flume.userData.flowRate > 0.04)
  pump.userData.spec.enabled = false
  tick(13 * dt)
  assert.equal(pump.userData.flowRate, 0)
  assert.ok(flume.userData.flowRate > 0)
})

test('one medium brush drag between the flags connects the dry side canal to the sea', () => {
  const { beach, items, flow, advance } = play(8)
  const [a, b] = items.filter((s) => s.type === 'flag')
  const x = (a.x + b.x) / 2
  const canal = beach.index(x, 4), mouth = beach.index(x, mouthZ)
  advance(2)
  assert.equal(flow.depth[canal], 0)
  assert.equal(flow.depth[mouth], 0)
  const radius = 1.02
  for (let d = 0; d < 2.8; d += radius * 0.245)
    beach.sculpt('dig', x, a.z + 1.36 - d, radius, d ? 0.73 : 1)
  advance(0)
  advance(4)
  assert.ok(flow.depth[canal] > 0.05 && flow.vz[canal] < -0.3)
  assert.equal(flow.depth[mouth], 0)
  advance(5)
  assert.ok(flow.south[mouth] < -0.05)
})

test('the new river presets have dry dig sites and five stars, with or without the example works', () => {
  for (const coast of [4, 5, 6, 7, 8]) {
    const beach = new Beach(coast)
    const [x, z] = beach.river.chest
    assert.ok(beach.height(x, z) > beach.river.level(z))
    for (const starter of [false, true]) {
      const items = riverScene(beach, starter)
      const stars = items.filter((s) => s.treasure)
      assert.equal(stars.length, 5)
      assert.ok(stars.every((s) => beach.height(s.x, s.z) > beach.river.level(s.z)))
      assert.equal(items.some((s) => s.type === 'sluice' || s.type === 'pump'), starter)
    }
  }
})
