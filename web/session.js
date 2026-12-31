import { decodeCase, encodeCase, finish, indexOf, reroute, routeThrough, supervised, walk } from './engine.js'
import { positionsFor, interpolate } from './kinematics.js'

// The cursor commits only whole model transitions. Animation never grants
// permissions and can be cancelled at any frame without changing the proof.
export class Session {
  constructor(engine, link = '') {
    this.engine = engine
    this.speed = 1
    this.playing = false
    this.motion = null
    this.onchange = () => {}
    this.cue = () => {}
    this.configure(2, 1)
    if (link) this.restore(link)
  }
  get row() {
    return this.path[this.step]
  }
  get end() {
    return this.path.at(-1)
  }
  get link() {
    return encodeCase(this.model, this.actions, this.step)
  }
  get total() {
    return this.actions.length
  }
  get done() {
    return this.step === this.total
  }
  get guarded() {
    return !!this.model.guarded
  }
  // Recover an intervention from graph edges, including on a shared replay.
  get intervention() {
    if (!this.guarded || !this.step) return null
    const previous = this.path[this.step - 1]
    const original = indexOf(this.base).get(previous.id)
    const i = original.next.findIndex((to, a) => to >= 0 && previous.next[a] < 0)
    return i < 0 ? null : i
  }

  configure(n, mask) {
    const report = this.engine.analyze(n, mask)
    this.assign(report, report, report.trace, 0)
  }
  restore(token) {
    const { base, model, actions, step } = decodeCase(this.engine, token)
    this.beforeGuard = null
    this.assign(base, model, actions, step)
  }
  assign(base, model, actions, step) {
    const path = walk(model, actions)
    this.playing = false
    this.motion = null
    this.base = base
    this.model = model
    this.actions = actions.slice()
    this.path = path
    this.step = step
    this.onchange('model')
  }
  toggleGuard() {
    if (this.guarded) {
      this.assign(this.base, this.base, this.beforeGuard ?? this.base.trace, 0)
      return
    }
    const safe = supervised(this.base)
    const { shared, actions } = reroute(safe, this.actions)
    const changed = shared !== this.actions.length
    const position = changed ? Math.min(this.step, shared) : this.step
    this.beforeGuard = this.actions.slice()
    this.assign(this.base, safe, actions, position)
  }
  pick(kind, rank) {
    if (rank === null) this.assign(this.base, this.model, this.model.trace, 0)
    else this.assign(this.base, this.model, this.engine.pick(this.model, kind, rank), 0)
  }
  visit(id) {
    const existing = this.path.findIndex(s => s.id === id)
    if (existing !== -1) this.seek(existing)
    else {
      const { actions, step } = routeThrough(this.model, id)
      this.assign(this.base, this.model, actions, step)
    }
  }
  branch(train, now) {
    if (!Number.isInteger(train) || !(this.row.next[train] >= 0)) return
    const prefix = [...this.actions.slice(0, this.step), train]
    this.assign(this.base, this.model, finish(this.model, prefix), this.step)
    this.start(now, false)
  }
  seek(step) {
    this.motion = null
    this.playing = false
    this.step = Math.max(0, Math.min(this.total, Math.floor(step)))
    this.onchange('step')
  }
  stop() {
    if (this.motion || this.playing) this.seek(this.step)
  }
  pause(now) {
    if (!this.motion || this.motion.paused !== undefined) return
    this.motion.paused = now
    this.playing = false
    this.onchange('motion')
  }
  changeSpeed(value, now) {
    if (this.motion) {
      const m = this.motion,
        at = m.paused ?? now
      m.start = at - ((at - m.start) * this.speed) / value
      m.duration *= this.speed / value
    }
    this.speed = value
  }
  toggle(now) {
    if (this.motion?.paused !== undefined) {
      this.motion.start += now - this.motion.paused
      delete this.motion.paused
      this.playing = true
      this.onchange('motion')
    } else if (this.motion) this.pause(now)
    else {
      if (this.done) this.seek(0)
      this.start(now, true)
    }
  }
  start(now, continuous) {
    if (this.done) return
    const to = this.path[this.step + 1]
    const train = this.actions[this.step]
    const p = to.phase[train]
    this.playing = continuous
    const time = continuous ? [0, 0.92, 1.05, 1.15, 1.39, 1.44, 2.07][p] : p === 6 ? 0.95 : 0.57
    this.motion = {
      start: now,
      duration: time / this.speed,
      from: positionsFor(this.row),
      to: positionsFor(to),
      train,
    }
    this.cue(p === 3 ? 'grant' : p >= 4 ? 'move' : 'click', this.motion.duration)
    this.onchange('motion')
  }
  frame(now, reduced) {
    let positions = positionsFor(this.row)
    if (this.motion) {
      const { start, duration, from, to } = this.motion
      const progress = ((this.motion.paused ?? now) - start) / duration
      if (progress >= 1) {
        this.step++
        this.motion = null
        if (this.done) {
          this.playing = false
          this.cue(this.row.status === 'complete' ? 'complete' : 'alarm')
        }
        this.onchange('step')
        if (this.playing) this.start(now, true)
        positions = positionsFor(this.row)
      } else if (!reduced) positions = interpolate(from, to, Math.max(0, (progress - 0.05) / 0.87))
    }
    return {
      positions,
      state: this.row,
      trains: this.model.trains,
      mask: this.model.mask,
      selected: this.motion?.train ?? this.actions[this.step - 1] ?? -1,
    }
  }
  get originalRow() {
    return indexOf(this.base).get(this.row.id)
  }
}
