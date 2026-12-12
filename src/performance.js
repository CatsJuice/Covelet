import { waterStep } from './flow.js'

// Resolution applies to the WebGL buffer only. Keep CSS, input and the
// simulation grid at full size on every display.
export const profiles = [
  { active: 30, idle: 15, ratio: 1.15, pixels: 900000, shadow: 1024 },
  { active: 30, idle: 20, ratio: 1.5, pixels: 1500000, shadow: 1536 },
  { active: 60, idle: 30, ratio: 2, pixels: 4700000, shadow: 2048 },
]

// The simulator and touch devices share the same mobile caps. The mesh cap
// is per axis and only affects drawing, never the simulation or save format.
export const mobileProfiles = [
  { ratio: 1, pixels: 780000, shadow: 0, segments: 64, reflections: false },
  { ratio: 1.35, pixels: 1250000, shadow: 0, segments: 96, reflections: false },
  { ratio: 1.5, pixels: 1900000, shadow: 1024, segments: 160, reflections: true },
]

export function initialProfile(saved, touch) {
  return Number.isInteger(saved) && saved >= 0 && saved < profiles.length ? saved : touch ? 1 : 2
}

export function pixelRatio(profile, width, height, dpr) {
  return Math.min(dpr, profile.ratio, Math.sqrt(profile.pixels / (width * height)))
}

// Advance the deadline, not the last callback time. A late callback should
// neither drop a whole refresh interval nor trigger a burst of catch-up frames.
export class FrameClock {
  reset() {
    this.last = undefined
  }

  sample(now, fps) {
    const interval = 1000 / fps
    if (this.last === undefined || fps !== this.fps) this.next = now
    if (now + 1 < this.next) return null
    const dt = this.last === undefined ? 0 : Math.max(0, Math.min((now - this.last) / 1000, 0.12))
    this.last = now
    this.fps = fps
    this.next = Math.max(this.next + interval, now + interval * 0.5)
    return dt
  }
}

// Even the 15 fps profile advances water at 30 Hz. Limit the backlog after
// a long frame so a slow device doesn't get stuck trying to catch up.
export function waterSteps(elapsed) {
  return Math.min(2, Math.floor((elapsed + 0.001) / waterStep))
}
