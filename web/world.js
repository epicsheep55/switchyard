import * as THREE from 'three'
import { height, buildValley } from './valley.js'
import { path, carPose, direction, MAST } from './kinematics.js'
import { makeTrain } from './rolling-stock.js'
import { buildSettlement } from './settlement.js'
import { buildWay } from './permanent-way.js'
import { aspectOf } from './signals.js'
import { addLamps } from './lamps.js'

const clamp = THREE.MathUtils.clamp
const vec = (...p) => new THREE.Vector3(...p)
const C = hex => new THREE.Color(hex)

function mast(side) {
  const group = new THREE.Group()
  const dark = new THREE.MeshStandardMaterial({ color: 0x213334, roughness: 0.74 })
  const ivory = new THREE.MeshStandardMaterial({ color: 0xfbf4da })
  const unlit = new THREE.MeshBasicMaterial({ color: 0x22302f })
  const lit = [0xff4739, 0xffbd2c, 0x37ff9a].map(color => new THREE.MeshBasicMaterial({ color }))
  function add(g, material, y) {
    const m = new THREE.Mesh(g, material)
    m.position.y = y
    m.castShadow = true
    group.add(m)
    return m
  }
  add(new THREE.BoxGeometry(MAST.width, 0.29, 0.3), dark, -0.19)
  add(new THREE.CylinderGeometry(0.047, 0.064, 1.05, 8), ivory, 0.462)
  for (let y = 0.06; y < 0.77; y += 0.32) add(new THREE.CylinderGeometry(0.064, 0.064, 0.12, 8), dark, y)
  add(new THREE.BoxGeometry(0.23, 0.78, 0.156), dark, 1.21)
  const lenses = Array.from({ length: 3 }, (_, i) => {
    const bulb = add(new THREE.SphereGeometry(0.097, 10, 8), unlit, 1.451 - i * 0.238)
    bulb.scale.z = 1.39
    return bulb
  })
  group.position.set(MAST.x * side, 0, -side * MAST.z)
  group.rotation.y = side * 0.27
  group.name = side < 0 ? 'West approach' : 'East approach'
  return {
    group,
    update(node) {
      const inbound = side < 0 ? 0 : 1
      const aspect = ['red', 'yellow', 'green'].indexOf(aspectOf(node, inbound))
      lenses.forEach((m, i) => {
        m.material = aspect === i ? lit[i] : unlit
      })
    },
  }
}

function lights(scene) {
  const hemi = new THREE.HemisphereLight(0xfff6e1, 0xb7cee4, 1.89)
  const sun = new THREE.DirectionalLight(0xfff0d6, 2.4)
  sun.position.set(-13, 22, 11)
  sun.castShadow = true
  sun.shadow.mapSize.set(2048, 2048)
  Object.assign(sun.shadow.camera, { left: -22, right: 22, bottom: -21, top: 23, near: 0.2, far: 64 })
  sun.shadow.camera.updateProjectionMatrix()
  sun.shadow.bias = -0.00029
  sun.shadow.normalBias = 0.019
  sun.shadow.radius = 2
  const rim = new THREE.DirectionalLight(0xd3e6fd, 0.48)
  rim.position.set(8, 8, -16)
  scene.add(hemi, sun, rim)
  const day = [0xc2d9df, 0xfff6e1, 0xb7cee4, 0xfff1d8, 0xd3e6fd].map(C)
  const night = [0x102b4c, 0x80a6f3, 0x273d74, 0x9ac0ff, 0xa8c6ff].map(C)
  scene.background = day[0].clone()
  scene.fog = new THREE.Fog(0xc2d9df, 52, 92)
  return level => {
    ;[scene.background, hemi.color, hemi.groundColor, sun.color, rim.color].forEach((color, i) =>
      color.lerpColors(day[i], night[i], level)
    )
    scene.fog.color.copy(scene.background)
    sun.intensity = 2.38 - 1.62 * level
    hemi.intensity = 1.89 - 1.01 * level
    rim.intensity = 0.43 - 0.13 * level
  }
}

function cameraControl(canvas, camera, wake) {
  let azimuth = 0.306,
    tilt = 0.63,
    magnify = 1,
    panX = 0,
    panZ = 0,
    follow = -1
  let rect,
    aspect,
    width,
    height,
    previous = 0,
    span = 0
  const focus = vec(0, 0, 0),
    target = vec(0, 0, 0)
  const touch = new Map()
  const abort = new AbortController()
  const listen = (type, fn) => canvas.addEventListener(type, fn, { signal: abort.signal, passive: false })
  const zoom = factor => {
    magnify = clamp(magnify * factor, 0.73, 3.45)
    wake()
  }
  const reset = () => {
    azimuth = 0.306
    tilt = 0.63
    magnify = 1
    panX = panZ = 0
    follow = -1
    wake()
  }
  listen('wheel', event => {
    if (event.ctrlKey || !matchMedia('(pointer:coarse)').matches) {
      event.preventDefault()
      zoom(Math.exp(-clamp(event.deltaY, -140, 140) * 0.00132))
    }
  })
  listen('pointerdown', e => {
    if (e.button !== 0 && e.button !== 2) return
    canvas.setPointerCapture(e.pointerId)
    touch.set(e.pointerId, [e.clientX, e.clientY])
    canvas.classList.add('dragging')
  })
  listen('contextmenu', e => e.preventDefault())
  function release(e) {
    touch.delete(e.pointerId)
    if (!touch.size) canvas.classList.remove('dragging')
  }
  for (const ev of ['pointerup', 'pointercancel', 'lostpointercapture']) listen(ev, release)
  listen('pointermove', e => {
    const before = touch.get(e.pointerId)
    if (!before) return
    const next = [e.clientX, e.clientY]
    if (touch.size > 1) {
      const [x, y] = [...touch.values()].find(p => p !== before)
      const radius = p => Math.max(3, Math.hypot(x - p[0], y - p[1]))
      zoom(radius(next) / radius(before))
    } else if (e.shiftKey || e.buttons & 2) {
      const u = ((next[0] - before[0]) * span) / width,
        v = ((next[1] - before[1]) * span) / width
      panX = clamp(panX - u * Math.cos(azimuth) - v * Math.sin(azimuth), -13, 13)
      panZ = clamp(panZ + u * Math.sin(azimuth) - v * Math.cos(azimuth), -7, 7)
      follow = -1
    } else {
      azimuth -= (next[0] - before[0]) * 0.006
      tilt = clamp(tilt + (next[1] - before[1]) * 0.005, 0.32, 1.37)
    }
    touch.set(e.pointerId, next)
    wake()
  })
  listen('dblclick', reset)
  return {
    zoom,
    reset,
    follow(i) {
      if (i === follow || i < 0) {
        reset()
        return
      }
      follow = i
      wake()
    },
    resize() {
      rect = canvas.getBoundingClientRect()
      width = Math.max(1, rect.width)
      height = Math.max(1, rect.height)
      aspect = width / height
    },
    update(frame, now, reduced) {
      if (follow >= frame.trains) follow = -1
      const full = Math.max(frame.trains > 2 ? 34 : 26.7, aspect * 10.9) / magnify
      const t =
        reduced || !previous ? 1 : 1 - Math.exp(-Math.min(Math.max(now - previous, 0.001), 0.14) * 9.7)
      previous = now
      if (follow < 0) target.set(panX, -0.08, panZ)
      else {
        const x = frame.positions[follow]
        target.set(x, 0.14, path(x, direction(follow)))
      }
      focus.lerp(target, t)
      const goal = follow < 0 ? full : Math.min(full, Math.max(10.1, aspect * 6.15) / magnify)
      span = span === 0 ? goal : span + (goal - span) * t
      const w = span / 2,
        h = w / aspect
      Object.assign(camera, { left: -w, right: w, top: h, bottom: -h })
      camera.updateProjectionMatrix()
      // Keep the foreground ridges and station roofs below the active line.
      const elevation = Math.max(
        tilt,
        0.565 + 0.2 * THREE.MathUtils.smoothstep(-Math.cos(azimuth), 0.53, 0.86)
      )
      const r = 56,
        p = r * Math.cos(elevation)
      camera.position.set(p * Math.sin(azimuth), r * Math.sin(elevation), p * Math.cos(azimuth)).add(focus)
      camera.lookAt(focus)
      camera.updateMatrixWorld()
      return follow
    },
    destroy() {
      abort.abort()
    },
  }
}

export function createWorld(canvas, { wake, onLost }) {
  const context = canvas.getContext('webgl2', { antialias: true, alpha: false, powerPreference: 'low-power' })
  if (!context) return null
  const renderer = new THREE.WebGLRenderer({ canvas, context, antialias: true, alpha: false })
  const scene = new THREE.Scene()
  const camera = new THREE.OrthographicCamera(-14, 14, 9, -9, 0.01, 134)
  const control = cameraControl(canvas, camera, wake)
  const sky = lights(scene)
  renderer.shadowMap.enabled = true
  renderer.shadowMap.type = THREE.PCFShadowMap
  renderer.shadowMap.autoUpdate = false
  renderer.shadowMap.needsUpdate = true
  const village = buildSettlement({ height })
  const valley = buildValley(village.lots)
  const trains = [0, 1, 2, 3].map(makeTrain)
  const signals = [mast(-1), mast(1)]
  scene.add(valley.group, buildWay({ path }), village.group, ...signals.map(s => s.group))
  trains.forEach(t => scene.add(...t.cars))
  const lamps = addLamps(scene, trains)

  let previousNight = -1,
    lastKey = '',
    destroyed = false
  const pointer = vec()
  function resize() {
    const w = canvas.clientWidth,
      h = canvas.clientHeight
    if (!w || !h || destroyed) return
    const scale = clamp(Math.sqrt(2500000 / (w * h)), 0.9, Math.min(2, devicePixelRatio || 1))
    renderer.setPixelRatio(scale)
    renderer.setSize(w, h, false)
    control.resize()
    wake()
  }
  const observer = new ResizeObserver(resize)
  observer.observe(canvas)
  resize()
  function lost(event) {
    event.preventDefault()
    onLost()
  }
  canvas.addEventListener('webglcontextlost', lost)
  return {
    ...control,
    resize,
    render(frame, time, night, reduced) {
      if (destroyed || !canvas.clientWidth || context.isContextLost()) return []
      const { positions, state } = frame
      const following = control.update(frame, time, reduced)
      if (previousNight !== night) {
        sky(night)
        lamps.set(night)
        village.setNight(night)
        trains.forEach(train => train.setNight(night))
        previousNight = night
      }
      valley.flow(reduced ? 1 : time, night)
      const key = positions.join('/')
      if (lastKey !== key) {
        for (let i = 0; i < trains.length; i++) {
          const { cars, pitch } = trains[i]
          for (let k = 0; k < cars.length; k++) {
            const car = cars[k]
            car.visible = i < positions.length
            if (!car.visible) continue
            const pose = carPose(positions[i], direction(i), (1 - k) * pitch)
            car.position.set(pose.x, 0, pose.z)
            car.rotation.y = pose.yaw
          }
        }
        renderer.shadowMap.needsUpdate = true
        lastKey = key
      }
      signals.forEach(s => s.update(state))
      renderer.render(scene, camera)
      return positions.map((x, i) => {
        pointer.set(x, 1.05, path(x, direction(i))).project(camera)
        return { x: (1 + pointer.x) * 0.5, y: (1 - pointer.y) * 0.5, follow: following === i }
      })
    },
    destroy() {
      if (destroyed) return
      destroyed = true
      control.destroy()
      canvas.removeEventListener('webglcontextlost', lost)
      observer.disconnect()
      lamps.dispose()
      scene.traverse(obj => {
        obj.geometry?.dispose()
        obj.material?.dispose()
        obj.shadow?.dispose()
      })
      renderer.dispose()
    },
  }
}
