// Narrow bridge to the freestanding Blood cdylib. A report is the complete
// graph of legal moves. This module never reimplements interlocking rules.
const SCRATCH = 256 * 1024
export const endings = ['complete', 'conflict', 'deadlock']
export const counts = ['success', 'failure', 'stuck']
const indexed = new WeakMap()
const projections = new WeakMap()

export function validateConfig(n, mask) {
  if (!(Number.isInteger(n) && n >= 2 && n <= 4 && Number.isInteger(mask) && mask >= 0 && mask <= 7))
    throw new RangeError('Invalid configuration')
}

export function createEngine(bytes) {
  const module = new WebAssembly.Module(bytes)
  if (WebAssembly.Module.imports(module).length) throw new Error('Expected a freestanding Blood module')
  const reports = new Map()
  const decoder = new TextDecoder('utf-8', { fatal: true })
  let instance, base
  function call(op, ...args) {
    try {
      if (!instance) {
        instance = new WebAssembly.Instance(module, {}).exports
        instance.__wasm_call_ctors?.()
        base = instance.blood_alloc(SCRATCH, 16) >>> 0
        if (!base) throw new Error('Could not allocate the report buffer')
      }
      const size = instance[op](...args, base, SCRATCH) >>> 0
      if (!size || size > SCRATCH) throw new Error('Blood did not return a complete result')
      // Calls may grow memory. A view from before the call could be detached.
      return new Uint8Array(instance.memory.buffer, base, size)
    } catch (error) {
      instance = null // Do not reuse a trapped instance.
      throw error
    }
  }
  function analyze(n, mask) {
    validateConfig(n, mask)
    const key = n * 8 + mask
    if (!reports.has(key)) {
      const model = JSON.parse(decoder.decode(call('yard_run', n, mask)))
      if (
        model.version !== 1 ||
        model.trains !== n ||
        model.mask !== mask ||
        !model.states.length ||
        model.states[0].id !== 0 ||
        model.supervisor.safety !== 'proved' ||
        model.supervisor.progress !== 'proved'
      ) {
        throw new Error('Incompatible Blood engine')
      }
      walk(model, model.trace)
      reports.set(key, model)
    }
    return reports.get(key)
  }
  function pick(model, kind, rank) {
    const category = endings.indexOf(kind)
    if (!Number.isInteger(rank) || category < 0 || rank < 0 || rank >= model.states[0][counts[category]])
      throw new RangeError('Invalid schedule number')
    const trace = Array.from(call('yard_pick', model.trains, model.mask, category, rank))
    if (walk(model, trace).at(-1).status !== kind)
      throw new Error('Schedule did not match the selected outcome')
    return trace
  }
  function tickets(buyers, seats) {
    if (
      !Number.isInteger(buyers) ||
      buyers < 2 ||
      buyers > 5 ||
      !Number.isInteger(seats) ||
      seats < 1 ||
      seats > buyers
    ) {
      throw new RangeError('Invalid buyer or seat count')
    }
    const key = 'ticket-' + buyers + '-' + seats
    if (!reports.has(key)) {
      const m = JSON.parse(decoder.decode(call('yard_tickets', buyers, seats)))
      if (
        m.version !== 1 ||
        m.buyers !== buyers ||
        m.seats !== seats ||
        !m.trace.length ||
        m.naive.replay.length !== m.trace.length ||
        m.atomic.replay.length !== m.trace.length
      ) {
        throw new Error('Invalid ticket witness')
      }
      reports.set(key, m)
    }
    return reports.get(key)
  }
  return {
    analyze,
    pick,
    tickets,
    dispose() {
      if (instance) instance.blood_free(base, SCRATCH)
      instance = null
      reports.clear()
    },
  }
}

export function indexOf(model) {
  if (!indexed.has(model)) indexed.set(model, new Map(model.states.map(s => [s.id, s])))
  return indexed.get(model)
}

// Project the verified permit bitsets emitted by Blood, preserving the base
// report so the operator can always compare the two controllers.
export function supervised(model) {
  if (projections.has(model)) return projections.get(model)
  const { states, supervisor } = model
  const rows = states
    .filter(s => s.success > 0)
    .map(s => ({
      ...s,
      failure: 0,
      stuck: 0,
      next: s.next.map((target, i) => (s.guard & (1 << i) ? target : -1)),
    }))
  const active = { ...model, ...supervisor, states: rows, checked: supervisor.states, guarded: true }
  if (
    rows.length !== supervisor.states ||
    rows.reduce((sum, s) => sum + s.next.filter(id => id >= 0).length, 0) !== supervisor.edges
  ) {
    throw new Error('Supervisor projection disagrees with the proof')
  }
  active.trace = reroute(active, model.trace).actions
  projections.set(model, active)
  return active
}

export function walk(model, actions, allowPrefix = false) {
  if (!Array.isArray(actions) || actions.length > 6 * model.trains) throw new Error('Invalid move list')
  const index = indexOf(model),
    path = [model.states[0]]
  for (const a of actions) {
    const target = Number.isInteger(a) && a >= 0 && a < model.trains ? path.at(-1).next[a] : -1
    if (!index.has(target)) throw new Error('Impossible move at step ' + path.length)
    path.push(index.get(target))
  }
  if (!allowPrefix && path.at(-1).status === 'open') throw new Error('Incomplete schedule')
  return path
}

// Finish the chosen prefix. Use a winning suffix whenever possible, then
// dispatch the most advanced train first to make the narrative easy to see.
export function finish(model, prefix) {
  const result = prefix.slice(),
    lookup = indexOf(model)
  let row = walk(model, prefix, true).at(-1)
  while (row.status === 'open') {
    const choices = row.next
      .map((id, train) => ({ train, to: lookup.get(id) }))
      .filter(c => c.to && (!row.success || c.to.success))
      .sort((a, b) => row.phase[b.train] - row.phase[a.train] || a.train - b.train)
    if (!choices.length || result.length >= model.trains * 6) throw new Error('Broken continuation')
    result.push(choices[0].train)
    row = choices[0].to
  }
  return result
}

// When a guard is enabled, keep the longest shared prefix. The next action
// is exactly the first one the synthesized supervisor refuses.
export function reroute(model, original) {
  const lookup = indexOf(model)
  let at = model.states[0],
    shared = 0
  for (const action of original) {
    const next = lookup.get(at.next[action])
    if (!next) break
    at = next
    shared++
  }
  return { shared, actions: finish(model, original.slice(0, shared)) }
}

// Reconstruct a shortest path to any state selected in the atlas. Since
// Blood returns breadth-first discovery order the first parent suffices.
export function routeThrough(model, target) {
  const parents = new Map([[0, null]])
  for (const row of model.states) {
    if (parents.has(target)) break
    row.next.forEach((id, a) => {
      if (id >= 0 && !parents.has(id)) parents.set(id, [row.id, a])
    })
  }
  if (!parents.has(target)) throw new RangeError('Unknown state')
  const prefix = []
  for (let id = target; id !== 0;) {
    const [prev, action] = parents.get(id)
    prefix.push(action)
    id = prev
  }
  return { actions: finish(model, prefix.reverse()), step: prefix.length }
}

// A link contains only the inputs and the cursor. Never accept a state,
// permission bit, count, label or proof verdict from a file or URL.
export function encodeCase(model, actions, step) {
  walk(model, actions)
  if (!Number.isInteger(step) || step < 0 || step > actions.length) throw new RangeError('Invalid step')
  return ['v1', model.trains, model.mask, model.guarded ? 1 : 0, actions.join(''), step].join('/')
}

export function decodeCase(engine, token) {
  if (typeof token !== 'string' || token.length > 48) throw new Error('Invalid link')
  const m = /^v1\/([234])\/([0-7])\/([01])\/([0-3]{1,24})\/(0|[1-9][0-9]?)$/.exec(token)
  if (!m) throw new Error('Invalid replay format')
  const base = engine.analyze(+m[1], +m[2])
  const model = m[3] === '1' ? supervised(base) : base
  const actions = Array.from(m[4], Number),
    step = +m[5]
  if (encodeCase(model, actions, step) !== token) throw new RangeError('Invalid replay')
  return { base, model, actions, step }
}
