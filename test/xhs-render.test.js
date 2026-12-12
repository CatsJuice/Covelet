import test from 'node:test'
import assert from 'node:assert/strict'
import * as T from 'three'
import { createBeachKit } from '../src/beach.js'
import { createCastleKit } from '../src/castle.js'
import { createCoast } from '../src/coast.js'
import { createTerrainMesh } from '../src/terrain-mesh.js'
import { buildSluice } from '../src/sluice.js'
import { AXIS, grid, N } from '../src/grid.js'
import { mobileProfiles, pixelRatio } from '../src/performance.js'
import { fitView, LOOK_HEIGHT } from '../src/view.js'
import { createOcean } from '../src/water.js'

test('adaptive terrain has no open interior edges across tiles and grid resolutions', () => {
  const beach = { h: new Float32Array(N * N), base: new Float32Array(N * N) }
  for (let i = 0; i < N; i++) beach.h[i * N + Math.floor(i * 0.7)] = -1
  const cap = mobileProfiles[2].segments
  const indices = new Uint16Array(6 * cap ** 2), cells = new Uint32Array((cap + 1) ** 2)
  const build = createTerrainMesh(beach, indices, cells)
  for (const { segments } of mobileProfiles) {
    const { count, length } = build({ x0: 0, x1: N - 1, z0: 0, z1: N - 1 }, segments)
    assert.ok(count > 0 && count <= cells.length && length <= 6 * segments ** 2)
    const edges = new Set()
    for (let i = 0; i < length; i += 3) {
      for (let j = 0; j < 3; j++) {
        const a = indices[i + j], b = indices[i + (j + 1) % 3]
        assert.ok(a < count && b < count && a !== b)
        // Neighbouring triangles must draw the same edge in opposite directions.
        if (!edges.delete(b * count + a)) edges.add(a * count + b)
      }
    }
    for (const edge of edges) {
      const a = cells[Math.floor(edge / count)], b = cells[edge % count]
      const outerX = a % N === b % N && (a % N === 0 || a % N === N - 1)
      const outerZ = Math.max(a, b) < N || Math.min(a, b) >= N * (N - 1)
      assert.ok(outerX || outerZ, `unpaired edge from cell ${a} to ${b}`)
    }
  }
})

test('mobile meshes cover the same camera footprint and read the original simulation cells', () => {
  const beach = { h: Float32Array.from({ length: N * N }, (_, i) => Math.sin(i / 853)) }
  globalThis.document = { createElement: () => ({}) }
  let web, mobile
  try {
    web = createCoast(new T.Scene(), beach)
    mobile = createCoast(new T.Scene(), beach, true)
  } finally {
    delete globalThis.document
  }
  const view = { yaw: 0.545, pitch: 0.85, x: -0.35, y: LOOK_HEIGHT, z: 0.84, zoom: 0.8 }
  function patch(coast, bounds, limit) {
    coast.frame(view, bounds, limit)
    coast.updateTerrain()
    const { attributes, drawRange, index } = coast.ground.geometry
    const p = attributes.position
    // Adaptive triangles emit shared vertices in traversal order.
    const bounds3 = new T.Box3(), point = new T.Vector3()
    const used = index.array.subarray(0, drawRange.count)
    assert.ok(used.every((i) => i < p.count))
    for (const i of used) bounds3.expandByPoint(point.fromBufferAttribute(p, i))
    const { min, max } = bounds3
    for (let k = 0; k < used.length; k += 17) {
      const i = used[k]
      const x = grid(p.getX(i)), z = grid(p.getZ(i))
      assert.equal(p.getX(i), AXIS[x])
      assert.equal(p.getZ(i), AXIS[z])
      assert.equal(p.getY(i), beach.h[z * N + x])
      assert.ok(Math.abs(attributes.normal.getY(i)) <= 1)
    }
    return { bounds: [min.x, min.z, max.x, max.z], triangles: drawRange.count / 3 }
  }
  for (const zoom of [0.8, 4.5, 0.17]) {
    view.zoom = zoom
    const bounds = fitView(view, 390 / 844)
    const full = patch(web, bounds)
    // The patch covers a complete orbit around the pivot, and the desktop
    // mesh still draws every cell within its four grid-aligned edges.
    const [x0, z0, x1, z1] = full.bounds
    assert.equal(full.triangles, 2 * (grid(x1) - grid(x0)) * (grid(z1) - grid(z0)))
    assert.ok(x0 <= view.x - bounds.radius && x1 >= view.x + bounds.radius)
    assert.ok(z0 <= view.z - bounds.radius && z1 >= view.z + bounds.radius)
    let previous = 0
    for (const tier of mobileProfiles) {
      const reduced = patch(mobile, bounds, tier.segments)
      assert.deepEqual(reduced.bounds, full.bounds)
      assert.ok(reduced.triangles >= previous && reduced.triangles <= 2 * tier.segments ** 2)
      previous = reduced.triangles
      for (let i = 0; i < 24; i++) {
        view.yaw = (i * Math.PI) / 12
        assert.equal(mobile.frame(view, fitView(view, 390 / 844), tier.segments), undefined)
      }
      const ratio = pixelRatio(tier, 1200, 1600, 3)
      assert.ok(ratio <= 1.5 && 1200 * 1600 * ratio ** 2 <= 2000000)
    }
  }
})

test('instanced props stay individually pickable and track sculpting, adding and removal', () => {
  const kit = createBeachKit(true)
  const scene = new T.Scene()
  const objects = new T.Group()
  const first = kit.build({ type: 'rock' })
  const second = kit.build({ type: 'rock' })
  objects.add(first)
  const sync = () => {
    objects.updateMatrixWorld(true)
    kit.syncInstances(scene, objects)
    assert.equal(scene.children.length, 1)
    return scene.children[0]
  }
  assert.equal(sync().count, 1)
  second.position.set(2, 1, 0)
  objects.add(second)
  const mesh = sync()
  assert.equal(mesh.count, 2)
  assert.equal(second.children[0].visible, false)
  const ray = new T.Raycaster(new T.Vector3(2, 5, 0), new T.Vector3(0, -1, 0))
  assert.equal(ray.intersectObjects(objects.children)[0].object.parent, second)
  objects.remove(first)
  second.position.y = 2
  assert.equal(sync().count, 1)
  const matrix = new T.Matrix4()
  mesh.getMatrixAt(0, matrix)
  assert.deepEqual(matrix.elements, second.matrixWorld.elements)
  objects.remove(second)
  assert.equal(sync().visible, false)
  kit.dispose()
  assert.equal(scene.children.length, 0)
})

test('lightweight props and castle meshes preserve nonempty, finite geometry', () => {
  for (const [factory, types] of [
    [(mobile) => createBeachKit(mobile), ['palm', 'grass', 'shell', 'reeds', 'star', 'pebbles']],
    [(mobile) => createCastleKit(new T.MeshStandardMaterial(), mobile), ['tower', 'wall', 'gate', 'keep']],
  ]) {
    const web = factory(false), mobile = factory(true)
    for (const type of types) {
      function triangles(kit) {
        let count = 0
        kit.build({ type }).traverse((m) => {
          if (!m.isMesh) return
          const { attributes, index } = m.geometry
          assert.ok(attributes.position.array.every(Number.isFinite))
          assert.ok(attributes.normal.array.every(Number.isFinite))
          assert.ok(index.array.every((x) => x < attributes.position.count))
          count += index.count / 3
        })
        return count
      }
      const reduced = triangles(mobile)
      assert.ok(reduced > 0 && reduced < triangles(web), type)
    }
  }
})

test('mobile water can disable and re-enable the mirror while preserving refraction', () => {
  const region = { x0: 0, x1: 1, z0: 0, z1: 1 }
  const cells = new Float32Array(N * 2).fill(1)
  const beach = { h: cells, wet: cells, water: cells, packed: cells }
  const base = { clock: { value: 0 }, field: { value: null }, fieldWindow: { value: new T.Vector4() } }
  const ocean = createOcean(beach, base, '', new T.Mesh(), region, true)
  ocean.update({ depth: cells, vx: cells, vz: cells })
  const camera = new T.PerspectiveCamera(), scene = new T.Scene(), tools = new T.Scene()
  let copies = 0, mirrors = 0
  const renderer = {
    getDrawingBufferSize: (size) => size.set(1080, 1920),
    getClearColor() {},
    setClearColor() {},
    setRenderTarget() {},
    copyFramebufferToTexture() { copies++ },
    render(s, c) { if (c !== camera) mirrors++ },
  }
  for (const enabled of [false, true, false, true]) {
    ocean.setReflections(enabled)
    ocean.render(renderer, scene, camera, tools)
    const mirror = ocean.uniforms.mirror.value
    if (enabled) assert.ok(mirror.image.width <= 320 && mirror.image.height <= 480)
    else assert.equal(mirror, null)
  }
  assert.equal(mirrors, 2)
  assert.equal(copies, 4)
})

test('mobile scenery returns after panning and remains available to the reflection camera', () => {
  const kit = createBeachKit(true)
  const scene = new T.Scene()
  const objects = new T.Group()
  const camera = new T.PerspectiveCamera(45, 1, 0.1, 50)
  for (const x of [0, 30]) {
    const rock = kit.build({ type: 'rock' })
    rock.position.set(x, 0, -5)
    objects.add(rock)
  }
  objects.updateMatrixWorld(true)
  for (const x of [0, 30, 0]) {
    camera.position.x = x
    camera.updateMatrixWorld()
    kit.syncInstances(scene, objects, camera)
    assert.equal(scene.children[0].count, 1)
    const matrix = new T.Matrix4()
    scene.children[0].getMatrixAt(0, matrix)
    assert.equal(matrix.elements[12], x)
  }
  kit.syncInstances(scene, objects)
  assert.equal(scene.children[0].count, 2)
  kit.dispose()
})

test('mobile sluice retains gate travel and wheel rotation with fewer triangles', () => {
  const spec = { length: 5.2, open: false }
  const web = buildSluice(spec)
  const mobile = buildSluice(spec, true)
  const count = (model) => model.children.reduce((sum, part) => sum + part.geometry.index.count / 3, 0)
  assert.ok(count(mobile) < count(web) * 0.6)
  for (const open of [true, false]) {
    web.userData.setOpen(open)
    mobile.userData.setOpen(open)
    for (const dt of [0.1, 0.3, 1]) {
      web.userData.tick(dt)
      mobile.userData.tick(dt)
      assert.equal(mobile.children[1].position.y, web.children[1].position.y)
      assert.equal(mobile.children[2].rotation.y, web.children[2].rotation.y)
    }
  }
})

test('battery saver keeps all decorative items visible and individually pickable across tier changes', () => {
  const kit = createBeachKit(true)
  const scene = new T.Scene()
  const objects = new T.Group()
  const kinds = ['grass', 'reeds', 'flower', 'rock', 'pebbles', 'shell', 'star', 'palm']
  for (const [i, type] of kinds.entries()) {
    const item = kit.build({ type })
    item.position.x = i * 5
    objects.add(item)
  }
  objects.updateMatrixWorld(true)
  const ray = new T.Raycaster(new T.Vector3(30, 3, 0), new T.Vector3(0, -1, 0))
  const star = objects.children[6]
  for (const saver of [false, true, false]) {
    kit.syncInstances(scene, objects, null, saver)
    assert.equal(star.visible, !saver)
    assert.equal(objects.children[7].visible, !saver)
    const active = scene.children.filter((m) => m.visible)
    assert.equal(active.length, saver ? kinds.length : kinds.length - 2)
    assert.equal(ray.intersectObjects(objects.children)[0].object.parent, star)
    for (const mesh of active) {
      assert.equal(mesh.count, 1)
      assert.ok(mesh.geometry.index.count > 0)
      assert.ok(mesh.geometry.attributes.position.array.every(Number.isFinite))
    }
  }
  kit.dispose()
})
