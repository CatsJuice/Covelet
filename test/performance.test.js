import test from 'node:test'
import assert from 'node:assert/strict'
import { FrameClock, initialProfile, profiles, pixelRatio, waterSteps } from '../src/performance.js'
import { waterStep } from '../src/flow.js'

test('touch defaults to balanced and respects a saved choice, including battery saver', () => {
  for (const invalid of [undefined, null, '0', -1, 3, 1.5]) {
    assert.equal(initialProfile(invalid, true), 1)
    assert.equal(initialProfile(invalid, false), 2)
  }
  for (const choice of [0, 1, 2]) assert.equal(initialProfile(choice, true), choice)
})

test('profile pixel limits cover folded, unfolded and high-DPI desktop windows', () => {
  for (const profile of profiles) {
    for (const [width, height] of [
      [466, 678],
      [951, 669],
      [669, 951],
      [3840, 2160],
    ]) {
      for (const dpr of [1, 2, 3]) {
        const ratio = pixelRatio(profile, width, height, dpr)
        assert.ok(ratio > 0 && ratio <= dpr && ratio <= profile.ratio)
        assert.ok(Math.floor(width * ratio) * Math.floor(height * ratio) <= profile.pixels)
      }
    }
  }
})

test('all frame rates advance 30 water steps per second across display refresh rates', () => {
  for (const refresh of [60, 120]) {
    for (const fps of [15, 20, 30, 60]) {
      const clock = new FrameClock()
      let remainder = 0,
        frames = 0,
        steps = 0
      for (let i = 0; i <= 10 * refresh; i++) {
        const dt = clock.sample(Math.round((i * 1000) / refresh), fps)
        if (dt == null) continue
        frames++
        remainder += dt
        const n = waterSteps(remainder)
        steps += n
        remainder -= n * waterStep
      }
      assert.equal(frames, fps * 10 + 1)
      assert.equal(steps, 300)
    }
  }
})

test('activity responds on the next frame and resuming skips time spent in the background', () => {
  const clock = new FrameClock()
  assert.equal(clock.sample(100, 15), 0)
  assert.equal(clock.sample(117, 15), null)
  assert.equal(clock.sample(133, 30), 0.033)
  assert.equal(clock.sample(800, 30), 0.12)
  assert.equal(clock.sample(804, 30), null)
  assert.equal(waterSteps(0.12), 2)
  clock.reset()
  assert.equal(clock.sample(82000, 30), 0)
})
