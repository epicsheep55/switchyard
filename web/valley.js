import * as THREE from 'three'

const { abs, sin, cos, PI, max, min } = Math
const smooth = THREE.MathUtils.smoothstep
const SEA = -2.3
const center = z => -0.109 * z - 0.91 * sin(0.255 * z) + 0.59 * sin(0.54 * z)
const width = z => 2.65 + 0.22 * sin(0.64 * z) + 0.14 * sin(1.07 * z)
const shore = (x, z) => abs(x - center(z)) - width(z)

// Terrain is sampled by every object, including station platforms. It is flat
// beside the rails, terraced by the water and rises into folded foothills.
export function height(x, z) {
  const d = shore(x, z)
  const apron = abs(z)
  const rise = smooth(apron, 4.6, 11)
  const ridge = smooth(abs(x) * 0.34 + apron, 10, 27)
  const bank = 0.94 + smooth(apron, 1.3, 6.6) * (0.9 + 0.27 * sin(z + x))
  const grass =
    -0.3 +
    rise * (0.62 + 0.44 * cos(x * 0.87 + z * 0.44) + 0.24 * sin(z * 1.7)) +
    ridge * (5.5 + 2.3 * cos(x * 0.38 + z * 0.6) + 1.7 * sin(x * 0.9 + z * 0.18))
  if (d >= bank) return grass
  const rock = sin(x * 7 + z * 3.8) * sin(x * 2 + z * 5)
  const slope = smooth(d / bank, 0.015, 1)
  return SEA - 0.055 + slope * (grass - SEA + 0.055) + rock * slope * (1 - slope) * 0.71
}

function stream(seed) {
  return () => (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296
}
const tint = (hex, v = 1) => new THREE.Color(hex).multiplyScalar(v)
const xyz = (x, z, lift = 0) => [x, height(x, z) + lift, z]

// Faces are batched by material, not by object. Winding for the parametric
// surfaces and the outward-facing rings is preserved for the shadow pass.
class Batch {
  constructor() {
    this.p = []
    this.c = []
  }
  tri(a, b, c, color) {
    this.p.push(...a, ...b, ...c)
    for (let i = 0; i < 3; i++) this.c.push(color.r, color.g, color.b)
  }
  quad(a, b, c, d, color) {
    this.tri(a, b, c, color)
    this.tri(a, c, d, color)
  }
  ring(x, y, z, rx, rz, n, angle) {
    return Array.from({ length: n }, (_, i) => {
      const a = angle + (2 * PI * i) / n
      return [x + rx * cos(a), y, z + rz * sin(a)]
    })
  }
  taper(x, y, z, bottom, top, h, n, a, color, squash = 1) {
    const lo = this.ring(x, y, z, bottom, bottom * squash, n, a)
    const hi = this.ring(x, y + h, z, top, top * squash, n, a)
    for (let i = 0; i < n; i++) {
      const j = (i + 1) % n
      this.tri(lo[i], hi[i], lo[j], color)
      if (top > 0) this.tri(hi[i], hi[j], lo[j], color)
      if (top > 0 && i > 0 && i < n - 1) this.tri(hi[0], hi[j], hi[i], color)
    }
  }
  mesh(name, group, shadow, material = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 1 })) {
    const geo = new THREE.BufferGeometry()
    geo.setAttribute('position', new THREE.Float32BufferAttribute(this.p, 3))
    geo.setAttribute('color', new THREE.Float32BufferAttribute(this.c, 3))
    geo.computeVertexNormals()
    const mesh = new THREE.Mesh(geo, material)
    mesh.castShadow = shadow
    mesh.receiveShadow = true
    mesh.name = name
    group.add(mesh)
    return mesh
  }
}

function hills(batch, random) {
  // Use denser strips at the riverbank and the rocky foundations of the span.
  const bands = [
    0, 0.45, 0.88, 1.3, 1.77, 2.16, 2.4, 2.55, 2.68, 2.86, 3.08, 3.32, 3.59, 3.86, 4.17, 4.52, 4.91, 5.47,
    6.1,
  ]
  for (let x = 6.7; x < 61; x += x > 20 ? 2 : 0.87) bands.push(x)
  const strip = [
    ...bands
      .slice(1)
      .reverse()
      .map(x => -x),
    ...bands,
  ]
  const triangle = (a, b, c) => {
    const x = (a[0] + b[0] + c[0]) / 3
    const z = (a[2] + b[2] + c[2]) / 3
    const y = (a[1] + b[1] + c[1]) / 3
    const d = shore(x, z)
    const near = abs(z) < 2.32
    const crest = y > 6.4 + sin(0.65 * x + z * 0.47) * 0.85
    const slope = max(a[1], b[1], c[1]) - min(a[1], b[1], c[1])
    const variegation = sin(0.75 * x + z * 0.62) * 0.094 + 0.059 * sin(z * 2.4 - 0.44 * x)
    let color
    if (crest) color = tint(0xdbe2dc)
    else if (d < 0.19 || y < -1.99) color = tint(y < SEA ? 0x859b9d : 0xe3ce99)
    else if (y < -0.6 || slope > 0.89 || y > 4.85) {
      color = tint([0xbdac8f, 0x9d9885, 0xbcb49f, 0x9f9585, 0x908f85][Math.floor(random() * 5)])
      if (y < -0.72) color.multiplyScalar(0.92 + 0.14 * sin(x * 4 + z))
    } else {
      color = tint(near ? 0xb5c86e : 0x9fc763)
        .lerp(tint(0x407f5c), min(0.87, smooth(abs(z), 5.8, 16) + 0.2 * smooth(abs(x), 11, 30)))
        .multiplyScalar(1 + variegation)
      if (abs(z) < 1.8 && abs(x) > 3.9) color.multiplyScalar(0.87)
    }
    batch.tri(a, b, c, color.multiplyScalar(0.938 + random() * 0.12))
  }
  let prev
  for (let z = -52; z <= 53; z += abs(z) > 22 ? 1.4 : abs(z) > 5 ? 0.65 : 0.37) {
    const row = strip.map((s, j) => {
      const gap = min(abs(s - (strip[j - 1] ?? s)), abs(s - (strip[j + 1] ?? s)))
      const zv = z + (random() - 0.5) * min(0.26, 0.44 * gap)
      const x =
        center(zv) +
        s +
        (random() - 0.5) * gap * 0.53 +
        Math.sign(s) * (width(zv) - 2.65) * min(1, abs(s) / 2.65)
      return xyz(x, zv)
    })
    if (prev)
      for (let j = 0; j < row.length - 1; j++) {
        const [a, b, c, d] = [prev[j], row[j], row[j + 1], prev[j + 1]]
        if (random() < 0.5) {
          triangle(a, b, c)
          triangle(a, c, d)
        } else {
          triangle(a, b, d)
          triangle(b, c, d)
        }
      }
    prev = row
  }
}

function woodland(batch, lots, random) {
  const pick = list => list[Math.floor(random() * list.length)]
  const cedars = [0x1e6950, 0x2e7950, 0x2a6752, 0x35794d, 0x286c52, 0x286f48, 0x548c49]
  const grove = [0x82a935, 0x709f42, 0x9cb944, 0x9db438, 0xb1bd3b, 0xe5a539, 0x659946]
  const rock = [0x939993, 0xacb3a6, 0xcfbea0, 0x7f8c88, 0xb0a691]
  const blocked = (x, z, r) => lots.some(([u, v, b]) => (x - u) ** 2 + (z - v) ** 2 < (b + r) ** 2)
  const occupied = new Set()
  const tau = 2 * PI
  for (let i = 0; i < 2200; i++) {
    const x = (random() - 0.5) * 60,
      z = (random() - 0.5) * 56
    const far = abs(x) > 16 || abs(z) > 15
    if (abs(z) < 2.8 || shore(x, z) < 1.28 || (abs(z) < 5.5 && abs(x) < 8.2)) continue
    const patch = sin(x * 0.69 + z * 0.67) + cos(z * 1.23 - x * 0.22)
    if (random() > 0.49 + patch * 0.21 + (far ? 0.15 : -0.06)) continue
    const cell = Math.round(x * 0.94) + '/' + Math.round(z * 0.94)
    if (occupied.has(cell)) continue
    occupied.add(cell)
    const y = height(x, z)
    const h =
      (0.61 + Math.pow(random(), 1.5) * 1.85) *
      (far ? 1.22 : 1) *
      (abs(z) < 5 || (z > 1 && abs(x) < 10) ? 0.7 : 1)
    if (y > 4.94 || blocked(x, z, h * 0.28)) continue
    const a = random() * tau
    batch.taper(x, y - 0.24, z, h * 0.049, h * 0.026, h * 0.68 + 0.22, 5, a, tint(0x725340))
    if (random() < 0.22 && !far) {
      const tone = tint(pick(grove))
      batch.taper(
        x,
        y + h * 0.36,
        z,
        0.16 * h,
        0.318 * h,
        0.26 * h,
        7,
        a,
        tone.clone().multiplyScalar(0.81),
        0.93
      )
      batch.taper(x, y + h * 0.62, z, 0.318 * h, 0.157 * h, 0.28 * h, 7, a, tone, 0.93)
      batch.taper(x, y + h * 0.9, z, 0.157 * h, 0, 0.091 * h, 7, a, tone.clone().multiplyScalar(1.13), 0.93)
    } else {
      const tone = tint(pick(cedars), 0.86 + random() * 0.32)
      for (let k = 0; k < 3; k++) {
        const r = h * (0.243 - 0.037 * k)
        batch.taper(
          x,
          y + h * (0.18 + 0.213 * k),
          z,
          r,
          0,
          h * (0.417 - 0.015 * k),
          far ? 5 : 7,
          a + k * 0.27,
          tone.clone().multiplyScalar(0.75 + 0.196 * k)
        )
      }
    }
  }
  // Shingle, gravel bars and rocks jutting through the water.
  for (let i = 0; i < 650; i++) {
    const z = (random() - 0.5) * 49,
      sign = random() > 0.5 ? 1 : -1
    const x = center(z) + sign * (width(z) + random() ** 0.79 * 1.94 - 0.87)
    const y = max(SEA, height(x, z))
    if (abs(z) < 1.4 || blocked(x, z, 0.45)) continue
    const r = 0.044 + random() ** 2.6 * 0.46
    const a = random() * tau
    const color = tint(pick(rock), 0.91 + random() * 0.21)
    const h = r * (0.38 + random() * 0.58)
    batch.taper(x, y - r * 0.55, z, r * 0.75, r, h * 0.15 + r * 0.55, 5, a, color, 0.78)
    batch.taper(x, y + h * 0.15, z, r, r * 0.51, h * 0.85, 5, a, color.clone().multiplyScalar(1.08), 0.78)
  }
  const blooms = [0xffe58a, 0xfffae5, 0xffd04f, 0xf4e5cb, 0xff8663]
  for (let i = 0; i < 800; i++) {
    const x = (random() - 0.5) * 36,
      z = (random() - 0.5) * 30
    if (abs(z) < 2.43 || shore(x, z) < 2.29 || blocked(x, z, 0.51)) continue
    const flower = random() < 0.32
    const tone = tint(flower ? pick(blooms) : pick([0x699238, 0x79a13b, 0x82b043, 0xb9c847]))
    for (let j = 0; j < 6; j++) {
      const u = x + (random() - 0.5) * 0.68,
        v = z + (random() - 0.5) * 0.68
      const y = height(u, v)
      const h = 0.079 + random() * 0.137
      const leaf = flower ? tint(0x709c34) : tone
      batch.tri([u - 0.044, y - 0.04, v], [u + 0.027, y - 0.04, v], [u + 0.064, y + h, v], leaf)
      if (flower && j % 2 === 0) batch.taper(u + 0.05, y + h * 0.76, v, 0.044, 0.033, 0.039, 4, 0, tone)
    }
  }
}

function water(group, random) {
  const pool = new Batch()
  const surface = (s, z) => [center(z) + s * (width(z) + 0.17), SEA, z]
  for (let j = 0; j < 216; j++) {
    const z = (j - 108) * 0.5
    for (let i = -8; i < 8; i++) {
      const s = i / 8,
        b = (i + 1) / 8
      const a = surface(s, z),
        d = surface(b, z),
        c = surface(b, z + 0.5),
        e = surface(s, z + 0.5)
      const hue = tint(0x2199a4).lerp(tint(0x6dd8bb), Math.pow(abs(s + 0.0625), 2) * 0.99)
      const wave = 1 + 0.034 * sin(z * 2 + s * 2.6)
      pool.tri(a, e, c, hue.clone().multiplyScalar(wave - 0.04 + 0.09 * random()))
      pool.tri(a, c, d, hue.multiplyScalar(wave - 0.04 + 0.09 * random()))
    }
  }
  const mesh = pool.mesh('Glacial stream', group, false)
  mesh.material.roughness = 0.42
  const plane = new THREE.PlaneGeometry(1, 1)
  plane.rotateX(-PI / 2)
  const material = new THREE.MeshBasicMaterial({
    color: 0xddfff6,
    transparent: true,
    opacity: 0.65,
    depthWrite: false,
  })
  const marks = new THREE.InstancedMesh(plane, material, 164)
  marks.name = 'Flow lines'
  marks.frustumCulled = false
  const lines = Array.from({ length: marks.count }, () => ({
    k: random() * 48,
    s: (random() - 0.5) * 1.93,
    f: random() * 0.54 + 0.3,
    w: 0.009 + random() * 0.036,
    l: 0.12 + random() ** 2 * 0.69,
  }))
  const target = new THREE.Object3D()
  group.add(marks)
  return (time, night) => {
    material.opacity = 0.6 - 0.38 * night
    for (let i = 0; i < lines.length; i++) {
      const { k, s, f, w, l } = lines[i]
      const z = ((k + time * f) % 48) - 24
      target.position.set(center(z) + s * width(z), SEA + 0.013, z)
      target.rotation.y = Math.atan((center(z + 0.1) - center(z - 0.1)) * 5 - 0.025)
      target.scale.set(w, 1, l * (0.63 + 0.38 * sin(k + time * 1.29)))
      target.updateMatrix()
      marks.setMatrixAt(i, target.matrix)
    }
    marks.instanceMatrix.needsUpdate = true
  }
}

export function buildValley(lots) {
  const group = new THREE.Group()
  const ground = new Batch(),
    forest = new Batch()
  hills(ground, stream(34767))
  woodland(forest, lots, stream(8859))
  ground.mesh('Meadows and cut banks', group, false)
  forest.mesh('Pines, scree and wildflowers', group, true)
  return { group, flow: water(group, stream(9113)) }
}
