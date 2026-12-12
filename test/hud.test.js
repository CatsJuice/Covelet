import test from 'node:test'
import assert from 'node:assert/strict'
import { normalizeUiScale } from '../src/hud.js'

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
