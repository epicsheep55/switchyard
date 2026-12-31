import { build } from 'esbuild'
import { readFileSync, writeFileSync, mkdirSync, existsSync } from 'node:fs'
import { spawnSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'
import { join } from 'node:path'

process.chdir(fileURLToPath(new URL('..', import.meta.url)))
const webOnly = process.argv.includes('--web-only')
const native = 'build/switchyard' + (process.platform === 'win32' ? '.exe' : '')
const wasm = 'build/switchyard.wasm'
for (const dir of ['build', 'dist']) mkdirSync(dir, { recursive: true })
function blood(...args) {
  const result = spawnSync('blood', args, { stdio: 'inherit', windowsHide: true })
  if (result.error) throw result.error
  if (result.status !== 0) throw Error('Blood command failed: ' + args.join(' '))
}
if (!webOnly) {
  blood('check')
  blood('build', 'switchyard.main', '-o', native)
  blood('build', 'switchyard.run_abi', '--emit', 'cdylib', '--target', 'wasm32-unknown-unknown', '-o', wasm)
}
if (!existsSync(wasm)) throw new Error('Missing Wasm. Run npm run build first.')
const raw = p => readFileSync(p, 'utf8')
const base64 = p => readFileSync(p).toString('base64')
const wasmModule = new WebAssembly.Module(readFileSync(wasm))
const symbols = new Set(WebAssembly.Module.exports(wasmModule).map(e => e.name))
if (WebAssembly.Module.imports(wasmModule).length)
  throw new Error('Freestanding build has unexpected host imports')
for (const sym of ['memory', 'blood_alloc', 'blood_free', 'yard_run', 'yard_pick', 'yard_tickets']) {
  if (!symbols.has(sym)) throw new Error('Missing Blood export: ' + sym)
}

// Each deliverable is one HTML document, including its fonts and Wasm module.
// It must run when opened from disk, without a service worker or network.
const fonts = [
  ['Manrope', '100 899', '@fontsource-variable/manrope', 'manrope-latin-wght-normal.woff2'],
  ['Plex', '500', '@fontsource/ibm-plex-mono', 'ibm-plex-mono-latin-500-normal.woff2'],
]
const faces = fonts
  .map(
    ([family, weight, pkg, file]) =>
      `@font-face{font-family:${family};font-style:normal;font-weight:${weight};font-display:swap;src:url(data:font/woff2;base64,${base64(join('node_modules', pkg, 'files', file))}) format('woff2')}`
  )
  .join('\n')
const licenses = ['three', ...fonts.map(f => f[2])]
  .map(pkg => pkg + '\n' + raw(join('node_modules', pkg, 'LICENSE')).trim())
  .concat(
    ['LICENSE', 'UNICODE-LICENSE.txt', 'THIRD-PARTY-NOTICES.md'].map(
      file => 'Blood 0.0.28 / ' + file + '\n' + raw(join('notices', 'blood', file))
    )
  )
  .join('\n\n')
const [
  {
    outputFiles: [js],
  },
  {
    outputFiles: [css],
  },
] = await Promise.all([
  build({
    entryPoints: ['web/app.js'],
    platform: 'browser',
    target: 'es2022',
    bundle: true,
    write: false,
    minify: true,
    format: 'iife',
    define: { __BLOOD_WASM__: JSON.stringify(base64(wasm)) },
    legalComments: 'inline',
  }),
  build({
    stdin: {
      contents: '@import "./web/screen.css"; @import "./web/responsive.css"; @import "./web/tickets.css";',
      loader: 'css',
      resolveDir: process.cwd(),
    },
    bundle: true,
    write: false,
    minify: true,
    legalComments: 'inline',
  }),
])
const single = raw('web/index.html')
  .replaceAll('__MARK__', base64('web/mark.svg'))
  .replace('__STYLE__', () => faces + '\n' + css.text)
  .replace('__SCRIPT__', () => js.text.replace(/<\/script/gi, '<\\/script'))
  .replace(
    '</body>',
    () =>
      '<template id="third-party-notices"><pre>' +
      licenses.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;') +
      '</pre></template>\n</body>'
  )
if (/https?:\/\/[^"'\s]+\.woff/.test(single)) throw new Error('Unbundled font')
writeFileSync('dist/index.html', single)
console.log(
  `Built dist/index.html (${(Buffer.byteLength(single) / 1024).toFixed(0)} KiB), no runtime downloads.`
)
