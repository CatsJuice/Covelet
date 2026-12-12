import { HALF, MAX_HEIGHT, MIN_HEIGHT } from './grid.js'

export const LOOK_HEIGHT = 1.07
export const MIN_ZOOM = 0.17,
  MAX_ZOOM = 4.5
export const MIN_PITCH = 0.36,
  MAX_PITCH = 1.48
const limit = HALF - 4
const { sin, cos, tan, atan, max, min, abs } = Math
const clamp = (n, lo, hi) => max(lo, min(hi, n))

// Height is the world-space height of the focal plane. Keep a mild
// perspective at normal zoom, narrowing the lens when close to the sand
// or looking low enough that a corner would otherwise cross the horizon.
function lens(view, aspect, height) {
  const y = view.y ?? LOOK_HEIGHT
  const s = sin(view.pitch),
    c = cos(view.pitch)
  const halfTangent = min(0.305 * clamp(1.6 / aspect, 0.55, 1.24), 0.54 * tan(view.pitch))
  const distance = max(height / (2 * halfTangent), (MAX_HEIGHT + 1.65 - y) / s, 9)
  const tangent = height / (2 * distance)
  return {
    aspect,
    height,
    distance,
    tangent,
    fov: (360 * atan(tangent)) / Math.PI,
    s,
    c,
    sy: sin(view.yaw),
    cy: cos(view.yaw),
    eyeY: y + s * distance,
  }
}

// Intersection of a screen ray (NDC) with a horizontal plane, relative
// to the current pivot. Used for both map limits and cursor anchoring.
export function offsetAt(lens, nx, ny, y) {
  const { aspect, distance, tangent, s, c, sy, cy, eyeY } = lens
  const t = (eyeY - y) / (s - ny * tangent * c)
  const radial = distance * c - t * (c + ny * tangent * s)
  const across = nx * aspect * tangent * t
  return { x: sy * radial + cy * across, z: cy * radial - sy * across }
}

function measure(view, aspect, height) {
  const f = lens(view, aspect, height)
  let left = Infinity,
    right = -Infinity,
    top = Infinity,
    bottom = -Infinity
  for (const nx of [-1, 1])
    for (const ny of [-1, 1])
      for (const y of [MIN_HEIGHT, MAX_HEIGHT]) {
        const p = offsetAt(f, nx, ny, y)
        left = min(left, p.x)
        right = max(right, p.x)
        top = min(top, p.z)
        bottom = max(bottom, p.z)
      }
  return { ...f, left, right, top, bottom }
}
export function constrain(view, f) {
  view.x = clamp(view.x, -limit - f.left, limit - f.right)
  view.z = clamp(view.z, -limit - f.top, limit - f.bottom)
}

export function fitView(view, aspect) {
  const nominal = max(12.7, min(18, 20.4 / aspect), 12.4 / aspect)
  view.pitch = clamp(view.pitch, MIN_PITCH, MAX_PITCH)
  view.zoom = clamp(view.zoom, MIN_ZOOM, MAX_ZOOM)
  // Keep the focal point reachable even at the widest angle. Wide windows,
  // portrait phones, and very low pitches have different limiting corners.
  const fits = (f) => max(abs(f.left), abs(f.right), abs(f.top), abs(f.bottom)) <= limit
  let f = measure(view, aspect, nominal / view.zoom)
  if (!fits(f)) {
    let lo = 0,
      hi = f.height
    for (let i = 0; i < 15; i++) {
      const mid = (lo + hi) / 2
      if (fits(measure(view, aspect, mid))) lo = mid
      else hi = mid
    }
    f = measure(view, aspect, lo)
    view.zoom = nominal / lo
  }
  constrain(view, f)
  return f
}

export function applyViewGesture(view, scale, turn) {
  view.zoom *= scale
  // Screen Y points down, so a clockwise twist and clockwise scene motion both use positive angles.
  view.yaw += turn
}

export function anchorView(view, f, anchor, nx, ny) {
  const delta = offsetAt(f, nx, ny, anchor.y)
  view.x = anchor.x - delta.x
  view.z = anchor.z - delta.z
  constrain(view, f)
}

export function setCamera(camera, view, f) {
  camera.aspect = f.aspect
  camera.fov = f.fov
  camera.position.set(view.x + f.sy * f.c * f.distance, f.eyeY, view.z + f.cy * f.c * f.distance)
  camera.lookAt(view.x, f.eyeY - f.distance * f.s, view.z)
  camera.updateProjectionMatrix()
  camera.updateMatrixWorld()
}

// On a deliberate jump near a map edge, bring the requested point into
// the middle before clamping. The last few units are the brush margin.
export function centerView(view, x, z, aspect) {
  for (;;) {
    view.x = x
    view.z = z
    fitView(view, aspect)
    if (
      Math.abs(view.x - x) + Math.abs(view.z - z) < 0.001 ||
      (view.zoom >= MAX_ZOOM && view.pitch >= MAX_PITCH)
    )
      break
    view.pitch = min(MAX_PITCH, max(view.pitch, 0.8) + 0.11)
    view.zoom = min(MAX_ZOOM, view.zoom * 1.26)
  }
}

// Near the surface some rays meet the sky. Bound the rendered terrain
// independently of the four corner rays, which can now be horizontal.
export function shorelineLens(view, f, beach) {
  const t = view.low
  const sy = Math.sin(view.yaw),
    cy = Math.cos(view.yaw)
  const distance = 1.28
  const x = view.x + sy * distance,
    z = view.z + cy * distance
  const surface = Math.max(beach.height(x, z), beach.water[beach.index(x, z)])
  const pitch = view.tilt ?? 0.115
  const eyeY = surface + (view.altitude ?? 0.85)
  const blend = (a, b) => a + (b - a) * t
  const tangent = blend(f.tangent, 0.45)
  const range = 29
  return {
    aspect: f.aspect,
    height: blend(f.height, 7),
    sy,
    cy,
    eyeY: blend(f.eyeY, eyeY),
    tangent,
    s: Math.sin(blend(view.pitch, pitch)),
    c: Math.cos(blend(view.pitch, pitch)),
    distance: blend(f.distance, distance / Math.cos(pitch)),
    fov: (360 * Math.atan(tangent)) / Math.PI,
    left: Math.min(-range, f.left),
    right: Math.max(range, f.right),
    top: Math.min(-range, f.top),
    bottom: Math.max(range, f.bottom),
  }
}
