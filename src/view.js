import { HALF, MAX_HEIGHT, MIN_HEIGHT, SPAN } from './grid.js'

export const LOOK_HEIGHT = 1.07
export const MIN_ZOOM = 0.17,
  MAX_ZOOM = 4.5
export const MIN_PITCH = 0.36,
  MAX_PITCH = 1.48
const limit = HALF - 4
const { sin, cos, tan, atan, max, min, abs } = Math
const clamp = (n, lo, hi) => max(lo, min(hi, n))
const nominalHeight = (aspect) => max(12.7, min(18, 20.4 / aspect), 12.4 / aspect)

// Choose one lens and orbit distance for the entire pitch range. Adjusting
// either as we tilt creates a dolly zoom around the otherwise fixed pivot.
// At the lowest angle k = tan(fov/2) / tan(pitch) stays below .134, so
// the near/far scale ratio (1+k)/(1-k) never exceeds 1.31.
const maxTangent = 0.134 * tan(MIN_PITCH)
function lens(view, aspect, height) {
  const y = view.y ?? LOOK_HEIGHT
  const s = sin(view.pitch),
    c = cos(view.pitch)
  const halfTangent = min(maxTangent, 0.25 / aspect)
  const distance = max(height / (2 * halfTangent), (MAX_HEIGHT + 1.65 - y) / sin(MIN_PITCH))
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

// Intersection of a screen ray (NDC) with a horizontal plane, in the
// camera's horizontal axes. Yaw only rotates the resulting offset.
function localOffset(lens, nx, ny, y) {
  const { aspect, distance, tangent, s, c, eyeY } = lens
  const t = (eyeY - y) / (s - ny * tangent * c)
  const radial = distance * c - t * (c + ny * tangent * s)
  const across = nx * aspect * tangent * t
  return { radial, across }
}

export function offsetAt(lens, nx, ny, y) {
  const { sy, cy } = lens
  const { radial, across } = localOffset(lens, nx, ny, y)
  return { x: sy * radial + cy * across, z: cy * radial - sy * across }
}

// Each corner sweeps a circle during an orbit. Fit the whole sweep once,
// so the camera, terrain patch and shadows don't resize as the user turns.
// The left and right corners are symmetric about the camera axis.
function measure(view, aspect, height) {
  const f = lens(view, aspect, height)
  let radius = 0
  for (const ny of [-1, 1])
    for (const y of [MIN_HEIGHT, MAX_HEIGHT]) {
      const { radial, across } = localOffset(f, 1, ny, y)
      radius = max(radius, Math.hypot(radial, across))
    }
  return { ...f, radius, left: -radius, right: radius, top: -radius, bottom: radius }
}
export function constrain(view, f) {
  view.x = clamp(view.x, -limit - f.left, limit - f.right)
  view.z = clamp(view.z, -limit - f.top, limit - f.bottom)
}

export function fitView(view, aspect) {
  const nominal = nominalHeight(aspect)
  view.pitch = clamp(view.pitch, MIN_PITCH, MAX_PITCH)
  view.zoom = clamp(view.zoom, MIN_ZOOM, MAX_ZOOM)
  // Keep the focal point reachable even at the widest angle. Wide windows,
  // portrait phones, and very low pitches have different limiting corners.
  let f = measure(view, aspect, nominal / view.zoom)
  if (f.radius > limit) {
    let lo = 0,
      hi = f.height
    for (let i = 0; i < 15; i++) {
      const mid = (lo + hi) / 2
      if (measure(view, aspect, mid).radius <= limit) lo = mid
      else hi = mid
    }
    view.zoom = nominal / lo
    // Use the same rounded height on this frame and every following orbit.
    f = measure(view, aspect, nominal / view.zoom)
  }
  constrain(view, f)
  return f
}

// At a shallow angle the ground sweeps past faster. Integrate
// d(pitch)/dy = .006 * sin(pitch) so reversing a drag retraces its path
// even when pointer events arrive in different sized batches.
export function dragPitch(pitch, dy) {
  return 2 * atan(tan(pitch / 2) * Math.exp(0.006 * dy))
}

// A lower pitch sees farther. Stop at the last angle that fits the map
// before fitView would have to zoom in or slide the player's pivot.
export function tiltView(view, pitch, aspect) {
  let valid = view.pitch
  view.pitch = clamp(pitch, MIN_PITCH, MAX_PITCH)
  if (view.pitch === valid) return
  const height = nominalHeight(aspect) / view.zoom
  const room = limit - max(abs(view.x), abs(view.z))
  if (measure(view, aspect, height).radius <= room) return
  let blocked = view.pitch
  for (let i = 0; i < 18; i++) {
    view.pitch = (valid + blocked) / 2
    if (measure(view, aspect, height).radius <= room) valid = view.pitch
    else blocked = view.pitch
  }
  view.pitch = valid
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
  // A long lens may put the camera hundreds of units off the map. Scale
  // the near plane with it to retain depth precision on the sand and sea.
  camera.near = max(0.08, 0.1 * (f.distance - 24))
  camera.far = f.distance + 2 * SPAN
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
  const reach = 1.28
  const x = view.x + sy * reach,
    z = view.z + cy * reach
  const surface = Math.max(beach.height(x, z), beach.water[beach.index(x, z)])
  const tilt = view.tilt ?? 0.115
  const eyeY = surface + (view.altitude ?? 0.85)
  const blend = (a, b) => a + (b - a) * t
  const tangent = blend(f.tangent, 0.45)
  const pitch = blend(view.pitch, tilt)
  // Interpolate the visible span, then derive the distance. Blending the
  // distance and lens independently causes a zoom-out halfway to shore.
  const halfHeight = blend(f.height / 2, 0.45 * reach / cos(tilt))
  const distance = halfHeight / tangent
  const target = blend(view.y ?? LOOK_HEIGHT, eyeY - reach * tan(tilt))
  const range = max(29, f.radius)
  return {
    aspect: f.aspect,
    height: blend(f.height, 7),
    sy,
    cy,
    eyeY: max(min(eyeY, f.eyeY), target + distance * sin(pitch)),
    tangent,
    s: sin(pitch),
    c: cos(pitch),
    distance,
    fov: (360 * Math.atan(tangent)) / Math.PI,
    radius: range,
    left: -range,
    right: range,
    top: -range,
    bottom: range,
  }
}
