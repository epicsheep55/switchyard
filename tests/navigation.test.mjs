import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import {
  createEngine,
  supervised,
  walk,
  routeThrough,
  encodeCase,
  decodeCase,
  counts,
  endings,
  indexOf,
} from '../web/engine.js'
import { Session } from '../web/session.js'
import { narration } from '../web/text.js'
import { aspectOf } from '../web/signals.js'

const bytes = readFileSync(new URL('../build/switchyard.wasm', import.meta.url))
const engine = createEngine(bytes)
const all = Array.from({ length: 24 }, (_, i) => engine.analyze(2 + Math.floor(i / 8), i % 8))

test('every reachable state is visitable and round-trips through a validated replay', () => {
  let visited = 0
  for (const raw of all) {
    for (const model of [raw, supervised(raw)]) {
      for (const row of model.states) {
        const { actions, step } = routeThrough(model, row.id)
        const token = encodeCase(model, actions, step)
        const restored = decodeCase(engine, token)
        assert.equal(restored.model, model)
        assert.deepEqual(restored.actions, actions)
        assert.equal(walk(model, restored.actions)[restored.step], row)
        visited++
      }
    }
  }
  assert.equal(visited, 5344)
})

test('the Wasm schedule selector inverts ranks from later siblings, including million-scale ranks', () => {
  let tested = 0
  for (const model of all) {
    const lookup = indexOf(model)
    for (const [kind, outcome] of endings.entries()) {
      const field = counts[kind],
        available = model.states[0][field]
      for (const rank of new Set([0, Math.floor(available / 3), Math.floor(available / 2), available - 1])) {
        if (!available) break
        const actions = engine.pick(model, outcome, rank)
        let row = model.states[0],
          later = 0
        for (const action of actions) {
          later += row.next.slice(action + 1).reduce((sum, key) => sum + (lookup.get(key)?.[field] ?? 0), 0)
          row = lookup.get(row.next[action])
        }
        assert.equal(row.status, outcome)
        assert.equal(available - 1 - later, rank)
        if (!kind) assert.equal(walk(supervised(model), actions).at(-1).status, 'complete')
        tested++
      }
      assert.throws(() => engine.pick(model, outcome, available))
    }
  }
  assert.ok(tested >= 140)
})

test('no partial or out-of-bounds output from yard_pick, including invalid outcomes', () => {
  const e = new WebAssembly.Instance(new WebAssembly.Module(bytes), {}).exports
  e.__wasm_call_ctors?.()
  const base = e.blood_alloc(64, 16) >>> 0
  assert.ok(base)
  const view = () => new Uint8Array(e.memory.buffer, base, 64)
  view().fill(177)
  const length = e.yard_pick(4, 5, 0, 1081301, 0, 0)
  assert.equal(length, 24)
  assert.equal(e.yard_pick(4, 5, 0, 1081301, base + 16, 23), length)
  for (const args of [
    [4, 5, 0, 1081302],
    [4, 5, 3, 0],
    [4, 5, 1, 0xffffffff],
    [5, 0, 0, 0],
    [2, 0, 2, 0],
  ]) {
    assert.equal(e.yard_pick(...args, base + 16, 24), 0)
  }
  assert.ok(view().every(b => b === 177))
  assert.equal(e.yard_pick(4, 5, 0, 1081301, base + 16, 24), length)
  assert.ok(
    view()
      .subarray(0, 16)
      .every(b => b === 177)
  )
  assert.ok(
    view()
      .subarray(40)
      .every(b => b === 177)
  )
  assert.equal(walk(all[21], Array.from(view().slice(16, 40))).at(-1).status, 'complete')
  e.blood_free(base, 64)
})

test('invalid or untrusted replays cannot change the current session', () => {
  const s = new Session(engine)
  const prior = s.link
  for (const bad of [
    null,
    {},
    'v1/2/1/0/00110011/57',
    'v1/2/1/1/00110011/8',
    'v1/2/0/0/00110011/0',
    'v1/2/2/0/011/1',
    'v1/2/1/0/03/0',
    'v1/2/1/0/0/0',
    'v1/2/1/0/00110011/00',
    prior + '<x>',
    prior + '\n',
    'a'.repeat(4096),
  ]) {
    assert.throws(() => s.restore(bad))
    assert.equal(s.link, prior)
  }
  for (const args of [
    [1, 0],
    [5, 0],
    [-1, 0],
    [2, 8],
    [2, -1],
    [3.5, 3],
    [2, NaN],
    [2, '0'],
  ]) {
    assert.throws(() => engine.analyze(...args))
  }
})

test('an old authorization must not turn a supervised signal green', () => {
  const s = new Session(engine)
  s.seek(s.total)
  assert.equal(s.end.status, 'conflict')
  s.toggleGuard()
  assert.equal(s.step, 7)
  assert.equal(s.row.id, 25)
  assert.deepEqual(s.row.phase, [4, 3])
  assert.equal(aspectOf(s.originalRow, 1), 'green')
  assert.equal(aspectOf(s.row, 1), 'red')
  assert.equal(s.row.next[1], -1)
  s.branch(1, 0)
  assert.equal(s.motion, null)
  s.seek(8)
  const restored = new Session(engine, s.link)
  const event = x => narration(x.model, x.actions, x.path, x.step, x.intervention)
  assert.equal(event(restored), event(s))
  assert.match(event(s), /holds R2/)
  assert.equal(s.end.status, 'complete')
  s.toggleGuard()
  assert.deepEqual(s.actions, s.base.trace)
})

test('pausing, changing speed, single-stepping and branching commit whole transitions', () => {
  const s = new Session(engine)
  s.toggle(1)
  const part = s.frame(1.4, false)
  assert.equal(s.step, 0)
  s.pause(1.4)
  s.changeSpeed(2, 8)
  assert.deepEqual(part.positions, s.frame(30, false).positions)
  s.toggle(30)
  s.frame(30.32, false)
  assert.equal(s.step, 1)
  s.seek(0)
  s.branch(1, 33)
  s.frame(34, false)
  assert.equal(s.step, 1)
  assert.equal(s.row.id, 7)
  assert.equal(s.actions[0], 1)
  assert.equal(s.playing, false)
  assert.equal(s.motion, null)
  assert.equal(s.end.status, 'complete')
  s.visit(s.end.id)
  assert.equal(s.done, true)
  s.toggle(50)
  assert.equal(s.step, 0)
  assert.equal(s.playing, true)
})

test('every supervised continuation reaches the real terminal under arbitrary manual choices', () => {
  for (const model of all) {
    const s = new Session(engine)
    s.configure(model.trains, model.mask)
    s.toggleGuard()
    for (const state of s.model.states) {
      if (state.status !== 'open') continue
      state.next.forEach((to, a) => {
        if (to < 0) return
        s.visit(state.id)
        s.branch(a, 0)
        s.frame(2, true)
        assert.equal(s.row.id, to)
        assert.equal(s.end.status, 'complete')
      })
    }
  }
})
