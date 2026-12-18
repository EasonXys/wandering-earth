import * as T from 'three'
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js'
import { createEngine } from './engine'
import { createCosmos } from './cosmos'
import { duration, flight, transitionStart, transitionEnd } from './flight'
export { duration } from './flight'
import { createSnow } from './snow'
import { createLandscape } from './landscape'
import { createOrbit } from './orbit'
import { createPlume } from './plume'
import type { EngineDrive, EnginePose } from './kinematics'
import type { Score } from './score'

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
  const outerCamera = new T.PerspectiveCamera()
  const pixels = new T.Vector2()
  const backdrop = new T.WebGLRenderTarget(1,1)
  const overlap = new T.Mesh(new T.PlaneGeometry(2,2), new T.ShaderMaterial({
    uniforms:{ layer:{value:backdrop.texture}, weight:{value:0} },
    vertexShader:`varying vec2 v;
      void main(){v=uv;gl_Position=vec4(position.xy,0.,1.);}`,
    fragmentShader:`varying vec2 v;
      uniform sampler2D layer;
      uniform float weight;
      void main(){gl_FragColor=vec4(texture2D(layer,v).rgb,weight);}`,
    transparent:true,depthTest:false,depthWrite:false,
  }))
  overlap.frustumCulled=false
  overlap.visible=false
  overlap.renderOrder=100
  scene.add(overlap)
  function show(view: View) {
    overlap.visible=false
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
      orbit.update(seconds, pose, film)
    }
  }
  function sample(camera: T.PerspectiveCamera, t: number) {
    const shot = flight(camera, t)
    show(shot.site ? 'engine' : 'orbit')
    update(t, shot.pose, true)
    if (t >= transitionStart && t < transitionEnd) {
      outerCamera.copy(camera)
      flight(outerCamera,t,true)
      orbit.update(t,shot.pose)
      overlap.material.uniforms.weight.value=1-T.MathUtils.smoothstep(t,transitionStart,transitionEnd)
      overlap.visible=true
    }
    return shot
  }
  function render(renderer: T.WebGLRenderer, camera: T.PerspectiveCamera) {
    // Only the short handoff between levels of detail needs a second pass.
    if(overlap.visible){
      renderer.getDrawingBufferSize(pixels)
      backdrop.setSize(pixels.x,pixels.y)
      const previous=renderer.getRenderTarget()
      const shadowDirty=renderer.shadowMap.needsUpdate
      show('orbit')
      renderer.setRenderTarget(backdrop)
      renderer.render(scene,outerCamera)
      renderer.setRenderTarget(previous)
      renderer.shadowMap.needsUpdate=shadowDirty
      show('engine')
      overlap.visible=true
    }
    renderer.render(scene,camera)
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
          if (value instanceof T.Texture && value!==backdrop.texture) value.dispose()
        }
      }
      mat.dispose()
    }
    backdrop.dispose()
    key.shadow.dispose()
    scene.clear()
  }
  return { scene, show, update, sample, render, dispose, get ready() { return ready } }
}

// Original 90 / 90 / 200 elliptical chase path, phase shifted so the
// south pole leads on screen at entry. Advance by elapsed seconds.
const chasePosition = new T.Vector3()
const joinSeconds = 4

export function trackVoyage(camera: T.PerspectiveCamera, seconds: number, fromFilm = false) {
  const phase = -.46 + seconds / 10
  chasePosition.set(90 * Math.sin(phase), 90 * Math.cos(phase), 200 * Math.cos(phase))
    .multiplyScalar(Math.max(1,1.04/camera.aspect))
  const lens = 33 + 21 * Math.sin(phase)**2
  if (fromFilm && seconds < joinSeconds) {
    // Recompute the end composition at the current aspect ratio so a resize
    // during the join does not restore the first frame of the chase.
    const blend = T.MathUtils.smoothstep(seconds, 0, joinSeconds)
    flight(camera, duration)
    camera.position.lerp(chasePosition, blend)
    camera.fov = T.MathUtils.lerp(camera.fov, lens, blend)
    if (camera.view) {
      camera.view.offsetX *= 1 - blend
      camera.view.offsetY *= 1 - blend
    }
  } else {
    camera.position.copy(chasePosition)
    camera.fov = lens
    if (camera.view) camera.view.enabled = false
  }
  camera.lookAt(0,0,0)
  camera.far = Math.max(640,camera.position.length()+400)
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
  target.set(0, orbit ? 0 : close ? 3.94 : 1.85, 0)
  camera.fov = orbit ? 45 : 36
  camera.far = orbit ? Math.max(640, distance * factor + 400) : 240
  if (orbit) camera.position.set(-26, 2, 100)
  else if (close) camera.position.set(4, 1.34, .75)
  else camera.position.set(3.55, 3.81, 9.4)
  camera.position.setLength(distance * factor).add(target)
  camera.lookAt(target)
  if (orbit && camera.aspect>1.2) camera.setViewOffset(camera.aspect,1,.1*camera.aspect,.035,camera.aspect,1)
  camera.updateProjectionMatrix()
}

export function mountScene(host: HTMLElement, drive: EngineDrive,
  report: (pose: EnginePose, seconds: number, active: boolean, ended: boolean) => void,
  score?: Score) {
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
  let followTime = 0, following = false, fromFilm = false
  const freeLook = () => { following = false }
  controls.addEventListener('start',freeLook)
  let lastOpening = -1, lastX = 0, lastZ = 0, dirty = true
  function setView(next: View) {
    view = next
    dirty = true
    following = next === 'voyage'
    fromFilm = false
    followTime = 0
    controls.enabled = next !== 'film'
    if (!controls.enabled) {
      camera.far=1200
      return
    }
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
    if (following) {
      controls.maxDistance = 240 * Math.max(1,1.13/camera.aspect)
      trackVoyage(camera, followTime, fromFilm)
    } else setView(view)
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
    let ended = false
    if (view === 'film') {
      if (!dirty && !playing) return
      // Seeking or scrubbing directly to the last frame is a preview.
      if (playing && playhead < duration) {
        playhead = Math.min(duration, score?.filmTime(playhead) ?? playhead + delta)
        ended = playhead >= duration
      }
      if (playhead >= duration) playing = false
      const shot = world.sample(camera,playhead)
      pose = shot.pose
      site = shot.site
    } else {
      score?.voyage()
      realtime += delta
      pose = drive.update(delta)
      site = view === 'engine' || view === 'nozzle'
      if (following) {
        followTime += delta
        trackVoyage(camera, followTime, fromFilm)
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
    world.render(renderer,camera)
    if (ended) {
      drive.takeOver(pose)
      realtime = playhead
      setView('voyage')
      fromFilm = true
      trackVoyage(camera, 0, true)
    }
    report(pose,playhead,view === 'film' && playing,ended)
  }
  draw()
  return {
    // User cuts restart the relevant cue. Automatic handoff in draw() keeps
    // the same source playing past the last frame into the cruise loop.
    setView(next: View) {
      if ((view === 'film') !== (next === 'film')) score?.stop()
      setView(next)
    },
    seek(seconds: number) {
      score?.stop()
      playhead = T.MathUtils.clamp(seconds,0,duration)
      dirty = true
    },
    play(active: boolean) {
      if (!active) score?.stop()
      playing = active
      dirty = true
    },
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
