import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync, existsSync } from 'node:fs'
import { spawnSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'
import { createEngine } from '../web/engine.js'

const binary = fileURLToPath(
  new URL(process.platform === 'win32' ? '../build/switchyard.exe' : '../build/switchyard', import.meta.url)
)
const bytes = readFileSync(new URL('../build/switchyard.wasm', import.meta.url))
const engine = createEngine(bytes)
const skip = existsSync(binary) ? false : 'run npm run build for native parity'

// Explore the full request tree, without deduplication. Each connection
// retains an actual stock value between its SELECT and its conditional UPDATE.
function countOrders(buyers, seats, atomic) {
  const observed = Array(buyers).fill(null)
  let success = 0,
    failure = 0
  function choose(balance, step) {
    if (balance < 0) {
      failure++
      return
    }
    if (step === buyers * 2) {
      assert.equal(balance, 0)
      success++
      return
    }
    for (let id = 0; id < buyers; id++) {
      const before = observed[id]
      if (before === -1) continue
      if (before === null) {
        observed[id] = balance
        choose(balance, step + 1)
      } else {
        observed[id] = -1
        const commit = before > 0 && (!atomic || balance > 0)
        choose(balance - (commit ? 1 : 0), step + 1)
      }
      observed[id] = before
    }
  }
  choose(seats, 0)
  return { success, failure }
}

function replay(buyers, seats, atomic, trace) {
  const clients = Array.from({ length: buyers }, () => ({ read: false, done: false }))
  let remaining = seats
  return trace.map(buyer => {
    const c = clients[buyer]
    assert.ok(c && !c.done)
    assert.ok(remaining >= 0)
    let operation
    if (!c.read) {
      operation = 'read'
      c.read = true
      c.observed = remaining
    } else {
      c.done = true
      if (c.observed > 0 && (!atomic || remaining > 0)) {
        operation = 'book'
        remaining--
      } else operation = 'reject'
    }
    return { buyer, operation, remaining, sold: seats - remaining }
  })
}

for (let n = 2; n <= 5; n++)
  for (let seats = 1; seats <= n; seats++) {
    test(`ticket office enumerates all request orders for ${n} buyers and ${seats} seats`, () => {
      const r = engine.tickets(n, seats)
      // One more successful purchase than seats requires that many pairs.
      assert.equal(r.trace.length, 2 * Math.min(n, seats + 1))
      for (const [policy, atomic] of [
        ['naive', false],
        ['atomic', true],
      ]) {
        const expected = countOrders(n, seats, atomic)
        const actual = r[policy]
        assert.equal(actual.failure, expected.failure)
        assert.equal(actual.success, expected.success)
        assert.equal(actual.safety, expected.failure ? 'violated' : 'proved')
        assert.deepEqual(actual.replay, replay(n, seats, atomic, r.trace))
        assert.equal(actual.replay.at(-1).remaining, !atomic && n > seats ? -1 : 0)
      }
    })
  }

test('ticket ABI validates capacity and keeps guards intact on failure', () => {
  const e = new WebAssembly.Instance(new WebAssembly.Module(bytes), {}).exports
  e.__wasm_call_ctors?.()
  const size = e.yard_tickets(5, 4, 0, 0)
  assert.ok(size > 0 && size < 8192)
  const base = e.blood_alloc(size + 8, 16) >>> 0
  const buffer = () => new Uint8Array(e.memory.buffer, base, size + 8)
  buffer().fill(197)
  for (const [n, s] of [
    [0, 0],
    [3, 4],
    [6, 1],
    [0xffffffff, 0xffffffff],
  ]) {
    assert.equal(e.yard_tickets(n, s, base + 4, size), 0)
    assert.throws(() => engine.tickets(n, s))
  }
  assert.equal(e.yard_tickets(5, 4, base + 4, size - 1), size)
  assert.ok(buffer().every(x => x === 197))
  assert.equal(e.yard_tickets(5, 4, base + 4, size), size)
  assert.deepEqual(JSON.parse(new TextDecoder().decode(buffer().subarray(4, -4))), engine.tickets(5, 4))
  assert.ok(
    buffer()
      .slice(0, 4)
      .every(x => x === 197)
  )
  assert.ok(
    buffer()
      .slice(-4)
      .every(x => x === 197)
  )
  e.blood_free(base, size + 8)
})

test('native reports match Wasm, including proof gate failures', { skip }, () => {
  for (let n = 2; n <= 5; n++)
    for (let s = 1; s <= n; s++) {
      for (const policy of ['naive', 'atomic']) {
        const args = ['--json', '--tickets', String(n), String(s), '--gate', policy]
        const result = spawnSync(binary, args, { windowsHide: true, encoding: 'utf8', timeout: 30000 })
        assert.ifError(result.error)
        assert.equal(result.status, policy === 'naive' && n > s ? 3 : 0)
        assert.deepEqual(JSON.parse(result.stdout), engine.tickets(n, s))
      }
    }
  for (const args of [
    ['--tickets', '2', '3'],
    ['--tickets', '4'],
    ['--gate', 'naive'],
    ['--tickets', '2', '1', '--gate', 'other'],
  ]) {
    const result = spawnSync(binary, args, { windowsHide: true, encoding: 'utf8', timeout: 30000 })
    assert.equal(result.status, 2)
    assert.equal(result.stdout, '')
  }
})
