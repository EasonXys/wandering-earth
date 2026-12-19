import * as T from 'three'
import { addSteering, steering } from './steering'
import { crown } from './crown'
import { addStation } from './infrastructure'
import { Assembly } from './fabrication'
import { nozzle as n, nozzleAxis, mountPitch, type EnginePose } from './kinematics'
import { focusRing } from '../../constants'

const graphite = 0x263039, joint = 0x111920, steel = 0x55626a, alloy = 0x879395
const oxide = 0x7e4939, brass = 0x795f4c, chrome = 0xb3c3cb
const cyan = 0x81c5eb, amber = 0xffbe7f
export const bearingHeight = 3.34

function foundation(group: T.Group, metal: T.Material, lamps: T.Material) {
  const frame = new Assembly(), light = new Assembly()
  // Plenum and the concentric platforms inside the load-bearing arches.
  frame.ring(graphite, 2.48, 0.03, 0.22, 0.01, 2.38)
  frame.ring(joint, 2.31, 0.25, 0.24, 0.18)
  frame.ring(steel, 2.39, 0.374, 0.072, 0.18, 2.34)
  frame.ring(graphite, 2.19, 0.59, 0.37, 0.33, 1.84)
  frame.ring(steel, 1.93, 0.8, 0.071, 0.34)
  frame.ring(joint, 1.69, 1.065, 0.5, 0.38)
  frame.ring(steel, 1.79, 1.318, 0.06, 0.4)
  frame.ring(graphite, 1.67, 1.53, 0.37, 0.45, 1.35)
  frame.ring(steel, 1.49, 1.732, 0.066, 0.56)
  frame.ring(joint, 1.36, 1.94, 0.42, 0.54)
  frame.ring(steel, 1.51, 1.834, 0.045, 1.26)
  // The reinforced lip surrounds the recessed radial supports.
  frame.ring(steel, 7.71, .01, .235, 7.35, 7.50, 224)
  frame.ring(alloy, 7.50, .137, .034, 7.34, 7.475, 224)
  frame.ring(graphite, 7.66, .036, .026, 7.61, 7.645, 224)
  frame.ring(graphite, 2.68, .69, .38, .72, 2.49)
  frame.ring(steel, 2.53, .94, .08, .88, 2.47)
  frame.ring(joint, 2.29, 1.107, .27, .9)
  frame.ring(steel, 2.3, 1.257, .064, .85)
  frame.ring(alloy, 2.185, 1.385, .2, .9, 1.87)
  frame.ring(steel, 1.872, 1.516, .08, .94)
  frame.ring(joint, 1.568, 1.701, .31, .91)
  frame.ring(steel, 1.693, 1.87, .082, 1.2)
  frame.ring(graphite, 1.631, 1.946, .083, 1.2)
  light.ring(cyan, 1.576, 1.67, .016, 1.52)
  frame.build(group, metal)
  light.build(group, lamps)

  const ribs = new Assembly(), ports = new Assembly()
  ribs.box(steel, 0.062, 0.18, 0.105, 0, 0.236, 2.335)
  ribs.box(steel, 0.07, 0.51, 0.105, 0, 0.593, 2.043, 0, -0.754)
  ribs.box(steel, 0.047, 0.48, 0.08, 0, 1.497, 1.544, 0, -0.676)
  ribs.box(steel, 0.046, 0.21, 0.115, 0, 1.948, 1.405)
  ports.box(amber, 0.029, 0.015, 0.01, 0.042, 0.225, 2.311)
  ports.box(0xde864b, 0.047, 0.012, 0.01, 0.051, 0.294, 2.311)
  ports.box(0xffc589, 0.022, 0.013, 0.01, 0.046, 1.881, 1.361)
  ribs.box(steel,.055,.084,.233,0,1.483,1.884,0,-.54)
  ribs.box(steel,.031,.29,.061,0,1.711,1.57)
  ribs.box(graphite,.018,.055,.14,0,.148,7.42)
  ports.box(amber,.047,.017,.02,0,.105,7.346)
  ribs.build(group, metal, 112)
  ports.build(group, lamps, 112)
}

// A short, ribbed adapter between the level deck and the ball seat.
function thrustMount(group: T.Group, metal: T.Material, lamps: T.Material) {
  const mount = new T.Group()
  mount.position.y = bearingHeight
  mount.rotation.x = mountPitch(focusRing[0])
  group.add(mount)

  const flange = new Assembly(), lights = new Assembly()
  // The top face lies outside the swept volume of the steering collar.
  flange.ring(steel,1.54,-.804,.128,.84,1.64)
  flange.ring(graphite,1.59,-.679,.131,.88)
  flange.ring(alloy,1.66,-.599,.046,.91)
  flange.ring(steel,1.57,-.536,.098,.86,1.43)
  flange.ring(joint,1.34,-.459,.062,.85,1.29)
  // The ball is hollow. Keep its front edge behind the core plane even
  // at the combined X/Z stop (0.998 sin(11.25°) < 2.565 - 2.36).
  flange.add(new T.SphereGeometry(.998,96,24,0,Math.PI*2,Math.PI/2,.72),chrome,0,0)
  lights.ring(cyan,1.599,-.676,.014,1.57)
  flange.build(mount,metal)
  lights.build(mount,lamps)

  const frame = new Assembly(), markers = new Assembly()
  frame.ring(joint,1.446,2.036,.17,.75)
  frame.ring(alloy,1.544,2.08,.05,.91)
  // Loft from a level inlet to the inclined upper flange. Both ends use
  // the same azimuth, so the longitudinal ribs follow the shell exactly.
  type Point = [number, number, number]
  function point(theta: number, radius: number, fraction: number): Point {
    const bottom = new T.Vector3(radius*Math.sin(theta),2.084,radius*Math.cos(theta))
    const top = new T.Vector3(bottom.x,-.835,bottom.z).applyQuaternion(mount.quaternion).add(mount.position)
    return bottom.lerp(top,fraction).toArray()
  }
  const jacket = new T.CylinderGeometry(1,1,1,96,4,true)
  const { position, uv } = jacket.attributes
  for (let i=0;i<position.count;i++) {
    position.setXYZ(i,...point(uv.getX(i)*2*Math.PI,1.33,uv.getY(i)))
  }
  jacket.computeVertexNormals()
  frame.add(jacket,graphite,0,0,0)

  for (let i=0;i<24;i++) {
    const a = Math.PI*i/12
    const mid = a + Math.PI/24
    frame.span(steel,point(a,1.46,0),point(a,1.46,1),.114,.183,.009)
    frame.span(alloy,point(a,1.546,.04),point(a,1.546,.96),.026)
    frame.span(joint,point(mid,1.379,0),point(mid,1.379,1),.071)
    frame.span(i%3 ? steel : brass,point(mid,1.393,.04),point(mid,1.393,.97),.044)
    for (const h of [.1,.88]) {
      const left = point(a,1.463,h), right = point(a+Math.PI/12,1.463,h)
      frame.span(steel,left,right,.056,.062)
      if (h>.5) markers.span(amber,point(mid-.043,1.518,h),point(mid+.043,1.518,h),.011)
    }
    if (i%3===0) {
      // External thrust struts triangulate the shell against the deck.
      const foot: Point = [2.13*Math.sin(a),1.32,2.13*Math.cos(a)]
      for (const side of [-1,1]) {
        const head = point(a+side*.126,1.552,.83)
        frame.span(graphite,foot,head,.078)
        const knee = new T.Vector3(...foot).lerp(new T.Vector3(...head),.55).toArray()
        frame.span(steel,foot,knee,.107)
        frame.span(oxide,knee,head,.084)
      }
      frame.box(steel,.25,.205,.25,...foot,.022)
    }
  }
  // Transfer the inclined actuator loads down to level footings. The
  // height of the seven saddles changes with their azimuth on the deck.
  for (let i=0;i<steering.count;i++) {
    const yaw = steering.phase + 2*Math.PI*i/steering.count
    const foot = (x: number,z: number,h: number): Point =>
      new T.Vector3(x,h,z).applyAxisAngle(T.Object3D.DEFAULT_UP,yaw).toArray()
    const saddle = (x: number,z: number): Point =>
      new T.Vector3(x,-1.49,z).applyAxisAngle(T.Object3D.DEFAULT_UP,yaw)
        .applyQuaternion(mount.quaternion).add(mount.position).toArray()
    for (const side of [-1,1]) {
      const x = side*.32
      const top = saddle(x,2.58)
      frame.span(graphite,foot(x,2.57,1.21),top,.191,.25,.02)
      frame.span(steel,foot(x,2.92,1.24),top,.075,.107)
      frame.span(alloy,foot(-x,2.73,1.28),saddle(x,2.69),.039,.038)
      frame.span(oxide,foot(x,2.32,1.22),saddle(x,2.04),.073)
    }
    frame.span(steel,foot(-.49,2.67,1.28),foot(.49,2.67,1.28),.081,.71)
  }
  frame.build(group,metal)
  markers.build(group,lamps)
  return mount
}

// The protective bellows bridges the fixed flange and the moving rim.
// Each pleat follows the travel of its two ends at that azimuth.
function bellows(mount: T.Group, metal: T.Material) {
  const rows = 24, sectors = 96
  const shell = new T.CylinderGeometry(1,1,1,sectors,rows,true)
  const { position, uv } = shell.attributes
  const colors = new T.BufferAttribute(new Float32Array(position.count*3),3)
  const base = new T.Vector3(), lip = new T.Vector3()
  const previous = new T.Quaternion(0,0,0,0)
  for (let i=0; i<position.count; i++) {
    const edge = Math.round(uv.getY(i)*rows) % 4 === 2
    const color = new T.Color(edge ? steel : joint)
    colors.setXYZ(i,color.r,color.g,color.b)
  }
  shell.setAttribute('color',colors)
  const seal = new T.Mesh(shell,metal)
  seal.castShadow = seal.receiveShadow = true
  mount.add(seal)
  return (rotation: T.Quaternion) => {
    if (previous.equals(rotation)) return
    previous.copy(rotation)
    for (let i=0; i<position.count; i++) {
      const a = uv.getX(i)*Math.PI*2, f = uv.getY(i)
      const r = 1.46 + .042*(1-Math.cos(12*Math.PI*f))
      base.set(r*Math.sin(a),-.494,r*Math.cos(a))
      lip.set(base.x,-.017,base.z).applyQuaternion(rotation)
      base.lerp(lip,f)
      position.setXYZ(i,base.x,base.y,base.z)
    }
    position.needsUpdate = true
    shell.computeVertexNormals()
    shell.computeBoundingSphere()
  }
}

export function createEngine() {
  const group = new T.Group()
  const metal = new T.MeshStandardMaterial({ vertexColors: true, metalness: 0.46, roughness: 0.68 })
  const lamps = new T.MeshBasicMaterial({ vertexColors: true })
  // Fixed grain in part coordinates follows each flap as it moves.
  metal.onBeforeCompile = shader => {
    shader.vertexShader = 'varying vec3 part; varying float objectSlope;\n' + shader.vertexShader.replace(
      '#include <begin_vertex>', '#include <begin_vertex>\n part = position; objectSlope = normal.y;')
    shader.fragmentShader = 'varying vec3 part; varying float objectSlope;\n' + shader.fragmentShader.replace(
      '#include <color_fragment>', `
        #include <color_fragment>
        vec3 p = fract(floor(part*245.) * vec3(.1031,.11369,.13787));
        p += dot(p,p.yzx + 19.19);
        float grain = fract((p.x+p.y)*p.z);
        vec3 cell = floor(part*vec3(19.,46.,18.));
        float plate = fract(dot(cell,vec3(.185, .382, .234)));
        float stain = sin(part.z*82. + 2.7*sin(27.*part.x));
        float frost = smoothstep(.50,.96,objectSlope) *
                      smoothstep(.15,.84, .27*grain + .16*stain + .46*plate);
        diffuseColor.rgb *= .74 + .135*grain + .21*plate;
        diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.46,.56,.62), frost*.28);
      `)
  }
  foundation(group, metal, lamps)
  addStation(group, metal, lamps)
  const mount = thrustMount(group,metal,lamps)
  const pivot = new T.Group(), moving = new T.Group()
  moving.position.y = -n.swivelHeight
  pivot.add(moving)
  mount.add(pivot)
  const up = new T.Vector3(0,1,0), axis = new T.Vector3()
  const steer = addSteering(mount, pivot, metal, lamps)
  const flex = bellows(mount,metal)
  const move = crown(moving, metal, lamps)
  const core = new T.Mesh(new T.CircleGeometry(1.09, 96), new T.ShaderMaterial({
    uniforms: { power: {value:0} },
    vertexShader: `varying vec2 p;
      void main() {
        p=position.xy;
        gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);
      }`,
    fragmentShader: `
      varying vec2 p;
      uniform float power;
      void main(){
        float a=atan(p.y,p.x), r=length(p);
        float slot=smoothstep(.49,.95,cos(54.*a));
        float ring=pow(.5+.5*cos(47.*r),5.);
        float grid=smoothstep(.39,.49,r)*(.12+.32*slot+.56*ring);
        vec3 idle=vec3(.019,.03,.048)+vec3(.16,.21,.24)*grid;
        float heat=exp(-100.*abs(r-.43))+exp(-60.*abs(r-.875));
        idle+=vec3(1.,.346,.065)*heat*(.44+.56*slot);
        vec3 plasma=vec3(.46,.85,1.)*(1.45-r*.76+grid);
        gl_FragColor=vec4(idle+plasma*sqrt(power)*3.,1.);
      }`,
  }))
  core.rotation.x = -Math.PI / 2
  core.position.y = 2.565
  moving.add(core)
  const channel = new T.Mesh(new T.CylinderGeometry(1, 1, 1, 64, 1, true), new T.ShaderMaterial({
    uniforms: { power: { value: 0 }, radius: { value: 1 } },
    vertexShader: `
      uniform float radius;
      varying vec2 coord;
      void main() {
        coord = uv;
        vec3 p = position;
        p.xz *= mix(1.067, radius, uv.y);
        gl_Position = projectionMatrix*modelViewMatrix*vec4(p,1.);
      }`,
    fragmentShader: `
      varying vec2 coord;
      uniform float power;
      void main() {
        float strip = .73 + .27 * cos(coord.x*201.062);
        vec3 light = mix(vec3(.72,.95,1.),vec3(.07,.54,1.),coord.y);
        gl_FragColor = vec4(light,strip*sqrt(power));
      }`,
    side: T.BackSide, depthWrite: false, transparent: true, blending: T.AdditiveBlending,
  }))
  moving.add(channel)
  const spill = new T.PointLight(0x4dcaff, 0, 4.3, 2)
  moving.add(spill)
  return {
    group, moving,
    update(pose: EnginePose) {
      pivot.quaternion.setFromUnitVectors(up, nozzleAxis(pose.tiltX,pose.tiltZ,axis))
      steer()
      flex(pivot.quaternion)
      move(pose)
      core.material.uniforms.power.value = pose.power
      channel.visible = pose.power > 0
      channel.scale.y = pose.exitY - core.position.y
      channel.position.y = core.position.y + channel.scale.y * 0.5
      channel.material.uniforms.power.value = pose.power
      channel.material.uniforms.radius.value = pose.exitRadius - 0.06
      spill.position.y = pose.exitY + 0.46
      spill.intensity = pose.power * 8
    },
  }
}
