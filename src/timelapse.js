// Capture immediately after WebGL renders. Copying the game canvas on a
// separate timer can read the cleared drawing buffer on some devices.
export const playbackFps = 12
export function createTimelapse(canvas, mobile = false) {
  let frames = [],
    recording = false,
    next = 0,
    copy,
    context

  function start() {
    frames = []
    recording = true
    next = 0
  }
  function stop() {
    recording = false
    copy = context = null
  }
  function tick(now) {
    const { width, height } = canvas
    if (!recording || now < next || !width || !height) return
    try {
      if (!copy) {
        copy = document.createElement('canvas')
        const scale = Math.min(1, 720 / Math.max(width, height))
        // Keep even dimensions for H.264 encoders. Lock the aspect ratio at
        // the first frame, then letterbox if the player turns the phone.
        copy.width = Math.max(2, Math.round((width * scale) / 2) * 2)
        copy.height = Math.max(2, Math.round((height * scale) / 2) * 2)
        context = copy.getContext('2d', { alpha: false })
      }
      const scale = Math.min(copy.width / width, copy.height / height)
      const w = width * scale,
        h = height * scale
      context.fillStyle = '#143d48'
      context.fillRect(0, 0, copy.width, copy.height)
      context.drawImage(canvas, (copy.width - w) / 2, (copy.height - h) / 2, w, h)
      const jpeg = copy.toDataURL('image/jpeg', mobile ? 0.66 : 0.78)
      if (!jpeg.startsWith('data:image/jpeg;base64,')) return stop()
      frames.push(jpeg)
      // Never take a burst of duplicate frames after resuming a hidden tab.
      next = !next || now - next >= 750 ? now + 750 : next + 750
      if (frames.length >= 240) stop()
    } catch {
      // Preserve the already captured frames if the canvas becomes unavailable.
      stop()
    }
  }
  return {
    start,
    stop,
    tick,
    get recording() {
      return recording
    },
    get frames() {
      return frames
    },
  }
}
