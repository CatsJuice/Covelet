import { HALF, MAX_HEIGHT, MIN_HEIGHT } from './grid.js'

export const LOOK_HEIGHT = 1.07
// Keep a full brush (including the slope relaxation around it) on the mesh
// at every screen corner. The camera can still pan past the original beach.
const limit = HALF - 3
const rise = Math.max(MAX_HEIGHT - LOOK_HEIGHT, LOOK_HEIGHT - MIN_HEIGHT)
const clamp = (x, r) => Math.min(r, Math.max(-r, x))

// An orthographic screen rectangle cuts a longer footprint at shallow pitch.
// Project the highest AND lowest possible ground, including underwater cuts.
export function footprint({ yaw, pitch }, height, aspect) {
  const c = Math.abs(Math.cos(yaw)),
    s = Math.abs(Math.sin(yaw))
  const along = (height * 0.5) / Math.sin(pitch) + rise / Math.tan(pitch)
  const across = height * 0.5 * aspect
  return { x: across * c + along * s, z: across * s + along * c }
}

export function fitView(view, aspect) {
  const { yaw, pitch, zoom } = view
  const c = Math.abs(Math.cos(yaw)),
    s = Math.abs(Math.sin(yaw))
  const halfX = 0.5 * (aspect * c + s / Math.sin(pitch))
  const halfZ = 0.5 * (aspect * s + c / Math.sin(pitch))
  const atDepth = rise / Math.tan(pitch)
  const roomX = limit - s * atDepth,
    roomZ = limit - c * atDepth
  const nominal = Math.max(12.7, Math.min(18, 20.4 / aspect), 12.4 / aspect)
  const height = Math.min(nominal / zoom, roomX / halfX, roomZ / halfZ)
  // Do not accumulate dead wheel travel when the window itself limits zoom.
  view.zoom = nominal / height
  view.x = clamp(view.x, Math.max(0, roomX - halfX * height))
  view.z = clamp(view.z, Math.max(0, roomZ - halfZ * height))
  return height
}
