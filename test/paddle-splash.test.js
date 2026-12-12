import test from 'node:test'
import assert from 'node:assert/strict'
import * as T from 'three'
import { createPaddleSplash } from '../src/paddle-splash.js'
import { createWorkshop } from '../src/workshop.js'

function setup(mobile = false) {
  const scene = new T.Scene()
  const uniforms = { clock: { value: 0 }, night: { value: 0 }, glow: { value: 0 }, sunset: { value: 0 } }
  const fx = createPaddleSplash(scene, uniforms, mobile)
  const mesh = scene.getObjectByName('paddle-splash')
  const { geometry } = mesh
  const wheel = createWorkshop(undefined, mobile).build({ type: 'waterwheel' })
  const rotor = wheel.getObjectByName('rotor')
  wheel.position.set(0, 0.08, 0)
  wheel.userData.speed = 1
  rotor.rotation.x = 0.2
  const flow = {
    beach: { water: [0, 0], index: (_, z) => Number(z > 0.4) },
    depth: [0.5, 0.5], vx: [0, 0], vz: [0, 0],
  }
  function frame(clock = 0, draw = () => fx.wheel(wheel, flow, clock)) {
    uniforms.clock.value = clock
    fx.begin()
    draw()
    fx.end()
    const { spot, motion } = geometry.attributes
    assert.equal(mesh.visible, geometry.instanceCount > 0)
    assert.ok(geometry.instanceCount <= spot.count)
    return Array.from({ length: geometry.instanceCount }, (_, i) => ({
      x: spot.getX(i), y: spot.getY(i), z: spot.getZ(i), radius: spot.getW(i),
      vx: motion.getX(i), vy: motion.getY(i), vz: motion.getZ(i),
    }))
  }
  return { wheel, rotor, flow, fx, mesh, frame, uniforms }
}

test('water rides the rising blades, flies along the tangent and falls under gravity', () => {
  const { rotor, wheel, frame, mesh, uniforms } = setup()
  assert.equal(mesh.material.uniforms, uniforms)
  assert.equal(mesh.material.depthWrite, true)
  const start = frame()
  assert.deepEqual(frame(), start)
  assert.ok(start.some((d) => d.radius < 0))
  assert.ok(start.some((d) => d.z < 0 && d.vy > 0.5))
  const drop = start.find((d) => d.z < 0 && d.vy < -0.5 && d.y > 0.1)
  assert.ok(drop && drop.vz < 0)
  const dt = 1 / 120
  rotor.rotation.x += wheel.userData.speed * dt
  const next = frame(dt).find((d) => d.radius === drop.radius && d.z < 0)
  assert.ok(Math.abs(next.vy - (drop.vy - 18 * dt)) < 1e-5)
  assert.ok(Math.abs(next.y - (drop.y + dt * (drop.vy - 9 * dt))) < 1e-5)
  assert.ok(Math.abs(next.z - (drop.z + dt * drop.vz)) < 1e-5)
})

test('the spray reverses and turns with the wheel, disappearing if the blades are dry, flooded or still', () => {
  const { rotor, wheel, flow, frame } = setup(true)
  wheel.userData.speed = -1
  rotor.rotation.x = -0.2
  wheel.rotation.y = Math.PI / 2
  assert.ok(frame().some((d) => d.x > 0.8 && d.vy > 0))
  wheel.userData.speed = 0
  assert.equal(frame().length, 0)
  wheel.userData.speed = 1
  flow.depth.fill(0)
  assert.equal(frame().length, 0)
  flow.depth.fill(0.5)
  for (const level of [-1, 2]) {
    flow.beach.water.fill(level)
    assert.equal(frame().length, 0)
  }
  flow.beach.water.fill(0)
  wheel.rotation.y = 0
  flow.depth[1] = 0
  assert.ok(frame().every((d) => d.z < 0))
})

test('outlet spray follows the jet and clock, then clears with the flow or dry bed', () => {
  for (const mobile of [true, false]) {
    const { fx, flow, frame } = setup(mobile)
    const hit = { x: 1, y: 0, z: 1, strength: 1 }
    const spray = (clock) => frame(clock, () => fx.impact(hit, flow, clock))
    const initial = spray(3)
    assert.equal(initial.filter((d) => d.radius > 0).length, mobile ? 4 : 7)
    assert.ok(initial.every((d) => d.y >= 0 && Math.hypot(d.x - 1, d.z - 1) < 0.33))
    assert.deepEqual(spray(3), initial)
    assert.notDeepEqual(spray(3.1), initial)
    hit.strength = 0.1
    assert.ok(spray(3).length < initial.length)
    hit.strength = 0
    assert.equal(spray(3).length, 0)
    hit.strength = 1
    flow.depth[1] = 0
    assert.equal(spray(3).length, 0)
  }
})

test('spray from an overhead jet starts on the struck side and follows the rotating tips', () => {
  const { wheel, fx, flow, rotor, frame } = setup()
  const hit = { x: 0, y: 0, z: -1.14, strength: 1, wheel, axial: 0, side: -1, lip: 1.8 }
  const airborne = () => frame(0, () => fx.impact(hit, flow, 0)).filter((d) => d.y > 0.4)
  const initial = airborne()
  assert.ok(initial.length > 0 && initial.every((d) => d.z < 0))
  assert.deepEqual(airborne(), initial)
  rotor.rotation.x += 0.12
  assert.notDeepEqual(airborne(), initial)
  hit.side = 1
  assert.ok(airborne().some((d) => d.z > 0))
  hit.wheel = null
  assert.deepEqual(airborne(), [])
})
