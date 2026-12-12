import test from 'node:test'
import assert from 'node:assert/strict'
import { getVersion, bindAlbumButton } from '../src/xhs/bridge.js'
import { createMonitor } from '../src/xhs/quality.js'

const options = (buildVersion) => ({ miniToolEnv: { buildVersion } })
test('read the launch snapshot first and never guess an unknown client version', async () => {
  const miniTool = { getLaunchOptions: async () => options(9491003) }
  assert.equal(await getVersion({ launchOptions: options('9552012'), miniTool }), 9552)
  assert.equal(await getVersion({ launchOptions: options('9.46'), miniTool }), 9491)
  assert.equal(await getVersion({ miniTool: { getLaunchOptions: () => Promise.reject() } }), 0)
  assert.equal(await getVersion(), 0)
})

function photoButton(tool, version = 9420) {
  let click, captures = 0
  const messages = []
  const button = {
    addEventListener(type, listener) {
      assert.equal(type, 'click')
      click = listener
    },
  }
  bindAlbumButton(button, tool, version, {
    capturePhoto() {
      captures++
      return { data: 'data:image/png;base64,SGVsbG8=' }
    },
    toast: (message) => messages.push(message),
  })
  return { click: (isTrusted = true) => click({ isTrusted }), messages, captures: () => captures }
}

test('album writes start inside a trusted click, once, before awaiting a receipt', async () => {
  let finish, file
  const button = photoButton({
    saveImageToPhotosAlbum({ filePath }) {
      file = filePath
      return new Promise((resolve) => { finish = resolve })
    },
  })
  assert.equal(button.captures(), 0)
  await button.click(false)
  assert.equal(button.captures(), 0)
  const first = button.click()
  assert.equal(file, 'data:image/png;base64,SGVsbG8=')
  await button.click()
  assert.equal(button.captures(), 1)
  assert.deepEqual(button.messages, [])
  finish({ errMsg: 'saveImageToPhotosAlbum:ok' })
  await first
  assert.match(button.messages[0], /已保存/)
})

test('unsupported clients never capture and unconfirmed writes never show success', async () => {
  for (const button of [photoButton(undefined), photoButton({ saveImageToPhotosAlbum: assert.fail }, 9419)]) {
    await button.click()
    assert.equal(button.captures(), 0)
    assert.match(button.messages[0], /不支持/)
  }
  const tool = { saveImageToPhotosAlbum: async () => ({ errMsg: 'saveImageToPhotosAlbum:fail' }) }
  const button = photoButton(tool)
  await button.click()
  tool.saveImageToPhotosAlbum = async () => { throw new Error('Permission denied') }
  await button.click()
  assert.equal(button.messages.length, 2)
  for (const message of button.messages) assert.match(message, /未能确认/)
})

test('quality only drops after consecutive slow active windows', () => {
  const reduce = createMonitor()
  for (let t = 0; t <= 4000; t += 33) assert.equal(reduce(t, true), false)
  reduce(5000, false)
  for (let t = 5000; t < 8000; t += 100) assert.equal(reduce(t, true), false)
  assert.equal(reduce(8000, true), true)
  reduce(8800, false)
  assert.equal(reduce(60000, true), false)
})

test('the lowest tier tolerates slower frames and pauses only on persistent stalls', () => {
  const reduce = createMonitor()
  for (let t = 0; t <= 3000; t += 100) assert.equal(reduce(t, true, true), false)
  for (let t = 3250; t < 6000; t += 250) assert.equal(reduce(t, true, true), false)
  assert.equal(reduce(6000, true, true), true)
  assert.equal(reduce(6001, false, true), false)
  assert.equal(reduce(9000, true, true), false)
})
