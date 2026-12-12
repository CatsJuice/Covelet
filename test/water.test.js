import test from 'node:test'
import assert from 'node:assert/strict'
import * as T from 'three'
import { N, grid, AXIS } from '../src/grid.js'
import { Beach } from '../src/terrain.js'
import { Flow } from '../src/flow.js'
import { createOcean } from '../src/water.js'

function makeOcean(region) {
  const cells = () => new Float32Array(N * N)
  const beach = {
    h: cells(), wet: cells(), water: cells(),
    packed: new Uint8Array(N * N), barrier: new Uint8Array(N * N),
  }
  const flow = { depth: cells(), vx: cells(), vz: cells() }
  const base = { clock: { value: 0 }, field: { value: null }, fieldWindow: { value: new T.Vector4() } }
  const ocean = createOcean(beach, base, '', new T.Mesh(), region)
  return { beach, flow, base, ocean }
}

test('whitewater follows an advancing front in any direction and fades behind it', () => {
  const region = { x0: 16, x1: 24, z0: 16, z1: 24 }
  const { beach, flow, base, ocean } = makeOcean(region)
  const start = 20 * N + 20
  function alpha(i) {
    const { width, data } = base.field.value.image
    const pixel = (Math.floor(i / N) - region.z0) * width + (i % N) - region.x0
    return T.DataUtils.fromHalfFloat(data[pixel * 4 + 3])
  }
  for (const step of [1, -1, N, -N]) {
    const v = Math.abs(step) === 1 ? flow.vx : flow.vz
    flow.depth.fill(0)
    flow.vx.fill(0)
    flow.vz.fill(0)
    for (const i of [start - step, start]) {
      beach.water[i] = flow.depth[i] = 0.17
      v[i] = Math.sign(step)
    }
    ocean.update(flow)
    assert.equal(alpha(start), 2)
    assert.equal(alpha(start + step), 0.5)
    beach.water[start + step] = flow.depth[start + step] = 0.12
    v[start + step] = Math.sign(step)
    ocean.update(flow)
    assert.equal(alpha(start), 1)
    assert.equal(alpha(start + step), 2)
  }
})

test('a stationary edge, cross-current, uphill bank and closed sluice stay free of front foam', () => {
  const { beach, flow, base, ocean } = makeOcean({ x0: 20, x1: 20, z0: 20, z1: 20 })
  const i = 20 * N + 20
  const spray = []
  for (const k of [i - 1, i, i - N, i + N]) beach.water[k] = flow.depth[k] = 0.12
  const alpha = () => {
    ocean.update(flow, (...args) => spray.push(args))
    return T.DataUtils.fromHalfFloat(base.field.value.image.data[3])
  }
  assert.equal(alpha(), 1)
  flow.vz[i] = 1
  assert.equal(alpha(), 1)
  flow.vx[i] = 1
  beach.h[i + 1] = 0.15
  assert.equal(alpha(), 1)
  beach.h[i + 1] = 0
  beach.barrier[i + 1] = 1
  assert.equal(alpha(), 1)
  assert.equal(spray.length, 0)
  beach.barrier[i + 1] = 0
  assert.equal(alpha(), 2)
  assert.deepEqual(spray, [[AXIS[20], beach.water[i], AXIS[20], 1, 1]])
})

function waterCurtain(ocean) {
  ocean.setReflections(false)
  const scene = new T.Scene(), camera = new T.PerspectiveCamera()
  let curtain
  const renderer = {
    getDrawingBufferSize: (size) => size.set(600, 400),
    copyFramebufferToTexture() {},
    render(s) {
      if (s !== scene) curtain = s.children.find(o => o.geometry.isInstancedBufferGeometry)
    },
  }
  ocean.render(renderer, scene, camera, new T.Scene())
  return curtain
}

test('a live drop throws a curtain into the pool with foam and spray, then vanishes as it drains', () => {
  const m = grid(0), k = m * N + m
  const region = { x0: m - 10, x1: m + 10, z0: m - 10, z1: m + 10 }
  const { ocean, flow, beach } = makeOcean(region)
  for (const step of [1, -1, N, -N]) {
    const v = Math.abs(step) === 1 ? flow.vx : flow.vz
    flow.depth.fill(0)
    for (let j = -1; j <= 8; j++) {
      const i = k + j * step
      flow.depth[i] = 0.3
      beach.water[i] = j > 1 ? 0.1 : j > 0 ? 0.8 : 1.4
      beach.h[i] = beach.water[i] - flow.depth[i]
    }
    v[k] = Math.sign(step) * 1.2
    const spray = []
    ocean.update(flow, (...args) => spray.push(args))
    const curtain = waterCurtain(ocean)
    assert.ok(curtain.visible)
    assert.equal(curtain.geometry.instanceCount, 1)
    const landing = curtain.geometry.attributes.landing
    assert.ok(landing.getZ(0) > 0.25 && landing.getW(0) > 1.29)
    const x = landing.getX(0) * landing.getZ(0)
    const z = landing.getY(0) * landing.getZ(0)
    assert.ok(spray.some(([a, , b]) => a === x && b === z))
    const { data, width } = ocean.uniforms.sedimentField.value.image
    const pixel = (grid(z) - region.z0) * width + grid(x) - region.x0
    assert.ok(data[2 * pixel + 1] > 200)
    v[k] *= -1
    ocean.update(flow)
    assert.equal(curtain.visible, false)
    v[k] *= -1
    flow.depth[k + step] = 0
    ocean.update(flow)
    assert.equal(curtain.visible, false)
    assert.equal(data[2 * pixel + 1], 0)
    v[k] = 0
  }
})

test('the waterfall preset keeps feeding a broad curtain after the initial water has passed', () => {
  const beach = new Beach(4)
  const flow = new Flow(beach)
  const base = { clock: { value: 0 }, field: { value: null }, fieldWindow: { value: new T.Vector4() } }
  const region = { x0: grid(-1), x1: grid(3), z0: grid(3), z1: grid(6) }
  const ocean = createOcean(beach, base, '', new T.Mesh(), region, true)
  for (let second = 0; second <= 8; second++) {
    if (second) flow.step(1, 0, 1, 0, 10)
    ocean.update(flow)
    const curtain = waterCurtain(ocean)
    assert.ok(curtain.visible)
    const { attributes, instanceCount } = curtain.geometry
    let falling = 0
    for (let i = 0; i < instanceCount; i++) {
      if (attributes.landing.getY(i) < 0 && attributes.landing.getW(i) > 0.7) falling++
    }
    assert.ok(falling >= 10, `only ${falling} falling columns at ${second}s`)
  }
})

test('sand and currents sample the same texel across a pan, a full overview and a zoom back in', () => {
  const region = { x0: 112, x1: 416, z0: 128, z1: 464 }
  const { beach, flow, base, ocean } = makeOcean(region)
  const { field, motionField } = ocean.uniforms
  const sample = (i, j) => {
    const k = j * N + i
    beach.h[k] = -1
    beach.wet[k] = 0.5
    beach.water[k] = 0.25
    flow.depth[k] = 1.25
    flow.vx[k] = -0.5
    flow.vz[k] = 1.25
    ocean.update(flow)
    const { x, y, z, w } = base.fieldWindow.value
    const { width, height, data } = base.field.value.image
    const center = (N - 1) / 2
    const u = (grid(AXIS[i]) - center + x) * z * width
    const v = (grid(AXIS[j]) - center + y) * w * height
    assert.ok(Math.abs(u - (i - region.x0 + 0.5)) < 1e-9)
    assert.ok(Math.abs(v - (j - region.z0 + 0.5)) < 1e-9)
    const pixel = Math.floor(v) * width + Math.floor(u)
    const rgba = data.slice(pixel * 4, pixel * 4 + 4)
    assert.deepEqual(Array.from(rgba, T.DataUtils.fromHalfFloat), [-1, 0.5, 0.25, 1])
    assert.deepEqual([...motionField.value.image.data.slice(pixel * 2, pixel * 2 + 2)], [104, 188])
  }
  sample(region.x1, region.z1)
  assert.equal(field, base.field)
  assert.equal(field.value.image.width, 320)
  assert.equal(field.value.image.height, 384)
  assert.equal(motionField.value.format, T.RGFormat)
  const disposed = []
  for (const t of [field.value, motionField.value]) t.addEventListener('dispose', () => disposed.push(t))
  region.x0 -= 16
  region.x1 -= 16
  sample(region.x0, region.z0)
  assert.equal(disposed.length, 0)
  Object.assign(region, { x0: 0, z0: 0, x1: N - 1, z1: N - 1 })
  sample(N - 1, N - 1)
  assert.equal(disposed.length, 2)
  Object.assign(region, { x0: 560, x1: N - 1, z0: 32, z1: 96 })
  sample(577, 84)
  assert.equal(field.value.image.width, 64)
  assert.equal(field.value.image.height, 128)
})

test('dry views still draw tools, and the first wet neighbour restores refraction and reflection', () => {
  const region = { x0: 16, z0: 16, x1: 48, z1: 48 }
  const { ocean, flow, beach } = makeOcean(region)
  const camera = new T.PerspectiveCamera()
  const scene = new T.Scene()
  const tools = new T.Scene().add(new T.Mesh())
  const calls = []
  const renderer = {
    getDrawingBufferSize: (size) => size.set(600, 400),
    getClearColor() {},
    setClearColor() {},
    setRenderTarget() {},
    copyFramebufferToTexture: () => calls.push('copy'),
    render(s, c) {
      calls.push(c !== camera ? 'reflection' : s === scene ? 'scene' : s === tools ? 'tools' : 'water')
    },
  }
  const edge = region.z0 * N + region.x0 - 1
  for (const depth of [0, 1, 0, 1]) {
    calls.length = 0
    beach.water[edge] = flow.depth[edge] = depth
    ocean.update(flow)
    ocean.render(renderer, scene, camera, tools)
    assert.deepEqual(calls, depth ? ['scene', 'copy', 'reflection', 'water', 'tools'] : ['scene', 'tools'])
  }
})
