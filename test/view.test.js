import test from 'node:test'
import assert from 'node:assert/strict'
import { PerspectiveCamera, Raycaster, Vector3 } from 'three'
import {
  fitView,
  centerView,
  LOOK_HEIGHT,
  offsetAt,
  setCamera,
  anchorView,
  applyViewGesture,
  MIN_ZOOM,
  MAX_ZOOM,
  MIN_PITCH,
} from '../src/view.js'
import { HALF, MIN_HEIGHT, MAX_HEIGHT, N, AXIS, grid } from '../src/grid.js'

test('grid covers the old beach and outer banks with a continuous coordinate mapping', () => {
  assert.equal(AXIS[0], -HALF)
  assert.equal(AXIS[N - 1], HALF)
  for (let i = 0; i < N; i++) {
    assert.equal(grid(AXIS[i]), i)
    if (i > 0) assert.equal(grid((AXIS[i - 1] + AXIS[i]) / 2), i - 0.5)
  }
})

test('all perspective corners remain editable at full pan for narrow, wide and low-angle views', () => {
  const raycaster = new Raycaster(),
    p = new Vector3(),
    cam = new PerspectiveCamera(34, 1, 0.08, 1200)
  for (const aspect of [0.36, 0.462, 1, 1.6, 2.4, 4]) {
    for (const pitch of [MIN_PITCH, 0.607, 0.83, 1.48]) {
      for (const yaw of [0, 0.545, 1.4, 2.54, 3.9, 5.3]) {
        for (const zoom of [MIN_ZOOM, 0.8, MAX_ZOOM]) {
          for (const x of [-120, 120])
            for (const z of [-120, 120])
              for (const y of [MIN_HEIGHT, LOOK_HEIGHT, MAX_HEIGHT]) {
                const v = { x, y, z, pitch, yaw, zoom }
                const f = fitView(v, aspect)
                setCamera(cam, v, f)
                for (const px of [-1, 1])
                  for (const py of [-1, 1]) {
                    raycaster.setFromCamera({ x: px, y: py }, cam)
                    const { ray } = raycaster
                    for (const level of [MIN_HEIGHT, MAX_HEIGHT]) {
                      const t = (level - ray.origin.y) / ray.direction.y
                      assert.ok(t > cam.near && t < cam.far)
                      ray.at(t, p)
                      assert.ok(Math.max(Math.abs(p.x), Math.abs(p.z)) <= HALF - 3.9999)
                      const d = offsetAt(f, px, py, level)
                      assert.ok(Math.abs(d.x + v.x - p.x) < 1e-7 && Math.abs(d.z + v.z - p.z) < 1e-7)
                    }
                  }
              }
        }
      }
    }
  }
})

test('equal towers look larger in the foreground, and orbit holds the chosen focus', () => {
  const camera = new PerspectiveCamera(34, 1, 0.08, 1200)
  const v = { x: -2, y: 0.3, z: 9, pitch: 0.83, yaw: 0, zoom: 0.77 }
  setCamera(camera, v, fitView(v, 1.6))
  const width = (z) => new Vector3(-1, 0.3, z).project(camera).x - new Vector3(-3, 0.3, z).project(camera).x
  assert.ok(width(15) > 1.22 * width(3))
  for (const yaw of [0, 1, 2, 4, 6]) {
    v.yaw = yaw
    setCamera(camera, v, fitView(v, 1.6))
    const p = new Vector3(-2, 0.3, 9).project(camera)
    assert.ok(Math.hypot(p.x, p.y) < 1e-10)
  }
})

test('the beach turns in the same direction as a two-finger twist', () => {
  const camera = new PerspectiveCamera()
  for (const direction of [1, -1]) {
    const view = { x: 0, y: 0, z: 0, pitch: 0.85, yaw: 0, zoom: 1 }
    // A clockwise quarter turn takes a point on the right down the screen (negative NDC y).
    applyViewGesture(view, 1, direction * Math.PI / 2)
    setCamera(camera, view, fitView(view, 390 / 844))
    const point = new Vector3(2, 0, 0).project(camera)
    assert.ok(Math.abs(point.x) < 1e-9)
    assert.equal(Math.sign(point.y), -direction)
  }
})

test('pointer zoom, pan and two-finger gestures retain the grabbed point on screen', () => {
  const cam = new PerspectiveCamera(34, 1, 0.08, 1200)
  const view = { x: 14, y: 1.2, z: 9, pitch: 0.79, yaw: 1.3, zoom: 0.8 }
  const anchor = new Vector3(15, 0.4, 12)
  for (const [x, y, zoom, yaw] of [
    [0.4, 0.2, 0.8, 1.3],
    [0.4, 0.2, 2.9, 1.3],
    [-0.45, 0.74, 0.6, 0.2],
    [-0.1, 0.3, 1.4, -0.7],
  ]) {
    Object.assign(view, { zoom, yaw })
    const lens = fitView(view, 1.6)
    anchorView(view, lens, anchor, x, y)
    setCamera(cam, view, lens)
    const p = anchor.clone().project(cam)
    assert.ok(Math.hypot(p.x - x, p.y - y) < 1e-9)
  }
})

test('a normal view reaches beyond the previous edge in every direction', () => {
  for (const x of [-80, 80])
    for (const z of [-80, 80]) {
      const v = { x, y: 0, z, pitch: 0.83, yaw: 1.4, zoom: 1 }
      fitView(v, 1.6)
      assert.equal(v.x, x)
      assert.equal(v.z, z)
    }
})

test('a jump to an outlying beach centers it even from a very wide overview', () => {
  for (const aspect of [0.46, 1.6, 2.4])
    for (const x of [-98, 98])
      for (const z of [-98, 98]) {
        const v = { y: 0, pitch: 0.5, yaw: 1.4, zoom: MIN_ZOOM }
        centerView(v, x, z, aspect)
        assert.ok(Math.hypot(v.x - x, v.z - z) < 0.001)
      }
})
