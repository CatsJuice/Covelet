import test from 'node:test'
import assert from 'node:assert/strict'
import { outerIslands } from '../src/islands.js'

const sides = [(u, r) => [u, -r], (u, r) => [r, u], (u, r) => [-u, r], (u, r) => [-r, -u]]

test('outer beaches meet the old sea and the map edge at depth, with open channels in between', () => {
  for (const coast of [0, 1, 2]) {
    for (const side of sides) {
      for (const r of [52, 112]) {
        for (let u = -r; u <= r; u += 0.5) {
          assert.equal(outerIslands(...side(u, r), coast), -1.8)
          const next = r === 52 ? r + 0.5 : r - 0.5
          assert.ok(outerIslands(...side(u, next), coast) < -1.77)
        }
      }
      for (let r = 52; r <= 112; r += 0.5) {
        for (const offset of [-2, 0, 2]) assert.equal(outerIslands(...side(r + offset, r), coast), -1.8)
      }
    }
  }
})

test('every direction offers broad buildable sand and tidal shallows with a distinct layout per coast', () => {
  for (const side of sides) {
    const masks = []
    for (const coast of [0, 1, 2]) {
      let dry = 0,
        shallows = 0
      const mask = []
      for (let r = 52; r <= 112; r++) {
        for (let u = -52; u <= 52; u++) {
          const h = outerIslands(...side(u, r), coast)
          assert.ok(h >= -1.8 && h < 0.6)
          if (h > 0.45) dry++
          if (h < 0 && h > -0.35) shallows++
          mask.push(h > 0)
        }
      }
      assert.ok(dry > 1800 && shallows > 300)
      for (const other of masks) assert.ok(mask.filter((land, i) => land !== other[i]).length > 500)
      masks.push(mask)
    }
  }
})
