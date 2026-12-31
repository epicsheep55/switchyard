// Strings served to the UI are fixed labels or checked numeric data from
// Blood. Imported traces are replayed before they can select any of them.
export const cases = [
  ['Interlocked', 'Both ends lock in one move. A train keeps its reservation until the last car leaves.'],
  ['Stale clearance', 'Two trains can read “free” before either locks the bridge. Watch the second grant.'],
  ['Split locks', 'Each train can claim one end and wait for the other. Neither can cross.'],
  [
    'Two weak checks',
    'A stale check can bypass a waiting reservation. Opposing requests can still deadlock.',
  ],
  ['Early release', 'The signal resets when the nose exits. The last car can still be on the bridge.'],
  ['Double fault', 'Grants can use old checks and the bridge can reopen with a train still on it.'],
  ['Opposing locks', 'Separate locks can stop both trains. Early release also permits a conflict.'],
  ['All faults', 'The controller splits locks, trusts old readings and releases the span too soon.'],
]
export const codes = ['B1', 'R2', 'Y3', 'V4']
export const colors = ['#2353cb', '#d4391c', '#ffb30c', '#8541ca']
export const hues = ['#179978', '#ec5d3b', '#e4a635']
export const names = ['Clear', 'Conflict', 'Deadlock']
export const phases = ['Queued', 'Requested', 'Checked', 'Authorized', 'On bridge', 'Nose out', 'Clear']
export const moves = [
  'Request access',
  'Check both ends',
  'Grant access',
  'Enter bridge',
  'Nose exits',
  'Clear bridge',
]
const fmt = new Intl.NumberFormat('en-US')
export const number = n => fmt.format(n)
export const pad = n => String(n).padStart(2, '0')
export const holders = bits => codes.filter((_, i) => bits & (1 << i)).join(' + ') || 'Free'
export const badge = train =>
  `<span class="code" style="background:${colors[train]};color:${train === 2 ? '#162c32' : 'white'}">${codes[train]}</span>`

export function labelMove(model, row, i) {
  const p = row.phase[i]
  if (row.status !== 'open') return 'Schedule ended'
  if (p === 6) return 'Already clear'
  if (row.next[i] !== -1) return moves[p]
  if (i >= 2 && row.phase[i - 2] !== 6) return 'Wait for ' + codes[i - 2]
  if (model.guarded && !(row.guard & (1 << i))) return 'Held by guard or lock'
  return 'Waiting for a lock'
}

export function narration(model, actions, path, step, intervention) {
  const row = path[step],
    end = path.at(-1)
  if (step === 0) {
    if (end.status === 'conflict')
      return 'Two trains. One bridge. Replay the conflict.'.replace(
        'Two',
        ['', '', 'Two', 'Three', 'Four'][model.trains]
      )
    if (end.status === 'deadlock') return 'Watch both trains wait for the same bridge.'
    if (model.guarded) return 'Guard on. Replay a route that gets everyone through.'
    return 'Replay one complete crossing schedule.'
  }
  const a = actions[step - 1],
    p = row.phase[a],
    id = badge(a) + ' '
  if (row.status === 'conflict') return id + 'enters an occupied block. Two trains now share it.'
  if (row.status === 'deadlock') return 'Deadlock. Both ends are locked and nobody can move.'
  if (row.status === 'complete')
    return model.trains === 2
      ? 'Both trains are clear. The bridge is free.'
      : 'All ' + model.trains + ' trains are clear. The bridge is free.'
  if (intervention !== null && p === 6)
    return id + 'clears the bridge while ' + codes[intervention] + ' waits.'
  if (intervention !== null)
    return 'The guard holds ' + codes[intervention] + '. ' + codes[a] + ' moves instead.'
  const shared = row.west & (row.west - 1) || row.east & (row.east - 1)
  switch (p) {
    case 1:
      return (
        id +
        (model.mask & 2
          ? 'claims the ' + (a % 2 ? 'east' : 'west') + ' end.'
          : 'requests permission to cross.')
      )
    case 2:
      return id + (model.mask & 1 ? 'records a free bridge for later use.' : 'finds both ends available.')
    case 3:
      if (shared) return id + 'uses an old check despite a competing reservation.'
      if (row.aboard) return id + 'gets clearance while another tail is still on the span.'
      return id + 'gets clearance and reserves both ends.'
    case 4:
      return id + 'enters the bridge. The block is occupied.'
    case 5:
      return (
        id +
        (model.mask & 4
          ? 'releases both locks too soon. The tail is still on.'
          : 'has its nose out. The tail still holds the block.')
      )
    case 6:
      return id + 'clears the bridge with its last car.'
  }
}
