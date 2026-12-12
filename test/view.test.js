import test from 'node:test'
import assert from 'node:assert/strict'
import { OrthographicCamera, Raycaster, Vector3 } from 'three'
import { fitView, LOOK_HEIGHT } from '../src/view.js'
import { HALF, MIN_HEIGHT, MAX_HEIGHT, N, AXIS, grid } from '../src/grid.js'

test('grid covers the old beach and outer banks with a continuous coordinate mapping', () => {
  assert.equal(AXIS[0], -HALF)
  assert.equal(AXIS[N - 1], HALF)
  for (let i = 0; i < N; i++) {
    assert.equal(grid(AXIS[i]), i)
    if (i > 0) assert.equal(grid((AXIS[i - 1] + AXIS[i]) / 2), i - 0.5)
  }
})

test('every corner stays editable at full pan even in portrait, ultrawide and low-angle views', () => {
  const raycaster = new Raycaster(),
    p = new Vector3()
  for (const aspect of [0.36, 0.462, 1, 1.6, 2.4, 4]) {
    for (const pitch of [0.32, 0.607, 0.83, 1.48]) {
      for (const yaw of [0, 0.545, 1.4, 2.54, 3.9, 5.3]) {
        for (const zoom of [0.52, 0.8, 3.75]) {
          for (const x of [-100, 100])
            for (const z of [-100, 100]) {
              const v = { x, z, pitch, yaw, zoom }
              const h = fitView(v, aspect),
                w = h * aspect
              const cam = new OrthographicCamera(-w / 2, w / 2, h / 2, -h / 2, 0.1, 190)
              const d = Math.cos(pitch) * 92
              cam.position.set(
                v.x + d * Math.sin(yaw),
                LOOK_HEIGHT + Math.sin(pitch) * 92,
                v.z + d * Math.cos(yaw),
              )
              cam.lookAt(v.x, LOOK_HEIGHT, v.z)
              cam.updateMatrixWorld()
              for (const px of [-1, 1])
                for (const py of [-1, 1]) {
                  raycaster.setFromCamera({ x: px, y: py }, cam)
                  const { ray } = raycaster
                  for (const level of [MIN_HEIGHT, MAX_HEIGHT]) {
                    const t = (level - ray.origin.y) / ray.direction.y
                    assert.ok(t > 0.1 && t < 190)
                    ray.at(t, p)
                    assert.ok(Math.max(Math.abs(p.x), Math.abs(p.z)) <= HALF - 2.9999)
                  }
                }
            }
        }
      }
    }
  }
})
