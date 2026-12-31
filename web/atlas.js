// Every legal event increments exactly one phase. Level d therefore means
// exactly d dispatches on every route into a node, even after paths merge.
const INK = '#122931',
  SLATE = '#8caebb',
  PAPER = '#fff3d5'
const COLORS = { open: SLATE, complete: '#63e8bf', conflict: '#ff786b', deadlock: '#ffc464' }
const TRAINS = ['B1', 'R2', 'Y3', 'V4']
const PHASES = ['Queued', 'Requested', 'Checked', 'Authorized', 'On bridge', 'Nose out', 'Clear']
const number = new Intl.NumberFormat('en-US')
const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v))
const two = n => String(n).padStart(2, '0')
let serial = 0

function orderGraph(report) {
  const levels = Array.from({ length: 6 * report.trains + 1 }, () => [])
  const nodes = new Map()
  for (const state of report.states) {
    const depth = state.phase.reduce((sum, p) => sum + p, 0)
    const node = { state, depth, prev: [], next: [], rank: 0 }
    nodes.set(state.id, node)
    levels[depth].push(node)
  }
  for (const a of nodes.values()) {
    for (const key of a.state.next) {
      if (key < 0) continue
      const b = nodes.get(key)
      a.next.push(b)
      b.prev.push(a)
    }
  }

  // Start with the two directions on opposite sides of the centreline.
  // Swapping two adjacent vertices only changes intersections between
  // their incident edges. Accept strictly fewer crossings, keeping the
  // layout deterministic and independent of the selected witness.
  for (const row of levels) {
    const balance = ({
      state: {
        phase: [a, b, c = 0, d = 0],
      },
    }) => (b - a) * 8 + d - c
    row.sort((a, b) => balance(a) - balance(b) || a.state.id - b.state.id)
    row.forEach((node, rank) => {
      node.rank = rank
    })
  }
  function crossings(a, b) {
    let gain = 0
    for (const u of a) for (const v of b) gain += Math.sign(u.rank - v.rank)
    return gain
  }
  let changed
  do {
    changed = false
    for (const row of levels)
      for (let i = 1; i < row.length; i++) {
        const a = row[i - 1],
          b = row[i]
        if (crossings(a.prev, b.prev) + crossings(a.next, b.next) <= 0) continue
        row[i - 1] = b
        row[i] = a
        a.rank = i
        b.rank = i - 1
        changed = true
      }
  } while (changed)
  return { levels, nodes, rows: Math.max(...levels.map(row => row.length)) }
}

// Slightly separated tangents prevent the lines at splits and merges
// from running along one another. All edges point to the next column.
function route(a, b) {
  const dx = (b.x - a.x) * 0.38,
    dy = (b.y - a.y) * 0.14
  return `M${a.x} ${a.y}C${a.x + dx} ${a.y + dy} ${b.x - dx} ${b.y - dy} ${b.x} ${b.y}`
}

function describe(s) {
  const phases = s.phase.map((p, i) => `${TRAINS[i]} ${PHASES[p]}`).join(', ')
  const totals =
    s.status === 'open'
      ? `. Remaining schedules, ${s.success} clear, ${s.failure} conflict, ${s.stuck} deadlocked`
      : ''
  return `State ${s.id}, ${s.status}. ${phases}${totals}.`
}

const MARKS = {
  open: `<circle r="1" fill="${INK}" stroke="${SLATE}" vector-effect="non-scaling-stroke"/>`,
  conflict: '<path d="M0-1.4L1.4 0 0 1.4-1.4 0Z"/><path d="M-.39-.39L.39.39M.39-.39L-.39.39"/>',
  deadlock:
    '<rect x="-1.05" y="-1.05" width="2.1" height="2.1" rx=".25"/><path d="M-.28-.44V.44M.28-.44V.44"/>',
  complete: '<circle r="1.2"/><path d="M-.53-.02L-.13.38.54-.37"/>',
}

const STYLE = `
.sy-atlas{position:relative;overflow:hidden;isolation:isolate;width:100%;height:100%;box-sizing:border-box;
  background:${INK};color:#d5e5e5;user-select:none;-webkit-user-select:none;
  font:500 12px/1.25 system-ui,sans-serif;--mono:ui-monospace,"Cascadia Mono",Consolas,monospace}
.sy-atlas svg{display:block;overflow:hidden;stroke:none;fill:none}
.sy-atlas .at-axis,.sy-atlas .at-plot{width:100%}
.sy-atlas .at-axis{height:27px;border-bottom:1px solid #2f4751;box-sizing:border-box}
.sy-atlas .at-axis text{fill:#90aeba;font:11px var(--mono);text-anchor:middle}
.sy-atlas .at-axis .at-current{fill:${PAPER};font-weight:700}
.sy-atlas .at-plot{height:calc(100% - 65px);cursor:grab;touch-action:none;outline:none}
.sy-atlas .at-plot:focus-visible{outline:2px solid #7de3f4;outline-offset:-2px}
.sy-atlas .at-dot{transform:scale(var(--r))}
.sy-atlas .at-dot>:nth-child(2){stroke:${INK};stroke-width:.32;stroke-linecap:round;fill:none}
.sy-atlas .at-open{stroke-width:var(--hair)}
.sy-atlas .at-route .at-open>*{fill:${PAPER};stroke:${PAPER}}
.sy-atlas .at-near .at-open>*{stroke:#89efff;stroke-width:1.8px}
.sy-atlas .at-id{display:none;text-anchor:middle;fill:#dcf2f5;font:600 var(--label) var(--mono)}
.sy-atlas .at-detail .at-id{display:block}
.sy-atlas .at-route .at-id{fill:${INK}}
.sy-atlas .at-footer{display:flex;align-items:center;gap:4px;padding:0 8px;height:38px}
.sy-atlas .at-hint{margin-right:auto;color:#a2bdc6;font-size:12px}
.sy-atlas .at-zoom{color:#bbd0d6;font:12px var(--mono);text-align:center;min-width:40px}
.sy-atlas button{display:grid;place-items:center;width:30px;height:30px;padding:0;border:1px solid #44616b;
  background:#203b45;color:#e0eeef;box-shadow:none;border-radius:6px;cursor:pointer;touch-action:manipulation}
.sy-atlas button svg{width:17px;height:17px;stroke:currentColor;stroke-linecap:round;stroke-width:1.6}
.sy-atlas button:hover{background:#36525d}
.sy-atlas button:focus-visible{outline:2px solid #89efff;outline-offset:1px}
.sy-atlas button:disabled{opacity:.5;cursor:default}
.sy-atlas .at-tip{position:absolute;pointer-events:none;box-sizing:border-box;padding:10px;
  background:#0b2028;border:1px solid #607e88;border-radius:9px;box-shadow:0 5px 18px #0005;
  text-align:left;font-size:12px;line-height:1.45;color:#dae9ec}
.sy-atlas .at-tip div{display:flex;align-items:center;justify-content:space-between;gap:4px}
.sy-atlas .at-tip div:first-child{border-bottom:1px solid #324854;padding-bottom:5px;margin-bottom:5px}
.sy-atlas .at-tip b{font:600 12px var(--mono);color:white}
.sy-atlas .at-counts{display:block;border-top:1px solid #324854;margin-top:5px;padding-top:5px}
.sy-atlas .at-tip.at-compact{padding:7px;line-height:1.25}
.sy-atlas .at-compact div:first-child{margin-bottom:3px;padding-bottom:3px}
.sy-atlas .at-compact .at-counts{margin-top:3px;padding-top:3px}
`

function shell() {
  const root = document.createElement('div')
  root.className = 'sy-atlas'
  root.innerHTML = `<style>${STYLE}</style>
    <svg class="at-axis" aria-hidden="true"></svg>
    <svg class="at-plot" role="listbox" tabindex="0" aria-label="Reachable states. Use arrows to navigate and Enter to choose. Plus and minus zoom. Zero fits the graph.">
      <path class="at-grid" stroke="#30505a" stroke-dasharray="1 5" stroke-linecap="round"/>
      <path class="at-beam" stroke="#fff3d5" opacity=".28" stroke-dasharray="3 4"/>
      <g class="at-world">
        <path class="at-edges" stroke="#618592" opacity=".69" vector-effect="non-scaling-stroke"/>
        <path class="at-links" stroke="#8eeaff" stroke-width="2" vector-effect="non-scaling-stroke"/>
        <path class="at-bed" stroke="${INK}" stroke-linecap="round" vector-effect="non-scaling-stroke"/>
        <path class="at-trace" stroke="${PAPER}" stroke-linecap="round" vector-effect="non-scaling-stroke"/>
        <g class="at-nodes"></g>
        <circle class="at-selected" stroke="${PAPER}" vector-effect="non-scaling-stroke"/>
        <circle class="at-cursor" stroke="#89efff" stroke-width="1.8" vector-effect="non-scaling-stroke" visibility="hidden"/>
      </g>
    </svg>
    <div class="at-footer">
      <span class="at-hint"></span>
      <button type="button" title="Zoom out (−)" aria-label="Zoom out"><svg viewBox="0 0 20 20"><path d="M4 10H16"/></svg></button>
      <span class="at-zoom">100%</span>
      <button type="button" title="Zoom in (+)" aria-label="Zoom in"><svg viewBox="0 0 20 20"><path d="M4 10H16M10 4V16"/></svg></button>
      <button type="button" title="Fit entire graph (0)" aria-label="Fit entire graph"><svg viewBox="0 0 20 20"><path d="M4 8V4H8M12 4H16V8M16 12V16H12M8 16H4V12"/></svg></button>
    </div>
    <div class="at-tip" aria-hidden="true" hidden></div>`
  return root
}

function tooltip(tip, s) {
  const row = (name, value, color) => {
    const line = document.createElement('div')
    const label = document.createElement('span'),
      field = document.createElement('b')
    label.textContent = name
    field.textContent = value
    if (color) field.style.color = color
    line.append(label, field)
    tip.append(line)
  }
  tip.replaceChildren()
  row(`#${s.id}`, s.status.toUpperCase(), COLORS[s.status])
  s.phase.forEach((p, i) => row(TRAINS[i], PHASES[p]))
  if (s.status !== 'open') return
  const caption = document.createElement('span')
  caption.className = 'at-counts'
  caption.textContent = 'Schedules ahead'
  tip.append(caption)
  row('Clear', number.format(s.success), COLORS.complete)
  row('Conflict', number.format(s.failure), COLORS.conflict)
  row('Stuck', number.format(s.stuck), COLORS.deadlock)
}

export function createAtlas(host, onChoose) {
  const root = shell()
  host.append(root)
  const uid = `at-${++serial}-`
  const part = name => root.querySelector('.at-' + name)
  const plot = part('plot'),
    world = part('world'),
    tip = part('tip')
  const [minus, plus, fit] = root.querySelectorAll('button')
  const pointers = new Map()
  const maxZoom = 10
  let report, levels, nodes, rows, trace, selected, cursor, hovered
  let width = 0,
    height = 0,
    spacing,
    dx,
    baseRadius,
    radius
  let scale = 1,
    tx = 0,
    ty = 0,
    dragged = false,
    origin
  const sx = node => node.x * scale + tx
  const sy = node => node.y * scale + ty

  function build() {
    part('nodes').innerHTML = Array.from(nodes.values(), ({ state: s }) => {
      const label = s.status === 'open' ? `<text class="at-id" dy=".34em">${s.id}</text>` : ''
      return `<g id="${uid}${s.id}" role="option" aria-label="${describe(s)}" aria-selected="false">
        <g class="at-dot at-${s.status}" fill="${COLORS[s.status]}">${MARKS[s.status]}</g>${label}</g>`
    }).join('')
    for (const item of part('nodes').children) {
      const node = nodes.get(Number(item.id.slice(uid.length)))
      node.element = item
    }
  }

  function position() {
    const pad = width < 480 ? 19 : 38
    dx = (width - 2 * pad) / (levels.length - 1)
    const dy = (height - 38) / (rows - 1)
    spacing = Math.max(2, Math.min(dx, dy))
    baseRadius = clamp(spacing * 0.242, 1.4, 7.1)
    for (const row of levels) {
      const gap = dy * Math.pow((rows - 1) / Math.max(1, row.length - 1), 0.45)
      for (const n of row) {
        n.x = pad + n.depth * dx
        n.y = height / 2 + (n.rank - (row.length - 1) / 2) * gap
        n.element.setAttribute('transform', `translate(${n.x} ${n.y})`)
      }
    }
    part('edges').setAttribute(
      'd',
      Array.from(nodes.values(), a => a.next.map(b => route(a, b)).join('')).join('')
    )
  }

  function highlight() {
    const active = new Set(trace)
    let path = ''
    for (let i = 1; i < trace.length; i++) {
      if (trace[i - 1].next.includes(trace[i])) path += route(trace[i - 1], trace[i])
    }
    part('trace').setAttribute('d', path)
    part('bed').setAttribute('d', path)
    for (const node of nodes.values()) node.element.classList.toggle('at-route', active.has(node))
    selected.element.setAttribute('aria-selected', 'true')
    plot.setAttribute('aria-activedescendant', cursor.element.id)
  }

  function grid() {
    const stride = [1, 2, 3, 4, 6, 12].find(n => dx * scale * n >= 24)
    let marks = '',
      labels = ''
    for (const [i, row] of levels.entries()) {
      const x = sx(row[0])
      if (x < -1 || x > width + 1) continue
      marks += `M${x} 0V${height}`
      const here = selected.depth === i
      if (!here && (i % stride || Math.abs(x - sx(selected)) < 21)) continue
      if (x < 9 || x > width - 9) continue
      labels += `<text x="${x}" y="18" class="${here ? 'at-current' : ''}">${two(i)}</text>`
    }
    part('axis').innerHTML = labels
    part('grid').setAttribute('d', marks)
    part('beam').setAttribute('d', `M${sx(selected)} 0V${sy(selected)}`)
  }

  function ring(element, node, extent) {
    element.setAttribute('cx', node.x)
    element.setAttribute('cy', node.y)
    element.setAttribute('r', extent / scale)
  }

  function paint() {
    if (!width || !height || !nodes) return
    tx = clamp(tx, width * (1 - scale), 0)
    ty = clamp(ty, height * (1 - scale), 0)
    world.setAttribute('transform', `translate(${tx} ${ty}) scale(${scale})`)
    const large = spacing * scale >= 52 && scale > 1.48
    radius = large ? 17 : Math.min(10, baseRadius * Math.pow(scale, 0.82))
    world.style.setProperty('--r', radius / scale)
    world.style.setProperty('--label', `${11 / scale}px`)
    world.style.setProperty('--hair', `${clamp(radius * 0.38, 1, 1.8)}px`)
    world.classList.toggle('at-detail', large)
    const line = clamp(radius * 0.65, 1.6, 4)
    part('edges').setAttribute('stroke-width', clamp(radius * 0.28, 0.8, 1.7))
    part('trace').setAttribute('stroke-width', line)
    part('bed').setAttribute('stroke-width', line + Math.min(4, radius * 0.75))
    const border = clamp(radius * 0.47, 1.3, 2.3)
    part('selected').setAttribute('stroke-width', border)
    ring(part('selected'), selected, radius * 1.32 + Math.min(4.5, radius * 0.83))
    grid()
    part('zoom').textContent = Math.round(scale * 100) + '%'
    minus.disabled = fit.disabled = scale === 1
    plus.disabled = scale === maxZoom
    part('hint').textContent =
      width < 350
        ? 'Step →'
        : width < 540
          ? 'Step →  ·  Drag to pan'
          : 'Dispatch step →     ·     Drag to pan     ·     Scroll or pinch to zoom'
  }

  function inspect(node) {
    if (hovered === node) return
    if (hovered) {
      for (const n of [...hovered.prev, ...hovered.next]) n.element.classList.remove('at-near')
    }
    hovered = node
    plot.style.cursor = node ? 'pointer' : 'grab'
    tip.hidden = !node
    part('cursor').setAttribute('visibility', node ? 'visible' : 'hidden')
    part('links').setAttribute(
      'd',
      node ? node.prev.map(a => route(a, node)).join('') + node.next.map(b => route(node, b)).join('') : ''
    )
    if (!node) return
    for (const n of [...node.prev, ...node.next]) n.element.classList.add('at-near')
    ring(part('cursor'), node, radius * 1.32 + (node === selected ? 7 : 3))
    tooltip(tip, node.state)
    // SVG elements have no offsetTop. Keep this in the host's unscaled
    // coordinate system even during an outer dialog's opening animation.
    const top = root.clientHeight - height - part('footer').offsetHeight
    const x = sx(node)
    const right = x < width / 2
    const gap = Math.min(17 + radius, Math.max(9, Math.max(x, width - x) - 144))
    const w = clamp(Math.max(x, width - x) - gap - 6, 138, 191)
    tip.classList.toggle('at-compact', height < 213)
    tip.style.width = w + 'px'
    tip.style.left = clamp(right ? x + gap : x - gap - w, 6, width - w - 6) + 'px'
    const room = height - tip.offsetHeight
    const inset = Math.min(4, room / 2)
    tip.style.top = top + clamp(sy(node) - tip.offsetHeight / 2, inset, room - inset) + 'px'
  }

  function resize(force) {
    const w = plot.clientWidth,
      h = plot.clientHeight
    if (!nodes || w < 60 || h < 45 || (!force && w === width && h === height)) return
    inspect(null)
    tx *= w / (width || w)
    ty *= h / (height || h)
    width = w
    height = h
    position()
    highlight()
    paint()
  }

  function draw(frame) {
    const rebuild = frame.report !== report
    inspect(null)
    if (rebuild) {
      report = frame.report
      ;({ levels, nodes, rows } = orderGraph(report))
      // If the dialog is hidden, invalidate the old dimensions so a
      // same-size reopening still projects the newly constructed graph.
      width = height = 0
      scale = 1
      tx = ty = 0
      build()
    }
    trace = frame.keys.map(k => nodes.get(k)).filter(Boolean)
    selected?.element.setAttribute('aria-selected', 'false')
    selected = cursor = nodes.get(frame.current) || nodes.get(0)
    if (rebuild) resize(true)
    else {
      highlight()
      paint()
    }
  }

  function transform(target, from, to = from) {
    inspect(null)
    const k = clamp(target, 1, maxZoom)
    tx = to.x - ((from.x - tx) * k) / scale
    ty = to.y - ((from.y - ty) * k) / scale
    scale = k
    paint()
  }

  function zoom(factor) {
    const focus =
      cursor && sx(cursor) >= 0 && sx(cursor) <= width && sy(cursor) >= 0 && sy(cursor) <= height
        ? { x: sx(cursor), y: sy(cursor) }
        : { x: width / 2, y: height / 2 }
    transform(scale * factor, focus)
  }

  function point(e) {
    const rect = plot.getBoundingClientRect()
    return {
      x: ((e.clientX - rect.left) * width) / rect.width,
      y: ((e.clientY - rect.top) * height) / rect.height,
    }
  }

  function nearest(p, touch = false) {
    if (!levels) return null
    const depth = Math.round((p.x - sx(levels[0][0])) / (dx * scale))
    let best = null,
      limit = Math.max(touch ? 21 : 10, radius * 1.43)
    for (const node of levels[depth] || []) {
      const distance = Math.hypot(p.x - sx(node), p.y - sy(node))
      if (distance <= limit) {
        best = node
        limit = distance
      }
    }
    return best
  }

  const midpoint = (p, q) => ({ x: (p.x + q.x) / 2, y: (p.y + q.y) / 2 })
  const distance = (p, q) => Math.max(1, Math.hypot(p.x - q.x, p.y - q.y))

  plot.addEventListener('pointerdown', e => {
    if (e.button !== 0 || pointers.size >= 2 || !nodes) return
    inspect(null)
    plot.setPointerCapture(e.pointerId)
    pointers.set(e.pointerId, point(e))
    dragged = pointers.size > 1
    origin = point(e)
  })

  plot.addEventListener('pointermove', e => {
    const to = point(e)
    if (!pointers.size) {
      if (e.pointerType !== 'touch') inspect(nearest(to))
      return
    }
    const from = pointers.get(e.pointerId)
    if (!from) return
    if (!dragged && distance(origin, to) < 4) return
    dragged = true
    pointers.set(e.pointerId, to)
    if (pointers.size === 1) transform(scale, from, to)
    else {
      const [a, b] = pointers.values(),
        fixed = a === to ? b : a
      transform(
        (scale * distance(to, fixed)) / distance(from, fixed),
        midpoint(from, fixed),
        midpoint(to, fixed)
      )
    }
    plot.style.cursor = 'grabbing'
  })

  plot.addEventListener('pointerup', e => {
    if (!pointers.delete(e.pointerId) || pointers.size) return
    plot.style.cursor = 'grab'
    if (dragged) return
    const node = nearest(point(e), e.pointerType === 'touch')
    if (!node) return
    cursor = node
    plot.setAttribute('aria-activedescendant', node.element.id)
    onChoose(node.state.id)
  })
  plot.addEventListener('lostpointercapture', e => {
    if (pointers.delete(e.pointerId)) plot.style.cursor = 'grab'
  })
  plot.addEventListener('pointerleave', () => {
    if (!pointers.size) inspect(null)
  })

  plot.addEventListener(
    'wheel',
    e => {
      if (!nodes || e.ctrlKey || e.metaKey) return
      e.preventDefault()
      const delta = e.deltaY * [1, 16, height][e.deltaMode]
      transform(scale * Math.exp(clamp(-delta * 0.002, -0.5, 0.5)), point(e))
    },
    { passive: false }
  )
  minus.addEventListener('click', () => zoom(1 / 1.6))
  plus.addEventListener('click', () => zoom(1.6))
  fit.addEventListener('click', () => zoom(0))

  plot.addEventListener('blur', () => inspect(null))
  plot.addEventListener('keydown', e => {
    if (e.metaKey || e.ctrlKey || e.altKey || !cursor) return
    let next
    const horizontal = dir => {
      const linked = dir === 1 ? cursor.next : cursor.prev
      const candidates = linked.length ? linked : levels[cursor.depth + dir]
      return candidates?.reduce((a, b) => (Math.abs(a.y - cursor.y) <= Math.abs(b.y - cursor.y) ? a : b))
    }
    switch (e.key) {
      case 'ArrowUp':
        next = levels[cursor.depth][cursor.rank - 1]
        break
      case 'ArrowDown':
        next = levels[cursor.depth][cursor.rank + 1]
        break
      case 'ArrowLeft':
        next = horizontal(-1)
        break
      case 'ArrowRight':
        next = horizontal(1)
        break
      case 'Home':
        next = levels[0][0]
        break
      case 'End':
        next = levels.at(-1)[0]
        break
      case 'Enter':
      case ' ':
        onChoose(cursor.state.id)
        break
      case '=':
      case '+':
        zoom(1.6)
        break
      case '-':
        zoom(1 / 1.6)
        break
      case '0':
        zoom(0)
        break
      default:
        return
    }
    e.preventDefault()
    e.stopPropagation()
    if (!next) return
    cursor = next
    plot.setAttribute('aria-activedescendant', cursor.element.id)
    const from = { x: sx(cursor), y: sy(cursor) }
    const to = { x: clamp(from.x, 32, width - 32), y: clamp(from.y, 32, height - 32) }
    transform(scale, from, to)
    inspect(cursor)
  })

  const observer = new ResizeObserver(() => resize(false))
  observer.observe(plot)
  return {
    draw,
    destroy() {
      observer.disconnect()
      pointers.clear()
      root.remove()
    },
  }
}
