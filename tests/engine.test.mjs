import assert from 'node:assert/strict'
import { test } from 'node:test'
import { Vector3 } from 'three'
import { focusRing, stationRings } from '../src/constants.ts'
import { createDrive, nozzle, nozzleAxis, mountPitch, solveNozzle } from '../src/components/WanderingEarth/kinematics.ts'

test('the actuator stays engaged and adjacent flaps clear each other throughout travel', () => {
  let lastRadius = 0
  for (let i = 0; i <= 1000; i++) {
    const { angle, ramAngle, ramLength, exitY, exitRadius } = solveNozzle(i / 1000)
    assert.ok(exitRadius > lastRadius)
    lastRadius = exitRadius
    const arm = Math.hypot(exitY - nozzle.pivotHeight, exitRadius - nozzle.pivotRadius)
    assert.ok(Math.abs(arm - nozzle.length) < 1e-9)
    const pinR = nozzle.anchorRadius + Math.sin(ramAngle) * ramLength
    const pinY = nozzle.anchorHeight + Math.cos(ramAngle) * ramLength
    const dr = pinR - nozzle.pivotRadius, dy = pinY - nozzle.pivotHeight
    assert.ok(Math.abs(dr * Math.cos(angle) - dy * Math.sin(angle) - nozzle.lugOffset) < 1e-9)
    assert.ok(Math.abs(dy * Math.cos(angle) + dr * Math.sin(angle) - nozzle.lugHeight) < 1e-9)

    const insertion = nozzle.barrelLength + nozzle.rodLength - ramLength
    assert.ok(insertion > 0.05 && insertion < nozzle.barrelLength - 0.1)
    const pitch = 2 * Math.tan(Math.PI / nozzle.count)
    assert.ok(exitRadius * pitch > nozzle.tipWidth)
    assert.ok((exitRadius - 0.057) * pitch > nozzle.sealWidth)
  }
})

test('opening settles without oscillation, even across frame rates and direction changes', () => {
  for (const fps of [15, 24, 30, 60, 90, 120, 144]) {
    const drive = createDrive()
    for (const goal of [0, 1, 0.35, 0.855, 0.01, 0.338, 0.502]) {
      drive.target.opening = goal
      let error = goal - drive.update(0).opening
      for (let i = 0; i < fps * 3; i++) {
        const next = goal - drive.update(1 / fps).opening
        assert.ok(Math.abs(next) <= Math.abs(error) + 1e-9 && next * error >= -1e-9)
        error = next
      }
      assert.equal(error, 0)
    }
    drive.target.opening = 0
    drive.update(0.2)
    drive.target.opening = 1
    drive.target.running = false
    for (let i = 0; i < fps * 3; i++) {
      const { opening } = drive.update(1 / fps)
      assert.ok(opening >= 0 && opening <= 1)
    }
    assert.equal(drive.update(0).opening, 1)
    assert.equal(drive.update(0).power, 0)
    drive.target.running = true
    for (let i = 0; i < fps * 4; i++) drive.update(1 / fps)
    assert.equal(drive.update(0).power, drive.target.throttle)
  }
})

test('two-axis steering has unit length, the specified slopes and a bounded cone', () => {
  const radians = Math.PI / 180
  const stop = Math.atan(Math.SQRT2 * Math.tan(8 * radians))
  for (let x = -8; x <= 8; x += .5) {
    for (let z = -8; z <= 8; z += .5) {
      const axis = nozzleAxis(x, z)
      assert.ok(Math.abs(axis.length() - 1) < 1e-12)
      assert.ok(Math.abs(Math.atan2(axis.x, axis.y) - x * radians) < 1e-12)
      assert.ok(Math.abs(Math.atan2(axis.z, axis.y) - z * radians) < 1e-12)
      assert.ok(Math.acos(axis.y) <= stop + 1e-12)
    }
  }
})

test('diagonal slew is limited through reversals and centring, independent of aperture', () => {
  for (const fps of [15, 30, 60, 144]) {
    const drive = createDrive()
    const reference = createDrive()
    let last = drive.update(0)
    for (const [x, z, opening] of [[8, -8, .9], [-8, 8, 0], [8, 8, .6], [0, 0, 1]]) {
      reference.target.opening = opening
      Object.assign(drive.target, { tiltX: x, tiltZ: z, opening })
      for (let frame = 0; frame < 4 * fps; frame++) {
        const next = drive.update(1 / fps)
        const straight = reference.update(1 / fps)
        assert.ok(Math.hypot(next.tiltX - last.tiltX, next.tiltZ - last.tiltZ) <= 14 / fps + 1e-9)
        assert.ok(Math.abs(next.tiltX) <= 8 && Math.abs(next.tiltZ) <= 8)
        assert.equal(next.exitRadius, straight.exitRadius)
        assert.equal(next.ramLength, straight.ramLength)
        last = next
      }
      assert.equal(last.tiltX, x)
      assert.equal(last.tiltZ, z)
      assert.equal(last.opening, opening)
    }
  }
})

test('film handoff keeps the final pose and cancels any previous actuator motion', () => {
  const drive = createDrive()
  Object.assign(drive.target, { opening: 0, running: false, tiltX: 8, tiltZ: -8 })
  drive.update(.2)
  const finalPose = { opening: .92, power: .92, tiltX: -4.9, tiltZ: 2, ...solveNozzle(.92) }
  drive.takeOver(finalPose)
  assert.deepEqual(drive.target, { opening: .92, throttle: .92, running: true, tiltX: -4.9, tiltZ: 2 })
  for (let i = 0; i < 240; i++) assert.deepEqual(drive.update(1 / 60), finalPose)
  drive.target.tiltX = 0
  assert.ok(drive.update(1 / 60).tiltX > finalPose.tiltX)
})

test('propulsion follows each local normal with a small aft bias and a balanced net thrust', () => {
  const rad = Math.PI / 180
  const aft = new Vector3(0,0,1), total = new Vector3()
  let steering = 0, propulsion = 0
  let previousPitch = Infinity
  for (const [row,[latitude,count]] of stationRings.entries()) {
    if (latitude <= 0) { steering += count; continue }
    propulsion += count
    const pitch = mountPitch(latitude)
    const lat = latitude * rad
    assert.ok(Math.abs(pitch) < previousPitch)
    previousPitch = Math.abs(pitch)
    for (let i = 0; i < count; i++) {
      const lon = 2*Math.PI*(i + .5*(row%2))/count
      const up = new Vector3(Math.cos(lat)*Math.cos(lon),Math.cos(lat)*Math.sin(lon),Math.sin(lat))
      const east = new Vector3(-Math.sin(lon),Math.cos(lon),0)
      const jet = up.clone().applyAxisAngle(east,pitch)
      assert.ok(jet.angleTo(up) <= 17.23*rad)
      if (latitude < 90) assert.ok(jet.dot(aft) > up.dot(aft))
      total.add(jet)
    }
  }
  assert.deepEqual([steering,propulsion],[192,583])
  assert.ok(total.normalize().distanceTo(aft) < 1e-12)
  assert.ok(Math.abs(mountPitch(focusRing[0])/rad + 9) < .001)
})

test('the film stays within 19 degrees and the joystick retains its full range', () => {
  const rad = Math.PI/180
  const east = new Vector3(1,0,0)
  for (const [latitude] of stationRings) {
    if (latitude <= 0) continue
    for (const [x,z,limit] of [[1.45,-1.1,19],[-8,-8,29],[8,-8,29],[8,8,29],[-8,8,29]]) {
      const jet = nozzleAxis(x,z).applyAxisAngle(east,mountPitch(latitude))
      assert.ok(Math.acos(jet.y) < limit*rad)
    }
  }
})
