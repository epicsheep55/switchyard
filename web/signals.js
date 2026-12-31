// An approval in phase 3 can be stale. The entry signal must also respect
// the enabled edge in the *currently selected* supervised or base graph.
export function canEnter(state, inbound) {
  return state.phase.some((p, i) => i % 2 === inbound && p === 3 && state.next[i] >= 0)
}

export function aspectOf(state, inbound) {
  if (state.status !== 'open') return 'red'
  if (canEnter(state, inbound)) return 'green'
  return (state.west | state.east | state.aboard) === 0 ? 'yellow' : 'red'
}
