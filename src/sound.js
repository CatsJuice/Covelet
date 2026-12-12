const random = (a, b) => a + Math.random() * (b - a)
const spacing = { sand: 0.085, dig: 0.095, water: 0.12, star: 0.32 }

export function createSound() {
  let ctx,
    master,
    noise,
    timer,
    enabled = false,
    paused = false,
    disposed = false
  let nextSwell = 0,
    nextCall = random(15, 38)
  const last = new Map()

  // All voices have a finite lifetime. The next swell is the only scheduled task.
  function envelope(source, input, time, level, attack, tail, pan) {
    const gain = ctx.createGain()
    const stereo = ctx.createStereoPanner()
    stereo.pan.value = pan
    gain.gain.setValueAtTime(0, time)
    gain.gain.linearRampToValueAtTime(level, time + attack)
    gain.gain.exponentialRampToValueAtTime(0.00001, time + attack + tail)
    input.connect(gain).connect(stereo).connect(master)
    source.stop(time + attack + tail + 0.01)
  }

  function dust(time, frequency, level, attack, tail, pan) {
    const source = ctx.createBufferSource()
    source.buffer = noise
    source.loop = true
    const filter = ctx.createBiquadFilter()
    filter.type = 'bandpass'
    filter.Q.value = 0.64
    filter.frequency.setValueAtTime(frequency * 0.66, time)
    filter.frequency.linearRampToValueAtTime(frequency, time + attack)
    filter.frequency.exponentialRampToValueAtTime(frequency * 0.5, time + attack + tail)
    source.connect(filter)
    source.start(time, random(0, noise.duration))
    envelope(source, filter, time, level, attack, tail, pan)
  }

  function note(time, start, end, level, tail, pan) {
    const oscillator = ctx.createOscillator()
    oscillator.frequency.setValueAtTime(start, time)
    oscillator.frequency.exponentialRampToValueAtTime(end, time + tail * 0.38)
    oscillator.start(time)
    envelope(oscillator, oscillator, time, level, 0.006, tail, pan)
  }

  function swell() {
    const t = ctx.currentTime,
      period = random(4.2, 6)
    if (nextSwell > t) {
      timer = setTimeout(swell, (nextSwell - t) * 1000 + 12)
      return
    }
    const side = Math.random() < 0.5 ? 1 : -1
    for (const pan of [-0.68, 0.68]) {
      const at = t + 0.28 * (1 + pan * side)
      // Distant rumble, rolling breaker, then two shorter washes on the shore.
      dust(at, 170, 0.12, period * 0.91, period * 3.9, pan)
      dust(at + 0.45, 580, 0.067, period * 0.36, period * 1.4, pan)
      dust(at + 1.55, 1550, 0.024, random(0.42, 0.9), period * 0.84, pan)
      dust(at + 2.75, 1900, 0.013, random(0.25, 0.7), period * 0.68, pan)
    }
    if (t > nextCall) {
      // Two far-off calls with a quick rise and a softer, falling second note.
      const pitch = random(760, 960)
      for (const i of [0, 1]) {
        const voice = ctx.createOscillator()
        const at = t + i * 0.46,
          hz = pitch * (1 - i * 0.11)
        voice.frequency.setValueAtTime(hz * 0.64, at)
        voice.frequency.exponentialRampToValueAtTime(hz, at + 0.085)
        voice.frequency.exponentialRampToValueAtTime(hz * 0.68, at + 0.51)
        voice.start(at)
        envelope(voice, voice, at, 0.005 - 0.001 * i, 0.105, 0.86, side * 0.65)
      }
      nextCall = t + random(32, 75)
    }
    nextSwell = t + period
    timer = setTimeout(swell, period * 1000)
  }

  function play(event, strength = 1) {
    if (!enabled || paused || !ctx || document.hidden || !(strength > 0)) return
    const t = ctx.currentTime
    if (t - last.get(event) < (spacing[event] ?? 0.05)) return
    last.set(event, t)
    const v = Math.min(strength, 1.4)
    const pan = random(-0.28, 0.28),
      pitch = random(0.92, 1.09)
    switch (event) {
      case 'sand':
      case 'dig':
      case 'erase':
        dust(t, (event === 'dig' ? 490 : 880) * pitch, 0.18 * v, 0.028, 0.35, pan)
        dust(t + 0.025, 2550 * pitch, 0.045 * v, 0.035, 0.27, pan)
        if (event === 'erase') note(t, 270, 110, 0.065 * v, 0.25, pan)
        break
      case 'build':
        dust(t, 640 * pitch, 0.24 * v, 0.012, 0.4, pan)
        note(t, 205 * pitch, 90, 0.115 * v, 0.28, pan)
        note(t + 0.052, 390 * pitch, 305, 0.035 * v, 0.18, pan)
        break
      case 'water':
        dust(t, 1230, 0.095 * v, 0.042, 0.48, pan)
        note(t + 0.018, 310 * pitch, 760, 0.043 * v, 0.18, pan)
        note(t + 0.096, 510 * pitch, 1060, 0.026 * v, 0.14, -pan)
        break
      case 'star':
        for (const [i, hz] of [659, 988, 1318, 1661].entries()) {
          const at = t + i * 0.092
          note(at, hz, hz, (0.065 * v) / (1 + i * 0.25), 1.1, i * 0.22 - 0.33)
          note(at, hz * 2, hz * 2, 0.009 * v, 0.42, 0)
        }
        break
      case 'click':
        note(t, 650 * pitch, 385, 0.06 * v, 0.12, 0)
        break
      case 'undo':
        note(t, 659, 659, 0.05 * v, 0.25, 0.15)
        note(t + 0.072, 494, 494, 0.045 * v, 0.32, -0.15)
        break
      case 'photo':
        dust(t, 1420, 0.19 * v, 0.002, 0.105, -0.15)
        dust(t + 0.08, 790, 0.21 * v, 0.002, 0.16, 0.15)
        note(t + 0.08, 340, 180, 0.07 * v, 0.12, 0)
    }
  }

  function sync() {
    if (!ctx) return
    clearTimeout(timer)
    const active = enabled && !paused && !document.hidden
    master.gain.setTargetAtTime(active ? 0.82 : 0, ctx.currentTime, 0.016)
    if (active) {
      ctx.resume().catch(() => {})
      swell()
    } else {
      timer = setTimeout(() => ctx.suspend().catch(() => {}), 110)
    }
  }

  function setEnabled(value) {
    if (disposed || enabled === value) return
    if (value && !ctx) {
      const Audio = window.AudioContext || window.webkitAudioContext
      if (!Audio) return
      try {
        ctx = new Audio()
      } catch {
        // A device without audio output can still run the beach simulation.
        return
      }
      master = ctx.createGain()
      master.gain.value = 0
      master.connect(ctx.destination)
      noise = ctx.createBuffer(1, ctx.sampleRate * 4, ctx.sampleRate)
      const samples = noise.getChannelData(0)
      for (let i = 0; i < samples.length; i++) samples[i] = random(-1, 1)
      document.addEventListener('visibilitychange', sync)
    }
    enabled = value
    sync()
  }

  function dispose() {
    disposed = true
    enabled = false
    clearTimeout(timer)
    document.removeEventListener('visibilitychange', sync)
    ctx?.close().catch(() => {})
    ctx = master = noise = null
  }

  function setPaused(value) {
    paused = value
    sync()
  }

  return { setEnabled, setPaused, play, dispose }
}
