import { after, test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { Box3 } from 'three'
import { createEngine, indexOf, supervised, walk } from '../web/engine.js'
import { MAST, POST, carPose, direction, interpolate, positionsFor } from '../web/kinematics.js'
import { makeTrain } from '../web/rolling-stock.js'
import { aspectOf } from '../web/signals.js'

const engine = createEngine(readFileSync(new URL('../build/switchyard.wasm', import.meta.url)))
after(() => engine.dispose())

// The four liveries share the same mesh. Include the couplers and gangways
// in the envelope when testing against other trains and fixed installations.
const { cars, pitch } = makeTrain(0)
const envelope = cars.map(car => {
  const { min, max } = new Box3().setFromObject(car, true)
  return [Math.max(-min.x, max.x), Math.max(-min.z, max.z)]
})

function box({ x, z, yaw }, halfLength, halfWidth) {
  const c = Math.cos(yaw),
    s = Math.sin(yaw)
  return {
    x,
    z,
    halfLength,
    halfWidth,
    axes: [
      [c, -s],
      [s, c],
    ],
  }
}

const fixtures = [-1, 1].flatMap(side => [
  box({ x: side * MAST.x, z: -side * MAST.z, yaw: side * 0.27 }, MAST.width / 2, MAST.width / 2),
  ...[-1, 1].map(sign => box({ x: side * POST.x, z: sign * POST.z, yaw: 0 }, POST.width / 2, POST.width / 2)),
])

function radius(rect, x, z) {
  const [[u, v], [w, h]] = rect.axes
  return rect.halfLength * Math.abs(u * x + v * z) + rect.halfWidth * Math.abs(w * x + h * z)
}

// Separating-axis test in the rail plane. At least one of the four edge
// normals must separate the two rotating rectangles.
function separated(a, b) {
  const dx = a.x - b.x,
    dz = a.z - b.z
  for (const axes of [a.axes, b.axes]) {
    for (const [x, z] of axes) {
      if (Math.abs(dx * x + dz * z) > radius(a, x, z) + radius(b, x, z)) return true
    }
  }
  return false
}

function consist(center, train) {
  return envelope.map(([length, width], i) =>
    box(carPose(center, direction(train), (1 - i) * pitch), length, width)
  )
}

// A phase vector fixes every train's position, regardless of the policy.
function distinctTransitions() {
  const moves = new Map()
  for (let n = 2; n <= 4; n++) {
    for (let mask = 0; mask < 8; mask++) {
      const model = engine.analyze(n, mask),
        rows = indexOf(model)
      for (const from of model.states)
        for (const id of from.next) {
          if (id >= 0) moves.set(`${n}/${from.id}/${id}`, [from, rows.get(id)])
        }
    }
  }
  return moves
}

function checkFrame(fleet, label) {
  for (const [i, train] of fleet.entries()) {
    for (const car of train) {
      for (const object of fixtures) {
        if (!separated(car, object)) {
          assert.fail(`Train ${i} clips a fixture at ${object.x},${object.z} on ${label}`)
        }
      }
      // Connected cars share flexible gangways. Test different trains.
      for (let j = i + 1; j < fleet.length; j++)
        for (const other of fleet[j]) {
          if (!separated(car, other)) assert.fail(`Trains ${i} and ${j} overlap on ${label}`)
        }
    }
  }
}

test('animated car envelopes clear other trains, signals and boundary posts', () => {
  const moves = distinctTransitions()
  assert.equal(moves.size, 1094, 'distinct phase transitions across the 24 configurations')
  for (const [from, to] of moves.values()) {
    const a = positionsFor(from),
      b = positionsFor(to)
    // The old waiting position clipped a passing cab mid-turnout in
    // [5,3] -> [6,3]. Sampling only the two endpoints missed that defect.
    for (let frame = 0; frame <= 32; frame++) {
      const fleet = interpolate(a, b, frame / 32).map(consist)
      checkFrame(fleet, `[${from.phase}] -> [${to.phase}] at ${frame}/32`)
    }
  }
})

test('both approach signals respect the guard even after a stale grant', () => {
  const raw = engine.analyze(2, 1)
  const protectedGraph = indexOf(supervised(raw))
  const aspects = state => [aspectOf(state, 0), aspectOf(state, 1)]
  assert.deepEqual(aspects(raw.states[0]), ['yellow', 'yellow'])
  for (const row of raw.states.filter(r => r.status !== 'open')) {
    assert.deepEqual(aspects(row), ['red', 'red'])
  }
  for (const inbound of [0, 1]) {
    const row = raw.states.find(r => r.phase[inbound] === 3 && r.phase[1 - inbound] === 4)
    assert.equal(aspectOf(row, inbound), 'green')
    assert.deepEqual(aspects(protectedGraph.get(row.id)), ['red', 'red'])
  }
})

test('the incoming cab crosses the block boundary in the early-release replay', () => {
  const raw = engine.analyze(2, 4)
  const path = walk(raw, raw.trace)
  const incoming = raw.trace.at(-1)
  const cab = cars[0].clone()
  function noseDistance(state) {
    const center = positionsFor(state)[incoming],
      dir = direction(incoming)
    const pose = carPose(center, dir, pitch)
    cab.position.set(pose.x, 0, pose.z)
    cab.rotation.y = pose.yaw
    const { min, max } = new Box3().setFromObject(cab, true)
    return dir === 1 ? -max.x : min.x
  }
  assert.ok(noseDistance(path.at(-2)) > POST.x)
  assert.ok(noseDistance(path.at(-1)) < POST.x)
})
