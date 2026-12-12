import { N, DRY } from './grid.js'

// The original map is aligned exactly with the centre of the new one.
// Only indices change, so no resampling of the player's edits is needed.
export const LEGACY_SIZE = 257

function cell(i, size) {
  const pad = (N - size) / 2
  return (Math.floor(i / size) + pad) * N + (i % size) + pad
}

export function restorePairs(values, pairs, size, scale) {
  if (size !== N && size !== LEGACY_SIZE) throw new Error('Unknown map size')
  for (let i = 0; i < pairs.length; i += 2) {
    const k = size === N ? pairs[i] : cell(pairs[i], size)
    values[k] = pairs[i + 1] / scale
  }
}

// Most of the enlarged map is dry sand or sea of uniform depth. Encode
// millimetres as little-endian words. A high bit denotes a repeat count
// followed by one depth, so variable areas cost no extra bytes per cell.
const repeatBit = 0x8000
export function encodeDepth(depth) {
  const bytes = new Uint8Array(depth.length * 2)
  const view = new DataView(bytes.buffer)
  let offset = 0
  for (let i = 0; i < depth.length; ) {
    const mm = Math.round(depth[i] * 1000)
    let end = i + 1
    const limit = Math.min(i + repeatBit - 1, depth.length)
    while (end < limit && Math.round(depth[end] * 1000) === mm) end++
    if (end - i > 1) {
      view.setUint16(offset, repeatBit | (end - i), true)
      offset += 2
    }
    view.setUint16(offset, mm, true)
    offset += 2
    i = end
  }
  let raw = ''
  for (let i = 0; i < offset; i += 8192) {
    raw += String.fromCharCode(...bytes.subarray(i, Math.min(offset, i + 8192)))
  }
  return btoa(raw)
}

export function restoreDepth({ h, water, wet }, liquid, size) {
  const raw = atob(liquid)
  const word = (offset) => raw.charCodeAt(offset) + 256 * raw.charCodeAt(offset + 1)
  const cells = size * size
  let i = 0
  for (let offset = 0; offset < raw.length; offset += 2) {
    let mm = word(offset),
      count = 1
    if (size === N && mm & repeatBit) {
      count = mm & (repeatBit - 1)
      mm = word((offset += 2))
    }
    if (!Number.isFinite(mm) || i + count > cells) throw new Error('Invalid water depth')
    for (let n = 0; n < count; n++, i++) {
      const k = size === N ? i : cell(i, size)
      water[k] = mm ? h[k] + mm / 1000 : DRY
      wet[k] = mm ? 1 : 0
    }
  }
  if (i !== cells) throw new Error('Incomplete water depth')
}
