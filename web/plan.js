import { aspectOf } from './signals.js'

// The interlocking supplies the state. The mimic only projects that state and
// the same animated train coordinates as the perspective view.
const INK = '#112431',
  WHITE = '#edf7f4',
  MUTED = '#9ab3bf'
const GREEN = '#66f6bc',
  AMBER = '#ffcb64',
  RED = '#ff7958'
const FLEET = [
  ['B1', '#2655df', WHITE],
  ['R2', '#fa522e', '#111b21'],
  ['Y3', '#ffb315', INK],
  ['V4', '#914ed8', '#fff'],
]
const TOE = 124,
  TURN = 240,
  LIMIT = 441,
  PITCH = 116
let instance = 0

function project(world) {
  const x = Math.abs(world)
  // Stretch the shared span and compress the long tracks beyond the points.
  if (x <= 3.9) return (world * TOE) / 3.9
  const distance = x <= 8.5 ? TOE + ((x - 3.9) * (TURN - TOE)) / 4.6 : TURN + (x - 8.5) * 22
  return Math.sign(world) * Math.min(LIMIT, distance)
}

function layout(positions, count, gap) {
  const cars = Array.from({ length: count }, (_, id) => ({
    id,
    dir: id % 2 ? -1 : 1,
    x: project(positions[id]),
    y: 0,
  }))
  // Make room for the follower even when both cleared trains are off the
  // model's edge. Distances on a mimic are schematic, order is significant.
  for (const follower of cars.slice(2)) {
    const lead = cars[follower.id - 2],
      d = lead.dir
    lead.x = d * Math.max(lead.x * d, -LIMIT + PITCH)
    follower.x = d * Math.min(follower.x * d, lead.x * d - PITCH)
  }

  // Preserve the train closest to the middle. At a conflict, place the other
  // nose as close as possible without hiding either identifier. Two trains
  // on opposite branches can share an x coordinate once separated vertically.
  const placed = []
  for (const car of [...cars].sort((a, b) => Math.abs(a.x) - Math.abs(b.x))) {
    const side = Math.sign(car.x) || -car.dir
    let distance = Math.abs(car.x)
    for (const other of placed) {
      const past = side * other.x + PITCH
      const needed = 76 - Math.abs(other.y)
      const apart = needed <= 0 ? 0 : TOE + (needed * (TURN - TOE)) / gap
      distance = Math.max(distance, car.dir === other.dir ? past : Math.min(past, apart))
    }
    car.x = side * distance
    car.y = car.dir * gap * Math.max(0, Math.min(1, (distance - TOE) / (TURN - TOE)))
    placed.push(car)
  }
  return cars
}

function train(id, scale) {
  const [name, color, lettering] = FLEET[id],
    dir = id % 2 ? -1 : 1
  const shape =
    'M-42-21 H22 Q30-21 36-15 L45-6 Q50 0 45 6 L36 15 Q30 21 22 21 H-42 Q-48 21-48 15 V-15 Q-48-21-42-21Z'
  const height = Math.min(1.35, scale)
  return `<g data-ref="car${id}" visibility="hidden">
    <g transform="scale(${dir} ${height})">
      <path d="${shape}" fill="${color}" stroke="${INK}" stroke-width="10"/>
      <path data-ref="ring${id}" d="${shape}" fill="none" stroke="${WHITE}" stroke-width="3" transform="scale(1.115 1.22)" visibility="hidden"/>
      <path d="${shape}" fill="none" stroke="#ffffff" stroke-width="1.7" stroke-opacity=".86"/>
      <path d="M-42-16H21 M-42 16H21" stroke="white" stroke-opacity=".46" stroke-width="2"/>
      <path d="M21-14H27L37-4V4L27 14H21L26 4V-4Z" fill="#122c3e"/>
      <path d="M25-11L29-4M29 4L25 11" stroke="#749bac" stroke-width="2"/>
      <path d="M-40-10V10M-36-10V10" stroke="${lettering}" opacity=".5" stroke-width="1.7"/>
      <path d="M37-10L40-7M37 10L40 7" stroke="#fff7ba" stroke-linecap="round" stroke-width="3"/>
    </g>
    <text x="${-8 * dir}" y="${8.4 * height}" fill="${lettering}" font-size="${24 * height}" font-weight="850">${name}</text>
  </g>`
}

function end(side, gap, scale) {
  const west = side < 0,
    key = west ? 'west' : 'east'
  const x = side * 387,
    lamp = side * 271
  const branches = [1, -1]
    .map(dir => {
      const path = `M${side * TOE} 0L${side * TURN} ${dir * gap}H${side * 510}`
      return `<path d="${path}" stroke="${INK}" stroke-width="19"/>
      <path d="${path}" stroke="${dir === side ? '#708b99' : WHITE}" stroke-width="8"/>
      <path data-ref="${key}${dir}" d="M${side * TOE} 0L${side * TURN} ${dir * gap}H${side * 291}" stroke-width="10"/>`
    })
    .join('')
  const lane = west ? 'WESTBOUND' : 'EASTBOUND'
  const baseline = side * (gap + 55) + 5 * scale
  return `<g fill="none" stroke-linejoin="round" stroke-linecap="round">
    ${branches}
    <path d="M${lamp} ${-side * 22}V${-side * (gap - 15)}" stroke="#7692a1" stroke-width="3"/>
    <rect x="${lamp - 16}" y="-29" width="32" height="58" rx="16" fill="#071722" stroke="#698593" stroke-width="2"/>
    <g data-ref="${key}Stop" fill="#ff5e42">
      <circle cx="${lamp}" cy="-13" r="17" opacity=".16"/><circle cx="${lamp}" cy="-13" r="10"/>
    </g>
    <g data-ref="${key}Go" fill="${GREEN}">
      <circle cx="${lamp}" cy="13" r="17" opacity=".16"/><circle cx="${lamp}" cy="13" r="10"/>
    </g>
  </g>
  <text x="${x}" y="${-6 * scale}" fill="${MUTED}" font-size="${16 * scale}" letter-spacing="1.5">${key.toUpperCase()} LOCK</text>
  <text data-ref="${key}Owner" x="${x}" y="${20 * scale}" font-size="${21 * scale}" font-weight="750"></text>
  <g transform="translate(${side * 333} ${baseline})" fill="${MUTED}">
    <text x="${-side * 16 * scale}" font-size="${15 * scale}" letter-spacing="1.3">${lane}</text>
    <path transform="scale(${side * scale} ${scale})" d="M59-5H83M76-12L83-5L76 2" fill="none" stroke="${MUTED}" stroke-width="2.5"/>
  </g>`
}

function diagram(id, height, gap, scale) {
  const label = Math.max(78, gap - 20)
  return `<defs>
    <pattern id="${id}dots" width="23" height="23" patternUnits="userSpaceOnUse">
      <circle cx="11.5" cy="11.5" r="1.15" fill="#92b6c7" opacity=".22"/>
    </pattern>
    <pattern id="${id}flow" width="73" height="182" patternUnits="userSpaceOnUse">
      <rect width="73" height="182" fill="#153644"/>
      <path d="M15 5v32m0 5v6m35 36v56m-30-30v16m45-77v10m-35 95v11" stroke="#255368" stroke-width="2" stroke-linecap="round"/>
    </pattern>
  </defs>
  <rect x="-501" y="${-height / 2}" width="1002" height="${height}" fill="url(#${id}dots)"/>
  <path d="M-69-540C-114-276-41-254-78-77S-54 250-114 540H59C116 260 53 151 88-68S83-338 107-540Z"
    fill="url(#${id}flow)" stroke="#295364" stroke-width="2"/>
  <g font-family="system-ui, sans-serif" font-weight="650" text-anchor="middle">
    ${end(-1, gap, scale)}${end(1, gap, scale)}
    <g fill="none" stroke-linecap="round">
      <path d="M-120-19H120M-120 19H120" stroke="#6c8894" stroke-width="3"/>
      <path d="M-118-15H118M-118 15H118" stroke="#456575" stroke-width="4" stroke-dasharray="2 8"/>
      <path d="M-124 0H124" stroke="${INK}" stroke-width="20"/>
      <path data-ref="span" d="M-124 0H124" stroke-width="9"/>
      <path data-ref="westEnd" d="M-124-13V13" stroke-width="6"/>
      <path data-ref="eastEnd" d="M124-13V13" stroke-width="6"/>
      <path d="M-124-34V${-label}H-112M124-34V${-label}H112" stroke="#73909e" stroke-width="2"/>
    </g>
    <text y="${-label + 5 * scale}" font-size="${16 * scale}" letter-spacing="1.5" fill="${WHITE}">BRIDGE 01</text>
    <text data-ref="block" y="${label + 6 * scale}" font-size="${18 * scale}" letter-spacing=".8" font-weight="800"></text>
    ${FLEET.map((_, i) => train(i, scale)).join('')}
  </g>`
}

function paint(ref, { state, trains, selected }) {
  const describe = bits =>
    FLEET.filter((_, i) => bits & (1 << i))
      .map(([name]) => name)
      .join(' + ')
  const aboard = state.aboard
  for (let i = 0; i < FLEET.length; i++) {
    ref['car' + i].setAttribute('visibility', i < trains ? 'visible' : 'hidden')
    ref['ring' + i].setAttribute('visibility', selected === i && i < trains ? 'visible' : 'hidden')
  }
  const conflict = state.status === 'conflict'
  const unprotected = aboard & ~(state.west & state.east)
  const color = conflict ? RED : unprotected ? AMBER : aboard ? GREEN : WHITE
  ref.span.setAttribute('stroke', color)
  ref.block.setAttribute('fill', color)
  ref.block.textContent = conflict ? 'CONFLICT' : aboard ? describe(aboard) + ' ON SPAN' : 'VACANT'

  for (const key of ['west', 'east']) {
    const bits = state[key],
      start = key === 'west' ? 0 : 1
    const multiple = bits & (bits - 1)
    const alarm = multiple || conflict
    const partial = bits & ~(state.west & state.east)
    const waiting = partial || state.status === 'deadlock' || aboard & ~bits
    const tint = alarm ? RED : waiting ? AMBER : bits ? GREEN : MUTED
    const owner = ref[key + 'Owner']
    owner.textContent = describe(bits) || 'FREE'
    owner.setAttribute('fill', tint)
    ref[key + 'End'].setAttribute('stroke', tint)
    const aspect = aspectOf(state, start)
    const proceed = aspect === 'green'
    ref[key + 'Stop'].setAttribute('fill', aspect === 'yellow' ? AMBER : RED)
    ref[key + 'Stop'].setAttribute('opacity', proceed ? '.18' : '1')
    ref[key + 'Go'].setAttribute('opacity', proceed ? '1' : '.16')
    for (const dir of [1, -1]) {
      const holders = bits & (dir === 1 ? 0b0101 : 0b1010)
      ref[key + dir].setAttribute('stroke', holders ? tint : 'none')
    }
  }
  return `Bridge ${ref.block.textContent.toLowerCase()}. West lock ${ref.westOwner.textContent}. East lock ${ref.eastOwner.textContent}.`
}

export function createPlan(host) {
  const root = document.createElementNS('http://www.w3.org/2000/svg', 'svg')
  const id = 'switchyard-plan-' + ++instance + '-'
  root.setAttribute('role', 'img')
  root.setAttribute('aria-label', 'Railway track diagram')
  root.style.cssText = `display:block;width:100%;height:100%;background:${INK};user-select:none;pointer-events:none`
  host.appendChild(root)
  let frame, ref, gap, width, height, lastState
  const last = []

  function resize() {
    const w = host.clientWidth,
      h = host.clientHeight
    if (!w || !h || (width === w && height === h)) return
    width = w
    height = h
    const units = (1000 * h) / w,
      scale = Math.min(1.85, Math.max(1, 790 / w))
    gap = Math.max(80, Math.min(171, units * 0.197))
    root.setAttribute('viewBox', `-500 ${-units / 2} 1000 ${units}`)
    root.innerHTML = diagram(id, units, gap, scale)
    ref = Object.fromEntries(Array.from(root.querySelectorAll('[data-ref]'), el => [el.dataset.ref, el]))
    lastState = undefined
    last.length = 0
    if (frame) draw(frame)
  }

  function draw(current) {
    frame = current
    if (!ref) return
    const { state, positions, selected, trains, mask } = current
    const key = `${state.id}/${trains}/${mask}/${selected}/${state.next}`
    if (key !== lastState) {
      root.setAttribute('aria-label', paint(ref, current))
      lastState = key
    }
    if (last.length === trains && last.every((x, i) => x === positions[i])) return
    last.length = trains
    for (const { id, x, y } of layout(positions, trains, gap)) {
      ref['car' + id].setAttribute('transform', `translate(${x.toFixed(2)} ${y.toFixed(2)})`)
      last[id] = positions[id]
    }
  }

  const observer = new ResizeObserver(resize)
  observer.observe(host)
  resize()
  return {
    draw,
    destroy() {
      observer.disconnect()
      root.remove()
      frame = ref = null
    },
  }
}
