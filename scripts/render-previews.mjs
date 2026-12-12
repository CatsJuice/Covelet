// Optional art build. Render the real scene without starting the game HUD,
// touching a player's auto-saves or shipping a browser dependency.
import { mkdir, writeFile } from 'node:fs/promises'
import { createServer } from 'vite'
import { presets } from '../src/presets.js'

const { chromium } = await import(process.env.PLAYWRIGHT_MODULE || 'playwright')
const destination = new URL('../src/previews/', import.meta.url)
const ids = process.argv.length > 2 ? process.argv.slice(2).map(Number) : presets.map((_, i) => i)
if (ids.some((id) => !presets[id])) throw new Error('Unknown scene')
const server = await createServer({ server: { host: '127.0.0.1', hmr: false }, logLevel: 'error' })
let browser
try {
  await mkdir(destination, { recursive: true })
  await server.listen()
  browser = await chromium.launch({ executablePath: process.env.CHROME_BIN, args: ['--enable-unsafe-swiftshader'] })
  const page = await browser.newPage({ viewport: { width: 864, height: 504 } })
  const origin = server.resolvedUrls.local[0]
  await page.route(origin, (route) => route.fulfill({
    contentType: 'text/html',
    body: '<style>body{margin:0}canvas{width:100%;height:100%}</style><canvas></canvas>',
  }))
  await page.goto(origin)
  const scene = await page.evaluateHandle(async () => {
    const { createScene } = await import('/src/scene.js')
    return createScene(document.querySelector('canvas'))
  })
  for (const id of ids) {
    const url = await scene.evaluate((game, coast) => {
      game.settings.time = coast === 11 ? 'night' : 'day'
      game.reset(coast, true)
      game.settings.speed = 5
      // Let the waterfall form and the pump fill the raised pool.
      for (let i = 0; i < (coast === 7 ? 18 : 3); i++) game.tick(1 / 30)
      const image = document.createElement('canvas')
      image.width = 432
      image.height = 252
      const ctx = image.getContext('2d')
      ctx.imageSmoothingQuality = 'high'
      ctx.drawImage(document.querySelector('canvas'), 0, 0, image.width, image.height)
      return image.toDataURL('image/webp', 0.83)
    }, id)
    if (!url.startsWith('data:image/webp;base64,')) throw new Error('Preview rendering failed')
    await writeFile(new URL(id + '.webp', destination), Buffer.from(url.split(',')[1], 'base64'))
    console.log('Rendered', id, presets[id].name)
  }
} finally {
  await browser?.close()
  await server.close()
}
