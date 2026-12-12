import test from 'node:test'
import assert from 'node:assert/strict'
import { headerSpace, installLayout, windowInsets } from '../src/xhs/layout.js'

const portrait = {
  windowWidth: 390,
  windowHeight: 844,
  statusBarHeight: 47,
  pixelRatio: 3,
  safeArea: { top: 47, bottom: 810, left: 0, right: 390 },
  gestureArea: { width: 18, height: 844, right: 18 },
  menuButtons: {
    back: { width: 36, height: 36, bottom: 85 },
    me: null,
    share: { width: 36, height: 36, bottom: 86 },
    capsule: { width: 90, height: 36, left: 288, right: 378, top: 55.5, bottom: 91.5 },
  },
}

// 951 × 669 logical points. The native controls are stacked on the side.
const duo = {
  windowWidth: 951,
  windowHeight: 669,
  pixelRatio: 3,
  safeArea: { top: 0, left: 0, right: 867, bottom: 635 },
  menuButtons: {
    capsule: { top: 124, bottom: 232, left: 879, right: 927, width: 48, height: 108 },
  },
}

test('a right-hand capsule shares a row with status, without raising the dialog', () => {
  const header = headerSpace(portrait, 9550)
  assert.deepEqual(header, { top: 47, height: 53, end: 102, inline: false })
  const { top, bottom } = portrait.menuButtons.capsule
  assert.equal(header.top + header.height / 2, (top + bottom) / 2)
  assert.equal(windowInsets(portrait, 9550).top, bottom)
  const wide = {
    windowWidth: 844, windowHeight: 390,
    safeArea: { top: 0, left: 47, right: 797, bottom: 369 },
    menuButtons: { capsule: { width: 90, height: 36, left: 695, right: 785, top: 8, bottom: 44 } },
  }
  assert.deepEqual(headerSpace(wide, 9550), { top: 0, height: 52, end: 102, inline: true })
})

test('leave insufficient, left-hand and unmeasured slots empty, including legacy containers', () => {
  assert.equal(headerSpace(portrait, 9540), null)
  assert.equal(headerSpace(null, 9550), null)
  for (const left of [12, 230, undefined]) {
    const capsule = { ...portrait.menuButtons.capsule, left, right: left + 90 }
    assert.equal(headerSpace({ ...portrait, menuButtons: { capsule } }, 9550), null)
  }
})

test('a vertical capsule in the Duo status column must not push the HUD down', () => {
  assert.equal(headerSpace(duo, 9550), null)
  assert.deepEqual(windowInsets(duo, 9550), { top: 0, right: 84, bottom: 34, left: 0 })
  const fullWidth = { ...duo, safeArea: { ...duo.safeArea, top: 12, right: 951 } }
  assert.deepEqual(windowInsets(fullWidth, 9550), { top: 12, right: 72, bottom: 34, left: 0 })
  const left = {
    ...fullWidth,
    menuButtons: { capsule: { ...duo.menuButtons.capsule, left: 24, right: 72 } },
    gestureArea: { width: 16, height: 669, right: 16 },
  }
  assert.deepEqual(windowInsets(left, 9550), { top: 12, right: 0, bottom: 34, left: 72 })
  assert.equal(headerSpace(left, 9550), null)
})

test('top-mounted capsules still reserve height, even on a wide screen', () => {
  const horizontal = { top: 10, bottom: 46, left: 749, right: 839, width: 90, height: 36 }
  const centered = { top: 10, bottom: 118, left: 450, right: 498, width: 48, height: 108 }
  for (const capsule of [horizontal, centered]) {
    assert.deepEqual(windowInsets({ ...duo, menuButtons: { capsule } }, 9550),
      { top: capsule.bottom, right: 84, bottom: 34, left: 0 })
  }
})

test('XHS chrome uses logical coordinates and supports the old buttons and edge gesture', () => {
  assert.equal(windowInsets(portrait, 0), null)
  assert.equal(windowInsets(portrait, 9489), null)
  assert.deepEqual(windowInsets(portrait, 9490), { top: 86, left: 18, right: 0, bottom: 34 })
  const current = { ...portrait, gestureArea: { width: 0, height: 0, right: 0 } }
  assert.deepEqual(windowInsets(current, 9550), { top: 91.5, left: 0, right: 0, bottom: 34 })
})

test('invisible capsules defer to visible buttons and invalid insets keep CSS defaults', () => {
  const menuButtons = { ...portrait.menuButtons, capsule: { width: 0, height: 36, bottom: 130 } }
  assert.equal(windowInsets({ ...portrait, menuButtons }, 9550).top, 86)
  assert.equal(windowInsets({ ...portrait, menuButtons: {} }, 9550).top, 47)
  assert.equal(windowInsets({ ...portrait, windowWidth: 0 }, 9550), null)
  assert.equal(windowInsets({ ...portrait, safeArea: {} }, 9550), null)
})

test('a late measurement from before rotation cannot cover the game controls', async (t) => {
  const requests = []
  const miniTool = { getWindowInfo: () => new Promise((resolve) => requests.push(resolve)) }
  const values = new Map()
  const root = {
    style: {
      setProperty: (key, value) => values.set(key, value),
      removeProperty: (key) => values.delete(key),
    },
    classList: { toggle: (key, enabled) => values.set(key, enabled) },
  }
  const size = { clientWidth: 360, clientHeight: 690 }
  const listeners = {}
  const addEventListener = (type, fn) => { listeners[type] = fn }
  globalThis.document = { documentElement: root, getElementById: () => size, addEventListener }
  globalThis.window = { addEventListener, xhs: { launchOptions: { miniToolEnv: { windowInfo: portrait } } } }
  globalThis.requestAnimationFrame = (fn) => fn()
  globalThis.cancelAnimationFrame = () => {}
  t.after(() => {
    for (const key of ['document', 'window', 'requestAnimationFrame', 'cancelAnimationFrame']) delete globalThis[key]
  })

  installLayout(miniTool, 9550)
  assert.equal(values.get('--safe-top'), '91.5px')
  assert.equal(values.get('xhs-header'), true)
  assert.equal(values.get('--header-top'), '47px')
  assert.equal(values.get('xhs-narrow'), true)
  size.clientWidth = 740
  size.clientHeight = 305
  listeners.resize()
  requests[1]({
    windowWidth: 844,
    windowHeight: 390,
    safeArea: { top: 0, left: 52, right: 792, bottom: 369 },
    menuButtons: { capsule: { width: 90, height: 36, left: 690, right: 780, top: 12, bottom: 48 } },
  })
  requests[0](portrait)
  await Promise.resolve()
  assert.equal(values.get('--safe-top'), '48px')
  assert.equal(values.get('--safe-right'), '52px')
  assert.equal(values.get('xhs-inline'), true)
  assert.equal(values.get('xhs-short'), true)
  assert.equal(values.get('xhs-narrow'), false)

  size.clientWidth = 867
  size.clientHeight = 635
  listeners.resize()
  requests[2](duo)
  await Promise.resolve()
  assert.equal(values.get('--safe-top'), '0px')
  assert.equal(values.get('--safe-right'), '84px')
  assert.equal(values.get('xhs-header'), false)
  assert.equal(values.get('xhs-inline'), false)
  assert.equal(values.has('--header-top'), false)
  assert.equal(values.has('--header-end'), false)
  assert.equal(values.get('xhs-short'), false)
  assert.equal(values.get('xhs-compact'), false)
})
