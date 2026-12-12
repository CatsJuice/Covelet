import { N, DRY, AXIS, MIN_HEIGHT, MAX_HEIGHT } from './grid.js'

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
function encodeGrid(length, sample) {
  const bytes = new Uint8Array(length * 3)
  let offset = 0,
    previous = 0
  for (let i = 0; i < length; ) {
    const mm = sample(i)
    if (mm === previous) {
      const limit = Math.min(i + 65535, length)
      let end = i + 1
      while (end < limit && sample(end) === mm) end++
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

export function encodeDepth(depth) {
  return encodeGrid(depth.length, i => Math.round(depth[i] * 1000))
}

function restoreGrid(liquid, size, write) {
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
      throw new Error('Invalid grid value')
    for (let n = 0; n < count; n++, i++) {
      const k = size === N ? i : cell(i, size)
      write(k, mm)
    }
  }
  if (i !== cells) throw new Error('Incomplete grid')
}

export function restoreDepth({ h, water, wet }, liquid, size) {
  restoreGrid(liquid, size, (k, mm) => {
    water[k] = mm ? h[k] + mm / 1000 : DRY
    wet[k] = mm ? 1 : 0
  })
}

// Storms can change tens of thousands of cells. Reuse the depth codec
// instead of storing a long list of coordinates and values for each layer.
// Zero in the relief layer means that the original unrounded bed survives.
export function encodeRelief(h, base) {
  return encodeGrid(h.length, i =>
    Math.abs(h[i] - base[i]) <= 0.0005 ? 0 : 1 + Math.round((h[i] - MIN_HEIGHT) * 1000))
}

export function encodeSilt(sediment) {
  return encodeGrid(sediment.length, i => Math.min(65535, Math.round(sediment[i] * 10000)))
}

export function restoreTerrainLayers({ h, sediment }, { relief, silt }) {
  if (relief != null) restoreGrid(relief, N, (k, value) => {
    if (value > 1 + (MAX_HEIGHT - MIN_HEIGHT) * 1000) throw new Error('Invalid bed height')
    if (value) h[k] = MIN_HEIGHT + (value - 1) / 1000
  })
  if (silt != null) restoreGrid(silt, N, (k, value) => {
    if (value > 65535) throw new Error('Invalid sediment depth')
    sediment[k] = value / 10000
  })
}
