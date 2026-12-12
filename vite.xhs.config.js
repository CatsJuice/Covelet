import { readFileSync } from 'node:fs'
import { defineConfig } from 'vite'

const read = (file) => readFileSync(new URL(file, import.meta.url), 'utf8')

// The mini tool runs classic, external scripts only. Keep the web build's
// inline module, service worker and installation icons out of this entry.
export default defineConfig({
  base: './',
  publicDir: false,
  build: {
    outDir: 'dist-xhs',
    target: ['es2017', 'chrome61'],
    cssTarget: 'chrome61',
    lib: {
      entry: 'src/xhs/main.js',
      name: 'Covelet',
      formats: ['iife'],
      fileName: () => 'game.js',
      cssFileName: 'game',
    },
    rollupOptions: {
      output: { banner: '/*!\n' + read('./node_modules/three/LICENSE') + '*/' },
    },
  },
  plugins: [{
    name: 'covelet-xhs-entry',
    generateBundle() {
      this.emitFile({ type: 'asset', fileName: 'index.html', source: read('./src/xhs/index.html') })
    },
  }],
})
