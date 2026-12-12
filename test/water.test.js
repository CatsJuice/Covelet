import test from 'node:test'
import assert from 'node:assert/strict'
import * as T from 'three'
import { N, grid, AXIS } from '../src/grid.js'
import { createOcean } from '../src/water.js'

function makeOcean(region) {
  const cells = () => new Float32Array(N * N)
  const beach = { h: cells(), wet: cells(), water: cells(), packed: new Uint8Array(N * N) }
  const flow = { depth: cells(), vx: cells(), vz: cells() }
  const base = { clock: { value: 0 }, field: { value: null }, fieldWindow: { value: new T.Vector4() } }
  const ocean = createOcean(beach, base, '', new T.Mesh(), region)
  return { beach, flow, base, ocean }
}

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
