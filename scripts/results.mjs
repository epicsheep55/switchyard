// Small, deterministic evidence file. Regenerate intentionally after a model
// change. The independent tests validate the numbers, this catches drift.
import { readFileSync, writeFileSync } from 'node:fs'
import { strict as assert } from 'node:assert'
import { createEngine, walk } from '../web/engine.js'

const target = new URL('../docs/results.json', import.meta.url)
const engine = createEngine(readFileSync(new URL('../build/switchyard.wasm', import.meta.url)))
const configurations = []
for (let trains = 2; trains <= 4; trains++) {
  for (let mask = 0; mask < 8; mask++) {
    const report = engine.analyze(trains, mask)
    const { safety, progress, checked, states, edges, trace, supervisor } = report
    const { success, failure, stuck } = states[0]
    configurations.push({
      trains,
      mask,
      safety,
      progress,
      checked,
      states: states.length,
      edges,
      success,
      failure,
      stuck,
      witness: { kind: walk(report, trace).at(-1).status, trace },
      guarded: {
        states: supervisor.states,
        edges: supervisor.edges,
        cut: supervisor.cut,
        safety: supervisor.safety,
        progress: supervisor.progress,
      },
    })
  }
}
const totals = {}
for (const key of ['states', 'edges', 'success', 'failure', 'stuck'])
  totals[key] = configurations.reduce((sum, r) => sum + r[key], 0)
totals.histories = totals.success + totals.failure + totals.stuck
// Save the full reports so a clean checkout can replay the same examples
// against SQLite with just the Python standard library.
const ticketOffice = []
for (let buyers = 2; buyers <= 5; buyers++) {
  for (let seats = 1; seats <= buyers; seats++) {
    ticketOffice.push(engine.tickets(buyers, seats))
  }
}
const results = { schema: 1, totals, configurations, ticketOffice }
if (process.argv.includes('--write')) writeFileSync(target, JSON.stringify(results, null, 2) + '\n')
else
  assert.deepEqual(
    results,
    JSON.parse(readFileSync(target, 'utf8')),
    'Documented evidence is stale. Inspect the change before regenerating.'
  )
console.log(
  configurations.length +
    ' railway configurations, ' +
    totals.histories +
    ' railway histories and ' +
    ticketOffice.length +
    ' booking configurations checked.'
)
engine.dispose()
