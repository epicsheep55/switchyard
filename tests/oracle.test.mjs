import { test } from 'node:test'
import assert from 'node:assert/strict'
import { existsSync, readFileSync } from 'node:fs'
import { execFileSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'

const build = new URL('../build/', import.meta.url)
const binary = fileURLToPath(new URL(process.platform === 'win32' ? 'switchyard.exe' : 'switchyard', build))
const native = existsSync(binary)
const wasm = new URL('switchyard.wasm', build)
const outcomes = { complete: 'success', conflict: 'failure', deadlock: 'stuck' }

// Independent reference: enumerate the entire Cartesian product, including
// unreachable tuples. Every legal event increases the key, so earlier tuples
// already tell us whether the candidate has any valid incoming histories.
function reference(n, mask) {
  const cached = mask & 1,
    split = mask & 2,
    early = mask & 4
  const stride = Array.from({ length: n }, (_, i) => 7 ** i)
  const graph = new Map()
  let edges = 0
  for (let id = 0; id < 7 ** n; id++) {
    const phase = stride.map(place => Math.floor(id / place) % 7)
    let prefixes = Number(id === 0)
    for (const [i, to] of phase.entries()) {
      if (to === 0) continue
      const from = graph.get(id - stride[i])
      if (!from || from.status !== 'open') continue
      const leading = i < 2 || from.phase[i - 2] === 6
      const origin = i % 2 ? from.east : from.west
      const foreign = (from.east | from.west) & ~(1 << i)
      if (to === 1 && split && (!leading || origin)) continue
      if (to === 2 && (!leading || foreign)) continue
      if (to === 3 && !cached && foreign) continue
      from.next[i] = id
      edges++
      prefixes += from.prefixes
    }
    if (!prefixes) continue
    let west = 0,
      east = 0,
      aboard = 0
    for (const [i, p] of phase.entries()) {
      const held = split ? 1 << (i % 2) : 0
      // Bit 0 is the west end, bit 1 the east end. Phase 5 still occupies
      // the span even when the early-release policy has dropped its locks.
      const ends = [0, held, held, 3, 3, early ? 0 : 3, 0][p]
      if (ends & 1) west |= 1 << i
      if (ends & 2) east |= 1 << i
      if (p === 4 || p === 5) aboard |= 1 << i
    }
    const occupied = phase.filter(p => p === 4 || p === 5).length
    const status = occupied >= 2 ? 'conflict' : phase.every(p => p === 6) ? 'complete' : 'open'
    graph.set(id, {
      id,
      phase,
      next: Array(n).fill(-1),
      status,
      west,
      east,
      aboard,
      success: 0,
      failure: 0,
      stuck: 0,
      guard: 0,
      prefixes,
    })
  }
  const totals = { success: 0, failure: 0, stuck: 0 }
  const depth = { complete: Infinity, conflict: Infinity, deadlock: Infinity }
  for (const row of [...graph.values()].reverse()) {
    const children = row.next.filter(id => id !== -1)
    if (!children.length) {
      if (row.status === 'open') row.status = 'deadlock'
      const outcome = outcomes[row.status]
      totals[outcome] += row.prefixes
      row[outcome] = 1
      depth[row.status] = Math.min(
        depth[row.status],
        row.phase.reduce((a, b) => a + b, 0)
      )
    }
    for (const child of children) {
      for (const name of Object.keys(totals)) row[name] += graph.get(child)[name]
    }
    for (const [train, id] of row.next.entries()) {
      if (id !== -1 && graph.get(id).success > 0) row.guard |= 1 << train
    }
    delete row.prefixes
  }
  for (const [name, count] of Object.entries(totals)) {
    assert.ok(Number.isSafeInteger(count))
    assert.equal(graph.get(0)[name], count, 'forward and reverse history counts disagree')
  }
  return { graph, edges, totals, depth }
}

// Replay the actual guard. Each hop advances one phase, so a BFS has seen
// every incoming prefix by the time it visits a state, even at merge points.
function checkSupervisor({ states, supervisor }, graph, successful) {
  const byId = new Map(states.map(row => [row.id, row]))
  const prefixes = new Map([[0, 1]])
  let edges = 0,
    cut = 0,
    finished = 0
  for (const [id, ways] of prefixes) {
    const row = byId.get(id)
    assert.equal(row.aboard & (row.aboard - 1), 0, 'guarded collision at ' + id)
    if (!row.guard) {
      assert.equal(row.status, 'complete', 'guarded dead end at ' + id)
      finished += ways
    }
    for (const [train, child] of row.next.entries()) {
      if (child === -1) continue
      if (row.guard & (1 << train)) {
        edges++
        prefixes.set(child, (prefixes.get(child) ?? 0) + ways)
      } else {
        cut++
      }
    }
  }
  for (const row of graph.values()) {
    assert.equal(prefixes.has(row.id), row.success > 0, 'guarded reachability at ' + row.id)
  }
  assert.equal(finished, successful, 'guard lost a completing schedule')
  assert.equal(supervisor.safety, 'proved')
  assert.equal(supervisor.progress, 'proved')
  assert.equal(supervisor.states, prefixes.size)
  assert.equal(supervisor.edges, edges)
  assert.equal(supervisor.cut, cut)
}

function compare(actual, n, mask) {
  const { graph, edges, totals, depth } = reference(n, mask)
  assert.equal(actual.version, 1)
  assert.equal(actual.trains, n)
  assert.equal(actual.mask, mask)
  assert.equal(actual.edges, edges)
  assert.equal(actual.states.length, graph.size)
  assert.equal(actual.states[0]?.id, 0)
  assert.equal(new Set(actual.states.map(row => row.id)).size, graph.size)
  for (const row of actual.states) {
    const expected = graph.get(row.id)
    assert.ok(expected, 'unreachable state ' + row.id)
    for (const [key, value] of Object.entries(expected)) {
      assert.deepEqual(row[key], value, 'state ' + row.id + ', field ' + key)
    }
  }
  // Blood checks a state on dequeue. The safety pass's space also includes
  // discovered states awaiting inspection at the first conflict. Set iteration
  // is insertion ordered, so this reproduces the ascending-train BFS frontier.
  const discovered = new Set([0])
  for (const id of discovered) {
    const row = graph.get(id)
    if (row.status === 'conflict') break
    for (const child of row.next) if (child !== -1) discovered.add(child)
  }
  assert.equal(actual.checked, discovered.size, 'states discovered at safety verdict')
  assert.equal(actual.safety, totals.failure ? 'violated' : 'proved')
  assert.ok(totals.success > 0, 'some order must actually reach the all-clear terminal')
  assert.equal(actual.progress, totals.failure ? 'skipped' : totals.stuck ? 'violated' : 'proved')
  checkSupervisor(actual, graph, totals.success)

  // Safety takes precedence even when a shorter deadlock also exists.
  const target = totals.failure ? 'conflict' : totals.stuck ? 'deadlock' : 'complete'
  assert.ok(Array.isArray(actual.trace))
  assert.equal(actual.trace.length, depth[target])
  let cursor = graph.get(0)
  for (const train of actual.trace) {
    assert.ok(Number.isInteger(train) && train >= 0 && train < n)
    cursor = graph.get(cursor.next[train])
    assert.ok(cursor, 'trace contains an illegal dispatch')
  }
  assert.equal(cursor.status, target)
}

function load() {
  const module = new WebAssembly.Module(readFileSync(wasm))
  assert.deepEqual(WebAssembly.Module.imports(module), [])
  const api = new WebAssembly.Instance(module, {}).exports
  api.__wasm_call_ctors?.()
  return api
}

// Refresh views after each export. A Wasm allocation may grow memory.
function run(api, n, mask, short = false) {
  const size = api.yard_run(n, mask, 0, 0) >>> 0
  assert.ok(size > 0 && size < 4 * 1024 * 1024)
  const capacity = size + 32
  const base = api.blood_alloc(capacity, 16) >>> 0
  assert.ok(base)
  const bytes = () => new Uint8Array(api.memory.buffer, base, capacity)
  bytes().fill(0xa5)
  if (short) {
    assert.equal(api.yard_run(n, mask, base + 16, size - 1), size)
    assert.ok(
      bytes().every(value => value === 0xa5),
      'short output partially written'
    )
  }
  assert.equal(api.yard_run(n, mask, base + 16, size), size)
  assert.ok(
    bytes()
      .subarray(0, 16)
      .every(value => value === 0xa5)
  )
  assert.ok(
    bytes()
      .subarray(-16)
      .every(value => value === 0xa5)
  )
  const content = bytes().subarray(16, 16 + size)
  const json = new TextDecoder('utf-8', { fatal: true }).decode(content)
  // A trapped Blood instance is retired. Only free on normal return.
  api.blood_free(base, capacity)
  return JSON.parse(json)
}

test('reference counts include merged schedules and both fault outcomes', () => {
  assert.deepEqual(reference(2, 0).totals, { success: 26, failure: 0, stuck: 0 })
  assert.deepEqual(reference(2, 1).totals, { success: 74, failure: 84, stuck: 0 })
  assert.deepEqual(reference(4, 6).totals, { success: 168, failure: 52, stuck: 74 })
})

test('Wasm rejects invalid inputs and leaves short output untouched', () => {
  const api = load()
  const scratch = api.blood_alloc(64, 16) >>> 0
  assert.ok(scratch)
  new Uint8Array(api.memory.buffer, scratch, 64).fill(0xa5)
  for (const [n, mask] of [
    [0, 0],
    [1, 0],
    [5, 0],
    [0xffffffff, 0],
    [2, 8],
    [4, 0xffffffff],
  ]) {
    assert.equal(api.yard_run(n, mask, 0, 0), 0)
    assert.equal(api.yard_run(n, mask, scratch, 64), 0)
  }
  assert.ok(new Uint8Array(api.memory.buffer, scratch, 64).every(value => value === 0xa5))
  api.blood_free(scratch, 64)
  compare(run(api, 4, 5, true), 4, 5)
})

let shared
for (const n of [2, 3, 4]) {
  for (let mask = 0; mask < 8; mask++) {
    const target = native ? 'Wasm + native' : 'Wasm'
    test(target + ' all states, witness and guard, ' + n + ' trains, fault mask ' + mask, () => {
      const api = shared ?? load()
      shared = undefined
      const report = run(api, n, mask)
      shared = api
      compare(report, n, mask)
      if (native) {
        const json = execFileSync(binary, ['--json', String(n), String(mask)], {
          windowsHide: true,
          encoding: 'utf8',
          timeout: 30_000,
        })
        assert.deepEqual(JSON.parse(json), report, 'native and Wasm reports differ')
      }
    })
  }
}
