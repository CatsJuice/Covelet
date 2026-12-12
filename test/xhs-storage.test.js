import test from 'node:test'
import assert from 'node:assert/strict'
import { openStorage } from '../src/xhs/storage.js'

const settle = () => new Promise((resolve) => setImmediate(resolve))
const beach = (n) => ({ coast: 3, edits: [], items: [], liquid: 'A'.repeat(n) })

function device() {
  const data = new Map()
  const warnings = []
  const sdk = {
    async getStorage({ key }) {
      return { errMsg: 'getStorage:ok', data: data.has(key) ? data.get(key) : '' }
    },
    async setStorage({ key, data: text }) {
      assert.ok(Buffer.byteLength(text) < 1000000)
      JSON.parse(text)
      data.set(key, text)
      return { errMsg: 'setStorage:ok' }
    },
    async removeStorage({ key }) {
      data.delete(key)
      return { errMsg: 'removeStorage:ok' }
    },
  }
  const open = (version = 9460) => openStorage(sdk, version, (message) => warnings.push(message))
  return { sdk, data, warnings, open }
}

test('missing SDK, unknown and old clients keep changes in memory only', async () => {
  const { open, warnings, data } = device()
  for (const version of [0, 9459]) {
    const store = await open(version)
    store.write('prefs', { coast: 3 })
    assert.equal(store.read('prefs').coast, 3)
  }
  const store = await openStorage(null, 9490, (message) => warnings.push(message))
  store.write('view0', null)
  assert.equal(store.read('view0'), null)
  assert.match(store.notice(), /不支持存档/)
  assert.equal(data.size, 0)
  assert.equal(warnings.length, 3)
})

test('an iOS empty result and a null result are both writable; protect locks only one slot', async () => {
  const { data, open, warnings } = device()
  data.set('covelet.1.view0', null)
  const store = await open()
  assert.equal(store.read('prefs'), undefined)
  store.write('prefs', { coast: 0 })
  store.write('view0', null)
  store.write('beach3', beach(1))
  await settle()
  const next = await open()
  assert.equal(next.read('view0'), null)
  assert.equal(next.notice(), '')
  next.protect('beach3')
  assert.match(next.notice(), /部分进度/)
  next.write('beach3', beach(2))
  next.write('prefs', { coast: 3 })
  await settle()
  const reopened = await open()
  assert.deepEqual(next.read('beach3'), beach(2))
  assert.deepEqual(reopened.read('beach3'), beach(1))
  assert.deepEqual(reopened.read('prefs'), { coast: 3 })
  assert.deepEqual(warnings, [])
})

test('failed reads and malformed data never become blank saves', async () => {
  const { data, sdk, open, warnings } = device()
  const get = sdk.getStorage
  sdk.getStorage = async ({ key }) => {
    if (key.endsWith('view0')) throw new Error('read failed')
    if (key.endsWith('view1')) return { errMsg: 'getStorage:fail', data: null }
    return get({ key })
  }
  data.set('covelet.1.prefs', '{')
  data.set('covelet.1.beach3', '{"coast":3}')
  const store = await open()
  store.write('prefs', { coast: 1 })
  store.write('beach3', beach(3))
  store.write('view0', null)
  store.write('view1', null)
  await settle()
  assert.equal(data.get('covelet.1.prefs'), '{')
  assert.equal(data.get('covelet.1.beach3'), '{"coast":3}')
  assert.equal(data.size, 2)
  assert.equal(warnings.length, 1)
})

test('large saves round-trip and do not overwrite the published bank on failure', async () => {
  const { data, sdk, open, warnings } = device()
  const store = await open()
  const large = beach(1230000)
  store.write('beach3', large)
  await settle()
  assert.ok(data.size > 2)
  const next = await open()
  assert.deepEqual(next.read('beach3'), large)
  const put = sdk.setStorage
  let writes = 0
  sdk.setStorage = (params) => ++writes === 2 ? { errMsg: 'setStorage:fail' } : put(params)
  next.write('beach3', beach(1234500))
  await settle()
  assert.equal(warnings.length, 1)
  assert.deepEqual((await open()).read('beach3'), large)
})

test('in-flight writes are serialized and intermediate updates coalesce', async () => {
  const { open, sdk, warnings } = device()
  const store = await open()
  const put = sdk.setStorage
  let release
  const waiting = new Promise((resolve) => { release = resolve })
  const writes = []
  sdk.setStorage = async (params) => {
    writes.push(JSON.parse(params.data).coast)
    await waiting
    return put(params)
  }
  for (const coast of [1, 2, 3]) store.write('prefs', { coast })
  assert.equal(store.read('prefs').coast, 3)
  assert.deepEqual(writes, [1])
  release()
  await settle()
  assert.deepEqual(writes, [1, 3])
  assert.equal((await open()).read('prefs').coast, 3)
  assert.deepEqual(warnings, [])
})

test('shrinking a save reclaims its chunks; missing chunks protect the previous index', async () => {
  const { data, open, warnings } = device()
  const store = await open()
  store.write('beach3', beach(1100000))
  await settle()
  store.write('beach3', beach(4))
  await settle()
  assert.equal(data.size, 1)
  assert.deepEqual((await open()).read('beach3'), beach(4))
  store.write('beach3', beach(1100000))
  await settle()
  const root = 'covelet.1.beach3'
  const index = data.get(root)
  data.delete(root + '.0.1')
  const next = await open()
  assert.equal(next.read('beach3'), undefined)
  next.write('beach3', beach(2))
  await settle()
  assert.equal(data.get(root), index)
  assert.equal(warnings.length, 1)
})

// Hold one bridge response while the game keeps generating saves.
function holdOnce(sdk, method, key) {
  const original = sdk[method]
  let release
  const gate = new Promise((resolve) => { release = resolve })
  let held = false
  const calls = []
  sdk[method] = async (params) => {
    calls.push(params)
    if (!held && params.key === key) {
      held = true
      await gate
    }
    return original(params)
  }
  return { calls, release }
}

test('a late write stays ordered, coalesces edits and keeps accepting future saves', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] })
  const { open, sdk, warnings, data } = device()
  const store = await open()
  const { calls, release } = holdOnce(sdk, 'setStorage', 'covelet.1.beach3')
  store.write('beach3', beach(1))
  t.mock.timers.tick(4500)
  await settle()
  assert.equal(store.notice(), '')
  assert.deepEqual(warnings, [])
  store.write('beach3', beach(2))
  store.write('beach3', beach(3))
  store.write('prefs', { coast: 3 })
  await settle()
  assert.equal(data.has('covelet.1.beach3'), false)
  assert.deepEqual(JSON.parse(data.get('covelet.1.prefs')), { coast: 3 })
  assert.equal(calls.length, 2)
  release()
  await settle()
  assert.deepEqual(calls.map(({ data }) => JSON.parse(data)), [beach(1), { coast: 3 }, beach(3)])
  assert.deepEqual((await open()).read('beach3'), beach(3))
  store.write('beach3', beach(4))
  await settle()
  assert.deepEqual((await open()).read('beach3'), beach(4))
  t.mock.timers.tick(30000)
  assert.deepEqual(warnings, [])
})

test('a slow chunk cleanup cannot delete a newer save reusing its bank', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] })
  const { open, sdk, warnings } = device()
  const store = await open()
  const root = 'covelet.1.beach3'
  store.write('beach3', beach(310000))
  await settle()
  const { release, calls } = holdOnce(sdk, 'removeStorage', root + '.0.0')
  store.write('beach3', beach(320000))
  await settle()
  t.mock.timers.tick(60000)
  await settle()
  assert.match(store.notice(), /正在保存/)
  assert.equal(warnings.length, 1)
  store.write('beach3', beach(330000))
  await settle()
  assert.equal(calls.length, 1)
  assert.deepEqual((await open()).read('beach3'), beach(320000))
  release()
  await settle()
  assert.equal(store.notice(), '')
  assert.deepEqual((await open()).read('beach3'), beach(330000))
})

test('a slow read restores the original save before the first automatic write', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] })
  const { open, sdk, warnings, data } = device()
  data.set('covelet.1.prefs', '{"coast":1}')
  const { release } = holdOnce(sdk, 'getStorage', 'covelet.1.prefs')
  const startup = open()
  t.mock.timers.tick(4500)
  await settle()
  release()
  const store = await startup
  assert.deepEqual(store.read('prefs'), { coast: 1 })
  store.write('prefs', { coast: 2 })
  await settle()
  assert.deepEqual((await open()).read('prefs'), { coast: 2 })
  assert.deepEqual(warnings, [])
})

test('a missing read reply cannot block startup or authorize overwriting an unknown save', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] })
  const { open, sdk, data } = device()
  data.set('covelet.1.prefs', '{"coast":1}')
  const { release } = holdOnce(sdk, 'getStorage', 'covelet.1.prefs')
  const startup = open()
  await settle()
  t.mock.timers.tick(30000)
  const store = await startup
  assert.match(store.notice(), /部分进度/)
  store.write('prefs', { coast: 2 })
  release()
  await settle()
  assert.deepEqual(store.read('prefs'), { coast: 2 })
  assert.equal(data.get('covelet.1.prefs'), '{"coast":1}')
})

test('slow saves share one notice and a late failure still protects the failed key', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] })
  const { open, data, sdk, warnings } = device()
  const store = await open()
  const put = sdk.setStorage
  sdk.setStorage = (params) => params.key.endsWith('prefs') ? { errMsg: 'setStorage:fail' } : put(params)
  const prefs = holdOnce(sdk, 'setStorage', 'covelet.1.prefs')
  const beachSave = holdOnce(sdk, 'setStorage', 'covelet.1.beach3')
  store.write('prefs', { coast: 3 })
  store.write('beach3', beach(1))
  t.mock.timers.tick(10000)
  assert.match(store.notice(), /正在保存/)
  assert.deepEqual(warnings, [store.notice()])
  beachSave.release()
  await settle()
  assert.match(store.notice(), /正在保存/)
  prefs.release()
  await settle()
  assert.match(store.notice(), /部分进度/)
  assert.match(warnings[1], /未能确认/)
  store.write('prefs', { coast: 2 })
  store.write('beach3', beach(2))
  await settle()
  assert.equal(prefs.calls.filter(({ key }) => key.endsWith('prefs')).length, 1)
  assert.equal(data.has('covelet.1.prefs'), false)
  assert.deepEqual((await open()).read('beach3'), beach(2))
})

test('a two-digit scene keeps its own map, camera and preference across launches', async () => {
  const { open, warnings } = device()
  const store = await open()
  const view = { x: 0, y: 1, z: 4, pitch: 1, yaw: 1.5, zoom: 1 }
  const island = { ...beach(3), coast: 11 }
  store.write('prefs', { coast: 11 })
  store.write('beach11', island)
  store.write('view11', view)
  await settle()
  const next = await open()
  assert.equal(next.read('prefs').coast, 11)
  assert.deepEqual(next.read('beach11'), island)
  assert.equal(next.read('beach1'), undefined)
  assert.deepEqual(next.read('view11'), view)
  assert.deepEqual(warnings, [])
})
