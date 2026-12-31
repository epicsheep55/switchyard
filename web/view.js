import { createWorld } from './world.js'
import { createPlan } from './plan.js'
import { makeSound } from './sound.js'
import { codes, colors } from './text.js'
import { icon } from './icons.js'

const $ = id => document.getElementById(id)
const reduced = matchMedia('(prefers-reduced-motion: reduce)')
const toggle = (id, value) => $(id).setAttribute('aria-pressed', String(value))

export function createView(session, info) {
  const plan = createPlan($('floorplan'))
  const sound = makeSound()
  const labels = codes.map((code, i) => {
    const button = document.createElement('button')
    button.innerHTML = code + icon('arrow')
    button.style.setProperty('--train', colors[i])
    button.title = 'Follow ' + code
    button.setAttribute('aria-label', 'Follow train ' + code)
    button.setAttribute('aria-pressed', 'false')
    button.onclick = () => world?.follow(i)
    $('labels').appendChild(button)
    return button
  })
  let world,
    diagram = false,
    dirty = true,
    anim = 0,
    previous = -10,
    night = 0,
    dark = false,
    movingUntil = 0,
    playingSound = false
  const wake = () => {
    dirty = true
    movingUntil = performance.now() / 1000 + 1.05
    if (!anim) anim = requestAnimationFrame(draw)
  }
  function setMode(planMode) {
    diagram = !world || planMode
    $('stage').dataset.view = diagram ? 'plan' : 'yard'
    $('yard').hidden = diagram
    $('floorplan').hidden = !diagram
    toggle('three', !diagram)
    toggle('plan', diagram)
    if (!diagram) world.resize()
    wake()
  }
  function lost() {
    const old = world
    world = null
    setMode(true)
    $('three').disabled = true
    $('three').title = 'WebGL 2 unavailable'
    info('3D view unavailable. Track plan uses the same Blood engine.')
    old?.destroy()
  }
  try {
    world = createWorld($('yard'), { wake, onLost: lost })
  } catch (error) {
    console.warn('3D view could not start.', error)
  }
  if (!world) lost()
  else setMode(false)
  session.cue = (...args) => sound.cue(...args)
  $('three').onclick = () => setMode(false)
  $('plan').onclick = () => setMode(true)
  $('night').onclick = () => {
    if (diagram) return
    dark = !dark
    toggle('night', dark)
    $('night').innerHTML = icon(dark ? 'day' : 'night')
    $('night').title = (dark ? 'Day' : 'Night') + ' view (N)'
    wake()
  }
  $('near').onclick = () => world?.zoom(1.21)
  $('far').onclick = () => world?.zoom(1 / 1.21)
  $('home').onclick = () => world?.reset()
  $('expand').onclick = () => {
    const expanded = document.body.classList.toggle('expanded')
    toggle('expand', expanded)
    $('expand').innerHTML = icon(expanded ? 'shrink' : 'expand')
    $('expand').title = expanded ? 'Exit full view (F)' : 'Expand simulator (F)'
    if (expanded) scrollTo(0, 0)
    wake()
  }
  $('sound').onclick = async () => {
    $('sound').disabled = true
    try {
      if (playingSound) {
        sound.disable()
        playingSound = false
      } else {
        playingSound = await sound.enable()
        if (playingSound) sound.cue('switch')
        else info('Audio was blocked in this browser.')
      }
      toggle('sound', playingSound)
      $('sound').innerHTML = icon(playingSound ? 'sound' : 'mute')
      $('sound').title = playingSound ? 'Mute sound (M)' : 'Enable sound (M)'
    } finally {
      $('sound').disabled = false
    }
  }
  function draw(ms) {
    anim = 0
    if (document.hidden || $('modal').open) return
    const now = ms / 1000
    const active = (!!session.motion && session.motion.paused === undefined) || now < movingUntil
    const fade = Math.min(0.18, Math.max(0.006, now - previous)) * 1.84
    const target = dark ? 1 : 0
    const change = night !== target
    const frame = session.frame(now, reduced.matches)
    if (
      dirty ||
      (active && !reduced.matches) ||
      (!diagram && (change || (!reduced.matches && now - previous > 0.085)))
    ) {
      dirty = false
      if (diagram) plan.draw(frame)
      else if (world) {
        if (change)
          night = reduced.matches
            ? target
            : night + Math.sign(target - night) * Math.min(fade, Math.abs(target - night))
        const points = world.render(frame, now, night, reduced.matches)
        labels.forEach((button, i) => {
          const p = points[i]
          const hidden =
            !p ||
            p.x < 0.028 ||
            p.x > 0.972 ||
            p.y < 0.106 ||
            p.y > 0.97 ||
            (frame.state.phase[i] === 6 && !p.follow)
          button.hidden = hidden
          if (!hidden) {
            button.style.left = (100 * p.x).toFixed(3) + '%'
            button.style.top = (100 * p.y).toFixed(3) + '%'
            button.setAttribute('aria-pressed', String(p.follow))
          }
        })
      }
      previous = now
    }
    if (!anim && (active || (!diagram && (!reduced.matches || change)))) anim = requestAnimationFrame(draw)
  }
  reduced.addEventListener('change', wake)
  window.addEventListener('resize', wake)
  $('modal').addEventListener('close', wake)
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) {
      session.pause(performance.now() / 1000)
      sound.silence()
    } else wake()
  })
  return { wake, silence: () => sound.silence(), switch: () => sound.cue('switch') }
}
