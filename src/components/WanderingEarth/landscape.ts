import * as T from 'three'
import { ImprovedNoise } from 'three/examples/jsm/math/ImprovedNoise.js'

function height(x: number, z: number, r: number, noise: ImprovedNoise) {
  let ridges = 0
  let scale = 0.088
  for (let octave = 0; octave < 6; octave++) {
    const ridge = 1 - Math.abs(noise.noise(x * scale, z * scale, 12.4))
    ridges += (ridge * ridge - 0.43) * Math.pow(0.51, octave)
    scale *= 2.03
  }
  const near = T.MathUtils.smoothstep(r, 7.6, 14)
  const range = T.MathUtils.smoothstep(r, 12, 38)
  return near * ((0.066 + 3.55 * range) * ridges + 0.4 * range - 0.06)
}

export function createLandscape() {
  const noise = new ImprovedNoise()
  // Polar tessellation keeps nearby snow and distant peaks equally legible.
  const slices = 640, rows = 165
  const terrain = new T.PlaneGeometry(1, 1, slices, rows)
  const pos = terrain.attributes.position
  for (let j = 0; j <= rows; j++) {
    const r = 2.1 * Math.pow(50, j / rows)
    for (let i = 0; i <= slices; i++) {
      const phi = i * Math.PI * 2 / slices
      const x = r * Math.sin(phi), z = r * Math.cos(phi)
      pos.setXYZ(j * (slices + 1) + i, x, height(x, z, r, noise), z)
    }
  }
  terrain.computeVertexNormals()
  const art = new T.ShaderMaterial({
    uniforms: { time: {value:0}, power: {value:0} },
    vertexShader: `
      varying vec3 world, slope;
      void main() {
        world = position;
        slope = normal;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.);
      }`,
    fragmentShader: `
      varying vec3 world, slope;
      uniform float time, power;
      float hash(vec2 p) {
        vec3 q = fract(p.xyx * vec3(.1031,.103,.0973));
        q += dot(q, q.yzx + 33.33);
        return fract((q.x+q.y)*q.z);
      }
      float iceNoise(vec2 p) {
        vec2 i = floor(p), f = fract(p);
        f = f*f*(3.-2.*f);
        return mix(mix(hash(i),hash(i+vec2(1.,0.)),f.x),
                   mix(hash(i+vec2(0.,1.)),hash(i+1.),f.x),f.y);
      }
      void main() {
        vec3 n = normalize(slope);
        vec3 viewRay = world-cameraPosition;
        float dist = length(viewRay);
        float r = length(world.xz);
        vec2 p = world.xz + world.y*.57;
        float grain = iceNoise(p*2.8)*.5 + iceNoise(p*9.3)*.3 + iceNoise(p*34.)*.2;
        float snow = smoothstep(.55,1.1,n.y + grain*.42-.19);
        float lit = max(dot(n,normalize(vec3(-.87,.34,-.36))),0.);
        vec3 ice = mix(vec3(.044,.081,.13),vec3(.245,.36,.48),snow);
        ice *= (.31+grain*.48) * (.54+lit*.91);
        ice += vec3(.51,.30,.19)*pow(lit,4.)*snow;
        ice *= .27+.73*smoothstep(3.,7.97,r);
        float spoke = abs(sin(3.5*(atan(world.x,world.z)-.13))) * r / 3.5;
        float ducts = smoothstep(.52,1.28,spoke);
        float station = smoothstep(.63,1.4,length(vec2(spoke,r-6.7)));
        ice *= mix(.31,1.,min(station, max(ducts,smoothstep(7.3,7.8,r))));
        vec2 wind=vec2(.31*time,.02*time);
        float veil=iceNoise(p*vec2(.48,1.54)+wind);
        float flurry=iceNoise(p*vec2(.52,5.4)+wind*1.75);
        ice+=vec3(.031,.059,.086)*smoothstep(.35,.86,veil*.8+.2*flurry);
        // The column above the outlet is visible from the unshadowed ice.
        ice+=power*vec3(.06,.18,.32)*exp(-.12*r)*(.54+flurry)*smoothstep(.8,2.,spoke);
        float haze = 1.-exp(-max(0., dist-9.)*.032);
        vec3 v = normalize(viewRay);
        float sun = pow(max(dot(v,normalize(vec3(-.929,0.,-.37))),0.),14.);
        vec3 air = vec3(.085,.164,.235) + sun * vec3(.29,.12,.068);
        gl_FragColor = vec4(mix(ice,air,haze),1.);
      }`,
  })
  return new T.Mesh(terrain, art)
}
