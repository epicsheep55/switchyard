import { BufferGeometry, Color, Float32BufferAttribute, Group, Mesh, MeshStandardMaterial } from 'three'

// The rail head is Y = 0. All three car pivots point down the local +X axis.
const LIVERIES = [0x2655df, 0xfa522e, 0xffb315, 0x914ed8]
const INK = 0x142431,
  TYRE = 0x242c39,
  STEEL = 0x6c808b
const MILK = 0xfff8e8,
  ALLOY = 0xc9d6d8,
  GLASS = 0x203f51

// Author the small parts as surfaces. Each finish becomes one draw per car.
class Batch {
  positions = []
  colors = []
  pigments = new Map()

  face(points, tint, flip = false) {
    if (!this.pigments.has(tint)) this.pigments.set(tint, new Color(tint).toArray())
    const rgb = this.pigments.get(tint)
    for (let i = 2; i < points.length; i++) {
      const prev = points[i - 1],
        next = points[i]
      if (flip) this.positions.push(...points[0], ...next, ...prev)
      else this.positions.push(...points[0], ...prev, ...next)
      this.colors.push(...rgb, ...rgb, ...rgb)
    }
  }

  band(lower, upper, tint) {
    for (let i = 0; i < lower.length; i++) {
      const j = (i + 1) % lower.length
      this.face([lower[i], upper[i], upper[j], lower[j]], tint)
    }
  }

  box(x, y, z, length, height, width, tint) {
    const dx = length / 2,
      dy = height / 2,
      dz = width / 2
    const ring = h => [
      [x + dx, h, z + dz],
      [x - dx, h, z + dz],
      [x - dx, h, z - dz],
      [x + dx, h, z - dz],
    ]
    const lo = ring(y - dy),
      hi = ring(y + dy)
    this.face(lo, tint)
    this.face(hi, tint, true)
    this.band(lo, hi, tint)
  }

  // Cylinders aligned across the track for wheels and vertically for roof fans.
  cylinder(x, y, z, radius, thickness, tint, vertical = false) {
    const circle = offset =>
      Array.from({ length: 12 }, (_, k) => {
        const a = (k * Math.PI) / 6,
          u = radius * Math.cos(a),
          v = radius * Math.sin(a)
        return vertical ? [x + u, y + offset, z + v] : [x + u, y - v, z + offset]
      })
    const lo = circle(-thickness / 2),
      hi = circle(thickness / 2)
    this.band(lo, hi, tint)
    this.face(lo, tint)
    this.face(hi, tint, true)
  }

  attach(group, material, name, tail) {
    if (!this.positions.length) return
    const g = new BufferGeometry()
    g.setAttribute('position', new Float32BufferAttribute(this.positions, 3))
    g.setAttribute('color', new Float32BufferAttribute(this.colors, 3))
    g.computeVertexNormals()
    g.computeBoundingSphere()
    const mesh = new Mesh(g, material)
    mesh.name = name
    if (tail) mesh.rotation.y = Math.PI
    mesh.castShadow = mesh.receiveShadow = true
    group.add(mesh)
  }
}

// Rounded rectangle in the local X/Y plane. Used for body cross-sections,
// glazing, door inserts and the dipped lamp housings.
function outline(left, right, bottom, top, front, rear = front) {
  const corners = [
    [right - front, top - front, front],
    [left + rear, top - rear, rear],
    [left + rear, bottom + rear, rear],
    [right - front, bottom + front, front],
  ]
  const ring = []
  for (let c = 0; c < 4; c++) {
    const [x, y, r] = corners[c]
    for (let n = 0; n <= 4; n++) {
      const a = (Math.PI * (c * 4 + n)) / 8
      ring.push([x + r * Math.cos(a), y + r * Math.sin(a)])
    }
  }
  return ring
}

function shell(body, cab, paint) {
  // Level, half-width, tip, nose radius, end inset, paint below the level.
  // The roof rolls inward in concert with the slope of the driver's screen.
  const profile = [
    [0.149, 0.237, 0.584, 0.079, 0.046, TYRE],
    [0.173, 0.274, 0.629, 0.11, 0.02, INK],
    [0.201, 0.282, 0.645, 0.112, 0.007, STEEL],
    [0.233, 0.29, 0.658, 0.117, 0.0, paint],
    [0.258, 0.29, 0.666, 0.117, 0.0, paint],
    [0.355, 0.29, 0.666, 0.117, 0.0, MILK],
    [0.387, 0.29, 0.663, 0.116, 0.0, paint],
    [0.412, 0.29, 0.656, 0.111, 0.0, INK],
    [0.638, 0.29, 0.554, 0.11, 0.0, INK],
    [0.653, 0.289, 0.547, 0.11, 0.0, MILK],
    [0.691, 0.281, 0.525, 0.108, 0.008, paint],
    [0.73, 0.251, 0.493, 0.09, 0.027, paint],
    [0.752, 0.182, 0.462, 0.065, 0.05, paint],
    [0.758, 0.108, 0.44, 0.056, 0.07, paint],
  ]
  let below
  for (const [y, z, tip, radius, inset, color] of profile) {
    const end = 0.646 - inset
    const layer = outline(-end, cab ? tip : end, -z, z, cab ? radius : 0.04, 0.04).map(([x, w]) => [x, y, w])
    if (below) body.band(below, layer, color)
    else body.face(layer, color)
    below = layer
  }
  body.face(below, paint, true)
}

function underframe(body, cab) {
  body.box(0, 0.131, 0, 1.08, 0.093, 0.411, INK)
  body.box(0, 0.101, 0, 0.392, 0.092, 0.479, TYRE)
  for (const sign of [-1, 1]) {
    const x = 0.405 * sign
    for (const axle of [x - 0.081, x + 0.081]) {
      for (const side of [-1, 1]) {
        body.cylinder(axle, 0.064, 0.183 * side, 0.064, 0.047, TYRE)
        body.cylinder(axle, 0.064, 0.21 * side, 0.038, 0.01, STEEL)
        body.cylinder(axle, 0.064, 0.218 * side, 0.017, 0.012, INK)
      }
    }
    body.box(x, 0.116, 0, 0.301, 0.039, 0.454, TYRE)
    body.box(x, 0.103, 0, 0.067, 0.045, 0.466, STEEL)
    body.box(0.664 * sign, 0.151, 0, 0.084, 0.043, 0.11, INK)
    if (cab && sign === 1) continue
    body.box(0.667 * sign, 0.443, 0, 0.057, 0.462, 0.397, INK)
    for (const r of [0.653, 0.678, 0.702]) body.box(r * sign, 0.443, 0, 0.013, 0.471, 0.415, 0x364955)
  }
}

function sides(body, glazing, cabin, cab, paint, sign) {
  const skin = (batch, xy, offset, color) =>
    batch.face(
      xy.map(([x, y]) => [x, y, sign * offset]),
      color,
      sign < 0
    )
  const panel = (batch, x, y, w, h, r, offset, color) =>
    skin(batch, outline(x - w / 2, x + w / 2, y - h / 2, y + h / 2, r), offset, color)

  // Diagonal fleet ribbon between the two doors, including its white pinline.
  skin(
    body,
    [
      [-0.311, 0.244],
      [-0.075, 0.244],
      [0.057, 0.382],
      [-0.179, 0.382],
    ],
    0.291,
    paint
  )
  skin(
    body,
    [
      [-0.124, 0.256],
      [-0.087, 0.256],
      [0.021, 0.369],
      [-0.016, 0.369],
    ],
    0.292,
    MILK
  )
  body.box(0, 0.188, 0.277 * sign, 0.58, 0.013, 0.014, ALLOY)
  const doors = cab ? [-0.455] : [-0.455, 0.455]
  for (const x of doors) {
    panel(body, x, 0.431, 0.236, 0.445, 0.015, 0.292, INK)
    panel(body, x, 0.434, 0.217, 0.424, 0.009, 0.293, paint)
    body.box(x, 0.217, 0.294 * sign, 0.234, 0.014, 0.012, ALLOY)
    body.box(x, 0.433, 0.295 * sign, 0.008, 0.418, 0.003, INK)
    for (const hand of [-1, 1]) {
      panel(body, x + hand * 0.056, 0.507, 0.082, 0.209, 0.016, 0.296, INK)
      panel(cabin, x + hand * 0.056, 0.507, 0.065, 0.184, 0.011, 0.297, 0x2d5360)
      body.box(x + hand * 0.019, 0.365, 0.297 * sign, 0.012, 0.037, 0.006, MILK)
    }
  }
  for (let i = 0; i < 3; i++) {
    const x = 0.216 * (i - 1)
    panel(cabin, x, 0.516, 0.198, 0.194, 0.016, 0.291, i === 1 ? 0x305664 : GLASS)
    skin(
      glazing,
      [
        [x - 0.088, 0.579],
        [x - 0.077, 0.568],
        [x + 0.078, 0.568],
        [x + 0.088, 0.592],
      ],
      0.292,
      0x547989
    )
  }
  if (cab) {
    skin(
      glazing,
      [
        [0.347, 0.41],
        [0.519, 0.41],
        [0.436, 0.625],
        [0.347, 0.625],
      ],
      0.291,
      GLASS
    )
    skin(
      body,
      [
        [0.305, 0.382],
        [0.341, 0.382],
        [0.341, 0.643],
        [0.305, 0.643],
      ],
      0.292,
      paint
    )
    skin(
      body,
      [
        [0.332, 0.246],
        [0.395, 0.246],
        [0.521, 0.368],
        [0.458, 0.368],
      ],
      0.291,
      paint
    )
  }
}

function nose(body, glazing, lights, tail) {
  const screen = (z, y) => [0.658 - (y - 0.412) * (0.102 / 0.226), y, z]
  glazing.face(
    outline(-0.175, 0.175, 0.422, 0.622, 0.029).map(([w, y]) => screen(-w, y)),
    GLASS
  )
  for (const s of [-1, 1]) {
    const pane = (batch, z, y, width, height, radius, x, tint) => {
      const frame = outline(z - width / 2, z + width / 2, y - height / 2, y + height / 2, radius)
      batch.face(
        frame.map(([w, h]) => [x, h, -w]),
        tint
      )
    }
    pane(body, 0.118 * s, 0.306, 0.099, 0.069, 0.023, 0.667, INK)
    pane(lights, 0.118 * s, 0.307, 0.072, 0.035, 0.014, 0.669, tail ? 0xff3737 : 0xffedb1)
  }
  const reflected = [
    [0.145, 0.593],
    [-0.095, 0.552],
    [-0.147, 0.559],
    [-0.147, 0.602],
  ]
  glazing.face(
    reflected.map(([z, y]) => {
      const p = screen(z, y)
      p[0] += 0.002
      return p
    }),
    0x517689
  )
  const strut = [
    [0.006, 0.42],
    [-0.006, 0.42],
    [-0.006, 0.624],
    [0.006, 0.624],
  ]
  body.face(
    strut.map(([z, y]) => {
      const p = screen(z, y)
      p[0] += 0.004
      return p
    }),
    INK
  )
  body.box(0.666, 0.304, 0, 0.008, 0.021, 0.064, STEEL)
}

function rooftop(body, cab) {
  const x = cab ? -0.285 : -0.371
  body.box(x, 0.758, 0, 0.373, 0.022, 0.328, STEEL)
  body.box(x, 0.772, 0, 0.347, 0.024, 0.31, ALLOY)
  body.cylinder(x - 0.07, 0.785, 0, 0.077, 0.012, STEEL, true)
  body.cylinder(x - 0.07, 0.794, 0, 0.038, 0.009, INK, true)
  for (let n = 0; n < 5; n++) {
    body.box(x + 0.04 + n * 0.023, 0.786, 0, 0.011, 0.007, 0.21, STEEL)
  }
  if (cab) return

  // A lightly folded pickup shoe above four ceramic insulators.
  body.box(0.216, 0.762, 0, 0.456, 0.029, 0.276, STEEL)
  for (const s of [-1, 1]) {
    for (const p of [0.049, 0.384]) body.cylinder(p, 0.787, 0.091 * s, 0.022, 0.04, MILK, true)
    body.box(0.22, 0.805, 0.091 * s, 0.389, 0.021, 0.023, INK)
    const brace = (a, b) => {
      const [ax, ay] = a,
        [bx, by] = b
      const bottom = [
        [ax, ay - 0.011],
        [bx, by - 0.011],
        [bx, by + 0.011],
        [ax, ay + 0.011],
      ]
      body.face(
        bottom.map(([u, v]) => [u, v, 0.105 * s]),
        INK,
        s < 0
      )
      body.face(
        bottom.map(([u, v]) => [u, v, 0.081 * s]),
        INK,
        s > 0
      )
      body.face(
        [
          [ax, ay + 0.011, 0.081 * s],
          [bx, by + 0.011, 0.081 * s],
          [bx, by + 0.011, 0.105 * s],
          [ax, ay + 0.011, 0.105 * s],
        ],
        INK,
        s > 0
      )
    }
    brace([0.051, 0.813], [0.371, 0.854])
    brace([0.163, 0.893], [0.371, 0.854])
  }
  body.box(0.157, 0.893, 0, 0.041, 0.019, 0.407, INK)
}

/** Three independent wheelbase pivots, in running order, and their spacing. */
export function makeTrain(index) {
  const paint = LIVERIES[index] ?? LIVERIES[0]
  const enamel = new MeshStandardMaterial({ vertexColors: true, roughness: 0.64 })
  const glass = new MeshStandardMaterial({ vertexColors: true, roughness: 0.26 })
  const interior = new MeshStandardMaterial({ vertexColors: true, roughness: 0.38, emissive: 0xffbd65 })
  const front = new MeshStandardMaterial({ vertexColors: true, emissive: 0xffe0a2 })
  const tail = new MeshStandardMaterial({ vertexColors: true, emissive: 0xff2225 })

  const cars = ['Leading cab', 'Coach', 'Rear cab'].map((label, i) => {
    const cab = i !== 1,
      mirrored = i === 2
    const group = new Group()
    group.name = label
    const body = new Batch(),
      glazing = new Batch(),
      windows = new Batch(),
      lamps = new Batch()
    shell(body, cab, paint)
    underframe(body, cab)
    for (const side of [-1, 1]) sides(body, glazing, windows, cab, paint, side)
    if (cab) nose(body, glazing, lamps, mirrored)
    rooftop(body, cab)
    body.attach(group, enamel, 'Carriage', mirrored)
    glazing.attach(group, glass, 'Glass', mirrored)
    windows.attach(group, interior, 'Cabin windows', mirrored)
    lamps.attach(group, mirrored ? tail : front, 'Lights', mirrored)
    return group
  })

  function setNight(t) {
    const level = Math.max(0, Math.min(1, t))
    interior.emissiveIntensity = 0.68 * level
    front.emissiveIntensity = 0.38 + 1.7 * level
    tail.emissiveIntensity = 0.24 + 0.92 * level
    enamel.emissive.setHex(paint).multiplyScalar(0.042 * level)
  }
  setNight(0)
  return { cars, pitch: 1.44, setNight }
}
