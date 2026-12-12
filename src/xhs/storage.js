import { presets, validCoast } from '../presets.js'
import { withTimeout } from './bridge.js'

const slowStorageMs = 10000
const savingMessage = '正在保存进度，请稍后再退出。'

// Storage accepts JSON strings up to 1 MB each. Even quoted, 300k UTF-16
// units fit as UTF-8. Ordinary beach saves fit in a single unwrapped value.
const chunkSize = 300000
const prefix = 'covelet.1.'
const keys = [
  'prefs',
  ...presets.map((_, i) => 'beach' + i),
  ...presets.map((_, i) => 'view' + i),
  'slot0', 'slot1', 'slot2',
]
const partKey = (key, bank, i) => key + '.' + bank + '.' + i

function valid(key, value) {
  if (key.startsWith('view') && value === null) return true // Home camera
  if (!value || typeof value !== 'object' || Array.isArray(value)) return false
  if (key.startsWith('slot')) return value.format === 'Covelet/1' && Array.isArray(value.map?.items)
  if (key.startsWith('beach'))
    return value.coast === Number(key.slice(5)) && Array.isArray(value.items) && Array.isArray(value.edits)
  if (key.startsWith('view'))
    return ['x', 'y', 'z', 'pitch', 'yaw', 'zoom'].every((name) => Number.isFinite(value[name]))
  return value.coast === undefined || validCoast(value.coast)
}

export async function openStorage(miniTool, version, warn) {
  const slots = new Map(keys.map((key) => [key, {}]))
  const slowSaves = new Set()
  const available =
    Number.isInteger(version) &&
    version >= 9460 &&
    miniTool &&
    typeof miniTool.getStorage === 'function' &&
    typeof miniTool.setStorage === 'function'

  async function call(method, key, data) {
    const params = { key: prefix + key }
    if (data !== undefined) params.data = data
    const request = miniTool[method](params)
    // Bound startup reads. A timer cannot cancel a native write or delete:
    // keep its place in the queue until the original request settles.
    const result = method === 'getStorage' ? await withTimeout(request, slowStorageMs) : await request
    if (!result || result.errMsg !== method + ':ok') throw new Error(method)
    return result.data
  }

  async function load(key) {
    const slot = slots.get(key)
    const raw = await call('getStorage', key)
    if (raw === null || raw === '') return // iOS uses an empty string for a missing key.
    if (typeof raw !== 'string') throw new Error('Invalid save')
    let value = JSON.parse(raw)
    if (value && value.parts !== undefined) {
      const { bank, parts, length } = value
      if ((bank !== 0 && bank !== 1) || !Number.isInteger(parts) || parts < 2 || parts > 36)
        throw new Error('Invalid save index')
      const pieces = await Promise.all(
        Array.from({ length: parts }, async (_, i) => {
          const piece = JSON.parse(await call('getStorage', partKey(key, bank, i)))
          if (typeof piece !== 'string') throw new Error('Missing save part')
          return piece
        }),
      )
      const text = pieces.join('')
      if (text.length !== length) throw new Error('Incomplete save')
      value = JSON.parse(text)
      slot.index = { bank, parts }
    }
    if (!valid(key, value)) throw new Error('Invalid save')
    slot.value = value
  }

  function notice() {
    if (!available) return '当前环境不支持存档，进度仅在本次打开时保留。'
    if (keys.some((key) => slots.get(key).locked)) return '部分进度无法保存，对应的更改仅在本次打开时保留。'
    return slowSaves.size ? savingMessage : ''
  }

  if (!available) warn(notice())
  else {
    await Promise.all(
      keys.map(async (key) => {
        try {
          await load(key)
        } catch (error) {
          slots.get(key).locked = true
        }
      }),
    )
    if (keys.some((key) => slots.get(key).locked))
      warn('部分存档读取失败，已保护原记录，对应进度仅在本次打开时保留')
  }

  async function save(key, slot, text) {
    // Alternate banks. Publish the new index last, then reclaim only the
    // previous bank. A failed or interrupted save leaves the old one readable.
    const old = slot.index
    let next
    if (text.length > chunkSize) {
      const bank = old ? 1 - old.bank : 0
      let parts = 0
      for (let start = 0; start < text.length;) {
        if (slot.locked) return
        let end = Math.min(start + chunkSize, text.length)
        if (/[\uD800-\uDBFF]/.test(text[end - 1])) end--
        await call('setStorage', partKey(key, bank, parts++), JSON.stringify(text.slice(start, end)))
        start = end
      }
      next = { bank, parts, length: text.length }
    }
    if (slot.locked) return
    await call('setStorage', key, next ? JSON.stringify(next) : text)
    slot.index = next
    if (old && typeof miniTool.removeStorage === 'function') {
      // Don't reuse the old bank while a delete could still be in flight.
      for (let i = 0; i < old.parts; i++) await call('removeStorage', partKey(key, old.bank, i))
    }
  }

  async function drain(key, slot) {
    slot.saving = true
    const timer = setTimeout(() => {
      if (slot.locked) return
      slowSaves.add(key)
      if (slowSaves.size === 1) warn(savingMessage)
    }, slowStorageMs)
    try {
      while (slot.dirty && !slot.locked) {
        slot.dirty = false
        await save(key, slot, JSON.stringify(slot.value))
      }
    } catch (error) {
      slot.locked = true
      warn('未能确认存档成功，请检查存储空间。本次后续更改仅保留在游戏内')
    } finally {
      clearTimeout(timer)
      slowSaves.delete(key)
      slot.saving = false
    }
  }

  return {
    notice,
    read: (key) => slots.get(key).value,
    protect(key) {
      slots.get(key).locked = true
    },
    write(key, value) {
      const slot = slots.get(key)
      slot.value = value
      if (!available || slot.locked) return
      slot.dirty = true
      if (!slot.saving) drain(key, slot)
    },
  }
}
