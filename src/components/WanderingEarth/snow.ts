import * as T from 'three'

// Sparse ice crystals in the foreground make the speed of the ground pass
// legible. World-space positions stay deterministic while scrubbing.
export function createSnow() {
  const geometry = new T.InstancedBufferGeometry()
  const quad = new T.PlaneGeometry()
  geometry.setIndex(quad.index)
  geometry.setAttribute('position', quad.attributes.position)
  const seeds = new Float32Array(4200 * 3)
  let state = 146
  for (let i = 0; i < seeds.length; i++) {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0
    seeds[i] = state / 4294967296
  }
  geometry.setAttribute('seed', new T.InstancedBufferAttribute(seeds,3))
  geometry.instanceCount = seeds.length / 3
  const material = new T.ShaderMaterial({
    uniforms: { time: {value:0}, power: {value:0} },
    depthWrite:false, transparent:true, blending:T.AdditiveBlending,
    vertexShader: `
      uniform float time, power;
      attribute vec3 seed;
      varying vec2 delta;
      varying float intensity;
      void main(){
        vec3 p=fract(seed+time*vec3(.036+seed.y*.03,-.049,.006))*vec3(32.,8.,32.)-vec3(16.,0.,16.);
        float d=length(p.xz);
        vec2 outflow=p.xz/max(d,.001);
        p.xz+=outflow*power*1.32;
        p.y+=.073*sin(p.z+p.x*2.)+power*.33;
        vec4 eye=modelViewMatrix*vec4(p,1.);
        float size=.006+.017*seed.z;
        delta=position.xy;
        vec2 drift=(mat3(viewMatrix)*vec3(1.,-.27,.1)).xy;
        eye.xy+=size*(delta.y*vec2(-drift.y,drift.x)+delta.x*drift*(2.+power*2.));
        intensity=smoothstep(.9,3.,-eye.z)*(1.-smoothstep(6.,18.,-eye.z))*
          (1.-smoothstep(4.6,7.8,p.y))*(.15+power*.27);
        gl_Position=projectionMatrix*eye;
      }`,
    fragmentShader: `
      varying vec2 delta;
      varying float intensity;
      void main(){
        gl_FragColor=vec4(.65,.85,1.,intensity*exp(-14.*dot(delta,delta)));
      }`,
  })
  const mesh = new T.Mesh(geometry,material)
  mesh.frustumCulled = false
  mesh.renderOrder = 5
  return mesh
}
