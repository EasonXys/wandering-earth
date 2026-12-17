import * as T from 'three'
import { stationRings } from '../../constants'
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js'
import { north } from './cosmos'
import { createVoyage } from './voyage'
import { nozzle, nozzleAxis } from './kinematics'
import { createEarth, radius } from './earth'
import type { EnginePose } from './kinematics'

// All station layers test against the opaque Earth depth buffer. Even at
// the limb, only the part of a jet above the horizon is visible.
// Billboards are anchored at each physical nozzle. The long axis stays radial
// while the short axis turns toward the viewer. One draw per layer.
function jets(uniforms: Record<string, T.IUniform>, spot: boolean) {
  return new T.ShaderMaterial({
    uniforms, defines: spot ? { SPOT: 1 } : {},
    transparent: true, depthTest: true, depthWrite: false, side: T.DoubleSide, blending: T.AdditiveBlending,
    vertexShader: `
      uniform float power, time;
      uniform vec2 exitPoint;
      uniform float swivel;
      uniform vec3 direction;
      varying vec2 coord;
      varying float energy, seed;
      void main(){
        coord=uv;
        vec3 base=instanceMatrix[3].xyz;
        seed=fract(dot(base,vec3(.974,.768,.832)));
        float lat=base.z/35.;
        energy=power*(.73+.27*seed);
        float belt=1.-smoothstep(.01,.16,lat);
        vec3 axis=mat3(modelViewMatrix)*mat3(instanceMatrix)*direction;
        vec3 p=(modelViewMatrix*instanceMatrix*vec4(vec3(0.,swivel,0.)+direction*(exitPoint.y-swivel),1.)).xyz;
        float width=length(axis)*exitPoint.x;
        #ifdef SPOT
          float range=smoothstep(48.,125.,length(cameraPosition));
          p.xy+=position.xy*width*(13.+energy*14.+range*belt*22.);
          p.z+=width*.5;
        #else
          vec3 across=cross(-p,axis);
          across/=max(length(across),.0001);
          float lengthScale=(.41+.81*lat)*(.58+.63*seed);
          float range=smoothstep(38.,132.,length(cameraPosition));
          lengthScale*=1.-range*belt*.76;
          p+=axis*uv.y*(mix(71.,32.,range)+sin(time*3.+seed*6.))*lengthScale*sqrt(energy);
          p+=across*position.x*width*(13.+16.*uv.y);
        #endif
        gl_Position=projectionMatrix*vec4(p,1.);
      }`,
    fragmentShader: `
      varying vec2 coord;
      varying float energy,seed;
      uniform float time;
      void main(){
        #ifdef SPOT
          float r=length(coord-.5);
          float halo=exp(-28.*r*r), bulb=exp(-370.*r*r);
          vec3 light=vec3(1.,.5,.16)*(.39*halo+bulb)*(.21+.12*seed);
          light+=vec3(.25,.59,1.)*(.38*halo+bulb)*sqrt(energy);
          light+=vec3(.8,.91,1.)*exp(-1000.*r*r)*sqrt(energy);
        #else
          float r=abs(coord.x-.5);
          float h=coord.y;
          float cone=1.-.31*h+.06*sin(h*32.-time*3.+seed*11.);
          float core=exp(-r*r*455./(cone*cone));
          float pulse=sin(86.*h-7.*time+seed*13.)+.43*sin(153.*h-time*8.);
          core*=1.+.12*pulse-.14*cos(h*27.);
          float glow=exp(-43.*r*r);
          float f=pow(1.-h,1.9)*(1.+.1*sin(h*36.+seed*10.-time*6.));
          vec3 light=(vec3(.6,.89,1.)*core*1.65+vec3(.072,.35,.83)*glow*.74)*sqrt(energy)*f;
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
  const direction = { value:new T.Vector3(0,1,0) }
  const uniforms = { time, power, exitPoint, direction,
    swivel: {value:nozzle.swivelHeight} }
  group.add(createEarth(loader, time, power), fleet)
  fleet.add(createVoyage(time, power))
  const stations: T.Matrix4[] = []
  const up = new T.Vector3(0,1,0)
  for (const [row, [latitude, count, size]] of stationRings.entries()) {
    const lat = T.MathUtils.degToRad(latitude)
    for (let i=0; i<count; i++) {
      const lon = 2 * Math.PI * (i + .5*(row%2)) / count
      const axis = new T.Vector3(Math.cos(lat)*Math.cos(lon),Math.cos(lat)*Math.sin(lon),Math.sin(lat))
      const rotation = new T.Quaternion().setFromUnitVectors(up,axis)
      stations.push(new T.Matrix4().compose(axis.multiplyScalar(radius),rotation,new T.Vector3().setScalar(size)))
    }
  }
  // Simplified radial section for the distant support and articulated crown.
  const crown = new T.LatheGeometry([
    [4.2,-.09],[3.8,.41],[1.75,1.1],[1.95,2.1],[1.33,2.32],
    [1.56,2.47],[1.45,2.82],[1,3.77],[.84,3.77],[.74,2.58],
  ].map(([x,y])=>new T.Vector2(x,y)),12)
  const parts:T.BufferGeometry[]=[crown]
  for(let i=0;i<7;i++){
    const a=i*2*Math.PI/7+.13
    parts.push(new T.BoxGeometry(1.34,.56,5.62).rotateX(.15).translate(0,.48,4.4).rotateY(a))
    parts.push(new T.BoxGeometry(.62,.16,5.45).rotateX(.15).translate(0,.84,4.4).rotateY(a))
  }
  parts.push(new T.CylinderGeometry(7.6,7.8,.26,28,1,true))
  const hull = mergeGeometries(parts)
  for(const part of parts) part.dispose()
  const engines = new T.InstancedMesh(hull,new T.ShaderMaterial({
    uniforms,
    vertexShader: `
      varying float facing,level,trace;
      uniform vec2 exitPoint;
      uniform float swivel;
      uniform vec3 direction;
      void main() {
        vec3 p=position;
        vec3 n=normal;
        if(p.y>swivel) {
          if(p.y>3.7) {
            p.xz*=exitPoint.x;
            p.y=exitPoint.y;
          }
          vec3 axis=vec3(direction.z,0.,-direction.x);
          p.y-=swivel;
          p+=cross(axis,p)+cross(axis,cross(axis,p))/(1.+direction.y);
          p.y+=swivel;
          n+=cross(axis,n)+cross(axis,cross(axis,n))/(1.+direction.y);
        }
        level=p.y;
        trace=length(p.xz);
        vec3 eyePoint=(modelViewMatrix*instanceMatrix*vec4(p,1.)).xyz;
        facing=abs(normalize(normalMatrix*mat3(instanceMatrix)*n).z);
        gl_Position=projectionMatrix*vec4(eyePoint,1.);
      }`,
    fragmentShader: `
      varying float facing,level,trace;
      void main() {
        vec3 steel=mix(vec3(.05,.08,.11),vec3(.25,.42,.58),facing);
        steel+=vec3(.24,.13,.044)*smoothstep(6.,7.,trace);
        steel+=vec3(.62,.28,.077)*exp(-80.*abs(level-2.1));
        steel+=vec3(.05,.27,.52)*smoothstep(2.4,3.7,level);
        gl_FragColor=vec4(steel,1.);
      }`,
  }),stations.length)
  const quad = new T.PlaneGeometry()
  const beams = new T.InstancedMesh(quad,jets(uniforms,false),stations.length)
  const spots = new T.InstancedMesh(quad,jets(uniforms,true),stations.length)
  engines.renderOrder=2
  beams.renderOrder=spots.renderOrder=3
  for (const mesh of [engines,beams,spots]) {
    mesh.frustumCulled = false
    stations.forEach((matrix,i)=>mesh.setMatrixAt(i,matrix))
    fleet.add(mesh)
  }
  return {group,update(seconds:number,pose:EnginePose) {
    time.value=seconds
    power.value=pose.power
    beams.visible=pose.power>0
    nozzleAxis(pose.tiltX,pose.tiltZ,direction.value)
    exitPoint.value.set(pose.exitRadius,pose.exitY)
  }}
}
