import * as T from 'three'
import { radius } from './earth'

type Scalar = T.IUniform<number>

// This whole field lives in the fleet's polar frame. Keeping Earth at the
// origin avoids losing precision over long voyages. Relative flow runs +Z.
export function createVoyage(time: Scalar, power: Scalar) {
  let state = 6139
  const rand = () => {
    state = (Math.imul(1664525, state) + 1013904223) >>> 0
    return state / 4294967296
  }
  const noise = new T.DataTexture(Uint8Array.from({length: 128*128*4}, () => 256*rand()), 128,128)
  noise.wrapS = noise.wrapT = T.RepeatWrapping
  noise.minFilter = noise.magFilter = T.LinearFilter
  noise.needsUpdate = true
  const uniforms = { time, power, radius:{value:radius}, noise:{value:noise} }
  const layers = new T.Group()
  function layer(count:number, segments:number, vertexShader:string, fragmentShader:string) {
    const sheet = new T.PlaneGeometry(1,1,segments,1)
    const geometry = new T.InstancedBufferGeometry()
    geometry.setIndex(sheet.index)
    geometry.setAttribute('position',sheet.attributes.position)
    geometry.setAttribute('uv',sheet.attributes.uv)
    const seeds = Float32Array.from({length:count*4},rand)
    geometry.setAttribute('seed',new T.InstancedBufferAttribute(seeds,4))
    geometry.instanceCount=count
    const mesh = new T.Mesh(geometry,new T.ShaderMaterial({
      vertexShader,fragmentShader,uniforms,
      side:T.DoubleSide,transparent:true,blending:T.AdditiveBlending,depthWrite:false,
    }))
    mesh.material.forceSinglePass = true
    mesh.frustumCulled=false
    mesh.renderOrder=4
    layers.add(mesh)
  }

  // Flow sheets leave different latitudes. Their cross sections first
  // expand past the limb, then contract into the far, turbulent wake.
  layer(182,96,`
    uniform float time,radius,power;
    attribute vec4 seed;
    varying vec2 coord;
    varying float gain,phase;
    void main() {
      float angle=6.2831853*seed.x;
      float start=mix(-.18,.97,seed.y*seed.y);
      float reach=3.1+4.8*seed.z;
      float h=uv.x*reach;
      float z=h+start;
      float spread=smoothstep(.0,1.9,h);
      float t=h*4.7-time*1.22;
      float rf=sqrt(1.-start*start);
      float r=rf*mix(1.,.18+.44*seed.w,smoothstep(.08,1.5,z));
      r=max(r,sqrt(max(0.,1.-z*z)));
      r+=.008+.044*sin(h*2.7)*exp(-.75*h);
      r+=(.024*sin(t+angle*6.)+.012*sin(2.17*t+seed.w*31.)+
          .11*sin(.53*t+angle*3.))*smoothstep(.0,1.15,h);
      angle+=spread*(.18*sin(.7*t+seed.y*6.)+.12*h);
      vec3 p=vec3(r*cos(angle),r*sin(angle),z)*radius;
      vec3 eye=(modelViewMatrix*vec4(p,1.)).xyz;
      vec3 side=cross(normalize(-eye),mat3(modelViewMatrix)[2]);
      float projected=length(side);
      float width=(.019+.19*seed.w*seed.w)*radius*(.48+smoothstep(0.,.91,h));
      eye+=side/max(.001,projected)*position.y*width;
      gl_Position=projectionMatrix*vec4(eye,1.);
      coord=vec2(h,uv.y);
      phase=seed.y*6.;
      gain=(.217*sqrt(power))*smoothstep(.0,.14,h)*pow(1.-uv.x,1.6)
        *smoothstep(.12,.88,projected)*(.33+.67*seed.z)
        *(.55+.45*smoothstep(51.,141.,length(cameraPosition)))
        *(.26+1.01*smoothstep(.18,1.,z));
    }`,`
    uniform sampler2D noise;
    uniform float time;
    varying vec2 coord;
    varying float gain,phase;
    void main() {
      vec2 uv=vec2(.066*coord.x-time*.016,coord.y*.044)+phase;
      float curve=texture2D(noise,uv*.51).r-.5;
      float v=coord.y+.26*curve;
      float broad=max(0.,1.-abs(coord.y*2.-1.));
      float fold=exp(-220.*(v-.5)*(v-.5));
      float grain=texture2D(noise,uv+curve*.019).g;
      float density=broad*broad*(.31+grain*.64)+.74*fold*grain;
      gl_FragColor=vec4(vec3(.46,.68,.927)+vec3(.24,.19,.07)*fold,gain*density);
    }`)

  // Fine ice shed at the leading polar cap, travelling over the spherical
  // surface before it breaks into long filaments behind the equator.
  layer(12600,1,`
    uniform float time,radius,power;
    attribute vec4 seed;
    varying vec2 coord;
    varying float brightness;
    void main(){
      float age=fract(seed.x+time*(.058+.055*seed.z));
      float a=seed.y*6.2831853+.025*sin(seed.y*23.+age*9.);
      float arc=.16+age*2.36;
      float z=-cos(min(arc,1.5708))+max(0.,arc-1.5708)*2.;
      float r=sin(min(arc,1.5708))*(1.004+.036*seed.w*seed.w);
      r+=max(z,0.)*(.24*seed.z-.31);
      vec3 p=vec3(r*cos(a),r*sin(a),z)*radius;
      vec4 eye=modelViewMatrix*vec4(p,1.);
      vec3 d=vec3(cos(arc)*cos(a),cos(arc)*sin(a),sin(arc));
      vec2 tangent=(mat3(modelViewMatrix)*d).xy;
      tangent/=max(.01,length(tangent));
      float width=(.024+.092*pow(seed.w,4.))*max(1.,-eye.z*.014);
      eye.xy+=width*(vec2(-tangent.y,tangent.x)*position.y+
        tangent*position.x*(1.4+seed.z*3.6));
      coord=position.xy;
      brightness=(.32+.66*seed.z)*smoothstep(.0,.08,age)*(1.-smoothstep(.5,1.,age));
      brightness*=(.32+.49*power)*(1.-.66*smoothstep(.19,.52,age));
      gl_Position=projectionMatrix*eye;
    }`,`
    varying vec2 coord;
    varying float brightness;
    void main(){gl_FragColor=vec4(.63,.81,1.,brightness*exp(-11.*dot(coord,coord)));}`)

  // Nearby drifting debris carries parallax. The distant stars do not
  // stretch with Earth, and every individual mote wraps out of view.
  layer(3500,1,`
    uniform float time;
    attribute vec4 seed;
    varying vec2 coord;
    varying float brightness;
    void main(){
      float age=fract(seed.z+time*.026);
      vec3 p=vec3((seed.xy-.5)*510.,(age-.5)*780.);
      vec4 eye=modelViewMatrix*vec4(p,1.);
      float size=(.08+.25*seed.w*seed.w)*max(1.,-eye.z*.008);
      eye.xy+=position.xy*size+mat3(modelViewMatrix)[2].xy*position.x*.44;
      brightness=smoothstep(.0,.12,min(age,1.-age))*
        smoothstep(40.,55.,length(p.xy))*smoothstep(7.,36.,-eye.z)*
        (1.-smoothstep(230.,390.,-eye.z))*(.18+.61*seed.w);
      coord=position.xy;
      gl_Position=projectionMatrix*eye;
    }`,`
    varying vec2 coord;
    varying float brightness;
    void main(){gl_FragColor=vec4(.74,.86,1.,brightness*exp(-13.*dot(coord,coord)));}`)
  return layers
}
