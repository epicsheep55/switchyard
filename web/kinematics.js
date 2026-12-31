// All three representations (scenery, car transforms and the schematic)
// agree on the rail coordinate. Phase changes come exclusively from Blood.
const clamp = (x, a, b) => Math.min(b, Math.max(a, x))
export const POST = Object.freeze({ x: 4.23, z: 0.64, width: 0.13 })
export const MAST = Object.freeze({ x: 5.32, z: 1.27, width: 0.31 })
export function path(x, side) {
  const t = clamp((Math.abs(x) - 3.9) / 4.6, 0, 1)
  return side * 1.6 * t * t * (3 - 2 * t)
}

// Distance along either siding. Using arc length keeps the coupler gap
// constant through the S curves. Both branches are reflections of each other.
const RESOLUTION = 250,
  START = 3.9,
  END = 8.5
const length = new Float64Array(Math.round((END - START) * RESOLUTION) + 1)
length[0] = START
for (let i = 1; i < length.length; i++) {
  const x = START + i / RESOLUTION
  length[i] = length[i - 1] + Math.hypot(1 / RESOLUTION, path(x, 1) - path(x - 1 / RESOLUTION, 1))
}
const last = length.length - 1

function distance(x) {
  const u = Math.abs(x)
  if (u <= START) return x
  if (u >= END) return Math.sign(x) * (u + length[last] - END)
  const k = (u - START) * RESOLUTION,
    i = Math.min(last - 1, Math.floor(k))
  return Math.sign(x) * (length[i] + (k - i) * (length[i + 1] - length[i]))
}

function abscissa(d) {
  const s = Math.abs(d)
  if (s <= START) return d
  if (s >= length[last]) return Math.sign(d) * (s + END - length[last])
  let a = 0,
    b = last
  while (b - a > 1) {
    const mid = (a + b) >> 1
    if (length[mid] < s) a = mid
    else b = mid
  }
  return Math.sign(d) * (START + (a + (s - length[a]) / (length[b] - length[a])) / RESOLUTION)
}

export const direction = i => (i % 2 ? -1 : 1)

export function carPose(center, direction, offset) {
  const arc = distance(center) + direction * offset
  const front = abscissa(arc + direction * 0.4),
    rear = abscissa(arc - direction * 0.4)
  const zf = path(front, direction),
    zr = path(rear, direction)
  return {
    x: (front + rear) * 0.5,
    z: (zf + zr) * 0.5,
    yaw: -Math.atan2(zf - zr, front - rear),
  }
}

export function positionsFor({ phase }) {
  return phase.map((p, i) => {
    const dir = direction(i)
    if (i >= 2 && phase[i - 2] !== 6) return dir * (p ? -13.65 : -14.17)
    if (p === 6) return dir * (i + 2 < phase.length ? 18.75 : 13.6)
    // Stop the offending cab at the entrance of the protected section. Its
    // boundary lies just outside the deck. A conflict is not a crash model.
    if (p === 4 && phase.includes(5)) return -dir * 6.12
    return dir * [-9.02, -8.43, -7.94, -7.25, -2.39, 1.65][p]
  })
}

export function interpolate(from, to, t) {
  const u = clamp(t, 0, 1)
  const eased = u * u * (3 - 2 * u)
  return from.map((x, i) => abscissa(distance(x) + (distance(to[i]) - distance(x)) * eased))
}
