import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { createEngine } from '../web/engine.js'

// The oracle checks *which* edges exist. Here actually walk the full history
// tree without memoizing merged suffixes. A complete history must be retained
// by the supervisor and every other history must have at least one refusal.
test('explicitly enumerate every terminal history and its guard decisions', () => {
  const engine = createEngine(readFileSync(new URL('../build/switchyard.wasm', import.meta.url)))
  let prefixes = 0,
    leaves = 0
  for (let trains = 2; trains <= 4; trains++) {
    for (let mask = 0; mask < 8; mask++) {
      const { states } = engine.analyze(trains, mask)
      const lookup = Array(7 ** trains)
      for (const s of states) lookup[s.id] = s
      const totals = { complete: 0, conflict: 0, deadlock: 0 }
      function visit(state, permitted) {
        prefixes++
        if (state.status !== 'open') {
          if ((state.status === 'complete') !== permitted)
            assert.fail('Guard changed the successful language')
          totals[state.status]++
          leaves++
          return
        }
        for (let train = 0; train < trains; train++) {
          const id = state.next[train]
          if (id >= 0) visit(lookup[id], permitted && (state.guard & (1 << train)) !== 0)
        }
      }
      visit(states[0], true)
      const { success, failure, stuck } = states[0]
      assert.deepEqual(totals, { complete: success, conflict: failure, deadlock: stuck })
    }
  }
  assert.equal(prefixes, 16769313)
  assert.equal(leaves, 3935177)
  engine.dispose()
})
