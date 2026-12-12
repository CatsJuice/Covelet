import { N, DRY, AXIS, MAX_HEIGHT } from './grid.js'

// The original map is aligned exactly with the centre of the new one.
// Only indices change, so no resampling of the player's edits is needed.
export const LEGACY_SIZE = 257
const SHELF_SIZE = 449

function cell(i, size) {
  const pad = (N - size) / 2
  return (Math.floor(i / size) + pad) * N + (i % size) + pad
}

// Old scene saves store terrain, pool surfaces and fixed props as absolute
// elevations. Depths, compaction and the lift of a flag above its support
// already follow the bed. Keep the original snapshot usable for undo.
export function migrateEstuary(data, riverLift) {
  if (data.coast !== 3 || data.raisedEstuary) return data
  const { gridSize = LEGACY_SIZE } = data
  function raisePairs(pairs, ceiling = Infinity) {
    const raised = pairs.slice()
    for (let i = 0; i < pairs.length; i += 2) {
      const row = Math.floor(cell(pairs[i], gridSize) / N)
      raised[i + 1] = Math.min(ceiling, pairs[i + 1] + Math.round(1000 * riverLift(AXIS[row])))
    }
    return raised
  }
  function raiseItem(spec) {
    const item = { ...spec }
    if (item.deck != null) item.deck += riverLift(item.z)
    if (item.buried != null) item.buried += riverLift(item.z)
    if (item.support) item.support = raiseItem(item.support)
    return item
  }
  return {
    ...data,
    raisedEstuary: true,
    edits: raisePairs(data.edits, MAX_HEIGHT * 1000),
    pools: raisePairs(data.pools ?? []),
    items: data.items.map(raiseItem),
  }
}

export function restorePairs(values, pairs, size, scale) {
  if (size !== N && size !== SHELF_SIZE && size !== LEGACY_SIZE) throw new Error('Unknown map size')
  for (let i = 0; i < pairs.length; i += 2) {
    const k = size === N ? pairs[i] : cell(pairs[i], size)
    values[k] = pairs[i + 1] / scale
  }
}

// Save depths in millimetres. The 609 grid uses one byte for small changes,
// two for ordinary depths, and short or long repeats for flat sea and dry land.
export function encodeDepth(depth) {
  const bytes = new Uint8Array(depth.length * 3)
  let offset = 0,
    previous = 0
  for (let i = 0; i < depth.length; ) {
    const mm = Math.round(depth[i] * 1000)
    if (mm === previous) {
      const limit = Math.min(i + 65535, depth.length)
      let end = i + 1
      while (end < limit && Math.round(depth[end] * 1000) === mm) end++
      const count = end - i
      if (count <= 62) bytes[offset++] = 192 + count
      else {
        bytes[offset++] = 255
        bytes[offset++] = count & 255
        bytes[offset++] = count >> 8
      }
      i = end
      continue
    }
    const delta = mm - previous
    if (delta >= -64 && delta < 64) bytes[offset++] = delta + 64
    else {
      if (mm < 16384) bytes[offset++] = 128 + (mm >> 8)
      else {
        bytes[offset++] = 192
        bytes[offset++] = mm >> 8
      }
      bytes[offset++] = mm & 255
    }
    previous = mm
    i++
  }
  const data = bytes.subarray(0, offset)
  if (data.toBase64) return data.toBase64()
  let raw = ''
  for (let i = 0; i < offset; i += 8192) {
    raw += String.fromCharCode.apply(null, data.subarray(i, i + 8192))
  }
  return btoa(raw)
}

export function restoreDepth({ h, water, wet }, liquid, size) {
  const raw = atob(liquid)
  const word = (offset) => raw.charCodeAt(offset) + 256 * raw.charCodeAt(offset + 1)
  const cells = size * size
  let i = 0,
    mm = 0,
    offset = 0
  while (offset < raw.length) {
    let count = 1
    if (size === N) {
      const code = raw.charCodeAt(offset++)
      if (code < 128) mm += code - 64
      else if (code < 192) mm = 256 * (code - 128) + raw.charCodeAt(offset++)
      else if (code === 192) mm = 256 * raw.charCodeAt(offset++) + raw.charCodeAt(offset++)
      else if (code < 255) count = code - 192
      else {
        count = word(offset)
        offset += 2
      }
    } else {
      // 257 stored raw little-endian words. 449 used the high bit of each
      // word to flag a repeat count followed by the repeated depth.
      mm = word(offset)
      offset += 2
      if (size === SHELF_SIZE && mm & 0x8000) {
        count = mm & 0x7fff
        mm = word(offset)
        offset += 2
      }
    }
    if (!Number.isFinite(mm) || mm < 0 || !(count > 0) || i + count > cells)
      throw new Error('Invalid water depth')
    for (let n = 0; n < count; n++, i++) {
      const k = size === N ? i : cell(i, size)
      water[k] = mm ? h[k] + mm / 1000 : DRY
      wet[k] = mm ? 1 : 0
    }
  }
  if (i !== cells) throw new Error('Incomplete water depth')
}
