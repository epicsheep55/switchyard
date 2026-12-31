import { createAtlas } from './atlas.js'
import { ticketOffice } from './ticket-office.js'
import { counts, endings, indexOf } from './engine.js'
import { cases, number, names, phases, codes, badge, holders } from './text.js'
import { icon } from './icons.js'

const $ = id => document.getElementById(id)
const site = 'https://epicsheep55.github.io/switchyard/'
const modal = $('modal'),
  body = $('content')
const num = x => `<span class="mono">${number(x)}</span>`
const section = (heading, copy) => `<section><h3>${heading}</h3><p>${copy}</p></section>`
function download(name, data) {
  const url = URL.createObjectURL(
    new Blob([JSON.stringify(data, null, 2) + '\n'], { type: 'application/json' })
  )
  const a = document.createElement('a')
  a.href = url
  a.download = name
  document.body.append(a)
  a.click()
  a.remove()
  setTimeout(() => URL.revokeObjectURL(url), 3000)
}
export function wireDialogs(s, info, view) {
  let stop
  function close() {
    modal.close()
  }
  function open(name, title, html) {
    stop?.()
    stop = null
    s.pause(performance.now() / 1000)
    view.silence()
    modal.className = name
    $('dialogTitle').textContent = title
    body.innerHTML = html
    body.scrollTop = 0
    if (!modal.open) modal.showModal()
  }
  modal.addEventListener('close', () => {
    stop?.()
    stop = null
    body.replaceChildren()
  })
  modal.addEventListener('click', e => {
    if (e.target !== modal) return
    const box = modal.getBoundingClientRect()
    if (e.clientX < box.left || e.clientX > box.right || e.clientY < box.top || e.clientY > box.bottom)
      close()
  })
  $('close').onclick = close

  function graph() {
    const model = s.model,
      keys = s.path.map(r => r.id)
    open(
      'atlasDialog',
      'State graph',
      `
      <div class="graphSummary">
        <p>${model.states.length} states · ${model.edges} transitions · ${model.trains} trains${s.guarded ? ' · Guard on' : ''}</p>
        <div class="legend"><span>Trace</span><span>Clear</span><span>Conflict</span><span>Deadlock</span></div>
      </div>
      <div id="drawing" aria-label="Reachable states"></div>
      <div class="graphFoot"><div id="node" aria-live="polite"></div>
        <button class="primary" id="jump">Visit state ${icon('arrow')}</button></div>
    `
    )
    const atlas = createAtlas($('drawing'), select)
    stop = () => atlas.destroy()
    function select(id) {
      const node = indexOf(model).get(id)
      $('node').innerHTML = `<div class="nodeHead"><strong>State ${id}</strong>
          <span>${number(node.success)} clear · ${number(node.failure)} conflict · ${number(node.stuck)} stuck</span></div>
        <div class="trainList">${node.phase.map((p, i) => `<span>${badge(i)} ${phases[p]}</span>`).join('')}</div>`
      $('jump').onclick = () => {
        s.visit(id)
        close()
      }
      atlas.draw({ report: model, keys, current: id })
    }
    select(s.row.id)
  }
  $('graph').onclick = graph
  function compare() {
    const n = s.model.trains
    open(
      'comparison',
      'Compare policies',
      `<p>All eight combinations with ${n} trains. Select a row to replay its shortest conflict. If none exists, see the shortest deadlock or a clear run.</p>
      <div class="overflow"><table><thead><tr><th>Policy</th><th>Safety</th><th>Progress</th>
      <th>States</th><th>Clear</th><th>Conflict</th><th>Stuck</th><th>Cut</th></tr></thead>
      <tbody id="matrixRows"></tbody></table></div>
      <p class="footnote">The guard cuts transitions from viable states to states that can no longer finish. A safety failure skips the separate progress proof. The counts still include every deadlock.</p>`
    )
    const rows = $('matrixRows')
    for (let mask = 0; mask < 8; mask++) {
      const m = s.engine.analyze(n, mask),
        state = m.states[0]
      const tr = document.createElement('tr')
      tr.classList.toggle('current', mask === s.model.mask)
      const verdict = v => `<td><span class="result ${v}">${v}</span></td>`
      tr.innerHTML = `<td><button>${cases[mask][0]}${icon('right')}</button></td>
        ${verdict(m.safety)}${verdict(m.progress)}${[m.states.length, state.success, state.failure, state.stuck, m.supervisor.cut].map(q => `<td>${num(q)}</td>`).join('')}`
      tr.onclick = () => {
        s.configure(n, mask)
        close()
      }
      rows.append(tr)
    }
  }
  $('matrix').onclick = compare
  function schedules(initial) {
    const r = s.model.states[0],
      byKind = counts.map(k => r[k])
    const current = initial ?? endings.indexOf(s.end.status)
    const active = byKind[current] || 1
    open(
      'scheduleDialog',
      'Explore schedules',
      `
      <p>Pick any complete sequence by its number. Blood skips entire branches using their counts, so even the last schedule is directly accessible.</p>
      <div class="filters">${byKind.map((n, i) => `<button data-outcome="${i}" aria-pressed="${i === current}" ${!n ? 'disabled' : ''}>${names[i]} <b>${number(n)}</b></button>`).join('')}</div>
      <label class="rankLabel" for="rank">Schedule number</label>
      <div class="rankLine"><input id="rank" type="number" min="1" max="${active}" value="1" step="1" inputmode="numeric">
      <span id="limit">of ${number(active)}</span>
      <button class="square" id="sample" aria-label="Pick a random number" title="Random number">${icon('random')}</button></div>
      <div class="dialogActions"><button class="secondary" id="defaultPath">Default trace</button>
        <button class="primary" id="applyPath">Load schedule ${icon('arrow')}</button></div>
      <div class="fileRow"><button id="save">${icon('save')}Save replay</button>
        <button id="load">${icon('load')}Open replay</button><input type="file" accept=".json,application/json" id="file" hidden></div>
      <p class="footnote">Files contain moves and settings only. Each replay is validated against the local engine.</p>
      <div id="fileError" role="alert"></div>
    `
    )
    let kind = current
    const rank = $('rank'),
      group = body.querySelectorAll('[data-outcome]')
    function validate() {
      const value = rank.valueAsNumber
      $('applyPath').disabled = !Number.isInteger(value) || value < 1 || value > byKind[kind]
    }
    for (const b of group)
      b.onclick = () => {
        kind = +b.dataset.outcome
        group.forEach((x, i) => x.setAttribute('aria-pressed', String(kind === i)))
        rank.value = '1'
        rank.max = byKind[kind]
        $('limit').textContent = 'of ' + number(byKind[kind])
        validate()
      }
    rank.oninput = validate
    rank.onkeydown = e => {
      if (e.key === 'Enter') $('applyPath').click()
    }
    $('sample').onclick = () => {
      rank.value = 1 + Math.floor(Math.random() * byKind[kind])
      validate()
    }
    $('applyPath').onclick = () => {
      s.pick(endings[kind], rank.valueAsNumber - 1)
      close()
    }
    $('defaultPath').onclick = () => {
      s.pick('', null)
      close()
    }
    $('save').onclick = () =>
      download('switchyard-replay.json', { format: 'switchyard-replay', replay: s.link })
    $('load').onclick = () => $('file').click()
    const input = $('file')
    input.onchange = async () => {
      const file = input.files?.[0]
      if (!file) return
      input.value = ''
      try {
        if (file.size > 4096) throw Error()
        const data = JSON.parse(await file.text())
        if (!input.isConnected) return
        if (data.format !== 'switchyard-replay') throw Error()
        s.restore(data.replay)
        close()
      } catch {
        if (input.isConnected)
          $('fileError').textContent =
            'Invalid replay. Choose a Switchyard JSON file with a legal move sequence.'
      }
    }
  }
  $('trace').onclick = () => schedules()
  $('share').onclick = async () => {
    const url = site + '#' + s.link
    try {
      await navigator.clipboard.writeText(url)
      info('Replay link copied for this exact step.')
    } catch {
      open(
        'linkDialog',
        'Share replay',
        '<p>Copy this link to open the same schedule and step.</p><input id="copy" readonly aria-label="Replay link">'
      )
      $('copy').value = url
      $('copy').select()
    }
  }
  function proof() {
    const m = s.model,
      root = m.states[0],
      raw = s.base
    const stats = [
      ['Mutual exclusion', m.safety],
      ['Eventual arrival', m.progress],
      ['States discovered at safety verdict', number(m.checked)],
      ['Full reachable graph', `${m.states.length} states · ${m.edges} edges`],
      ['Terminal schedules', number(root.success + root.failure + root.stuck)],
      ['Current state', String(s.row.id)],
      ['West / east owners', holders(s.row.west) + ' / ' + holders(s.row.east)],
      ['On the bridge', holders(s.row.aboard) === 'Free' ? 'None' : holders(s.row.aboard)],
    ]
    open(
      'reading',
      'Proof details',
      `
      <p>${cases[m.mask][0]} · ${m.trains} trains · policy ${m.mask} · guard ${s.guarded ? 'on' : 'off'}</p>
      <dl class="readings">${stats.map(([k, v]) => `<div><dt>${k}</dt><dd class="mono">${v}</dd></div>`).join('')}</dl>
      ${section('What was checked', 'Safety asks if two trains can ever share the protected block. Progress asks if every maximal execution reaches the all-clear state. The progress check runs only after safety passes.')}
      ${section('How the guard is synthesized', `Working backward through the graph, Blood marks states with a path to completion. Blocking ${raw.supervisor.cut} outgoing moves from viable states preserves all ${number(raw.states[0].success)} successful schedules. Blood rechecks both properties on the resulting ${raw.supervisor.states}-state graph. A stale grant may still exist, but a red signal blocks an unsafe entry.`)}
      ${section('Limits of the proof', 'These are exact counts of action orders, not probabilities. The finite model has no clocks, braking physics, faults beyond the three switches, or idle moves. This is a teaching model. Never use it for real train control.')}
      <div class="dialogActions"><button id="evidence" class="secondary">${icon('save')}Base report + guard</button><button class="primary" id="inspect">State graph ${icon('graph')}</button></div>
    `
    )
    $('evidence').onclick = () => download(`switchyard-${m.trains}-${m.mask}.json`, raw)
    $('inspect').onclick = graph
  }
  $('details').onclick = proof
  $('engine').onclick = () =>
    open(
      'reading',
      'Inside the Blood engine',
      `
    <p>All decisions run locally in a WebAssembly module compiled from Blood 0.0.28. The same Blood source powers the native command line.</p>
    ${section('1 · Model', 'A state has one of seven phases per train. Each move advances one train by one phase. The lock owners and the occupied block are separate facts.')}
    ${section('2 · Challenge', 'Blood’s verify package searches for the shortest shared-occupancy failure. A separate complete graph includes every outcome. If the invariant holds, a temporal property checks eventual arrival.')}
    ${section('3 · Repair', 'A backward pass counts all terminal schedules. An automatically derived supervisor refuses exactly the moves that leave no successful future. New exhaustive checks verify the supervised model.')}
    ${section('4 · Audit', 'The source includes an independent Cartesian-product oracle, cross-target tests and a native command for every policy. No server, background request or account is required.')}
    <div class="dialogActions"><a class="secondary" href="https://blood-lang.org/" target="_blank" rel="noopener noreferrer">Blood language</a><a class="secondary" href="https://github.com/epicsheep55/switchyard" target="_blank" rel="noopener noreferrer">${icon('github')}Source & tests</a></div>
    <details class="notices"><summary>Third-party acknowledgements</summary><pre></pre></details>`
    )
  $('engine').addEventListener('click', () => {
    const pre = body.querySelector('.notices pre')
    if (pre) pre.textContent = $('third-party-notices').content.textContent
  })
  $('help').onclick = () => {
    open(
      'reading',
      'Try it in one minute',
      `
      ${section('1 · Reproduce the race', 'Start with Stale clearance and two trains. Press Play trace. Both trains see the bridge as free. The second grant uses a reading that is already out of date.')}
      ${section('2 · Prevent the last wrong move', 'Apply the verified guard at the end. Replay from the last shared step to see which train must wait. Turn the guard off and enable Recheck before granting to repair the policy itself.')}
      ${section('3 · Find a different bug', 'Choose Split locks. Two requests are enough for a deadlock even though no train enters the bridge. Try Dispatch to branch, or open the state graph to jump to any reachable state.')}
      ${section('Read the yard', 'Train tags show direction. The dark strip shows lock owners. Yellow means unreserved, green means entry is enabled, red means hold. The protected block extends beyond the deck to the striped markers. Movements are illustrative.')}
      ${section('Camera & keys', 'Drag to orbit. Shift-drag to pan. Tap a train label to follow it. Use Space to play, arrows to step, R to restart, D to dispatch, G for the graph and F to expand. Press Esc to return.')}
      <div class="dialogActions"><button id="example" class="yellow">${icon('play')}Run the example</button></div>`
    )
    $('example').onclick = () => {
      s.configure(2, 1)
      close()
      s.toggle(performance.now() / 1000)
    }
  }
  function tickets(buyers = 2, seats = 1) {
    const report = s.engine.tickets(buyers, seats)
    open('ticketDialog', 'Ticket office', '')
    stop = ticketOffice(body, s.engine, report, download)
  }
  $('tickets').onclick = () => tickets()
  return { schedules, tickets }
}
