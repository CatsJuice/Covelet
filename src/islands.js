const { abs, min, max, sin, cos, sqrt } = Math

// Signed distance estimate, positive on sand. Joining and subtracting these
// shapes before grading the beach gives the coves the same slope as the sea.
function oval(u, v, a, b) {
  return min(a, b) * (1 - sqrt((u * u) / (a * a) + (v * v) / (b * b)))
}

export function outerIslands(x, z, coast) {
  const r = max(abs(x), abs(z))
  const margin = min(r - 52, 112 - r, r - min(abs(x), abs(z)) - 3)
  if (margin <= 0) return -1.8

  // Local coordinates along and across the nearest island chain. Rotate the
  // pattern around the bay, varying the headlands on each side.
  const vertical = abs(z) > abs(x)
  const side = vertical ? (z < 0 ? 0 : 2) : x > 0 ? 1 : 3
  const along = vertical ? (z < 0 ? x : -x) : x > 0 ? z : -z
  const phase = 1.71 * side + coast
  const u = along + 4 * sin(phase) + 1.8 * sin(r * 0.29 + phase)
  const v = r - 82 + 2.1 * sin(u * 0.094 + phase) + 0.93 * sin(u * 0.31 - phase)

  let d
  if (coast === 0) {
    // A broad strand with two lobes sheltering a smaller inlet.
    d = max(oval(u, v, 68, 20), oval(u + 43, v + 6, 21, 13), oval(u - 28, v - 7, 26, 12))
    d = min(d, -oval(u + 19, v + 19, 13, 10))
  } else if (coast === 1) {
    // A crescent curling around a shallow bay and a narrow tidal sandbar.
    const t = side % 2 ? -v : v
    d = max(oval(u, t - 4, 65, 16), oval(abs(u) - 41, t + 4, 21, 16))
    d = min(d, -oval(u - 4, t + 13, 31, 14))
    d = max(d, oval(u - 2, t + 16, 12, 3.5))
  } else {
    // Two unequal islands split by a winding navigable strait.
    const bend = u - 14 + 3.8 * sin(v * 0.22)
    d = max(oval(u + 23, v + 2, 46, 19), oval(u - 40, v - 2, 27, 18))
    d = min(d, abs(bend) - 4.5, -oval(u + 39, v - 14, 10, 9))
  }
  d += 0.6 * sin(x * 0.72 + z * 0.21) + 0.36 * cos(z * 0.91 - x * 0.41) + 0.17 * sin(x * 1.56 + z * 1.34)
  const t = min(1, d / 4)
  const height =
    d < 0
      ? max(-1.8, d * (0.12 + 0.01 * min(9, -d)))
      : t * (0.5 * (2 - t) + 0.026 * sin(u * 0.47) * cos(v * 0.36))

  // Feather into the unbroken seabed at both map seams and in the diagonal
  // channels between chains, without clipping the shore into straight lines.
  if (margin >= 10) return height
  const k = margin * 0.1
  return -1.8 + (1.8 + height) * k * k * (3 - 2 * k)
}
