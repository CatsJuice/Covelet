import test from 'node:test'
import assert from 'node:assert/strict'
import * as T from 'three'
import { createWorkshop, workshopTypes, spanTypes } from '../src/workshop.js'
import { sandBuildings } from '../src/construction.js'
import { Beach } from '../src/terrain.js'
import { Flow } from '../src/flow.js'
import { CORE, SHELF, HALF, N, DRY, width } from '../src/grid.js'

const spec = (type, patch) => ({ type, x: 0, z: 0, size: 1, length: 4, rotation: 0, ...patch })
const volume = (flow) => flow.depth.reduce((v, h, k) => v + h * width[k % N] * width[Math.floor(k / N)], 0)

function basin() {
  const beach = new Beach()
  beach.h.fill(0)
  beach.water.fill(DRY)
  const flow = new Flow(beach)
  return { beach, flow, kit: createWorkshop() }
}

test('every workshop model has finite, indexed geometry at both detail levels', () => {
  for (const mobile of [false, true]) {
    const kit = createWorkshop(undefined, mobile)
    for (const type of workshopTypes) {
      const variants = type === 'mold' ? [0, 1, 2] : [0]
      for (const variant of variants) {
        const o = kit.build(spec(type, { length: 14, size: 0.7, variant, deck: 0.1 }))
        assert.ok(o.getObjectByName('frame'), type)
        assert.equal(!!o.getObjectByName('base'), sandBuildings.has(type), type)
        for (const child of o.children) {
          const {
            index,
            attributes: { position, normal, color },
          } = child.geometry
          assert.ok(index.count > 0 && index.count % 3 === 0, child.name)
          assert.ok(index.array.every((i) => i < position.count))
          assert.ok(position.array.every(Number.isFinite))
          assert.ok(normal.array.every(Number.isFinite))
          assert.ok(color.array.every(Number.isFinite))
          assert.equal(position.count, color.count)
        }
        kit.release(o)
      }
    }
  }
})

test('fixed parts share buffers, individual poses and disposable spans are independent', () => {
  const kit = createWorkshop()
  const a = kit.build(spec('waterwheel')),
    b = kit.build(spec('waterwheel'))
  const rotor = a.getObjectByName('rotor'),
    other = b.getObjectByName('rotor')
  assert.equal(rotor.geometry, other.geometry)
  rotor.rotation.x = 1
  assert.ok(other.rotation.x === 0)
  const forms = [0, 1, 2].map(
    (variant) => kit.build(spec('mold', { variant })).getObjectByName('frame').geometry,
  )
  assert.equal(new Set(forms).size, 3)
  for (const type of spanTypes) {
    const o = kit.build(spec(type))
    let disposed = 0
    for (const child of o.children) child.geometry.addEventListener('dispose', () => disposed++)
    kit.release(o)
    assert.equal(disposed, o.children.length)
  }
})

test('pump and flume move volume across both grid seams and stop with no source', () => {
  const { beach, flow, kit } = basin()
  for (const x of [CORE, SHELF]) {
    for (const type of ['pump', 'flume']) {
      flow.depth.fill(0)
      const from = beach.index(x - 2, 0),
        to = beach.index(x + 2, 0)
      flow.depth[from] = 0.55
      const initial = volume(flow)
      const o = kit.build(spec(type, { x }))
      const objects = new T.Group().add(o)
      kit.transfer(objects, flow, 1 / 30)
      assert.ok(flow.depth[from] < 0.55 && flow.depth[to] > 0)
      assert.ok(o.userData.flowRate > 0)
      assert.ok(Math.abs(initial - volume(flow)) < 1e-7)
      kit.tick(o, flow, 0.08, 1)
      assert.ok(o.getObjectByName('stream').visible)
      flow.depth[from] = 0
      kit.transfer(objects, flow, 1 / 30)
      kit.tick(o, flow, 0.08, 1)
      assert.equal(o.userData.flowRate, 0)
      assert.ok(!o.getObjectByName('stream').visible)
    }
  }
})

test('a narrow inlet above a broad pool equalises without overshooting', () => {
  const { beach, flow, kit } = basin()
  const from = beach.index(CORE - 2, 0)
  const to = beach.index(CORE + 2, 0)
  flow.depth[from] = 0.5
  for (let row = -3; row <= 3; row++) {
    for (let col = -1; col <= 1; col++) flow.depth[to + row * N + col] = 0.49
  }
  const before = volume(flow)
  const objects = new T.Group().add(kit.build(spec('flume', { x: CORE })))
  kit.transfer(objects, flow, 1 / 30)
  assert.ok(flow.depth[from] < 0.5)
  assert.ok(flow.depth[from] + 1e-7 >= flow.depth[to])
  assert.ok(Math.abs(volume(flow) - before) < 1e-7)
})

test('a flowing spout follows the receiving surface, freezes on pause and releases its resources', () => {
  const { flow, kit } = basin()
  for (const type of ['flume', 'pump']) {
    const o = kit.build(spec(type, { rotation: Math.PI / 2 }))
    o.rotation.y = Math.PI / 2
    o.position.y = 1
    const tick = (dt = 1 / 30) => kit.tick(o, flow, dt, 1)
    assert.equal(tick(), undefined)
    assert.equal(o.getObjectByName('stream'), undefined)
    flow.depth.fill(0.1)
    o.userData.flowRate = 0.18
    const hit = tick()
    const stream = o.getObjectByName('stream')
    const { fall, reach, travel, rate } = stream.material.uniforms
    assert.ok(stream.visible && stream.material.isShaderMaterial && stream.material.transparent)
    assert.ok(rate.value > 0 && rate.value < 1)
    assert.equal(reach.value > 0, type === 'flume')
    assert.ok(Math.abs(hit.x) < 1e-6 && Math.abs(hit.z + 2 + reach.value) < 1e-6)
    const distance = travel.value, drop = fall.value
    tick(0)
    assert.equal(travel.value, distance)
    flow.depth.fill(0.73)
    assert.ok(Math.abs(tick().y - 0.73) < 1e-6)
    assert.ok(travel.value > distance && fall.value < drop)
    o.userData.spec.enabled = false
    assert.equal(tick(), undefined)
    assert.equal(stream.visible, false)
    let disposed = 0
    for (const resource of [stream.material, stream.geometry])
      resource.addEventListener('dispose', () => disposed++)
    kit.release(o)
    assert.equal(disposed, 2)
  }
})

test('the stream bends around a rotated wheel and falls freely again after removal', () => {
  const { flow, kit } = basin()
  const o = kit.build(spec('flume'))
  const wheel = kit.build(spec('waterwheel'))
  const scene = new T.Group().add(o, wheel)
  o.position.y = 1.1
  o.userData.flowRate = 0.18
  wheel.rotation.y = Math.PI / 2
  const tick = () => kit.tick(o, flow, 1 / 30, 2)
  flow.depth.fill(0.2)
  for (const side of [1, -1]) {
    wheel.position.set(2.3 - 0.79 * side, 0.25, 0)
    const hit = tick()
    assert.equal(hit.wheel, wheel)
    assert.equal(hit.side, side)
    assert.ok(Math.abs(hit.x - wheel.position.x - side * 1.137) < 1e-6)
    assert.ok(Math.abs(hit.z) < 1e-6)
  }
  wheel.position.z = 1
  assert.equal(tick().wheel, null)
  wheel.position.z = 0
  assert.equal(tick().wheel, wheel)
  scene.remove(wheel)
  const free = tick()
  assert.equal(free.wheel, null)
  assert.ok(free.x > 2 && free.x < 2.49)
  assert.equal(o.getObjectByName('stream').material.uniforms.wheel.value.w, 0)
  assert.ok(flow.depth.every((v) => v === Math.fround(0.2)))
})

test('gravity, pump lift, orientation, switch and solid ports determine discharge', () => {
  const { beach, flow, kit } = basin()
  beach.h.fill(1)
  const from = beach.index(0, 2),
    to = beach.index(0, -2)
  beach.h[from] = 0
  flow.depth[from] = 0.65
  const make = (type) => kit.build(spec(type, { rotation: Math.PI / 2 }))
  const pump = make('pump'),
    flume = make('flume')
  const objects = new T.Group().add(pump, flume)
  pump.userData.spec.enabled = false
  kit.transfer(objects, flow, 1 / 30)
  assert.equal(pump.userData.flowRate, 0)
  assert.equal(flume.userData.flowRate, 0)
  pump.userData.spec.enabled = true
  beach.barrier[to] = 1
  kit.transfer(objects, flow, 1 / 30)
  assert.equal(pump.userData.flowRate, 0)
  beach.barrier[to] = 0
  kit.transfer(objects, flow, 1 / 30)
  assert.ok(pump.userData.flowRate > 0 && flow.depth[to] > 0)
  assert.equal(flume.userData.flowRate, 0)
  beach.h.fill(4)
  beach.h[from] = 0
  kit.transfer(objects, flow, 1 / 30)
  assert.equal(pump.userData.flowRate, 0)
  const edge = kit.build(spec('pump', { x: HALF - 1 }))
  objects.add(edge)
  kit.transfer(objects, flow, 1 / 30)
  assert.equal(edge.userData.flowRate, 0)
})

test('wheel accelerates, coasts, ignores axial current and reverses with stream direction', () => {
  const { beach, flow, kit } = basin()
  const wheel = kit.build(spec('waterwheel'))
  const spin = (dt) => kit.tick(wheel, flow, dt, 0)
  beach.water.fill(-0.1)
  flow.vx.fill(2)
  spin(1)
  assert.equal(wheel.userData.speed, 0)
  flow.vz.fill(-1)
  spin(0.1)
  const start = wheel.userData.speed
  spin(1)
  const full = wheel.userData.speed
  assert.ok(start > 0 && start < full && full > 0.9)
  beach.water.fill(DRY)
  spin(0.1)
  assert.ok(wheel.userData.speed > 0 && wheel.userData.speed < full)
  spin(8)
  assert.equal(wheel.userData.speed, 0)
  beach.water.fill(0)
  wheel.rotation.y = Math.PI / 2
  spin(1)
  assert.ok(wheel.userData.speed < -1.5)
})

test('gauge, campfire, lighthouse, hammock and mill respond to the water and weather', () => {
  const { beach, flow, kit } = basin()
  const gauge = kit.build(spec('gauge'))
  const fire = kit.build(spec('campfire'))
  const light = kit.build(spec('lighthouse'))
  const bed = kit.build(spec('hammock'))
  const mill = kit.build(spec('windmill'))
  const k = beach.index(0, 0)
  kit.tick(gauge, flow, 0, 0)
  assert.equal(gauge.getObjectByName('float').visible, false)
  kit.tick(fire, flow, 0.1, 1, 1)
  assert.ok(fire.getObjectByName('embers').visible)
  flow.depth[k] = beach.water[k] = 0.75
  kit.tick(gauge, flow, 0.1, 1)
  assert.equal(gauge.userData.level, 0.75)
  assert.ok(gauge.getObjectByName('float').position.y > 0.75)
  kit.tick(fire, flow, 0.1, 1, 1)
  assert.equal(fire.getObjectByName('fire').visible, false)
  kit.tick(light, flow, 1, 1, 0)
  assert.equal(light.getObjectByName('beam').visible, false)
  kit.tick(light, flow, 1, 2, 1)
  assert.ok(light.getObjectByName('beam').visible)
  kit.tick(bed, flow, 1, 1, 0, 1)
  assert.notEqual(bed.getObjectByName('cloth').rotation.x, 0)
  kit.tick(mill, flow, 1, 1, 0, 0)
  assert.ok(mill.getObjectByName('rotor').rotation.z === 0)
  kit.tick(mill, flow, 1, 1, 0, 2.5)
  assert.ok(mill.getObjectByName('rotor').rotation.z < -1)
})
