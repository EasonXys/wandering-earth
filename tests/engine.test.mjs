import assert from 'node:assert/strict'
import { test } from 'node:test'
import { createDrive, nozzle, solveNozzle } from '../src/components/WanderingEarth/kinematics.ts'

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
