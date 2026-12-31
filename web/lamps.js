import * as THREE from 'three'

// A distance field in a small local texture gives locomotive lights a beam
// and the bridge markers a soft halo without per-pixel dynamic light loops.
function field(n, shade) {
  const pixels = new Uint8Array(n * n * 4)
  for (let j = 0; j < n; j++)
    for (let i = 0; i < n; i++) {
      const u = (i + 0.5) / n,
        v = (j + 0.5) / n
      const a = THREE.MathUtils.clamp(shade(u, v), 0, 1)
      pixels.set([255, 255, 255, Math.round(a * 255)], (j * n + i) * 4)
    }
  const t = new THREE.DataTexture(pixels, n, n)
  t.magFilter = t.minFilter = THREE.LinearFilter
  t.needsUpdate = true
  return t
}

export function addLamps(scene, trains) {
  const group = new THREE.Group()
  group.name = 'Night illumination'
  const additive = { blending: THREE.AdditiveBlending, transparent: true, depthWrite: false }
  const glow = field(64, (u, v) => {
    const r = Math.hypot(2 * u - 1, 2 * v - 1)
    return Math.exp(-r * r * 7) * 0.42 + Math.exp(-r * r * 155) * 0.94
  })
  const beam = field(96, (u, v) => {
    const y = (v - 0.5) * 2
    const width = 0.16 + 0.83 * u
    return (1 - u) ** 1.43 * Math.exp((-3.1 * y * y) / (width * width)) * Math.min(1, u * 28)
  })
  const glints = new THREE.SpriteMaterial({ ...additive, map: glow, color: 0xffc57c })
  const specular = new THREE.MeshBasicMaterial({ ...additive, map: glow, color: 0xf29d4e })
  const headlight = new THREE.MeshBasicMaterial({ ...additive, map: beam, color: 0xffedb6 })
  const emitter = new THREE.SpriteMaterial({ ...additive, map: glow, color: 0xffefc5 })
  const pool = new THREE.PlaneGeometry(1.15, 3.2).rotateX(-Math.PI / 2)
  for (const x of [-3.59, -2.16, -0.72, 0.72, 2.16, 3.59]) {
    for (const z of [-0.56, 0.56]) {
      const light = new THREE.Sprite(glints)
      light.scale.setScalar(0.59)
      light.position.set(x, Math.abs(x) > 3 ? 0.157 : 0.379, z)
      group.add(light)
    }
    if (Math.abs(x) < 3) {
      const reflection = new THREE.Mesh(pool, specular)
      reflection.position.set(x, -2.279, 0.55)
      group.add(reflection)
    }
  }
  const ribbon = new THREE.PlaneGeometry(3.36, 1.28).rotateX(-Math.PI / 2)
  const beams = trains.map(t => {
    const unit = new THREE.Group()
    unit.name = 'Headlamps'
    const spread = new THREE.Mesh(ribbon, headlight)
    spread.position.set(2.37, 0.027, 0)
    unit.add(spread)
    for (const z of [-0.17, 0.17]) {
      const lamp = new THREE.Sprite(emitter)
      lamp.scale.setScalar(0.39)
      lamp.position.set(0.712, 0.25, z)
      unit.add(lamp)
    }
    t.cars[0].add(unit)
    return unit
  })
  scene.add(group)
  return {
    set(level) {
      const brightness = level ** 1.55
      group.visible = brightness > 0.015
      for (const lights of beams) lights.visible = group.visible
      glints.opacity = 0.89 * brightness
      specular.opacity = 0.22 * brightness
      headlight.opacity = 0.65 * brightness
      emitter.opacity = 0.93 * brightness
    },
    dispose() {
      glow.dispose()
      beam.dispose()
    },
  }
}
