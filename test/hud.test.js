import test from 'node:test'
import assert from 'node:assert/strict'
import { hasStatusColumn, normalizeUiScale } from '../src/hud.js'

test('the lower controls can use the space below a single Duo status column', () => {
  for (const [width, height] of [[466, 678], [678, 466], [951, 669]]) {
    assert.equal(hasStatusColumn(width, height, 0, 84), true)
    assert.equal(hasStatusColumn(width, height, 84, 0), true)
  }
})

test('preserve side insets for cutouts, short screens and windows already inset by the browser', () => {
  assert.equal(hasStatusColumn(867, 669, 0, 0), false)
  assert.equal(hasStatusColumn(382, 580, 0, 0), false)
  assert.equal(hasStatusColumn(844, 390, 59, 59), false)
  assert.equal(hasStatusColumn(951, 669, 84, 84), false)
  assert.equal(hasStatusColumn(466, 678, 0, 32), false)
  assert.equal(hasStatusColumn(650, 390, 0, 84), false)
  assert.equal(hasStatusColumn(932, 430, 84, 0), false)
})

test('old and invalid preferences start with compact controls', () => {
  for (const value of [undefined, null, NaN, '90%', Infinity]) {
    assert.equal(normalizeUiScale(value), 90)
  }
})

test('saved UI sizes always fall on a selectable slider stop', () => {
  for (let value = 70; value <= 100; value += 5) {
    assert.equal(normalizeUiScale(value), value)
  }
  assert.equal(normalizeUiScale(0), 70)
  assert.equal(normalizeUiScale(82), 80)
  assert.equal(normalizeUiScale(84), 85)
  assert.equal(normalizeUiScale(300), 100)
})
