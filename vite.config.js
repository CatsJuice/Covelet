import { defineConfig } from 'vite'
import { readFileSync } from 'node:fs'

// Package the local build as one self-contained WebGL document. All art and
// sound are procedural, so even file:// needs no network or module fetches.
export default defineConfig({
  base: './',
  build: {
    modulePreload: false,
    rollupOptions: { output: { inlineDynamicImports: true } },
  },
  plugins: [
    {
      name: 'covelet-offline',
      apply: 'build',
      enforce: 'post',
      generateBundle(_, bundle) {
        const html = bundle['index.html']
        const license = readFileSync(new URL('./node_modules/three/LICENSE', import.meta.url), 'utf8')
        for (const file of Object.values(bundle)) {
          if (file.type === 'chunk' && file.isEntry) {
            html.source = html.source.replace(
              /<script type="module"[^>]*src="[^"]+"[^>]*><\/script>/,
              () =>
                '<script type="module">\n/*\n' +
                license +
                '*/\n' +
                file.code.replace(/<\/script/gi, '<\\/script') +
                '\n</script>',
            )
          } else if (file.fileName.endsWith('.css')) {
            html.source = html.source.replace(
              /<link rel="stylesheet"[^>]+>/,
              () => '<style>' + file.source + '</style>',
            )
          } else continue
          delete bundle[file.fileName]
        }
      },
    },
  ],
})
