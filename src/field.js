import * as T from 'three'
import { HALF } from './grid.js'

// A single draw call for all visible vectors. Positions stay on a world grid
// so the arrows keep their bearings when the player pans or zooms.
export function createField(scene, beach, flow) {
  const geometry = new T.BufferGeometry()
  geometry.setAttribute(
    'position',
    new T.Float32BufferAttribute(
      [
        -0.43, 0, -0.07, 0.07, 0, -0.07, 0.07, 0, 0.07, -0.43, 0, 0.07, 0.04, 0, -0.22, 0.48, 0, 0, 0.04, 0,
        0.22,
      ],
      3,
    ),
  )
  geometry.setIndex([0, 1, 2, 0, 2, 3, 4, 5, 6])
  const arrows = new T.InstancedMesh(
    geometry,
    new T.MeshBasicMaterial({
      side: T.DoubleSide,
      transparent: true,
      opacity: 0.88,
      depthWrite: false,
    }),
    1400,
  )
  const dummy = new T.Object3D(),
    color = new T.Color()
  arrows.frustumCulled = false
  scene.add(arrows)
  return (enabled, view, lens) => {
    arrows.visible = enabled
    if (!enabled) return
    const { left, right, top, bottom } = lens
    const stride = Math.max(0.4, Math.max(right - left, bottom - top) / 34)
    arrows.count = 0
    for (let i = Math.ceil((view.x + left) / stride); i * stride < view.x + right; i++) {
      for (let j = Math.ceil((view.z + top) / stride); j * stride < view.z + bottom; j++) {
        const x = i * stride,
          z = j * stride
        if (Math.max(Math.abs(x), Math.abs(z)) > HALF) continue
        const k = beach.index(x, z),
          vx = flow.vx[k],
          vz = flow.vz[k]
        const speed = Math.hypot(vx, vz)
        if (flow.depth[k] < 0.024 || speed < 0.065 || beach.barrier[k]) continue
        const strength = Math.min(1, speed * 0.72)
        dummy.position.set(x, beach.water[k] + 0.06, z)
        dummy.rotation.y = -Math.atan2(vz, vx)
        dummy.scale.setScalar(stride * (0.44 + strength * 0.51))
        dummy.updateMatrix()
        arrows.setMatrixAt(arrows.count, dummy.matrix)
        arrows.setColorAt(
          arrows.count++,
          color.setRGB(0.5 + strength * 0.5, 1 - 0.14 * strength, 1 - strength * 0.79),
        )
      }
    }
    if (arrows.count) {
      arrows.instanceMatrix.needsUpdate = true
      arrows.instanceColor.needsUpdate = true
    }
  }
}
