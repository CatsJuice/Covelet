import test from 'node:test'
import assert from 'node:assert/strict'
import { createTimelapse } from '../src/timelapse.js'
import { downloadMovie } from '../src/movie.js'

function mockDocument(t, createElement) {
  const original = globalThis.document
  globalThis.document = { createElement }
  t.after(() => {
    if (original === undefined) delete globalThis.document
    else globalThis.document = original
  })
}

test('timelapse locks the first aspect ratio, samples at 750 ms and stops at 240 frames', (t) => {
  const draws = []
  const ctx = {
    fillRect() {},
    drawImage(_, ...rect) {
      draws.push(rect)
    },
  }
  const copy = { getContext: () => ctx, toDataURL: (mime) => 'data:' + mime + ';base64,AQ==' }
  mockDocument(t, () => copy)
  const canvas = { width: 1920, height: 1080 }
  const capture = createTimelapse(canvas)
  capture.tick(0)
  assert.equal(draws.length, 0)
  capture.start()
  capture.tick(100)
  capture.tick(849)
  assert.equal(draws.length, 1)
  assert.equal(copy.width, 720)
  assert.equal(copy.height % 2, 0)
  canvas.width = 1080
  canvas.height = 1920
  capture.tick(850)
  assert.equal(draws.length, 2)
  assert.ok(draws[1][0] > 0 && draws[1][3] === copy.height)
  capture.tick(5000)
  capture.tick(5001)
  assert.equal(capture.frames.length, 3)
  for (let i = 1; i <= 250; i++) capture.tick(5000 + i * 750)
  assert.equal(capture.frames.length, 240)
  assert.ok(capture.frames[0].startsWith('data:image/jpeg;'))
  assert.equal(capture.recording, false)
  const first = capture.frames
  capture.start()
  capture.tick(200000)
  capture.stop()
  capture.tick(201000)
  assert.equal(first.length, 240)
  assert.equal(capture.frames.length, 1)
})

test('a canvas read failure stops recording without losing valid frames', (t) => {
  let ok = true
  mockDocument(t, () => ({
    getContext: () => ({ fillRect() {}, drawImage() {} }),
    toDataURL() {
      if (!ok) throw new Error('read failed')
      return 'data:image/jpeg;base64,AQ=='
    },
  }))
  const capture = createTimelapse({ width: 640, height: 720 }, true)
  capture.start()
  capture.tick(0)
  ok = false
  capture.tick(750)
  assert.equal(capture.recording, false)
  assert.equal(capture.frames.length, 1)
})

test('browsers without MediaRecorder receive a self-contained, playable HTML fallback', async (t) => {
  const anchor = { click: t.mock.fn() }
  let saved
  mockDocument(t, () => anchor)
  t.mock.method(URL, 'createObjectURL', (blob) => {
    saved = blob
    return 'blob:movie'
  })
  t.mock.method(globalThis, 'setTimeout', () => {})
  await assert.rejects(downloadMovie([]))
  const frames = ['data:image/jpeg;base64,AQ==', 'data:image/jpeg;base64,Ag==']
  const format = await downloadMovie(frames)
  assert.equal(format, 'html')
  assert.equal(anchor.click.mock.callCount(), 1)
  assert.equal(anchor.href, 'blob:movie')
  assert.ok(anchor.download.endsWith('.html'))
  const source = await saved.text()
  assert.ok(source.includes(JSON.stringify(frames)))
  assert.ok(source.includes('setInterval'))
  assert.ok(source.includes('type="range"'))
})
