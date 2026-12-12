import { HALF, SPAN, clamp } from './terrain.js'

// One pixel per half-unit. Sampling the actual beach keeps tidal pools,
// the player's canals, and the new island chains in the same map.
const size = 2 * SPAN
export function drawChart(canvas, game) {
  const { beach, view } = game
  canvas.width = canvas.height = size
  const ctx = canvas.getContext('2d')
  const image = ctx.createImageData(size, size)
  for (let row = 0; row < size; row++) {
    const z = (row + 0.5) / 2 - HALF
    for (let col = 0; col < size; col++) {
      const x = (col + 0.5) / 2 - HALF
      const k = beach.index(x, z)
      const depth = beach.water[k] - beach.h[k]
      const i = (row * size + col) * 4
      const shore = clamp(depth / 1.85, 0, 1)
      const shade = 4 * Math.sin(x * 0.2 + Math.cos(z * 0.3)) + 3 * Math.cos(z * 0.28)
      const dry = clamp(beach.h[k], 0, 2) * 8
      image.data[i] = depth > 0 ? 121 - 85 * shore : 255 - dry + shade
      image.data[i + 1] = depth > 0 ? 226 - 70 * shore + shade : 224 - dry + shade
      image.data[i + 2] = depth > 0 ? 214 - 21 * shore + shade : 155 - dry + shade
      image.data[i + 3] = 255
    }
  }
  ctx.putImageData(image, 0, 0)
  ctx.translate(size / 2, size / 2)
  ctx.scale(2, 2)
  ctx.strokeStyle = '#ffffff33'
  ctx.lineWidth = 0.45
  for (let a = -96; a <= 96; a += 32) {
    ctx.beginPath()
    ctx.moveTo(-HALF, a)
    ctx.lineTo(HALF, a)
    ctx.moveTo(a, -HALF)
    ctx.lineTo(a, HALF)
    ctx.stroke()
  }
  for (const s of game.items()) {
    if (!['wall', 'tower', 'keep', 'gate', 'sluice', 'bridge', 'boat'].includes(s.type)) continue
    ctx.save()
    ctx.translate(s.x, s.z)
    ctx.rotate(-s.rotation)
    ctx.fillStyle = s.type === 'boat' ? '#fff5d8' : '#b65c32'
    ctx.fillRect(-(s.length || 1.8) / 2, -0.8, s.length || 1.8, 1.6)
    ctx.restore()
  }
  const corners = game.viewCorners()
  ctx.beginPath()
  for (const p of corners) ctx.lineTo(p.x, p.z)
  ctx.closePath()
  ctx.fillStyle = '#ffffff45'
  ctx.fill()
  ctx.lineWidth = 2.35
  ctx.strokeStyle = '#37525aab'
  ctx.stroke()
  ctx.lineWidth = 1.05
  ctx.strokeStyle = '#ffffff'
  ctx.stroke()
  ctx.translate(view.x, view.z)
  ctx.rotate(view.yaw)
  ctx.beginPath()
  ctx.moveTo(0, -5)
  ctx.lineTo(3.35, 3.25)
  ctx.lineTo(0, 1.8)
  ctx.lineTo(-3.35, 3.25)
  ctx.closePath()
  ctx.lineJoin = 'round'
  ctx.fillStyle = '#ed6648'
  ctx.fill()
  ctx.stroke()
}
export function chartPoint(canvas, e) {
  const r = canvas.getBoundingClientRect()
  return {
    x: ((e.clientX - r.left) * SPAN) / r.width - HALF,
    z: ((e.clientY - r.top) * SPAN) / r.height - HALF,
  }
}
