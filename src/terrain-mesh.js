import { N } from './grid.js'

// Each tile starts as two right triangles. Bisecting the hypotenuse creates
// two smaller right triangles. Both faces sharing an edge must agree to
// split, even across tiles, so every decision is keyed by its grid midpoint.
// The changes of grid spacing at the island and shelf are tile boundaries.
export const TILE = 16

export function createTerrainMesh(beach, indices, cells) {
  const priority = new Uint16Array(N * N)
  const histogram = new Uint32Array(1024)
  const ids = new Uint16Array(N * N)
  let count, length, cutoff

  // Measure added sand relative to the original slope. A small crest can
  // lie between two coarse samples. Its foot can lie on untouched sand.
  // Cap the bonus so tall banks leave room for channels beside them.
  function moundWeight(h, base, k, stride, edit) {
    const left = Math.max(0, h[k - stride] - base[k - stride])
    const right = Math.max(0, h[k + stride] - base[k + stride])
    const relief = Math.abs(Math.max(0, edit) - (left + right) * 0.5)
    return Math.min(300, relief * 1800)
  }

  // Visit the finest edges first. A midpoint inherits its children's
  // importance so even a narrow channel between coarse samples is retained.
  function rank(k, stride, size) {
    const { h, base } = beach
    const error = Math.abs(h[k] - (h[k - stride] + h[k + stride]) * 0.5)
    const edit = base ? h[k] - base[k] : 0
    let score = error * 520 + Math.abs(edit) * 48 * size
    if (base && (edit > 0 || h[k - stride] > base[k - stride] || h[k + stride] > base[k + stride]))
      score += moundWeight(h, base, k, stride, edit)
    const value = Math.max(priority[k], Math.min(1000, score | 0))
    priority[k] = value
    histogram[value]++
    return value + 1
  }

  function propagate(k, value) {
    if (priority[k] < value) priority[k] = value
  }

  function vertex(k) {
    if (ids[k]) return ids[k] - 1
    cells[count] = k
    ids[k] = ++count
    return count - 1
  }

  function triangle(a, b, c, level) {
    const m = (a + b) >> 1
    if (level && priority[m] >= cutoff) {
      triangle(c, a, m, level - 1)
      triangle(b, c, m, level - 1)
    } else {
      indices[length++] = vertex(a)
      indices[length++] = vertex(b)
      indices[length++] = vertex(c)
    }
  }

  return function rebuild({ x0, z0, x1, z1 }, limit) {
    priority.fill(0)
    histogram.fill(0)
    for (let s = 1; s < TILE; s *= 2) {
      const step = s * 2
      // Side midpoints feed the centres of both neighbouring squares.
      for (let z = z0; z <= z1; z += step) {
        for (let x = x0 + s; x < x1; x += step) {
          const k = z * N + x
          const value = rank(k, s, s)
          if (z > z0) propagate(k - s * N, value)
          if (z < z1) propagate(k + s * N, value)
        }
      }
      for (let z = z0 + s; z < z1; z += step) {
        for (let x = x0; x <= x1; x += step) {
          const k = z * N + x
          const value = rank(k, s * N, s)
          if (x > x0) propagate(k - s, value)
          if (x < x1) propagate(k + s, value)
        }
      }
      // Smaller squares alternate diagonals. The opposite corners are
      // the two side midpoints at the next coarser level.
      for (let z = z0 + s; z < z1; z += step) {
        for (let x = x0 + s; x < x1; x += step) {
          const k = z * N + x
          const sign = step === TILE || ((x ^ z) & step) ? -1 : 1
          const value = rank(k, s * (N + sign), s)
          if (step < TILE) {
            propagate(k - s * (N - sign), value)
            propagate(k + s * (N - sign), value)
          }
        }
      }
    }

    // Every extra midpoint costs at most two triangles. Count the scores
    // once to stay within the selected profile without sorting or retries.
    let budget = limit * limit - ((x1 - x0) * (z1 - z0)) / (TILE * TILE)
    cutoff = histogram.length
    while (cutoff && histogram[cutoff - 1] <= budget) budget -= histogram[--cutoff]

    count = length = 0
    ids.fill(0)
    const levels = 2 * Math.log2(TILE)
    for (let z = z0; z < z1; z += TILE) {
      for (let x = x0; x < x1; x += TILE) {
        const a = z * N + x, b = a + TILE * N
        triangle(b, a + TILE, a, levels)
        triangle(a + TILE, b, b + TILE, levels)
      }
    }
    return { count, length }
  }
}
