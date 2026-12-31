import * as THREE from 'three'

// A miniature district in world units. The front of a building faces local +Z.
// Static geometry is batched at construction so a window never costs a draw call.
export function buildSettlement({ height }) {
  const group = new THREE.Group()
  group.name = 'Alpine district'
  const lots = []
  const stone = 0x989085,
    granite = 0x6e7370,
    cream = 0xffedc9,
    plaster = 0xf5dfba
  const cedar = 0x985336,
    walnut = 0x563b32,
    iron = 0x354251,
    slate = 0x486276
  const clay = 0xbb4b36,
    sea = 0x27736a,
    apricot = 0xefad65,
    ochre = 0xffca56
  const glass = 0xffffff,
    white = 0xfffaf0,
    smoke = 0x263b4a
  const shell = new THREE.MeshLambertMaterial({ vertexColors: true, flatShading: true })
  const panes = new THREE.MeshBasicMaterial({ vertexColors: true })
  const lamps = new THREE.MeshBasicMaterial({ vertexColors: true })
  const spill = new THREE.MeshBasicMaterial({
    vertexColors: true,
    blending: THREE.AdditiveBlending,
    transparent: true,
    depthWrite: false,
  })
  const batches = new Map()
  for (const m of [shell, panes, lamps, spill]) {
    batches.set(m, { positions: [], colors: [] })
  }
  const cube = new THREE.BoxGeometry().toNonIndexed()
  const post = new THREE.CylinderGeometry(1, 1, 1, 8).toNonIndexed()
  const disk = new THREE.CylinderGeometry(1, 1, 1, 20).toNonIndexed()
  const spire = new THREE.ConeGeometry(1, 1, 8).toNonIndexed()
  const up = new THREE.Vector3(0, 1, 0)
  const point = new THREE.Vector3()
  const tint = new THREE.Color()
  const world = new THREE.Matrix4()
  let frame = new THREE.Matrix4()
  function place(x, y, z, angle, draw) {
    const parent = frame
    frame = parent.clone().multiply(new THREE.Matrix4().makeRotationY(angle).setPosition(x, y, z))
    draw()
    frame = parent
  }
  function stamp(shape, x, y, z, w, h, d, color, material = shell, rotation) {
    if (rotation) world.makeRotationFromQuaternion(rotation)
    else world.identity()
    world
      .scale(point.set(w, h, d))
      .setPosition(x, y, z)
      .premultiply(frame)
    const { positions, colors } = batches.get(material)
    const v = shape.getAttribute('position')
    tint.setHex(color)
    for (let i = 0; i < v.count; i++) {
      point.fromBufferAttribute(v, i).applyMatrix4(world)
      positions.push(point.x, point.y, point.z)
      colors.push(tint.r, tint.g, tint.b)
    }
  }
  function box(x, y, z, w, h, d, color, material) {
    stamp(cube, x, y, z, w, h, d, color, material)
  }
  function rod(x, y, z, r, h, color, material) {
    stamp(post, x, y, z, r, h, r, color, material)
  }
  function brace(ax, ay, az, bx, by, bz, width, depth, color) {
    const dir = new THREE.Vector3(bx - ax, by - ay, bz - az)
    const size = dir.length()
    const q = new THREE.Quaternion().setFromUnitVectors(up, dir.normalize())
    stamp(cube, (ax + bx) / 2, (ay + by) / 2, (az + bz) / 2, width, size, depth, color, shell, q)
  }
  function triangle(a, b, c, color, material = shell, fade = false) {
    const { positions, colors } = batches.get(material)
    tint.setHex(color)
    for (const v of [a, b, c]) {
      point.fromArray(v).applyMatrix4(frame)
      positions.push(point.x, point.y, point.z)
      if (fade && v !== a) colors.push(0, 0, 0)
      else colors.push(tint.r, tint.g, tint.b)
    }
  }
  function pool(x, y, z, rx, rz) {
    for (let i = 0; i < 16; i++) {
      const edge = j => [x + rx * Math.sin((j * Math.PI) / 8), y, z + rz * Math.cos((j * Math.PI) / 8)]
      triangle([x, y, z], edge(i), edge(i + 1), 0xffad48, spill, true)
    }
  }

  // A pitched roof, with a seam down the ridge, boxed eaves and exposed bargeboards.
  function roof(w, d, y, rise, wall, color, lip = 0.12) {
    const run = w / 2
    const top = y + rise
    triangle([-run, y, d / 2], [run, y, d / 2], [0, top, d / 2], wall)
    triangle([run, y, -d / 2], [-run, y, -d / 2], [0, top, -d / 2], wall)
    const end = run + lip
    const edge = y - (lip * rise) / run
    const span = d + 2 * lip
    for (const side of [-1, 1]) {
      const x = side * end
      brace(0, top, 0, x, edge, 0, 0.088, span, color)
      box(x, edge - 0.025, 0, 0.048, 0.1, span, walnut)
      for (const sign of [-1, 1]) {
        brace(0, top, (sign * span) / 2, x, edge, (sign * span) / 2, 0.095, 0.037, walnut)
      }
      // Short raised metal seams catch highlights even at the overview scale.
      const rows = Math.floor(span / 0.39)
      for (let i = 1; i < rows; i++) {
        const z = span * (i / rows - 0.5)
        brace(0, top + 0.044, z, x, edge + 0.044, z, 0.023, 0.023, color)
      }
    }
    box(0, top + 0.028, 0, 0.095, 0.085, span + 0.055, color)
  }
  function chimney(x, z, bottom, top) {
    box(x, (bottom + top) / 2, z, 0.185, top - bottom, 0.22, 0xc5ab8e)
    box(x, top, z, 0.23, 0.065, 0.27, walnut)
    box(x, top + 0.05, z, 0.145, 0.05, 0.16, smoke)
  }
  function windowPane(x, y, z, w, h, trim, shutter, light = true) {
    box(x, y, z + 0.008, w + 0.042, h + 0.046, 0.033, trim)
    box(x, y, z + 0.027, w, h, 0.014, light ? glass : 0x354951, light ? panes : shell)
    box(x, y, z + 0.04, 0.019, h, 0.017, trim)
    box(x, y + h * 0.12, z + 0.04, w, 0.019, 0.017, trim)
    box(x, y - h / 2 - 0.019, z + 0.037, w + 0.075, 0.035, 0.082, cream)
    if (shutter)
      for (const side of [-1, 1]) {
        box(x + side * (w * 0.69 + 0.03), y, z + 0.024, w * 0.35, h + 0.055, 0.036, shutter)
      }
  }
  function door(x, z, paint) {
    box(x, 0.26, z + 0.02, 0.34, 0.52, 0.046, walnut)
    box(x, 0.255, z + 0.05, 0.275, 0.49, 0.02, paint)
    box(x, 0.36, z + 0.064, 0.185, 0.175, 0.016, glass, panes)
    box(x + 0.095, 0.195, z + 0.077, 0.04, 0.022, 0.02, ochre)
    box(x, 0.02, z + 0.091, 0.39, 0.04, 0.24, stone)
  }
  function clock(x, y, z, size) {
    const q = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), Math.PI / 2)
    stamp(disk, x, y, z, size * 1.19, 0.069, size * 1.19, iron, shell, q)
    stamp(disk, x, y, z + 0.036, size, 0.016, size, 0xfff4d1, lamps, q)
    for (let i = 0; i < 12; i++) {
      const a = (i * Math.PI) / 6
      box(
        x + size * 0.84 * Math.sin(a),
        y + size * 0.84 * Math.cos(a),
        z + 0.047,
        0.014,
        0.014,
        0.012,
        walnut
      )
    }
    brace(x, y, z + 0.055, x - size * 0.42, y + size * 0.27, z + 0.055, 0.021, 0.018, smoke)
    brace(x, y, z + 0.055, x + size * 0.48, y + size * 0.56, z + 0.055, 0.016, 0.013, smoke)
  }
  function pickets(x, y, z, w, h, paint, spacing = 0.19) {
    const n = Math.ceil(w / spacing)
    for (let i = 0; i <= n; i++) {
      box(x + (i / n - 0.5) * w, y + h / 2, z, 0.041, h, 0.04, paint)
    }
    for (const scale of [0.36, 0.88]) box(x, y + h * scale, z, w + 0.04, 0.034, 0.047, paint)
  }
  function bench(x, y, z, rear = true, width = 0.8) {
    for (const sign of [-1, 1]) {
      box(x + sign * width * 0.36, y + 0.066, z, 0.04, 0.132, 0.155, iron)
    }
    box(x, y + 0.137, z, width, 0.044, 0.18, cedar)
    if (rear) box(x, y + 0.226, z - 0.081, width, 0.14, 0.042, cedar)
  }
  function planter(x, y, z, w, flower) {
    box(x, y + 0.036, z, w, 0.072, 0.108, walnut)
    box(x, y + 0.094, z, w + 0.022, 0.065, 0.124, 0x45763a)
    for (let n = 0; n < 6; n++) {
      box(
        x + w * (n / 6 - 0.41),
        y + 0.124 + (n % 2) * 0.021,
        z + 0.023,
        0.061,
        0.067,
        0.087,
        n === 3 ? cream : flower
      )
    }
  }
  function luggage(x, z, w, h, paint) {
    box(x, 0.11 + h / 2, z, w, h, 0.185, paint)
    for (const s of [-1, 1]) box(x + s * w * 0.308, 0.11 + h / 2, z, 0.022, h + 0.009, 0.197, walnut)
    box(x, 0.117 + h, z, 0.079, 0.027, 0.026, iron)
  }
  function lamp(x, z) {
    rod(x, 0.18, z, 0.073, 0.14, granite)
    rod(x, 0.605, z, 0.029, 0.88, iron)
    rod(x, 1.025, z, 0.093, 0.058, iron)
    rod(x, 1.13, z, 0.093, 0.16, 0xffecc3, lamps)
    stamp(spire, x, 1.269, z, 0.16, 0.155, 0.16, iron)
    const cx = Math.sign(x) * (Math.abs(x) > 12 ? 13.704 : 8.893)
    pool(cx, 0.126, z, 0.647, 0.49)
  }
  function board(x, west) {
    const z = -2.68
    const pattern = west
      ? ['10001', '10001', '10101', '10101', '01010']
      : ['11111', '10000', '11110', '10000', '11111']
    for (const sign of [-1, 1]) rod(x + sign * 0.198, 0.37, z, 0.025, 0.53, iron)
    box(x, 0.687, z, 0.66, 0.395, 0.071, white)
    box(x, 0.687, z, 0.616, 0.346, 0.082, 0x1c4274)
    for (let row = 0; row < pattern.length; row++)
      for (let i = 0; i < 5; i++) {
        if (pattern[row][i] === '1') {
          box(x + 0.05 * (i - 2), 0.687 + 0.05 * (2 - row), z, 0.051, 0.051, 0.09, white, lamps)
        }
      }
  }
  function platform(sign) {
    const count = 12,
      step = 0.51,
      x = sign * 11.3
    box(x, -0.231, -2.66, 6.14, 0.56, 1.11, granite)
    for (let i = 0; i < count; i++) {
      const sx = x + step * (i - (count - 1) / 2)
      box(sx, 0.069, -2.66, step - 0.005, 0.082, 1.14, i % 3 ? 0xd5ccc0 : 0xdcd3c5)
      box(sx, 0.115, -2.213, step - 0.018, 0.01, 0.051, ochre)
      if (!(i % 2)) lots.push([sx, -2.68, 0.91])
    }
    for (const dx of [-2.68, 2.68]) {
      lamp(x + dx, -2.67)
      lots.push([x + dx, -2.67, 0.85])
    }
    board(sign * 9.05, sign < 0)
    // A shaded timetable stand near the outer end of each platform.
    box(sign * 13.52, 0.468, -3.045, 0.48, 0.716, 0.093, sea)
    box(sign * 13.52, 0.563, -2.985, 0.389, 0.37, 0.03, cream)
    for (let i = 0; i < 4; i++) {
      box(sign * 13.52, 0.451 + i * 0.073, -2.963, 0.29, 0.026, 0.023, i ? stone : clay)
    }
    bench(sign * 12.64, 0.11, -2.8)
  }
  platform(-1)
  platform(1)
  luggage(12.025, -2.665, 0.224, 0.183, apricot)
  luggage(11.904, -2.886, 0.29, 0.217, clay)
  luggage(-11.795, -2.806, 0.292, 0.203, sea)

  // West station: a sunlit stucco hall with a central clock gable and a light awning.
  lots.push([-10.6, -3.82, 1.8], [-12.62, -3.07, 1.04])
  place(-10.6, 0.11, -3.82, 0, () => {
    box(0, -0.334, 0, 2.77, 0.69, 1.45, stone)
    box(0, 0.56, 0, 2.64, 1.09, 1.36, apricot)
    box(0, 0.087, 0, 2.69, 0.166, 1.4, 0xc78750)
    box(0, 1.07, 0, 2.72, 0.081, 1.44, cream)
    for (const side of [-1, 1]) {
      box(side * 1.266, 0.575, 0.666, 0.104, 1.04, 0.089, cream)
      for (const x of [0.67, 1.02]) windowPane(side * x, 0.38, 0.681, 0.196, 0.328, cream)
      place(side * 1.319, 0, 0, (side * Math.PI) / 2, () => {
        for (const x of [-0.34, 0.34]) windowPane(x, 0.415, 0, 0.23, 0.345, white, sea)
        windowPane(0, 1.195, 0, 0.2, 0.22, walnut)
      })
    }
    place(0, 0, 0, Math.PI / 2, () => roof(1.36, 2.64, 1.1, 0.457, apricot, clay))
    box(0, 0.75, 0.5, 0.94, 1.5, 0.602, plaster)
    place(0, 0, 0.449, 0, () => roof(0.94, 0.71, 1.5, 0.368, plaster, clay, 0.092))
    door(0, 0.801, sea)
    clock(0, 1.312, 0.82, 0.213)
    chimney(-0.91, -0.24, 1.265, 1.842)
    for (const x of [-2.515, -1.413, -0.521, 0.521, 1.02]) {
      box(x, 0.36, 1.255, 0.047, 0.72, 0.047, sea)
      for (const side of [-1, 1]) brace(x, 0.45, 1.255, x + side * 0.205, 0.69, 1.255, 0.035, 0.035, sea)
    }
    box(-0.724, 0.724, 1.018, 3.844, 0.051, 0.768, 0x95b7b9)
    box(-0.724, 0.691, 1.401, 3.844, 0.071, 0.043, sea)
    for (let i = 0; i <= 10; i++) {
      box(-2.614 + i * 0.378, 0.755, 1.018, 0.04, 0.042, 0.768, 0xf4ebd1)
    }
    for (const x of [-0.76, 0.76]) pool(x, 0.02, 1.044, 0.69, 0.48)
  })

  // East station: elevated timber-frame signal box, wraparound gallery and slate roof.
  lots.push([9.96, -3.81, 1.54], [11.55, -3.84, 1.12])
  place(9.96, 0.11, -3.81, 0, () => {
    box(0, -0.33, 0, 1.52, 0.68, 1.47, granite)
    box(0, 0.37, 0, 1.408, 0.72, 1.32, plaster)
    box(0, 0.74, 0, 2.09, 0.084, 1.933, walnut)
    door(-0.279, 0.663, clay)
    windowPane(0.361, 0.37, 0.663, 0.227, 0.246, walnut, cedar)
    for (const x of [-0.634, 0.634]) {
      box(x, 0.36, 0.648, 0.053, 0.718, 0.086, walnut)
      for (const sign of [-1, 1]) brace(x, 0.35, sign * 0.67, x, 0.704, sign * 0.946, 0.058, 0.055, walnut)
    }
    box(0, 1.113, 0, 1.727, 0.678, 1.47, cream)
    for (let i = 0; i < 4; i++) {
      const wide = i % 2 === 0
      place(0, 0, 0, (i * Math.PI) / 2, () => {
        const width = wide ? 1.72 : 1.47,
          depth = wide ? 0.74 : 0.87
        for (let j = -1; j <= 1; j++) {
          windowPane(j * width * 0.307, 1.132, depth, width * 0.26, 0.337, walnut, null, j !== -1)
        }
        for (const sign of [-1, 1]) {
          box(sign * width * 0.499, 1.103, depth, 0.061, 0.68, 0.069, cedar)
        }
        pickets(0, 0.781, wide ? 0.929 : 1.013, wide ? 2.03 : 1.84, 0.198, 0x74513e)
      })
    }
    roof(1.737, 1.475, 1.444, 0.359, cream, slate, 0.184)
    chimney(0.48, -0.323, 1.391, 1.98)
    box(0, 1.535, 0.813, 0.18, 0.175, 0.164, cedar)
    clock(0, 1.548, 0.91, 0.118)
    // Luggage room with a shallow lean-to roof.
    box(1.491, -0.321, -0.062, 1.126, 0.68, 1.264, stone)
    box(1.491, 0.339, -0.062, 1.071, 0.647, 1.216, cedar)
    box(1.491, 0.735, -0.062, 1.279, 0.114, 1.464, slate)
    door(1.492, 0.55, sea)
    pool(-0.285, 0.016, 1.062, 0.572, 0.371)
  })

  // Sample a parcel corner grid. A continuous plinth absorbs the terrain gradient.
  function pad(x, z, yaw, w, d, paint, draw) {
    let low = Infinity,
      high = -Infinity
    for (const u of [-w / 2, 0, w / 2])
      for (const v of [-d / 2, 0, d / 2]) {
        const y = height(x + u * Math.cos(yaw) + v * Math.sin(yaw), z - u * Math.sin(yaw) + v * Math.cos(yaw))
        high = Math.max(high, y)
        low = Math.min(low, y)
      }
    const top = high + 0.063,
      h = top - low + 0.243
    lots.push([x, z, Math.hypot(w, d) * 0.5 + 0.27])
    place(x, top, z, yaw, () => {
      box(0, -h / 2, 0, w, h, d, paint)
      draw()
    })
  }
  function cottage(x, z, yaw, paint, tile, shutters, tall) {
    const w = tall ? 1.55 : 1.34,
      d = tall ? 1.46 : 1.13,
      h = tall ? 1.179 : 0.765
    const front = d / 2
    pad(x, z, yaw, w + 0.102, d + 0.171, stone, () => {
      box(0, h / 2, 0, w, h, d, paint)
      box(0, 0.061, 0, w + 0.04, 0.127, d + 0.041, 0xd3b699)
      door(0, front, shutters)
      for (const sign of [-1, 1]) {
        windowPane(sign * w * 0.304, 0.365, front, 0.19, 0.246, walnut, shutters, sign > 0)
        place((sign * w) / 2, 0, 0, (sign * Math.PI) / 2, () => {
          for (const k of [-1, 1]) {
            windowPane(k * d * 0.213, 0.331, 0, 0.187, 0.248, walnut, shutters, k < 0)
          }
        })
      }
      if (tall) {
        box(0, 0.658, 0, w + 0.05, 0.079, d + 0.05, walnut)
        for (const i of [-1, 0, 1]) windowPane(i * 0.458, 0.92, front, 0.238, 0.281, walnut)
        box(0, 0.681, front + 0.121, w, 0.064, 0.261, cedar)
        pickets(0, 0.707, front + 0.23, w - 0.035, 0.187, cedar, 0.124)
        for (const s of [-1, 1]) planter(s * 0.43, 0.784, front + 0.305, 0.566, 0xe34b55)
      }
      roof(w, d, h, 0.457, cedar, tile)
      windowPane(0, h + 0.182, front, 0.138, 0.131, walnut)
      chimney(w * 0.244, -d * 0.247, h + 0.062, h + 0.565)
    })
  }
  cottage(-12.34, -6.94, 0.35, cream, 0xb7503a, sea, true)
  cottage(-6.646, -6.235, -0.18, 0xffd89a, slate, cedar, false)
  cottage(7.501, -6.19, 0.24, plaster, clay, sea, false)
  cottage(11.701, -6.64, -0.452, 0xf4b66b, slate, clay, true)
  cottage(9.109, -8.39, 0.164, cream, 0xcc693f, 0xa4362c, false)

  pad(-8.955, -7.747, -0.139, 1.621, 2.372, granite, () => {
    box(0, 0.504, -0.19, 1.47, 1.008, 1.724, cream)
    place(0, 0, -0.19, 0, () => roof(1.47, 1.724, 1.004, 0.519, cream, slate))
    for (const side of [-1, 1]) {
      place(side * 0.734, 0, -0.19, (side * Math.PI) / 2, () => {
        for (const x of [-0.52, 0, 0.52]) windowPane(x, 0.551, 0, 0.178, 0.474, 0xaf8260)
      })
    }
    box(0, 0.877, 0.76, 0.601, 1.754, 0.666, 0xffe9bf)
    door(0, 1.089, walnut)
    clock(0, 1.294, 1.099, 0.174)
    box(0, 1.73, 0.76, 0.69, 0.106, 0.72, walnut)
    box(0, 1.934, 0.76, 0.433, 0.375, 0.449, smoke)
    for (const dx of [-0.262, 0.262])
      for (const dz of [-0.277, 0.277]) {
        box(dx, 1.918, 0.76 + dz, 0.078, 0.405, 0.09, 0xd9b687)
      }
    box(0, 2.126, 0.76, 0.696, 0.086, 0.74, walnut)
    stamp(spire, 0, 2.547, 0.76, 0.561, 0.752, 0.561, 0x388380)
    rod(0, 2.897, 0.76, 0.023, 0.276, ochre)
    rod(0, 3.009, 0.76, 0.05, 0.075, ochre)
  })

  // Narrow footpaths drape over the parent terrain. Each sample reserves a small
  // vegetation-free disk, so the remaining meadow can still be densely planted.
  function footpath(points, width) {
    const normals = points.slice(1).map(([x, z], i) => {
      const dx = x - points[i][0],
        dz = z - points[i][1],
        n = Math.hypot(dx, dz)
      return [dz / n, -dx / n]
    })
    // Intersect parallel edge lines at the bend so the tread has no gaps.
    const edges = points.map((_, i) => {
      const a = normals[Math.max(0, i - 1)]
      const b = normals[Math.min(normals.length - 1, i)]
      const span = width / (2 * (1 + a[0] * b[0] + a[1] * b[1]))
      return [(a[0] + b[0]) * span, (a[1] + b[1]) * span]
    })
    for (let i = 0; i < points.length - 1; i++) {
      const [x0, z0] = points[i],
        [x1, z1] = points[i + 1]
      const dx = x1 - x0,
        dz = z1 - z0,
        len = Math.hypot(dx, dz)
      const count = Math.ceil(len / 0.255)
      const side = (t, f) => {
        const x = x0 + t * dx + f * ((1 - t) * edges[i][0] + t * edges[i + 1][0])
        const z = z0 + t * dz + f * ((1 - t) * edges[i][1] + t * edges[i + 1][1])
        return [x, height(x, z) + 0.033, z]
      }
      for (let k = 0; k < count; k++) {
        const t = k / count,
          next = (k + 1) / count
        const a = side(t, -1),
          b = side(t, 1),
          c = side(next, -1),
          d = side(next, 1)
        const shade = k % 5 ? 0xd5b688 : 0xd2b385
        triangle(a, c, b, shade)
        triangle(c, d, b, shade)
        if (!(k % 2)) lots.push([x0 + t * dx, z0 + t * dz, 0.412 + width * 0.5])
      }
    }
  }
  footpath(
    [
      [-12.65, -3.13],
      [-12.73, -4.88],
      [-12, -5.72],
      [-11.89, -6.41],
    ],
    0.439
  )
  footpath(
    [
      [-12.33, -5.292],
      [-9.195, -5.725],
      [-7.694, -5.003],
      [-6.838, -5.226],
      [-6.685, -5.981],
    ],
    0.366
  )
  footpath(
    [
      [-9.195, -5.725],
      [-9.14, -6.676],
    ],
    0.478
  )
  footpath(
    [
      [8.758, -3.14],
      [8.611, -4.846],
      [9.308, -6.663],
      [9.204, -7.972],
    ],
    0.479
  )
  footpath(
    [
      [8.662, -5.025],
      [7.654, -5.292],
      [7.573, -5.821],
    ],
    0.356
  )
  footpath(
    [
      [8.765, -5.25],
      [10.166, -5.151],
      [11.159, -5.511],
      [11.481, -6.166],
    ],
    0.381
  )

  // A tiny foreground rest stop keeps the opposite bank quiet and the line visible.
  pad(-6.98, 5.25, 0.423, 1.923, 1.267, 0xaf8557, () => {
    for (let i = 0; i < 9; i++) box((i - 4) * 0.211, 0.019, 0, 0.204, 0.042, 1.26, 0xc79862)
    pickets(0, 0.044, 0.61, 1.908, 0.236, walnut, 0.36)
    for (const dir of [-1, 1]) {
      bench(-0.183, 0.044, dir * 0.272, false, 0.844)
      box(-0.18 + dir * 0.326, 0.158, 0, 0.064, 0.236, 0.21, walnut)
    }
    box(-0.18, 0.274, 0, 0.961, 0.057, 0.293, cedar)
    rod(0.603, 0.481, -0.078, 0.026, 0.89, walnut)
    for (let i = 0; i < 8; i++) {
      const edge = j => [
        0.603 + 0.443 * Math.sin((j * Math.PI) / 4),
        0.802,
        -0.078 + 0.443 * Math.cos((j * Math.PI) / 4),
      ]
      triangle([0.603, 0.998, -0.078], edge(i), edge(i + 1), i % 2 ? cream : 0xd67745)
    }
  })

  for (const [material, data] of batches) {
    const geometry = new THREE.BufferGeometry()
    geometry.setAttribute('position', new THREE.Float32BufferAttribute(data.positions, 3))
    geometry.setAttribute('color', new THREE.Float32BufferAttribute(data.colors, 3))
    geometry.computeVertexNormals()
    geometry.computeBoundingSphere()
    const mesh = new THREE.Mesh(geometry, material)
    mesh.name =
      material === shell
        ? 'Buildings & platforms'
        : material === panes
          ? 'Windows'
          : material === lamps
            ? 'Platform fixtures'
            : 'Warm pavement'
    mesh.castShadow = mesh.receiveShadow = material === shell
    group.add(mesh)
  }
  for (const shape of [cube, post, disk, spire]) shape.dispose()
  const cold = new THREE.Color(0x658491),
    warm = new THREE.Color(0xffbd62)
  const unlit = new THREE.Color(0xecdfc2),
    lit = new THREE.Color(0xfff1cd)
  function setNight(t) {
    const f = THREE.MathUtils.clamp(t, 0, 1)
    panes.color.lerpColors(cold, warm, f)
    lamps.color.lerpColors(unlit, lit, f).multiplyScalar(1 + f * 0.55)
    spill.opacity = f * 0.575
    spill.visible = f > 0.01
  }
  setNight(0)
  return { group, lots, setNight }
}
