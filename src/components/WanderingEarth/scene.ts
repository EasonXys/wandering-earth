import * as T from 'three'
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js'
import { createEngine } from './engine'
import { createCosmos } from './cosmos'
import { duration, flight } from './flight'
export { duration } from './flight'
import { createSnow } from './snow'
import { createLandscape } from './landscape'
import { createOrbit } from './orbit'
import { createPlume } from './plume'
import type { EngineDrive, EnginePose } from './kinematics'

export type View = 'film' | 'voyage' | 'engine' | 'nozzle' | 'orbit'

export function createWorld() {
  const scene = new T.Scene()
  const site = new T.Group()
  const manager = new T.LoadingManager()
  let ready = false
  manager.onLoad = () => { ready = true }
  const loader = new T.TextureLoader(manager)
  const sky = createCosmos(loader)
  const engine = createEngine()
  const plume = createPlume()
  const key = new T.DirectionalLight(0xafd2ff, 1.3)
  key.position.set(-6, 8, 3)
  key.castShadow = true
  Object.assign(key.shadow.camera, { left: -8, right: 8, top: 8, bottom: -8, near: 0.5, far: 20 })
  key.shadow.camera.updateProjectionMatrix()
  key.shadow.mapSize.set(1536, 1536)
  key.shadow.normalBias = 0.004
  key.shadow.bias = -0.00018
  const rim = new T.DirectionalLight(0xffac6c, 3.75)
  rim.position.set(-6, 2.6, -7)
  const fill = new T.DirectionalLight(0x77beff, 1.6)
  fill.position.set(4, 3, -3)
  const terrain = createLandscape()
  const snow = createSnow()
  site.add(key, rim, fill, new T.HemisphereLight(0xb7d6ff, 0x31445a, 0.72),
    snow, terrain, engine.group)
  engine.moving.add(plume.group)
  scene.add(sky, site)
  const orbit = createOrbit(loader)
  scene.add(orbit.group)
  function show(view: View) {
    const local = view === 'engine' || view === 'nozzle'
    site.visible = sky.material.uniforms.station.value = local
    orbit.group.visible = !local
  }
  function update(seconds: number, pose: EnginePose, film = false) {
    if (site.visible) {
      for (const layer of [terrain,snow]) {
        layer.material.uniforms.time.value = seconds
        layer.material.uniforms.power.value = pose.power
      }
      fill.intensity = 1.6 + pose.power * 1.9
      engine.update(pose)
      plume.update(seconds, pose.power, pose.exitY, pose.exitRadius, film)
    } else {
      orbit.update(seconds, pose)
    }
  }
  function sample(camera: T.PerspectiveCamera, t: number) {
    const shot = flight(camera, t)
    show(shot.site ? 'engine' : 'orbit')
    update(t, shot.pose, true)
    return shot
  }
  function dispose() {
    const materials = new Set<T.Material>()
    scene.traverse(object => {
      if (object instanceof T.InstancedMesh) object.dispose()
      if (object instanceof T.Mesh) {
        object.geometry.dispose()
        materials.add(object.material)
      }
    })
    for (const mat of materials) {
      if (mat instanceof T.ShaderMaterial) {
        for (const { value } of Object.values(mat.uniforms)) {
          if (value instanceof T.Texture) value.dispose()
        }
      }
      mat.dispose()
    }
    key.shadow.dispose()
    scene.clear()
  }
  return { scene, show, update, sample, dispose, get ready() { return ready } }
}

// Original 90 / 90 / 200 elliptical chase path, phase shifted so the
// south pole leads on screen at entry. Advance by elapsed seconds.
export function trackVoyage(camera: T.PerspectiveCamera, seconds: number) {
  const phase = -.46 + seconds / 10
  camera.position.set(90 * Math.sin(phase), 90 * Math.cos(phase), 200 * Math.cos(phase))
    .multiplyScalar(Math.max(1,1.04/camera.aspect))
  camera.lookAt(0,0,0)
  camera.far = Math.max(640,camera.position.length()+400)
  camera.fov = 33 + 21 * Math.sin(phase)**2
  camera.updateProjectionMatrix()
}

export function frameView(camera: T.PerspectiveCamera, view: View, target: T.Vector3) {
  camera.clearViewOffset()
  if (view === 'voyage') {
    target.set(0,0,0)
    trackVoyage(camera, 0)
    return
  }
  const orbit = view === 'orbit'
  const close = view === 'nozzle'
  const distance = orbit ? 142 : close ? 7.65 : 21.45
  // Keep the whole base inside the short viewport axis on narrow screens.
  const factor = Math.max(1, (orbit ? 1 : 1.53) / camera.aspect)
  target.set(0, orbit ? 0 : close ? 2.98 : 1.48, 0)
  camera.fov = orbit ? 45 : 36
  camera.far = orbit ? Math.max(640, distance * factor + 400) : 240
  if (orbit) camera.position.set(-26, 2, 100)
  else if (close) camera.position.set(3, 2.35, 4)
  else camera.position.set(3.55, 3.81, 9.4)
  camera.position.setLength(distance * factor).add(target)
  camera.lookAt(target)
  if (orbit && camera.aspect>1.2) camera.setViewOffset(camera.aspect,1,.1*camera.aspect,.035,camera.aspect,1)
  camera.updateProjectionMatrix()
}

export function mountScene(host: HTMLElement, drive: EngineDrive,
  report: (pose: EnginePose, seconds: number, active: boolean) => void) {
  const renderer = new T.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' })
  renderer.shadowMap.enabled = true
  renderer.shadowMap.type = T.PCFSoftShadowMap
  renderer.shadowMap.autoUpdate = false
  const camera = new T.PerspectiveCamera(44,1,.025,1200)
  const world = createWorld()
  const controls = new OrbitControls(camera, renderer.domElement)
  controls.enablePan = false
  controls.enableDamping = true
  controls.dampingFactor = 0.1
  controls.zoomSpeed = .84
  host.appendChild(renderer.domElement)

  let view: View = 'film'
  let playing = false, playhead = 0, realtime = 0, frame = 0
  let followTime = 0, following = false
  const freeLook = () => { following = false }
  controls.addEventListener('start',freeLook)
  let lastOpening = -1, lastX = 0, lastZ = 0, dirty = true
  function setView(next: View) {
    view = next
    dirty = true
    following = next === 'voyage'
    followTime = 0
    controls.enabled = next !== 'film'
    if (!controls.enabled) return
    world.show(view)
    const space = view === 'orbit' || view === 'voyage'
    controls.minDistance = space ? 41 : view === 'engine' ? 8.85 : 3.35
    controls.maxDistance = (space ? 240 : 36)*Math.max(1,1.13/camera.aspect)
    controls.maxPolarAngle = space ? Math.PI : Math.PI/2+.035
    controls.enableDamping = false
    controls.update()
    frameView(camera, view, controls.target)
    controls.update()
    controls.enableDamping = true
    lastOpening = -1
  }
  function resize() {
    const { clientWidth: width, clientHeight: height } = host
    if (!width || !height) return
    camera.aspect = width / height
    renderer.setPixelRatio(Math.min(window.devicePixelRatio,1.6))
    renderer.setSize(width,height)
    setView(view)
  }
  resize()
  const observer = new ResizeObserver(resize)
  observer.observe(host)
  const clock = new T.Clock()
  function draw() {
    frame = requestAnimationFrame(draw)
    const delta = Math.min(clock.getDelta(),.1)
    if (!world.ready) return
    let pose: EnginePose, site: boolean
    if (view === 'film') {
      if (!dirty && !playing) return
      if (playing) playhead = Math.min(duration, playhead + delta)
      if (playhead >= duration) playing = false
      const shot = world.sample(camera,playhead)
      pose = shot.pose
      site = shot.site
    } else {
      realtime += delta
      pose = drive.update(delta)
      site = view === 'engine' || view === 'nozzle'
      if (following) {
        followTime += delta
        trackVoyage(camera, followTime)
      }
      controls.update()
      world.update(realtime,pose)
    }
    if (site && (lastOpening !== pose.opening || lastX !== pose.tiltX || lastZ !== pose.tiltZ)) {
      lastX = pose.tiltX
      lastZ = pose.tiltZ
      renderer.shadowMap.needsUpdate = true
      lastOpening = pose.opening
    }
    dirty = false
    renderer.render(world.scene,camera)
    report(pose,playhead,view === 'film' && playing)
  }
  draw()
  return {
    setView,
    seek(seconds: number) { playhead = T.MathUtils.clamp(seconds,0,duration); dirty = true },
    play(active: boolean) { playing = active; dirty = true },
    dispose() {
      cancelAnimationFrame(frame)
      observer.disconnect()
      controls.removeEventListener('start',freeLook)
      controls.dispose()
      world.dispose()
      renderer.dispose()
      renderer.domElement.remove()
    },
  }
}
