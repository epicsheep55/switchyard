import { test } from 'node:test'
import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { existsSync, readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'

const build = new URL('../build/', import.meta.url)
const binary = fileURLToPath(new URL(process.platform === 'win32' ? 'switchyard.exe' : 'switchyard', build))
const skip = existsSync(binary) ? false : 'native Switchyard executable not built'

function run(args, status = 0) {
  const result = spawnSync(binary, args.map(String), {
    windowsHide: true,
    encoding: 'utf8',
    timeout: 30_000,
  })
  assert.ifError(result.error)
  assert.equal(result.status, status, `switchyard ${args.join(' ')}\n${result.stderr}`)
  const { stdout, stderr } = result
  assert.equal(status ? stdout : stderr, '', 'diagnostics must stay separate from output')
  const text = (status ? stderr : stdout).replaceAll('\r\n', '\n')
  assert.ok(text.trim().length > 0)
  return text
}

test('CLI help documents the matrix, export and schedule picker', { skip }, () => {
  const help = run(['--help'])
  for (const option of ['--matrix', '--json', '--pick', '--rank']) assert.ok(help.includes(option))
})

test('CLI rejects invalid cases on stderr with exit status 2', { skip }, () => {
  for (const [args, message] of [
    [['--json', 1, 0], /train count/],
    [['--json', 2, 8], /fault mask/],
    [['--json', 2, 'bogus'], /bogus/],
    [['--matrix', 2, 1], /--matrix/],
    [[2, 2, '--rank', 0], /--pick/],
    [[2, 0, '--pick', 'conflict'], /no conflict/],
    [['--json', 4, 5, '--pick', 'conflict', '--rank', 1_143_912], /1143911/],
  ])
    assert.match(run(args, 2), message)
})

test('CLI counterexamples succeed and point to an allowed alternative', { skip }, () => {
  for (const [args, title, cut, alternative] of [
    [[], 'Shortest conflict', '08 R2', 'B1 (nose out)'],
    [[2, 2], 'Shortest deadlock', '02 R2', 'B1 (check both ends)'],
    [[2, 4], 'Shortest conflict', '09 R2', 'B1 (tail clear)'],
    [[2, 2, '--pick', 'deadlock', '--rank', 3], 'Selected deadlock', '03 B1', 'R2 (grant access)'],
  ]) {
    const text = run(args)
    assert.ok(text.includes(title))
    const markers = text.split('\n').filter(line => /^\* \d/.test(line))
    assert.equal(markers.length, 1)
    assert.ok(markers[0].startsWith(`* ${cut} `))
    assert.ok(text.includes(`Try ${alternative}.`))
    assert.match(text, /Safety proved\s+\/\s+Progress proved/)
  }
})

test('CLI matrix reports all eight policies in mask order', { skip }, () => {
  const rows = run(['--matrix', 4])
    .split('\n')
    .filter(line => /^\s*\d\s/.test(line))
    .map(line => line.trim().split(/\s+/))
  assert.deepEqual(
    rows.map(row => row[0]),
    [...'01234567']
  )
  assert.deepEqual(rows[0], '0 --- proved proved 280 588 61062 0 0 0'.split(' '))
  assert.deepEqual(rows[5], '5 S-E violated skipped 352 780 1081302 1143912 0 36'.split(' '))
})

test('CLI ordinal JSON matches raw Wasm train IDs at schedule boundaries', { skip }, () => {
  const module = new WebAssembly.Module(readFileSync(new URL('switchyard.wasm', build)))
  const api = new WebAssembly.Instance(module, {}).exports
  api.__wasm_call_ctors?.()
  const capacity = 24 // Four trains can each advance at most six phases.
  const ptr = api.blood_alloc(capacity, 16) >>> 0
  assert.ok(ptr)
  for (const [n, mask, kind, rank] of [
    [2, 0, 'complete', 0],
    [2, 2, 'deadlock', 3],
    [4, 5, 'complete', 1_081_301],
    [4, 5, 'conflict', 1_143_911],
  ]) {
    const code = ['complete', 'conflict', 'deadlock'].indexOf(kind)
    const size = api.yard_pick(n, mask, code, rank, ptr, capacity) >>> 0
    assert.ok(size > 0 && size <= capacity)
    const expected = [...new Uint8Array(api.memory.buffer, ptr, size)]
    const json = run(['--json', n, mask, '--pick', kind, '--rank', rank])
    assert.deepEqual(JSON.parse(json), expected, `${n} trains, mask ${mask}, ${kind} rank ${rank}`)
  }
  api.blood_free(ptr, capacity)
})
