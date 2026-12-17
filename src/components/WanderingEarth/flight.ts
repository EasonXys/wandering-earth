import * as T from 'three'
import { solveNozzle } from './kinematics'
import { north } from './cosmos'

export const duration = 32
const mix = T.MathUtils.lerp
const smooth = T.MathUtils.smoothstep
const origin = new T.Vector3()
// The target is a real station on the 45° ring. A moving observer lets
// Earth overtake it, descending from the forward ice cap towards the aft
// engine field along a meridian. In the station frame -Z points aft.
const longitude = Math.PI * 2 * 29.5 / 56
const equator = new T.Vector3(Math.cos(longitude),Math.sin(longitude),0)
  .applyQuaternion(new T.Quaternion().setFromUnitVectors(new T.Vector3(0,0,1),north))
const tangent = new T.Vector3()
const ahead = new T.Vector3()
const up = new T.Vector3()
const groundTrack = new T.Quaternion()
const worldUp = new T.Vector3(0,1,0)

// All shots use absolute time. A seek, a replay and a dropped frame therefore
// resolve to the same linkage positions, lens and camera orientation.
export function flight(camera: T.PerspectiveCamera, t: number) {
  const aspect = camera.aspect
  const portrait = aspect < 1.08
  const site = t >= 12.5 && t < 24
  let offsetX = 0, offsetY = 0, bank = 0

  if (t < 12.5) {
    const title = 1 - smooth(t, 3, 6.5)
    const progress = smooth(t, 3.8, 13)
    const dive = smooth(t, 4.35, 12.82)
    const pass = smooth(t, 6.35, 13.2)
    const lat = .032 + .696 * pass + .016 * t/12.5
    const altitude = (124 - 14 * smooth(t, 0, 8) - 73.96 * dive)
      * mix(Math.max(1, 1.11 / aspect), 1, progress)
    up.copy(equator).multiplyScalar(Math.cos(lat)).addScaledVector(north,Math.sin(lat))
    tangent.copy(north).multiplyScalar(Math.cos(lat)).addScaledVector(equator,-Math.sin(lat))
    camera.position.copy(up).multiplyScalar(altitude)
    camera.lookAt(origin)
    camera.fov = 44 + 13 * progress
    const pitch = Math.asin(35 / altitude) - .205
    ahead.copy(up).multiplyScalar(-Math.cos(pitch)).addScaledVector(tangent,Math.sin(pitch))
    groundTrack.copy(camera.quaternion)
    camera.up.copy(up)
    camera.lookAt(ahead.add(camera.position))
    camera.up.copy(worldUp)
    camera.quaternion.slerp(groundTrack, 1-pass)
    offsetX = portrait ? 0 : .164 * title
    offsetY = portrait ? .095 * title : 0
    bank = -.065 * Math.sin(Math.PI * pass)
  } else if (t < 16) {
    // One continuous descent and flare along the approach causeway.
    const f = (t-12.5)/3.5
    const r = (26.2 - 21.7*f + 1.4*f*f)*Math.max(1, .83/aspect)
    const a = .04 + .28 * smooth(f,.02,1.2)
    const y = .94 + 15.8 * Math.pow(1-f,2.8) + 1.3 * smooth(f,.72,1.)
    camera.position.set(r*Math.sin(a), y, r*Math.cos(a))
    camera.lookAt(0,1.64+1.28*smooth(f,.44,1.),0)
    camera.fov = 57 - 13 * smooth(f,.45,1.)
    bank = -.048 * Math.sin(Math.PI*f)
  } else if (t < 18.9) {
    // Follow the clevis during the first part of the deployment.
    const f = (t - 16) / 2.9
    const a = .299 + .64 * f
    const r = (5.90 - 1.18 * smooth(f,0,.9)) * Math.max(1, .66 / aspect)
    camera.position.set(r * Math.sin(a), 2.24 + 1.28 * f, r * Math.cos(a))
    camera.lookAt(0, 2.95, 0)
    camera.fov = 44 - 6*smooth(f,0,.8)
    bank = .06 * Math.sin(Math.PI*f)
  } else if (t < 20.85) {
    // Keep the observer outside the active plume as the nozzle opens.
    const f = (t - 18.9) / 1.95
    const a = .94 + .95 * f
    const r = 4.72 + 3.88 * smooth(f,0,1)
    camera.position.set(Math.sin(a)*r, 3.52+5.4*smooth(f,0,1), Math.cos(a)*r)
    camera.lookAt(0, 2.95+.22*f, 0)
    camera.fov = 38+12*smooth(f,0,1)
    bank = .085 * Math.sin(f*Math.PI)
  } else if (site) {
    const f = (t - 20.85) / 3.15
    const a = .32 + .32 * f
    const r = (8.2 + 10 * (1 - (1 - f) ** 2)) * Math.max(1, .83 / aspect)
    camera.position.set(r * Math.sin(a), mix(1.43, 2.4, f), r * Math.cos(a))
    camera.lookAt(0, mix(2.97, 2.2, f), 0)
    camera.fov = 43
    offsetX = portrait ? 0 : .082 * f
    bank = .075 * (1 - f)
  } else {
    const f = (t - 24) / 8
    const r = mix(54, 151, 1 - (1 - f) ** 3) * Math.max(1, 1.12 / aspect)
    const a = 1.17 - 1.416 * smooth(t, 23.15, 31.9)
    camera.position.set(Math.sin(a), .39 * (1 - f) + .016, Math.cos(a)).setLength(r)
    camera.lookAt(origin)
    camera.fov = 48 - smooth(t, 24, 32) * 8
    offsetX = portrait ? 0 : -.107 * smooth(t, 25, 32)
    offsetY = .69 * (1 - smooth(t, 24, 27.35))
    bank = -.84 * (1 - smooth(t,24,29.6))
  }
  // Short recoil of the observing camera as the thrust peaks.
  const impulse = smooth(t,20.84,20.98) * Math.exp(-3.6 * Math.max(t-21,0))
  camera.rotateX(impulse * .008 * Math.sin(t * 37))
  camera.rotateZ(bank + impulse * .006 * Math.sin(t * 29))
  camera.setViewOffset(aspect, 1, -offsetX * aspect, -offsetY, aspect, 1)
  // One continuous cruise-to-boost command, independent of camera cuts.
  const opening = .31 + .61 * smooth(t, 16.23, 20.84)
  const power = .48 + .44 * smooth(t, 17.65, 21.62)
  const tiltX = 7.5 * smooth(t,16.7,20.24) - 12.4 * smooth(t,20.95,23.9)
  const tiltZ = -6 * smooth(t,17.4,20.8) + 8 * smooth(t,21.3,24)
  return { site, pose: { opening, power, tiltX, tiltZ, ...solveNozzle(opening) } }
}
