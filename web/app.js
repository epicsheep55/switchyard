import { createEngine } from './engine.js'
import { createView } from './view.js'
import { Session } from './session.js'
import { wireDialogs } from './dialogs.js'
import { icon, paintIcons } from './icons.js'
import { cases, narration, pad, number, hues, names, holders, colors, badge, labelMove } from './text.js'

const $ = id => document.getElementById(id)
const clock = () => performance.now() / 1000
let toast
function info(message) {
  clearTimeout(toast)
  $('toast').hidden = false
  $('toast').textContent = message
  toast = setTimeout(() => {
    $('toast').hidden = true
  }, 3900)
}

function start() {
  paintIcons(document)
  const engine = createEngine(Uint8Array.from(atob(__BLOOD_WASM__), x => x.charCodeAt(0)))
  const s = new Session(engine)
  const loadLink = () => {
    if (location.hash.length > 1) {
      try {
        const m = /^#tickets\/([2-5])\/([1-5])$/.exec(location.hash)
        if (m) return dialogs.tickets(+m[1], +m[2])
        if ($('modal').open) $('modal').close()
        s.restore(location.hash.slice(1))
      } catch {
        info('Replay rejected. This link contains an invalid move or setting.')
      }
    }
  }
  const view = createView(s, info)
  const dialogs = wireDialogs(s, info, view)
  for (const mask of [1, 2, 4, 0, 3, 5, 6, 7]) $('policy').add(new Option(cases[mask][0], String(mask)))
  function configure(n, m) {
    view.silence()
    view.switch()
    s.configure(n, m)
  }
  $('policy').onchange = () => configure(s.model.trains, +$('policy').value)
  const jumpTo = el =>
    el.scrollIntoView({
      behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'instant' : 'smooth',
      block: 'start',
    })
  $('backToYard').onclick = () => jumpTo(document.querySelector('header'))
  $('changeCase').onclick = () => jumpTo(document.querySelector('.case'))
  for (const b of $('fleet').children) b.onclick = () => configure(+b.textContent, s.model.mask)
  for (const b of $('rules').children)
    b.onclick = () => configure(s.model.trains, s.model.mask ^ +b.dataset.bit)
  $('guard').onclick = () => {
    view.silence()
    s.toggleGuard()
    view.switch()
  }
  $('play').onclick = () => {
    if (s.motion && !s.motion.paused) view.silence()
    s.toggle(clock())
  }
  function seek(step) {
    view.silence()
    s.seek(step)
  }
  $('prev').onclick = () => seek(s.step - 1)
  $('next').onclick = () => seek(s.step + 1)
  $('restart').onclick = () => seek(0)
  $('scrub').oninput = e => seek(+e.target.value)
  $('speed').onclick = () => {
    const speeds = [0.5, 1, 1.5, 2, 4]
    s.changeSpeed(speeds[(speeds.indexOf(s.speed) + 1) % speeds.length], clock())
    $('speed').textContent = s.speed + '×'
    $('speed').setAttribute('aria-label', s.speed + '× playback speed')
  }

  function manual(show) {
    if (show) {
      s.stop()
      view.silence()
    }
    $('dispatch').setAttribute('aria-expanded', String(show))
    $('manual').hidden = !show
    $('ownership').hidden = show
    if (show) drawActions()
  }
  $('dispatch').onclick = () => manual($('manual').hidden)
  $('hideManual').onclick = () => manual(false)
  function drawActions() {
    const row = s.row
    const slots = row.phase.map((_, i) => {
      const locked = row.next[i] < 0
      const hint = locked && s.originalRow.next[i] >= 0 ? 'Blocked by guard' : labelMove(s.model, row, i)
      const b = document.createElement('button')
      b.disabled = locked || !!s.motion
      b.innerHTML = badge(i) + '<span>' + hint + '</span>' + icon(locked ? 'deadlock' : 'arrow')
      b.onclick = () => s.branch(i, clock())
      return b
    })
    if (s.done) {
      const restart = document.createElement('button')
      restart.innerHTML = icon('reset') + 'Restart dispatch'
      restart.onclick = () => seek(0)
      slots.splice(0, slots.length, restart)
    }
    $('choices').replaceChildren(...slots)
    $('manualHint').textContent = s.done
      ? 'No more actions from this state.'
      : `${number(row.success)} clear · ${number(row.failure)} conflict · ${number(row.stuck)} stuck. Choose a train to branch from here.`
  }

  function renderPolicy() {
    const m = s.model,
      root = m.states[0],
      count = [root.success, root.failure, root.stuck]
    const total = count.reduce((a, b) => a + b, 0),
      cut = m.supervisor.cut
    const problem = root.failure ? 'conflict' : root.stuck ? 'deadlock' : 'complete'
    const type = { conflict: 'Conflict found', deadlock: 'Deadlock found', complete: 'All schedules clear' }[
      problem
    ]
    $('title').textContent = cases[m.mask][0]
    $('changeCase').querySelector('span').textContent = cases[m.mask][0] + ' · ' + m.trains + ' trains'
    $('policy').value = String(m.mask)
    $('description').textContent = cases[m.mask][1]
    for (const b of $('fleet').children) b.setAttribute('aria-pressed', String(+b.textContent === m.trains))
    for (const b of $('rules').children) b.setAttribute('aria-checked', String(!(m.mask & +b.dataset.bit)))
    const note =
      problem === 'complete' ? 'Safety and progress proved' : `Shortest ${problem} in ${m.trace.length} steps`
    $('verdict').dataset.tone = problem
    $('verdict').innerHTML =
      `<div class="emblem">${icon(problem)}</div><div><h2>${type}</h2><p>${note}</p></div>`
    const metrics = [
      [m.states.length, 'States'],
      [m.edges, 'Transitions'],
      [total, 'Schedules'],
    ]
    $('stats').innerHTML = metrics
      .map(([x, label]) => `<div><b>${number(x)}</b><span>${label}</span></div>`)
      .join('')
    const rows = count.map((v, i) => {
      const b = document.createElement('button')
      b.innerHTML = `<i style="background:${hues[i]}"></i>${names[i]}<span class="mono">${number(v)}</span>`
      b.title = 'Explore ' + names[i].toLowerCase() + ' schedules'
      b.disabled = v === 0
      b.onclick = () => dialogs.schedules(i)
      return b
    })
    const stack = document.createElement('div')
    stack.className = 'stack'
    stack.innerHTML = count
      .map((v, i) => (v ? `<span style="flex:${v};min-width:2px;background:${hues[i]}"></span>` : ''))
      .join('')
    $('tally').replaceChildren(stack, ...rows)
    $('guard').disabled = !cut
    $('guard').setAttribute('aria-pressed', String(s.guarded))
    $('guard').innerHTML =
      icon('guard') +
      (s.guarded ? 'Guard on · Show original' : cut ? 'Apply verified guard' : 'No guard needed')
    $('guardNote').textContent = s.guarded
      ? `${cut} blocked moves. All ${number(root.success)} successful schedules remain possible.`
      : cut
        ? `Block ${cut} moves that rule out a safe finish. Keep every successful schedule.`
        : 'All three safeguards are working. Turn one off to find a failure.'
    $('scrub').max = s.total
    $('markers').innerHTML =
      '<i class="origin"></i>' +
      s.actions
        .map(i => `<div class="segment"><i class="stop" style="--train:${colors[i]}"></i></div>`)
        .join('')
  }

  function render(what) {
    if (what === 'model') renderPolicy()
    const row = s.row,
      moving = s.motion && s.motion.paused === undefined
    if (what !== 'motion') {
      $('event').innerHTML = narration(s.model, s.actions, s.path, s.step, s.intervention)
      $('stepBadge').textContent = pad(s.step) + ' / ' + pad(s.total)
      $('scrub').value = s.step
      $('scrub').setAttribute('aria-valuetext', `Step ${s.step} of ${s.total}. ${$('event').textContent}`)
      Array.from($('markers').children).forEach((el, i) => el.classList.toggle('past', i <= s.step))
      $('ownership').innerHTML = [
        ['West', row.west],
        ['East', row.east],
      ]
        .map(
          ([label, bits]) =>
            `<div><span>${label} lock</span><b class="mono ${!bits ? 'free' : bits & (bits - 1) ? 'shared' : ''}">${holders(bits)}</b></div>`
        )
        .join('')
    }
    $('play').innerHTML = moving
      ? icon('pause') + 'Pause'
      : s.done
        ? icon('reset') + 'Replay'
        : icon('play') + (s.step || s.motion ? 'Continue' : 'Play trace')
    $('prev').disabled = !s.step
    $('next').disabled = s.done
    $('restart').disabled = !s.step && !s.motion
    if (!$('manual').hidden) {
      if (s.playing) manual(false)
      else drawActions()
    }
    view.wake()
  }
  s.onchange = render
  loadLink()
  $('sim').onclick = () => {
    if (!$('manual').hidden) manual(false)
    $('home').click()
    if (!$('three').disabled) $('three').click()
    seek(0)
  }
  window.addEventListener('hashchange', loadLink)
  document.addEventListener('keydown', e => {
    if (
      e.ctrlKey ||
      e.altKey ||
      e.metaKey ||
      $('modal').open ||
      /INPUT|SELECT|TEXTAREA/.test(e.target.tagName)
    )
      return
    const key = e.key.toLowerCase()
    if (key === 'escape') {
      if (!$('manual').hidden) manual(false)
      else if (document.body.classList.contains('expanded')) $('expand').click()
      else $('home').click()
      return
    }
    if (key === ' ' && e.target.closest('button,a')) return
    const action = {
      ' ': 'play',
      arrowleft: 'prev',
      arrowright: 'next',
      r: 'restart',
      n: 'night',
      m: 'sound',
      f: 'expand',
      d: 'dispatch',
      g: 'graph',
      '?': 'help',
      '+': 'near',
      '=': 'near',
      '-': 'far',
      0: 'home',
    }[key]
    if (typeof action === 'string' && !e.repeat) {
      e.preventDefault()
      $(action).click()
    }
  })
  document.body.classList.add('ready')
  render('model')
  requestAnimationFrame(() => ($('boot').hidden = true))
}

try {
  start()
} catch (error) {
  console.error(error)
  $('boot').hidden = false
  $('boot').textContent =
    'The Blood engine could not start. Open this file in a current browser with WebAssembly enabled, or use the native CLI.'
}
