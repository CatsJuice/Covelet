import test from 'node:test'
import assert from 'node:assert/strict'
import { Beach } from '../src/terrain.js'
import {
  grounded,
  onRoof,
  reinforce,
  undermined,
  matchesSupport,
  rebase,
  transformGroup,
} from '../src/construction.js'
import { buildSluice } from '../src/sluice.js'
import { fitView, shorelineLens } from '../src/view.js'

const base = { type: 'tower', x: 0, z: 0, rotation: 0, size: 1 }
function stack(s, type = 'tower') {
  const o = { ...base, type }
  onRoof(o, { userData: { spec: s }, position: { y: 1 } }, { x: s.x, y: 3.1, z: s.z })
  return o
}

test('equal-height storeys have distinct supports, even after a floor falls away', () => {
  const middle = stack(base)
  const top = stack(middle)
  const flag = stack(top, 'flag')
  assert.equal(flag.tier, 3)
  assert.ok(!matchesSupport(flag.support, middle))
  assert.ok(matchesSupport(flag.support, top))
  const beach = new Beach(0)
  const grounded = rebase(middle, null, beach)
  const moved = rebase(top, grounded, beach)
  const adjusted = rebase(flag, moved, beach)
  assert.equal(adjusted.tier, 2)
  assert.ok(matchesSupport(adjusted.support, moved))
  assert.equal(adjusted.support.support, undefined)
  assert.equal(flag.tier, 3)
})

test('copies rotate around the whole group, retain floors and build new footings over deep water', () => {
  const beach = new Beach(3)
  const tower = grounded(base, beach)
  const upper = stack(tower)
  const flag = stack(upper, 'flag')
  const path = { ...base, type: 'path', length: 3, x: 2 }
  const result = transformGroup([tower, upper, flag, path], { x: -10, z: -14 }, Math.PI / 2, beach)
  assert.equal(result[0].x, -10)
  assert.equal(result[0].z, -13)
  assert.equal(result[3].z, -15)
  assert.ok(beach.foundation(result[0]) > 0)
  assert.equal(result[0].soil, undefined)
  assert.ok(matchesSupport(result[1].support, result[0]))
  assert.ok(matchesSupport(result[2].support, result[1]))
  assert.equal(result[1].deck, undefined)
  assert.equal(tower.x, 0)
  assert.equal(tower.soil.length, 9)
})

test('a slope alone never damages a tower, wet sand packs its footprint and delays collapse', () => {
  const beach = new Beach(0)
  const height = beach.height.bind(beach)
  let cut = 0
  beach.height = (x, z) => height(x, z) + 0.36 * x - cut
  const tower = grounded(base, beach)
  assert.equal(undermined(tower, beach).lost, 0)
  const fortified = reinforce(tower, beach)
  const center = beach.index(0, 0)
  assert.equal(beach.packed[center], 255)
  assert.equal(beach.wet[center], 1)
  cut = 0.32
  assert.ok(undermined(tower, beach).lost > 0.35)
  assert.ok(undermined(fortified, beach).lost < 0.35)
  assert.equal(tower.fortified, undefined)
})

test('dragging the handwheel sets an exact aperture, then a tap reaches the end stop', () => {
  const gate = buildSluice({ type: 'sluice', length: 4, aperture: 0.5 })
  const panel = gate.children[1]
  assert.equal(panel.position.y, 1.08)
  gate.userData.setAperture(0.25)
  assert.equal(panel.position.y, 0.54)
  gate.userData.setOpen(true)
  assert.equal(gate.userData.tick(1), true)
  assert.equal(panel.position.y, 2.16)
  assert.equal(gate.userData.tick(1), false)
})

test('water-level camera stays above the water even with a submerged bed', () => {
  const view = { x: 0, z: 0, yaw: 0, pitch: 1, zoom: 1, low: 1, tilt: 0.1, altitude: 0.24 }
  const beach = { height: () => -3, water: [1.7], index: () => 0 }
  const lens = shorelineLens(view, fitView(view, 1.6), beach)
  assert.ok(Math.abs(lens.eyeY - 1.94) < 1e-6)
  assert.ok(lens.fov > 40)
  assert.ok(lens.top <= -20)
})
