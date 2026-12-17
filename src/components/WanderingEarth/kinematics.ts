import { MathUtils, Vector3 } from 'three'

export const nozzle = {
  count: 16,
  swivelHeight: 2.36,
  pivotRadius: 1.22,
  pivotHeight: 2.85,
  length: 0.92,
  tipWidth: 0.352,
  sealWidth: 0.26,
  barrelLength: 0.536,
  rodLength: 0.60,
  anchorRadius: 1.81,
  anchorHeight: 2.56,
  lugHeight: 0.505,
  lugOffset: 0.22,
  minAngle: -17,
  maxAngle: 11,
} as const

// All pins lie in a radial plane. The actuator pivots on the lower pin;
// its moving eye is a fixed point in the coordinate frame of the flap.
export function solveNozzle(opening: number) {
  const n = nozzle
  const angle = MathUtils.degToRad(MathUtils.lerp(n.minAngle, n.maxAngle, opening))
  const s = Math.sin(angle), c = Math.cos(angle)
  const dy = n.pivotHeight + n.lugHeight * c - n.lugOffset * s - n.anchorHeight
  const dr = n.pivotRadius + n.lugHeight * s + n.lugOffset * c - n.anchorRadius
  return {
    angle, ramAngle: Math.atan2(dr, dy), ramLength: Math.hypot(dr, dy),
    exitY: n.pivotHeight + n.length * c,
    exitRadius: n.pivotRadius + n.length * s,
  }
}

// Independent slope angles viewed from above, in degrees. Both axes
// at the stop give a resultant cone angle of atan(sqrt(2)*tan(8°)).
export function nozzleAxis(x: number, z: number, axis = new Vector3()) {
  return axis.set(Math.tan(MathUtils.degToRad(x)), 1, Math.tan(MathUtils.degToRad(z))).normalize()
}
// Map two-axis trim in the focus station's installed frame into fleet space.
// +Z is aft, the reaction force is along -Z. The 12° lowest thrust ring
// keeps even a full diagonal trim (11.24°) clear of the ground.
export function exhaustAxis(x: number, z: number, longitude: number, out = new Vector3()) {
  nozzleAxis(x,z,out)
  const c = Math.cos(longitude), s = Math.sin(longitude)
  return out.set(c*out.z-s*out.x, s*out.z+c*out.x, out.y)
}

export type EnginePose = ReturnType<typeof solveNozzle> & {
  opening: number, power: number, tiltX: number, tiltZ: number
}
export type EngineDrive = ReturnType<typeof createDrive>

export interface EngineCommand {
  opening: number
  throttle: number
  running: boolean
  tiltX: number
  tiltZ: number
}

export const initialCommand: EngineCommand = { opening: 0.46, throttle: 0.78, running: true, tiltX: 0, tiltZ: 0 }

export function createDrive() {
  const target = { ...initialCommand }
  let opening = target.opening
  let power = target.throttle
  let tiltX = target.tiltX, tiltZ = target.tiltZ
  // Bounded angular speed and acceleration; brake before the mechanical stops.
  let speed = 0
  const acceleration = 1.6
  function step(dt: number) {
    const error = target.opening - opening
    const direction = Math.sign(error)
    const dv = acceleration * dt
    // Reserve both this step's travel and vNext² / (2a) braking distance.
    const available = Math.abs(error) - direction * speed * dt / 2
    const limit = Math.sqrt(dv * dv / 4 + 2 * acceleration * Math.max(0, available)) - dv / 2
    const goal = direction * Math.min(0.52, limit)
    const before = speed
    speed += MathUtils.clamp(goal - speed, -dv, dv)
    if (Math.abs(error) <= dv * dt / 2 && Math.abs(before) <= dv) {
      opening = target.opening
      speed = 0
    } else {
      opening = MathUtils.clamp(opening + (before + speed) * dt / 2, 0, 1)
      if (opening === 0 || opening === 1) speed = 0
    }
    // Limit the resultant slew rate, even when both servos move at once.
    const dx = target.tiltX - tiltX, dz = target.tiltZ - tiltZ
    const distance = Math.hypot(dx, dz)
    if (distance < .001) {
      tiltX = target.tiltX
      tiltZ = target.tiltZ
    } else {
      const fraction = Math.min(14 * dt / distance, 1 - Math.exp(-6 * dt))
      tiltX += dx * fraction
      tiltZ += dz * fraction
    }
    const demand = target.running ? target.throttle : 0
    power = MathUtils.damp(power, demand, power < demand ? 2.8 : 4.5, dt)
    if (Math.abs(power - demand) < 0.0005) power = demand
  }
  return {
    target,
    // Take over at the last film pose, including after a manual adjustment
    // was interrupted by playback. No leftover actuator velocity carries over.
    takeOver(pose: EnginePose) {
      opening = target.opening = pose.opening
      power = target.throttle = pose.power
      target.running = power > 0
      tiltX = target.tiltX = pose.tiltX
      tiltZ = target.tiltZ = pose.tiltZ
      speed = 0
    },
    update(dt: number) {
      // Stable when a frame is delayed or the tab is restored.
      for (let left = Math.min(dt, 0.25); left > 0; left -= 1 / 120) step(Math.min(left, 1 / 120))
      return { opening, power, tiltX, tiltZ, ...solveNozzle(opening) }
    },
  }
}
