import * as T from 'three'
import { stationRings } from '../../constants'
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js'
import { north } from './cosmos'
import { createVoyage } from './voyage'
import { bearingHeight } from './engine'
import { steering } from './steering'
import { nozzle, nozzleAxis, mountPitch } from './kinematics'
import { createEarth, radius } from './earth'
import type { EnginePose } from './kinematics'

// All station layers test against the opaque Earth depth buffer. Even at
// the limb, only the part of a jet above the horizon is visible.
// Rotate the trim vector about local east, like the detailed ball seat.
// Hull, exit spot and beam share one per-instance mounting angle.
const mounting = `
  attribute vec2 mount;
  uniform vec3 trim;
  uniform float swivel, bearing;
  float steeringSign(){
    float z=instanceMatrix[3].z;
    return z>0.01 ? 0. : (z<-.01 ? -1. : 1.);
  }
  vec3 localAxis() {
    float side=steeringSign();
    if (side!=0.) return normalize(vec3(side,.21,0.));
    return vec3(trim.x, mount.x*trim.y - mount.y*trim.z, mount.y*trim.y + mount.x*trim.z);
  }
`
function jets(uniforms: Record<string, T.IUniform>, spot: boolean) {
  return new T.ShaderMaterial({
    uniforms, defines: spot ? { SPOT: 1 } : {},
    transparent: true, depthTest: true, depthWrite: false, side: T.DoubleSide, blending: T.AdditiveBlending,
    vertexShader: `
      uniform float power, time, turn;
      uniform vec2 exitPoint;
      ${mounting}
      varying vec2 coord;
      varying float energy, seed, stream;
      void main(){
        coord=uv;
        vec3 base=instanceMatrix[3].xyz;
        seed=fract(dot(base,vec3(.974,.768,.832)));
        float lat=base.z/35.;
        float side=steeringSign();
        float belt=abs(side);
        energy=power*mix(.78+.22*seed, .13*max(0.,turn*side),belt);
        vec3 direction=localAxis();
        vec3 axis=mat3(modelViewMatrix)*mat3(instanceMatrix)*direction;
        vec3 p=(modelViewMatrix*instanceMatrix*vec4(vec3(0.,bearing,0.)+direction*(exitPoint.y-swivel),1.)).xyz;
        float width=length(axis)*exitPoint.x;
        #ifdef SPOT
          float range=smoothstep(48.,125.,length(cameraPosition));
          p.xy+=position.xy*width*(14.+energy*14.+range*belt*25.);
          p.z+=width*.5;
        #else
          float h=uv.y;
          stream=smoothstep(11.,54.,length(p))*(1.-belt);
          // The hot core leaves along the actual nozzle axis. Beyond the
          // core the diffuse light joins the wake, along fleet-space +Z.
          // Integrate the changing tangent to keep the ribbon continuous.
          vec3 aft=mat3(modelViewMatrix)[2]*length(axis);
          float fade=exp(-10.*h);
          vec3 tangent=mix(axis,aft,stream*(1.-fade));
          vec3 across=cross(-p,tangent);
          across/=max(length(across),.0001);
          float reach=(.62+.53*lat)*(.65+.64*seed)*(1.-belt*.45);
          vec3 path=h*axis+stream*(h-.1*(1.-fade))*(aft-axis);
          p+=path*(mix(63.,143.,stream)+sin(time*3.+seed*6.))*reach*sqrt(energy);
          p+=across*position.x*width*(17.+stream*(8.+29.*h));
        #endif
        gl_Position=projectionMatrix*vec4(p,1.);
      }`,
    fragmentShader: `
      varying vec2 coord;
      varying float energy, seed, stream;
      uniform float time;
      void main(){
        #ifdef SPOT
          float r=length(coord-.5);
          float halo=exp(-28.*r*r), bulb=exp(-370.*r*r);
          vec3 light=vec3(.62,.81,.99)*(.42*halo+bulb)*(.49+.25*seed);
          light+=vec3(.32,.643,1.)*(.39*halo+bulb)*sqrt(energy);
          light+=vec3(.8,.91,1.)*exp(-1000.*r*r)*sqrt(energy);
        #else
          float h=coord.y;
          float r=abs(coord.x-.5)/(.81+.72*h+.64*h*h);
          float cone=1.-.31*h+.06*sin(h*32.-time*3.+seed*11.);
          float core=exp(-r*r*455./(cone*cone));
          float pulse=sin(86.*h-7.*time+seed*13.)+.43*sin(153.*h-time*8.);
          core*=1.+.12*pulse-.14*cos(h*27.);
          core*=1.-stream*smoothstep(.012,.24,h);
          float glow=exp(-43.*r*r)*(1.-stream*smoothstep(.02,.56,h)*.78);
          float f=pow(1.-h,1.75)*(1.+.1*sin(h*36.+seed*10.-time*6.));
          vec3 light=(vec3(.695,.925,1.)*core*(1.8-.85*h)+vec3(.112,.423,.89)*glow*.84)*sqrt(energy)*f;
        #endif
        gl_FragColor=vec4(light,1.);
      }`,
  })
}

export function createOrbit(loader: T.TextureLoader) {
  const group = new T.Group()
  const fleet = new T.Group()
  fleet.quaternion.setFromUnitVectors(new T.Vector3(0,0,1),north)
  const time = { value: 0 }, power = { value: 0 }
  const exitPoint = { value: new T.Vector2() }
  const trim = { value:new T.Vector3(0,1,0) }, turn = { value:0 }
  const uniforms = { time, power, exitPoint, trim, turn,
    swivel: {value:nozzle.swivelHeight}, bearing:{value:bearingHeight} }
  group.add(createEarth(loader, time, power), fleet)
  fleet.add(createVoyage(time, power))
  const stations: T.Matrix4[] = []
  const mounts: number[] = []
  for (const [row, [latitude, count, size]] of stationRings.entries()) {
    const lat = T.MathUtils.degToRad(latitude)
    const pitch = mountPitch(latitude)
    for (let i=0; i<count; i++) {
      mounts.push(Math.cos(pitch),Math.sin(pitch))
      const lon = 2 * Math.PI * (i + .5*(row%2)) / count
      const axis = new T.Vector3(Math.cos(lat)*Math.cos(lon),Math.cos(lat)*Math.sin(lon),Math.sin(lat))
      // Use the local meridian for every station, including the one that
      // fills the frame during the descent. Its seven decks stay registered.
      const east = new T.Vector3(-Math.sin(lon),Math.cos(lon),0)
      const forward = new T.Vector3().crossVectors(east,axis)
      const rotation = new T.Quaternion().setFromRotationMatrix(new T.Matrix4().makeBasis(east,axis,forward))
      stations.push(new T.Matrix4().compose(axis.multiplyScalar(radius),rotation,new T.Vector3().setScalar(size)))
    }
  }
  // Simplified radial section for the distant support and articulated crown.
  const crown = new T.LatheGeometry([
    [2.6,-.09],[2.5,.92],[2.21,1.23],[1.69,1.47],[1.74,1.87],[1.6,2.12],[1.53,2.32],
    [1.89,2.47],[1.45,2.82],[1,3.77],[.84,3.77],[.74,2.58],
  ].map(([x,y])=>new T.Vector2(x,y)),12)
  const parts:T.BufferGeometry[]=[crown]
  for(let i=0;i<steering.count;i++){
    const a=i*2*Math.PI/steering.count+steering.phase
    // One low-cost wedge per yoke keeps the same silhouette through the cut.
    parts.push(new T.BoxGeometry(.72,.36,1.54).rotateX(-.298).translate(0,1.914,2.47).rotateY(a))
    parts.push(new T.BoxGeometry(1.66,.56,5.62).rotateX(.15).translate(0,.61,4.4).rotateY(a))
    parts.push(new T.BoxGeometry(.76,.16,5.45).rotateX(.15).translate(0,.95,4.4).rotateY(a))
  }
  parts.push(new T.CylinderGeometry(7.6,7.8,.26,28,1,true))
  const hull = mergeGeometries(parts)
  for(const part of parts) part.dispose()
  const engines = new T.InstancedMesh(hull,new T.ShaderMaterial({
    uniforms,
    vertexShader: `
      varying float facing,level,trace;
      varying vec3 local;
      uniform vec2 exitPoint;
      ${mounting}
      void main() {
        vec3 p=position;
        vec3 n=normal;
        if(p.y>swivel) {
          vec3 direction=localAxis();
          if(p.y>3.7) {
            p.xz*=exitPoint.x;
            p.y=exitPoint.y;
          }
          vec3 axis=vec3(direction.z,0.,-direction.x);
          p.y-=swivel;
          p+=cross(axis,p)+cross(axis,cross(axis,p))/(1.+direction.y);
          p.y+=bearing;
          n+=cross(axis,n)+cross(axis,cross(axis,n))/(1.+direction.y);
        } else if (p.y>1.87) {
          p.y+=(bearing-swivel)*smoothstep(1.87,2.32,p.y);
        }
        local=position;
        level=p.y;
        trace=length(p.xz);
        vec3 eyePoint=(modelViewMatrix*instanceMatrix*vec4(p,1.)).xyz;
        facing=abs(normalize(normalMatrix*mat3(instanceMatrix)*n).z);
        gl_Position=projectionMatrix*vec4(eyePoint,1.);
      }`,
    fragmentShader: `
      varying float facing,level,trace;
      varying vec3 local;
      void main() {
        vec3 steel=mix(vec3(.05,.08,.11),vec3(.24,.32,.405),facing);
        float bearing=atan(local.x,local.z);
        float girder=sin(${steering.count*.5}*(bearing-${steering.phase}))*length(local.xz);
        float panel=step(.15,fract(trace*2.66))*step(.12,fract(girder*1.04));
        steel*=.54+.52*panel;
        float lamps=step(.67,cos(bearing*84.))*smoothstep(6.4,7.3,trace);
        steel+=vec3(.81,.41,.18)*lamps;
        steel+=vec3(.61,.29,.06)*exp(-60.*abs(level-1.48));
        steel+=vec3(.62,.28,.077)*exp(-80.*abs(level-2.1));
        steel+=vec3(.05,.27,.52)*smoothstep(2.4,3.7,level);
        gl_FragColor=vec4(steel,1.);
      }`,
  }),stations.length)
  const quad = new T.PlaneGeometry()
  const ribbon = new T.PlaneGeometry(1,1,1,12)
  const mount = new T.InstancedBufferAttribute(new Float32Array(mounts),2)
  for (const geometry of [hull,quad,ribbon]) geometry.setAttribute('mount',mount)
  const beams = new T.InstancedMesh(ribbon,jets(uniforms,false),stations.length)
  const spots = new T.InstancedMesh(quad,jets(uniforms,true),stations.length)
  engines.renderOrder=2
  beams.renderOrder=spots.renderOrder=3
  for (const mesh of [engines,beams,spots]) {
    mesh.frustumCulled = false
    stations.forEach((matrix,i)=>mesh.setMatrixAt(i,matrix))
    fleet.add(mesh)
  }
  let previousX = 0, previousZ = 0
  return {group,update(seconds:number,pose:EnginePose,film=false) {
    const dt=seconds-time.value
    time.value=seconds
    power.value=pose.power
    beams.visible=pose.power>0
    nozzleAxis(pose.tiltX,pose.tiltZ,trim.value)
    // Counter-pulses begin and arrest a course correction. Uncommanded
    // steering rings show only their navigation lights.
    const pulse=(t:number)=>Math.exp(-((seconds-t)**2)/.16)
    if (film) {
      turn.value=pulse(6.35)-pulse(8)+pulse(25)-pulse(26.5)
    } else if (dt>0 && dt<=.25) {
      const dx=pose.tiltX-previousX, dz=pose.tiltZ-previousZ
      const rate=Math.abs(dx)>Math.abs(dz) ? dx : dz
      turn.value=T.MathUtils.damp(turn.value,T.MathUtils.clamp(rate/(14*dt),-1,1),9,dt)
    } else turn.value=0
    previousX=pose.tiltX
    previousZ=pose.tiltZ
    exitPoint.value.set(pose.exitRadius,pose.exitY)
  }}
}
