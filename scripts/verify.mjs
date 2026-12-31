import { spawnSync } from 'node:child_process'
import { readdirSync, existsSync } from 'node:fs'
import { fileURLToPath } from 'node:url'

process.chdir(fileURLToPath(new URL('..', import.meta.url)))
function run(file, ...args) {
  console.log('>', file === process.execPath ? 'node' : file, ...args)
  const r = spawnSync(file, args, { stdio: 'inherit', windowsHide: true })
  if (r.error) throw r.error
  if (r.status !== 0) throw new Error('Verification failed in ' + args.join(' '))
}

run('blood', '--version')
run('blood', 'check')
run('blood', 'lint')
for (const engine of ['vm', 'native']) run('blood', 'test', '--engine', engine)
run(process.execPath, 'scripts/build.mjs')
const binary = process.platform === 'win32' ? 'build/switchyard.exe' : 'build/switchyard'
if (!existsSync(binary)) throw new Error('Native parity requires a fresh executable')
const tests = readdirSync('tests')
  .filter(p => p.endsWith('.test.mjs'))
  .map(p => 'tests/' + p)
  .sort()
run(process.execPath, '--test', ...tests)
run(process.execPath, 'scripts/results.mjs')
if (process.argv.includes('--sqlite')) {
  const py = process.env.SWITCHYARD_PYTHON || (process.platform === 'win32' ? 'python' : 'python3')
  run(py, '-B', '-m', 'unittest', 'discover', '-s', 'tests')
  run(py, '-B', 'examples/ticket_office.py', '--all', '--gate', 'atomic')
}
if (process.argv.includes('--browser')) run(process.execPath, 'tests/browser.mjs')
console.log('Verification passed.')
