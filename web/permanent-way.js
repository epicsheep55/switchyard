import * as THREE from 'three'
import { POST } from './kinematics.js'

// All distances are in the same model units as the rolling stock. The polished
// railhead is the y = 0 datum, even on the timber deck above the river.
const GAUGE = 0.366
const HALF = GAUGE / 2
const SPAN = 3.65
const TOE = 3.9
const BLADE = 4.1
const STRAIGHT = 8.5
const END = 38
const up = new THREE.Vector3(0, 1, 0)
const p = (x, y, z) => new THREE.Vector3(x, y, z)

// Build hard-edged, indexed faces directly. A whole material category shares
// one draw, including every sleeper, gusset and splice plate in the district.
class Batch {
  positions = []
  colors = []
  faces = []
  palette = new Map()

  quad(a, b, c, d, paint) {
    // A ballast strip pinches into a single triangle at the points.
    const start = a.equals(b)
    const end = c.equals(d)
    if (start && end) return
    let color = this.palette.get(paint)
    if (!color) {
      color = new THREE.Color(paint)
      this.palette.set(paint, color)
    }
    const i = this.positions.length / 3
    const vertices = start ? [a, c, d] : end ? [a, b, c] : [a, b, c, d]
    for (const v of vertices) {
      this.positions.push(v.x, v.y, v.z)
      this.colors.push(color.r, color.g, color.b)
    }
    this.faces.push(i, i + 1, i + 2)
    if (vertices.length === 4) this.faces.push(i, i + 2, i + 3)
  }

  // Cross sections run from the negative-z edge to the positive-z edge.
  sweep(sections, paints) {
    for (let j = 1; j < sections.length; j++) {
      const a = sections[j - 1],
        b = sections[j]
      for (let i = 0; i < paints.length; i++) {
        this.quad(a[i], a[i + 1], b[i + 1], b[i], paints[i])
      }
    }
  }

  // Orient a rectangular section along an arbitrary 3D span. The two end
  // faces are optional so adjacent segments of a girder can share a seam.
  beam(a, b, height, width, paint, capped = true) {
    const axis = b.clone().sub(a).normalize()
    const across = Math.abs(axis.y) > 0.99999 ? p(0, 0, 1) : axis.clone().cross(up).normalize()
    const vertical = across
      .clone()
      .cross(axis)
      .multiplyScalar(height / 2)
    across.multiplyScalar(width / 2)
    const corners = pt => [
      pt.clone().sub(across).sub(vertical),
      pt.clone().sub(across).add(vertical),
      pt.clone().add(across).add(vertical),
      pt.clone().add(across).sub(vertical),
    ]
    const v = corners(a),
      w = corners(b)
    for (let j = 0; j < 4; j++) {
      const k = (j + 1) % 4
      this.quad(v[j], v[k], w[k], w[j], paint)
    }
    if (capped) {
      this.quad(v[3], v[2], v[1], v[0], paint)
      this.quad(w[0], w[1], w[2], w[3], paint)
    }
  }

  block(x, y, z, length, height, width, paint) {
    this.beam(p(x - length / 2, y, z), p(x + length / 2, y, z), height, width, paint)
  }

  mesh(name, metalness, roughness) {
    const g = new THREE.BufferGeometry()
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.positions, 3))
    g.setAttribute('color', new THREE.Float32BufferAttribute(this.colors, 3))
    g.setIndex(this.faces)
    g.computeVertexNormals()
    g.computeBoundingSphere()
    const mat = new THREE.MeshStandardMaterial({ vertexColors: true, metalness, roughness })
    const result = new THREE.Mesh(g, mat)
    result.name = name
    result.castShadow = result.receiveShadow = true
    return result
  }
}

// Offset perpendicular to the curve rather than simply adding to z. Adding
// to z narrows the gauge at precisely the steepest part of each turnout.
function section(path, x, side) {
  const z = path(x, side)
  const slope =
    Math.abs(x) <= TOE || Math.abs(x) >= STRAIGHT
      ? 0
      : (path(x + 0.001, side) - path(x - 0.001, side)) / 0.002
  const scale = Math.hypot(1, slope)
  const at = (d, y) => p(x - (d * slope) / scale, y, z + d / scale)
  return { x, z, slope, scale, at }
}

function stations(a, b, maxStep = 0.095) {
  const n = Math.ceil((b - a) / maxStep)
  return Array.from({ length: n + 1 }, (_, i) => (i === n ? b : a + ((b - a) * i) / n))
}

function bed(batch, sections, side) {
  const rows = sections.map(({ x, z, scale }) => {
    const middle = Math.abs(z)
    const top = 0.357 * scale,
      base = 0.43 * scale
    const split = THREE.MathUtils.clamp((middle - top) / (base - top), 0, 1)
    const row = [
      p(x, -0.13 - 0.198 * split, side * Math.max(0, middle - base)),
      p(x, -0.13, side * Math.max(0, middle - top)),
      p(x, -0.13, side * (middle + top)),
      p(x, -0.328, side * (middle + base)),
    ]
    return side === 1 ? row : row.reverse()
  })
  batch.sweep(rows, [0x89847c, 0xaca79e, 0x89847c])
}

function runningRail(batch, sections, offset, { blade = false, frog } = {}) {
  const rows = sections.map(({ x, at }) => {
    // Taper each moving point to the stock rail and the cut ends of the
    // crossing to the edge of its flangeway, keeping the railheads separate.
    const point = blade ? THREE.MathUtils.clamp((Math.abs(x) - BLADE) / 0.45, 0.05, 1) : 1
    const nose =
      frog === undefined ? 1 : THREE.MathUtils.clamp((Math.abs(Math.abs(x) - frog) - 0.03) / 0.05, 0.12, 1)
    const factor = Math.min(point, nose)
    const head = 0.019 * factor
    const foot = 0.028 * factor
    return [
      at(offset - foot, -0.053),
      at(offset - head, -0.016),
      at(offset - head, 0),
      at(offset + head, 0),
      at(offset + head, -0.016),
      at(offset + foot, -0.053),
    ]
  })
  batch.sweep(rows, [0x60473d, 0x888785, 0xe4e0d2, 0x888785, 0x60473d])
}

function turnouts(path, ground, steel) {
  const middle = [-TOE, TOE].map(x => section(path, x, 1))
  for (const side of [-1, 1]) runningRail(steel, middle, side * HALF)

  for (const bank of [-1, 1]) {
    // The frog is where the two inside rails cross. Leave a flangeway
    // through one wing rail and support the intersection on a cast plate.
    let lo = TOE,
      hi = STRAIGHT
    for (let i = 0; i < 16; i++) {
      const mid = (lo + hi) / 2
      if (section(path, bank * mid, 1).at(-HALF, 0).z < 0) lo = mid
      else hi = mid
    }
    const frog = (lo + hi) / 2
    const castX = section(path, bank * frog, 1).at(-HALF, 0).x
    steel.block(castX, -0.038, 0, 0.28, 0.023, 0.182, 0x434953)
    for (const side of [-1, 1]) {
      const frames = xs => (bank > 0 ? xs : xs.slice().reverse()).map(u => section(path, bank * u, side))
      const branch = stations(TOE, STRAIGHT).concat(END)
      bed(ground, frames([SPAN, ...branch]), side)
      runningRail(steel, frames(branch), side * HALF)
      if (side === bank) {
        runningRail(steel, frames(stations(BLADE, STRAIGHT).concat(END)), -side * HALF, { blade: true })
      } else {
        const before = [...stations(BLADE, frog - 0.08), frog - 0.036]
        const after = [frog + 0.036, ...stations(frog + 0.08, STRAIGHT), END]
        runningRail(steel, frames(before), -side * HALF, { blade: true, frog })
        runningRail(steel, frames(after), -side * HALF, { frog })
      }
      const check = frames(stations(frog - 0.36, frog + 0.44))
      steel.sweep(
        check.map(({ at }, i) => {
          const d = side * (i === 0 || i === check.length - 1 ? 0.084 : 0.113)
          return [at(d - 0.013, -0.052), at(d - 0.013, -0.01), at(d + 0.013, -0.01), at(d + 0.013, -0.052)]
        }),
        [0x4a4544, 0xa19a90, 0x4a4544]
      )
    }
    const x = bank * 4.25
    steel.block(x, -0.102, bank * 0.52, 0.042, 0.044, 0.86, 0x434450)
    steel.block(x, -0.19, bank * 0.845, 0.366, 0.265, 0.32, 0x414c51)
    steel.block(x, -0.043, bank * 0.845, 0.382, 0.046, 0.334, 0x879192)
    steel.block(x, -0.01, bank * 0.845, 0.103, 0.025, 0.244, 0xeebd5d)
  }
}

function sleepers(path, ground, steel) {
  const timber = [0x664c40, 0x755a49, 0x635248, 0x826855, 0x735442]
  const stone = [0xc4beb3, 0x77736d, 0x938e86, 0xbcb4a9]
  // Independent local stream keeps detail placement stable when other
  // scenery changes or a scene is rebuilt after restoring a context.
  let seed = 1916
  const random = () => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0
    return seed / 4294967296
  }
  const pick = palette => palette[Math.floor(random() * palette.length)]
  const plate = (a, b) => {
    // The raised shoulders clamp the foot of the rail to its sleeper.
    steel.beam(a, b, 0.017, 0.076, 0x464144, false)
  }
  const row = (x, side, joint, bridge) => {
    const f = section(path, x, side)
    const length = joint ? 0.34 + Math.abs(f.z) : 0.34
    // Long shared switch timbers gradually rotate into the separate curves.
    const tilt = f.slope * THREE.MathUtils.smoothstep(Math.abs(x), 5.6, 6.25)
    const along = Math.hypot(1, tilt)
    const tie = (d, y) => p(x - (d * tilt) / along, y, (joint ? 0 : f.z) + d / along)
    ground.beam(tie(-length, -0.094), tie(length, -0.094), 0.086, 0.086, pick(timber))
    if (Math.abs(x) < 16) {
      for (const s of [-1, 1]) {
        const offset = s * (joint ? Math.abs(f.z) + HALF * f.scale : HALF)
        plate(tie(offset - 0.066, -0.043), tie(offset + 0.066, -0.043))
      }
    }
    if (bridge || Math.abs(x) > 20) return
    for (const s of [-1, 1]) {
      const d = (length - 0.012 - random() * 0.135) * s
      const center = tie(d, -0.126)
      const size = 0.018 + random() * 0.029
      const z = center.z
      const u = center.x + 0.075
      ground.quad(
        p(u - size, -0.126, z),
        p(u - 0.009, -0.126, z + size * 0.66),
        p(u + size, -0.126, z + 0.013),
        p(u, -0.126, z - size),
        pick(stone)
      )
    }
  }
  for (let i = 0; i < 44; i++) row(-SPAN + ((i + 0.5) * SPAN) / 22, 1, false, true)
  for (const bank of [-1, 1]) {
    for (let u = SPAN + 0.083; u < END; u += 0.166) {
      if (u < 5.6) row(u * bank, 1, true, false)
      else for (const side of [-1, 1]) row(u * bank, side, false, false)
    }
  }
}

function abutments(stone, truss) {
  for (const bank of [-1, 1]) {
    const x = bank * 3.58
    stone.block(x, -2.285, 0, 1.17, 0.63, 1.96, 0x746e64)
    stone.block(x, -1.923, 0, 1.09, 0.1, 1.85, 0xb3a693)
    stone.block(x, -1.243, 0, 0.83, 1.27, 1.58, 0x857a6f)
    for (let j = 0; j < 5; j++) {
      const y = -1.745 + j * 0.252
      const shade = [0xa49783, 0xb7aa97, 0xc6b8a5, 0xc1b39e, 0xc6b9a5][j]
      stone.block(x, y, 0, 0.935 - j * 0.012, 0.24, 1.68 - j * 0.018, shade)
    }
    stone.block(x, -0.527, 0, 1.03, 0.172, 1.82, 0xdbccb4)
    for (const s of [-1, 1]) {
      truss.block(bank * 3.42, -0.395, s * 0.55, 0.285, 0.096, 0.24, 0x393d41)
      truss.block(bank * 3.16, -1.764, s * 0.54, 0.25, 0.32, 0.32, 0x73372d)
      stone.block(bank * 3.83, -0.293, s * 0.666, 0.696, 0.313, 0.24, 0xae9d83)
      stone.block(bank * 3.83, -0.113, s * 0.666, 0.724, 0.065, 0.27, 0xe6d7bf)
    }
    stone.block(bank * 3.785, -0.308, 0, 0.344, 0.239, 1.19, 0x847a6d)
  }
}

function bridge(truss, rail) {
  const vermilion = 0xe54b25,
    sun = 0xfe6d36,
    oxide = 0x973322,
    iron = 0x4d4340
  const arch = x => -0.588 - 1.16 * (x / 3.18) ** 2
  for (const s of [-1, 1]) {
    const z = s * 0.552
    // Open-deck plate girders, a narrow cantilevered walkway and short
    // check rails that turn inward at either end of the bridge.
    truss.block(0, -0.245, s * 0.19, 7.29, 0.216, 0.122, iron)
    truss.block(0, -0.224, z, 7.29, 0.234, 0.088, oxide)
    truss.block(0, -0.33, z, 7.29, 0.04, 0.153, vermilion)
    truss.block(0, -0.104, z, 7.29, 0.056, 0.134, vermilion)
    truss.block(0, -0.117, s * 0.421, 7.28, 0.055, 0.155, 0x896354)
    for (let i = 0; i < 12; i++) {
      truss.block((i - 5.5) * 0.607, -0.07, s * 0.421, 0.59, 0.039, 0.151, i % 3 ? 0xb18763 : 0x93705b)
    }
    rail.sweep(
      [-3.74, -3.43, 3.43, 3.74].map(x => {
        const d = s * (Math.abs(x) < SPAN ? 0.113 : 0.046)
        return [
          p(x, -0.051, d - 0.012),
          p(x, -0.012, d - 0.012),
          p(x, -0.012, d + 0.012),
          p(x, -0.051, d + 0.012),
        ]
      }),
      [iron, 0x9e978b, iron]
    )

    // Parabolic ribs. A deep web and two proud flanges catch the light
    // separately even from the low inspection camera.
    const rib = (x, h) => p(x, arch(x) + h, z)
    const points = Array.from({ length: 21 }, (_, i) => (3.18 * (i - 10)) / 10)
    for (let i = 0; i < points.length; i++) {
      const a = points[i]
      if (i % 2 === 0) {
        truss.block(a, (arch(a) - 0.32) / 2, z, 0.079, -0.32 - arch(a), 0.109, vermilion)
        truss.block(a, arch(a), z, 0.126, 0.195, 0.123, vermilion)
        if (s === 1 && i + 2 < points.length) {
          truss.beam(rib(a, 0), p(points[i + 2], arch(points[i + 2]), -z), 0.049, 0.052, oxide)
        }
      }
      if (i === points.length - 1) break
      const b = points[i + 1]
      truss.beam(rib(a, 0), rib(b, 0), 0.17, 0.092, oxide, false)
      for (const edge of [-0.086, 0.086]) {
        truss.beam(rib(a, edge), rib(b, edge), 0.035, 0.165, vermilion, false)
      }
    }

    // Low Warren trusses leave the roofs visible. Tiny dark pins sit on the
    // outside of the joint plates, away from the moving trains.
    const top = i => (i === 0 || i === 10 ? 0.112 : 0.326)
    const at = i => (i - 5) * 0.72
    for (let i = 0; i <= 10; i++) {
      const x = at(i),
        y = top(i)
      if (s === 1) truss.block(x, -0.212, 0, 0.082, 0.126, 1.294, oxide)
      truss.block(x, (y - 0.231) / 2, z, 0.051, y + 0.231, 0.099, vermilion)
      truss.block(x, y - 0.022, z, 0.093, 0.094, 0.102, vermilion)
      truss.block(x, -0.105, z, 0.124, 0.141, 0.15, vermilion)
      for (const level of [y - 0.033, -0.11]) {
        truss.block(x, level, z + s * (level > 0 ? 0.053 : 0.078), 0.027, 0.027, 0.011, 0x64281d)
      }
      if (i === 10) continue
      const next = at(i + 1)
      truss.beam(p(x, y, z), p(next, top(i + 1), z), 0.063, 0.114, sun, false)
      truss.beam(
        p(x, i % 2 ? y : -0.095, z),
        p(next, i % 2 ? -0.095 : top(i + 1), z),
        0.052,
        0.056,
        vermilion
      )
    }
  }
}

/** Static scenery only. The caller owns route selection, train poses and signals. */
export function buildWay({ path }) {
  const ground = new Batch(),
    steel = new Batch(),
    paint = new Batch()
  // The protected block extends beyond the deck. Striped posts at each end
  // make the nose-first early-release counterexample readable from above.
  for (const x of [-POST.x, POST.x]) {
    for (const z of [-POST.z, POST.z]) {
      ground.block(x, -0.245, z, POST.width, 0.16, POST.width, 0x484941)
      for (let k = 0; k < 5; k++) {
        paint.block(x, -0.114 + k * 0.105, z, 0.094, 0.105, 0.094, k % 2 ? 0x302f26 : 0xffc23d)
      }
      paint.block(x, 0.371, z, 0.112, 0.032, 0.112, 0xffefc7)
    }
  }
  turnouts(path, ground, steel)
  sleepers(path, ground, steel)
  abutments(ground, paint)
  bridge(paint, steel)
  const group = new THREE.Group()
  group.name = 'Bridge and permanent way'
  group.add(ground.mesh('Ballast, sleepers and abutments', 0.01, 0.92))
  group.add(steel.mesh('Rails, chairs and points', 0.22, 0.43))
  group.add(paint.mesh('Vermilion viaduct', 0.11, 0.63))
  return group
}
