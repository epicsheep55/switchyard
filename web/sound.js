// Railway Foley, rendered locally at a fixed sample rate. No audio files or timers
// to schedule the wheel strikes. Each pair of axles belongs to one rolling sound.
const RATE = 24000
const TAU = 2 * Math.PI
const { exp, sin, min, max } = Math
const noise = () => Math.random() * 2 - 1

function impact(t, hz, grit) {
  if (t <= 0 || t > 0.16) return 0
  const p = TAU * hz * t
  return min(1, t * 850) * exp(-39 * t) * (0.66 * sin(p) + 0.29 * sin(2.68 * p) + 0.45 * grit)
}

// duration, attack, release, sample(time, low rumble, air, white noise)
const sounds = {
  bed: [5.4, 0.025, 0.025, (t, low, air) => (0.021 + 0.006 * sin(1.16 * t)) * low + 0.004 * air],

  click: [0.09, 0.001, 0.03, (t, _, air) => 0.12 * impact(t, 690, air)],

  switch: [
    0.32,
    0.002,
    0.09,
    (t, _, air, grit) =>
      0.15 * impact(t, 325, grit) + 0.05 * air * exp(-9 * t) + 0.19 * impact(t - 0.115, 168, grit),
  ],

  grant: [
    0.52,
    0.07,
    0.25,
    (t, _, air) => {
      // Pressure rises in two slightly detuned whistle pipes, then falls away.
      const p = TAU * (531 * t - 0.78 * (1 - exp(-62 * t)) - 11 * t * t)
      return 0.036 * sin(p) + 0.024 * sin(p * 1.018) + 0.065 * air
    },
  ],

  alarm: [
    0.33,
    0.005,
    0.09,
    (t, _, air) => {
      const buzz = min(1, 190 * (t % 0.17)) * exp(-20 * (t % 0.17))
      return buzz * (0.078 * sin(TAU * 225 * t + 1.8 * sin(TAU * 537 * t)) + 0.11 * air)
    },
  ],

  complete: [
    0.63,
    0.002,
    0.17,
    (t, _, air) =>
      0.1 * impact(t, 312, air) +
      0.054 * sin(TAU * 875 * t) * exp(-9 * t) +
      0.11 * air * (1 - exp(-18 * t)) * exp(-5 * t),
  ],

  move: [
    1,
    0.055,
    0.19,
    (t, low, air, grit) => {
      const pass = t % 0.247
      return (
        0.24 * low +
        0.038 * air +
        0.019 * sin(TAU * 73 * t + 0.9 * sin(21 * t)) +
        0.114 * impact(pass, 136, grit) +
        0.08 * impact(pass - 0.071, 202, grit)
      )
    },
  ],
}

function render(ctx, name, duration) {
  const [seconds, attack, release, sample] = sounds[name]
  const length = name === 'move' ? min(15, max(0.04, duration)) : seconds
  const buffer = ctx.createBuffer(1, Math.ceil(RATE * length), RATE)
  const out = buffer.getChannelData(0)
  let low = 0,
    mid = 0
  for (let i = 0; i < out.length; i++) {
    const t = i / RATE
    const n = noise()
    low += 0.036 * (n - low)
    mid += 0.32 * (n - mid)
    const envelope = min(1, t / attack, (length - t) / release)
    out[i] = envelope * sample(t, low, mid - low, n)
  }
  return buffer
}

// A blocked browser may leave resume() pending indefinitely.
async function resume(ctx) {
  let timer
  try {
    await Promise.race([
      ctx.resume(),
      new Promise((_, reject) => {
        timer = setTimeout(reject, 2000)
      }),
    ])
    if (ctx.state !== 'running') throw new Error('Audio unavailable')
  } finally {
    clearTimeout(timer)
  }
}

/**
 * Call await enable() in a user gesture. False means sound is unavailable.
 * cue('click' | 'grant' | 'move' | 'alarm' | 'complete' | 'switch', moveSeconds)
 * silence() fades events, disable() also stops the creek, destroy() is final.
 */
export function makeSound() {
  let context,
    bed,
    destroyed = false
  const voices = new Set()
  const cache = new Map()

  function play(name, duration = 1) {
    const src = context.createBufferSource()
    const gain = context.createGain()
    const buffer = cache.get(name) ?? render(context, name, duration)
    if (name !== 'move') cache.set(name, buffer)
    src.buffer = buffer
    src.loop = name === 'bed'
    src.connect(gain).connect(context.destination)
    const voice = { src, gain, name }
    src.onended = () => {
      voices.delete(voice)
      src.disconnect()
      gain.disconnect()
    }
    src.start()
    return voice
  }

  function stop(voice, immediate = false) {
    voices.delete(voice)
    if (voice.src.context.state === 'closed') return
    const now = voice.src.context.currentTime
    voice.gain.gain.setTargetAtTime(0, now, 0.005)
    voice.src.stop(now + (immediate ? 0 : 0.03))
  }

  function silence() {
    for (const voice of voices) stop(voice)
  }

  function disable() {
    const ctx = context
    if (!ctx) return
    context = undefined
    silence()
    if (bed) stop(bed)
    bed = undefined
    cache.clear()
    if (ctx.state !== 'closed') setTimeout(() => ctx.close().catch(() => {}), 40)
  }

  async function enable() {
    const Audio = globalThis.AudioContext ?? globalThis.webkitAudioContext
    if (!Audio || !globalThis.document || destroyed || document.hidden) return false
    if (context?.state === 'running' && bed) return true
    if (globalThis.navigator?.userActivation?.isActive === false) return false
    let ctx
    try {
      ctx = context ?? new Audio()
      context = ctx
      await resume(ctx)
      if (ctx !== context || document.hidden) return false
      bed ??= play('bed')
      return true
    } catch {
      if (ctx === context) disable()
      return false
    }
  }

  function cue(name, durationSeconds = 1) {
    if (!bed || document.hidden || context?.state !== 'running') return
    if (name === 'bed' || !Object.hasOwn(sounds, name)) return
    try {
      if (name === 'move') {
        for (const voice of voices) if (voice.name === 'move') stop(voice)
      }
      if (voices.size >= 6) stop(voices.values().next().value)
      voices.add(play(name, Number.isFinite(durationSeconds) ? durationSeconds : 1))
    } catch {
      disable()
    }
  }

  async function visibility() {
    const ctx = context
    if (!ctx) return
    try {
      if (document.hidden) {
        if (!bed) return disable()
        for (const voice of voices) stop(voice, true)
        await ctx.suspend()
      } else if (bed) await resume(ctx)
    } catch {
      if (ctx === context) disable()
    }
  }

  function destroy() {
    destroyed = true
    globalThis.document?.removeEventListener('visibilitychange', visibility)
    disable()
  }

  globalThis.document?.addEventListener('visibilitychange', visibility)
  return { enable, cue, silence, disable, destroy }
}
