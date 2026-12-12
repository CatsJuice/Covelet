import test from 'node:test'
import assert from 'node:assert/strict'
import * as T from 'three'
import { createLife } from '../src/life.js'
import { createReef } from '../src/reef.js'
import { Beach, DRY, N } from '../src/terrain.js'
import { Flow } from '../src/flow.js'
import { createBeachKit } from '../src/beach.js'

function fixture(coast = 3) {
  const beach = new Beach(coast)
  const flow = new Flow(beach)
  const scene = new T.Scene(), overlays = new T.Scene(), objects = new T.Group()
  const ocean = { uniforms: { noiseMap: { value: null } }, ripple() {} }
  const camera = new T.PerspectiveCamera()
  const life = createLife({ scene, overlays, objects, beach, flow, camera, ocean, mobile: true })
  const get = name => scene.getObjectByName(name) ?? overlays.getObjectByName(name)
  const props = createBeachKit(true)
  function prop(type, x, z) {
    const spec = { type, x, z }
    const o = type === 'tower' ? new T.Group() : props.build(spec)
    o.userData.spec = spec
    o.position.set(x, beach.height(x, z), z)
    objects.add(o)
    return o
  }
  return { beach, flow, scene, objects, life, get, props, prop }
}
function position(mesh, index = 0) {
  const m = new T.Matrix4()
  mesh.getMatrixAt(index, m)
  return new T.Vector3().setFromMatrixPosition(m)
}

test('weather changes rain density, wind, wildlife and lighting without rebuilding the world', () => {
  const { life, get, prop, props } = fixture()
  const palm = prop('palm', -7, 4)
  prop('tower', -4, 4)
  prop('flower', 7, 4)
  const streaks = get('Rain and wind')
  const calm = life.tick(0, 0, 'sun', 'day')
  props.update(0, calm)
  palm.updateMatrixWorld()
  const normal = palm.children[1].rotation.z
  assert.ok(!streaks.visible)
  assert.equal(get('Gull shadows').count, 2 * get('Gulls').count)
  assert.equal(get('Butterflies').count, 2)
  assert.equal(get('Lamplit windows').count, 0)
  const rain = life.tick(0.1, 0.1, 'rain', 'day')
  assert.ok(streaks.visible)
  const drops = streaks.geometry.drawRange.count
  const storm = life.tick(0.1, 0.2, 'storm', 'day')
  assert.ok(streaks.geometry.drawRange.count > drops)
  const wind = life.tick(0.1, 0.3, 'wind', 'night')
  props.update(0, wind)
  palm.updateMatrixWorld()
  assert.ok(Math.abs(normal - palm.children[1].rotation.z) > 0.07)
  assert.ok(calm < rain && rain < storm && storm < wind)
  assert.equal(get('Gulls').count, 0)
  assert.equal(get('Lamplit windows').count, 6)
  assert.ok(get('Fireflies and lanterns').geometry.drawRange.count > 6)
  assert.equal(get('Horizon').material.uniforms.dark.value, 1)
})

test('floating leaves move with local currents, stop at barriers, and clear on island reset', () => {
  const { life, flow, get, beach } = fixture()
  const leaves = get('Floating leaves')
  assert.equal(life.scatter(10, 7), 0)
  const k = beach.index(0, 0)
  beach.h.fill(0)
  beach.water.fill(0.4)
  flow.depth.fill(0.4)
  flow.vx.fill(2.5)
  flow.vz.fill(0)
  for (let j = -8; j <= 8; j++) beach.barrier[k + 8 + j * N] = 1
  assert.equal(life.scatter(0, 0), 8)
  life.tick(0, 0)
  const start = position(leaves, 7)
  for (let i = 1; i <= 8; i++) life.tick(0.16, i * 0.16)
  const end = position(leaves, 7)
  assert.ok(end.x > start.x + 0.8 && end.x < 1)
  assert.equal(end.z, start.z)
  life.reset()
  life.tick(0, 0)
  assert.equal(leaves.count, 0)
})

test('a crab seeks dry ground, tracks wash away, and construction startles a perched butterfly', () => {
  const { life, flow, beach, get, prop } = fixture()
  const crab = prop('crab', 6, 4)
  const flower = prop('flower', 7, 4)
  flow.depth.fill(0)
  flow.depth[beach.index(6, 4)] = 0.15
  for (let i = 0; i < 17; i++) life.tick(0.05, i * 0.05)
  assert.equal(flow.depth[beach.index(crab.position.x, crab.position.z)], 0)
  assert.ok(get('Crab tracks').count > 1)
  const before = position(get('Butterflies'))
  life.disturb(flower.position.x, flower.position.z)
  flow.depth.fill(0.09)
  life.tick(0.1, 0.96)
  assert.ok(position(get('Butterflies')).y > before.y)
  assert.equal(get('Crab tracks').count, 1)
  assert.equal(crab.userData.spec.x, 6)
})

test('wind shakes coconuts loose and the tide brings bounded flotsam ashore', () => {
  const { life, get, prop, flow, beach } = fixture()
  prop('palm', -6, 4)
  for (let i = 0; i <= 320; i++) life.tick(0.1, i * 0.1, 'wind')
  for (const name of ['Fallen coconuts', 'Sea glass bottles', 'Beached shells', 'Driftwood']) {
    const m = get(name)
    assert.ok(m.count > 0 && m.count <= m.instanceMatrix.count, name)
    assert.ok(m.instanceMatrix.array.every(Number.isFinite))
  }
  const bottles = get('Sea glass bottles')
  const first = position(bottles, bottles.count - 1)
  assert.ok(flow.depth[beach.index(first.x, first.z)] < 0.025)
})

test('the river school swims upstream and gathers beside a closed gate', () => {
  const { scene, beach, flow, objects, get } = fixture()
  const reef = createReef(scene, beach, true)
  reef.reset()
  const school = get('Shoals')
  const river = () => Array.from({ length: school.count }, (_, i) => position(school, i)).filter(p => p.z > 0)
  reef.tick(0, false, flow)
  const initial = river()
  assert.equal(initial.length, 6)
  reef.tick(0.2, false, flow, [], 0.2)
  assert.ok(river()[0].z > initial[0].z)
  const gate = new T.Group()
  gate.userData.spec = { type: 'sluice', open: false, z: 9, x: beach.sourceX(9), length: 5 }
  objects.add(gate)
  for (let i = 1; i < 160; i++) reef.tick(i * 0.1, false, flow, objects.children, 0.1)
  assert.equal(river().filter(p => Math.abs(p.z - 9) < 1.6).length, 6)
})

test('fry appear in an isolated tide pool and disappear on dry sand', () => {
  const { scene, beach, get } = fixture(0)
  beach.h.fill(0)
  beach.water.fill(DRY)
  const reef = createReef(scene, beach, true)
  reef.reset()
  const center = beach.index(0, 0)
  for (let j = -8; j <= 8; j++)
    for (let i = -8; i <= 8; i++) beach.water[center + j * N + i] = 0.23
  reef.tick(0)
  assert.equal(get('Shoals').count, 2)
  beach.water.fill(DRY)
  reef.tick(0.1)
  assert.equal(get('Shoals').count, 0)
})
