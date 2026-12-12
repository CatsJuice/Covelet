import test from 'node:test'
import assert from 'node:assert/strict'
import { PerspectiveCamera, Raycaster, Vector3 } from 'three'
import {
  fitView,
  centerView,
  dragPitch,
  tiltView,
  LOOK_HEIGHT,
  offsetAt,
  setCamera,
  shorelineLens,
  anchorView,
  applyViewGesture,
  MIN_ZOOM,
  MAX_ZOOM,
  MIN_PITCH,
  MAX_PITCH,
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
  const ratio = width(15) / width(3)
  assert.ok(ratio > 1.03 && ratio < 1.06)
  for (const yaw of [0, 1, 2, 4, 6]) {
    v.yaw = yaw
    setCamera(camera, v, fitView(v, 1.6))
    const p = new Vector3(-2, 0.3, 9).project(camera)
    assert.ok(Math.hypot(p.x, p.y) < 1e-10)
  }
})

test('edge-to-edge perspective stays gentle even on a low, wide orbit', () => {
  const camera = new PerspectiveCamera()
  for (const aspect of [390 / 844, 1.6, 2.4, 4]) {
    for (const pitch of [MIN_PITCH, 0.58, 0.83, 1.48]) {
      const v = { x: 0, y: LOOK_HEIGHT, z: 0, pitch, yaw: 0, zoom: 0.77 }
      const f = fitView(v, aspect)
      setCamera(camera, v, f)
      const width = (ny) => {
        const { z } = offsetAt(f, 0, ny, v.y)
        return new Vector3(1, v.y, z).project(camera).x - new Vector3(-1, v.y, z).project(camera).x
      }
      const ratio = width(-1) / width(1)
      assert.ok(ratio > 1 && ratio <= 1.31, `aspect ${aspect}, pitch ${pitch}, ratio ${ratio}`)
      if (pitch === MIN_PITCH) assert.ok(ratio > 1.25)
      if (pitch >= 0.83) assert.ok(ratio < 1.1)
    }
  }
})

test('tilting the camera preserves the lens, orbit distance and pivot at every angle', () => {
  const camera = new PerspectiveCamera()
  for (const aspect of [390 / 844, 1.6, 4]) {
    for (const zoom of [1.02, MAX_ZOOM]) {
      for (const y of [MIN_HEIGHT, LOOK_HEIGHT, MAX_HEIGHT]) {
        const v = { x: 0.1, y, z: 4.38, yaw: 2.61, pitch: 0.86, zoom }
        const pivot = new Vector3(v.x, y, v.z)
        const start = fitView(v, aspect)
        for (let i = 0; i <= 64; i++) {
          const pitch = MIN_PITCH + (MAX_PITCH - MIN_PITCH) * Math.abs(i - 32) / 32
          tiltView(v, pitch, aspect)
          setCamera(camera, v, fitView(v, aspect))
          assert.ok(Math.abs(v.pitch - pitch) < 1e-10)
          assert.equal(v.zoom, zoom)
          assert.equal(camera.fov, start.fov)
          assert.ok(Math.abs(camera.position.distanceTo(pivot) - start.distance) < 1e-9)
          const center = pivot.clone().project(camera)
          assert.ok(Math.hypot(center.x, center.y) < 1e-9)
        }
      }
    }
  }
})

test('a tilt against the map boundary stops without a pan or a forced zoom', () => {
  for (const aspect of [390 / 844, 1.6, 4]) {
    for (const [zoom, x] of [[MIN_ZOOM, 0], [1, 84], [MAX_ZOOM, -98]]) {
      const v = { x, y: LOOK_HEIGHT, z: -x, pitch: MAX_PITCH, yaw: 0.6, zoom }
      const start = fitView(v, aspect)
      const pivot = [v.x, v.z, v.zoom]
      for (const pitch of [MIN_PITCH, MIN_PITCH, MAX_PITCH]) {
        tiltView(v, pitch, aspect)
        const f = fitView(v, aspect)
        assert.deepEqual([v.x, v.z, v.zoom], pivot)
        assert.equal(f.fov, start.fov)
        assert.equal(f.distance, start.distance)
        if (pitch === MAX_PITCH) assert.equal(v.pitch, pitch)
        else {
          assert.ok(v.pitch > MIN_PITCH)
          const edge = Math.max(Math.abs(v.x), Math.abs(v.z)) + f.radius
          assert.ok(edge <= HALF - 4 + 1e-9 && edge > HALF - 4.002)
        }
      }
    }
  }
})

test('vertical drags slow near the horizon and retrace the same path across different event rates', () => {
  const from = 0.86
  let pitch = dragPitch(from, -100)
  assert.ok(pitch < from && pitch > MIN_PITCH)
  assert.ok(dragPitch(pitch, 10) - pitch < dragPitch(from, 10) - from)
  for (let i = 0; i < 50; i++) pitch = dragPitch(pitch, 2)
  assert.ok(Math.abs(pitch - from) < 1e-10)
})

test('a full turn cannot push the pivot, change zoom or reframe a distant view', () => {
  for (const aspect of [0.36, 1.6, 2.4, 4]) {
    for (const pitch of [MIN_PITCH, 0.58, 0.83, 1.48]) {
      for (const zoom of [MIN_ZOOM, 0.8, MAX_ZOOM]) {
        const v = { x: 100, y: LOOK_HEIGHT, z: -100, pitch, yaw: 0, zoom }
        const { radius, distance, fov } = fitView(v, aspect)
        const start = { x: v.x, z: v.z, zoom: v.zoom }
        for (let i = 1; i <= 72; i++) {
          v.yaw = i * Math.PI / 36
          const f = fitView(v, aspect)
          assert.deepEqual({ x: v.x, z: v.z, zoom: v.zoom }, start)
          assert.ok(Math.abs(f.radius - radius) < 1e-9)
          assert.ok(Math.abs(f.distance - distance) < 1e-9)
          assert.ok(Math.abs(f.fov - fov) < 1e-9)
        }
      }
    }
  }
})

test('the far corner of a narrow low-angle overview is reachable with a long lens', () => {
  const camera = new PerspectiveCamera()
  const view = { x: 0, y: LOOK_HEIGHT, z: 0, pitch: MIN_PITCH, yaw: 0.6, zoom: MIN_ZOOM }
  const f = fitView(view, 390 / 844)
  setCamera(camera, view, f)
  const caster = new Raycaster()
  caster.setFromCamera({ x: 1, y: 1 }, camera)
  const t = (MIN_HEIGHT - caster.ray.origin.y) / caster.ray.direction.y
  assert.ok(t > 370 && t < camera.far)
  assert.ok(camera.far / camera.near < 40)
  const p = caster.ray.at(t, new Vector3()).project(camera)
  assert.ok(Math.abs(p.x - 1) < 1e-9 && Math.abs(p.y - 1) < 1e-9 && p.z < 1)
})

test('switching from a long lens to shore never pulls the view back first', () => {
  const beach = { height: () => -1, water: [0], index: () => 0 }
  for (const tilt of [-0.5, 0.115, 1.18]) {
    const v = { x: 0, y: LOOK_HEIGHT, z: 0, yaw: 0.6, pitch: 0.58, zoom: 1, tilt }
    const base = fitView(v, 1.6)
    let half = base.height / 2
    for (let i = 1; i <= 48; i++) {
      v.low = i / 48
      const f = shorelineLens(v, base, beach)
      assert.ok(f.eyeY >= 0.85)
      assert.ok(f.distance * f.tangent < half)
      half = f.distance * f.tangent
    }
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
