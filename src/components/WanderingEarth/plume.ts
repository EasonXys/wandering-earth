import * as THREE from 'three'

// One bilinear lookup gives two adjacent slices of a repeatable 3D noise field.
function flowTexture() {
  const size = 128
  const data = new Uint8Array(size * size * 4)
  let seed = 7429
  for (let i = 0; i < data.length; i += 4) {
    seed = (Math.imul(1664525, seed) + 1013904223) >>> 0
    data[i] = seed >>> 24
    data[i + 3] = 255
  }
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const next = ((y + 17) % size) * size + (x + 37) % size
      data[(y * size + x) * 4 + 1] = data[next * 4]
    }
  }
  const texture = new THREE.DataTexture(data, size, size)
  texture.wrapS = texture.wrapT = THREE.RepeatWrapping
  texture.magFilter = texture.minFilter = THREE.LinearFilter
  texture.needsUpdate = true
  return texture
}

const vertexShader = /* glsl */ `
  varying vec3 eye;
  varying vec3 farPoint;
  void main() {
    // Inverse of the orthogonal, non-uniformly scaled model-view transform.
    mat3 basis = mat3(modelViewMatrix);
    eye = (-modelViewMatrix[3].xyz * basis) / vec3(
      dot(basis[0], basis[0]), dot(basis[1], basis[1]), dot(basis[2], basis[2])
    );
    farPoint = position;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`

const fragmentShader = /* glsl */ `
  varying vec3 eye;
  varying vec3 farPoint;
  uniform sampler2D flow;
  uniform float aspect;
  uniform float power;
  uniform float travel;
  uniform mat4 projectionMatrix;

  float turbulence(vec3 p) {
    vec3 f = fract(p);
    f = f * f * (3.0 - 2.0 * f);
    vec2 uv = floor(p.xz) + f.xz + vec2(37.0, 17.0) * floor(p.y);
    vec2 slices = texture2D(flow, (uv + 0.5) / 128.0).rg;
    return mix(slices.r, slices.g, f.y) - 0.5;
  }

  vec3 emission(vec3 p) {
    float h = clamp(p.y, 0.0, 1.0);
    float axial = h * aspect;
    float r2 = dot(p.xz, p.xz);
    float fade = (1.0 - h) * (1.0 - smoothstep(0.65, 1.0, h));
    float spread = smoothstep(-0.05, 0.07 + r2 * 0.17, axial);
    vec3 glow = vec3(0.005, 0.044, 0.26) * exp(-1.35 * r2) * spread * (1.0 - smoothstep(3.2, 6.25, r2));
    if (r2 > 2.56) return glow * fade;

    vec3 stream = vec3(p.x, axial - travel, p.z);
    float eddy = turbulence(stream * vec3(3.1, 1.3, 3.1));
    float fine = turbulence(stream * vec3(10.0, 3.2, 10.0) + eddy * 0.8);
    float strands = turbulence(stream * vec3(42.0, 1.45, 42.0) + eddy * 1.2);
    float mixLayer = (eddy + 0.55 * fine) * smoothstep(0.0, 0.8, axial);

    // Stationary expansion/compression cells, with faster moving plasma inside.
    float phase = 3.15 * axial / (0.8 + 0.3 * power);
    float wave = sin(phase) * exp(-3.2 * h);
    float radius = (0.91 + 0.14 * wave) * (1.0 - 0.70 * h * h);
    float r = max(0.0, length(p.xz) - mixLayer * (0.39 + 0.71 * h)) / radius;
    float rim = 1.0 - smoothstep(0.67, 1.07 + h * 0.4, r);
    float shock = abs(r - 0.70 * abs(sin(0.5 * phase + 0.8)));
    float compression = exp(-12.0 * shock - 4.0 * h);
    float core = exp(-3.3 * r * r) * (1.0 - 0.22 * wave);
    float textureLight = 0.93 + 1.2 * mixLayer + 1.22 * strands;
    vec3 hot = vec3(2.63, 2.54, 2.33) * core * exp(-5.8 * h);
    vec3 sheath = vec3(0.018, 0.56, 1.56) * rim * (0.56 + compression * 1.45);
    return fade * (glow + (hot + sheath) * max(0.0, textureLight));
  }

  void main() {
    // Trace from the back face to the nearest box plane, or the eye if inside.
    vec3 ray = eye - farPoint;
    vec3 bounds = mix(vec3(-2.6, 0.0, -2.6), vec3(2.6, 1.0, 2.6), step(0.0, ray));
    vec3 limits = abs(bounds - farPoint) / max(abs(ray), vec3(0.000001));
    float span = min(1.0, min(limits.x, min(limits.y, limits.z)));
    vec3 segment = ray * span;

    // Depth-test at the near side so the far wall cannot cut into the nozzle.
    #if __VERSION__ >= 300
      float w = max(0.00001, (1.0 - span) / gl_FragCoord.w);
      gl_FragDepthEXT = clamp(0.5 * (1.0 - projectionMatrix[2][2] + projectionMatrix[3][2] / w), 0.0, 1.0);
    #endif

    const int steps = 16;
    float jitter = 0.265 + 0.47 * fract(52.982 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715))));
    vec3 light = vec3(0.0);
    for (int i = 0; i < steps; i++) {
      light += emission(farPoint + segment * ((float(i) + jitter) / float(steps)));
    }
    float path = length(segment * vec3(1.0, aspect, 1.0));
    light *= min(path, 9.0) * pow(power, 0.65) / float(steps);
    gl_FragColor = vec4(1.0 - exp(-light), 1.0);
    #include <colorspace_fragment>
  }
`

/** The nozzle and the volume share a local +Y axis. Time is in seconds. */
export function createPlume() {
  const group = new THREE.Group()
  const flow = flowTexture()
  const uniforms = {
    flow: { value: flow },
    power: { value: 0 },
    travel: { value: 0 },
    aspect: { value: 1 },
  }
  const material = new THREE.ShaderMaterial({
    uniforms, vertexShader, fragmentShader,
    transparent: true,
    blending: THREE.AdditiveBlending,
    side: THREE.BackSide,
    depthWrite: false,
  })
  // Soft optical spill just above the metal lip. This also lights the
  // silhouette in low-angle views where the inner wall is hidden.
  const halo = new THREE.Mesh(new THREE.PlaneGeometry(), new THREE.ShaderMaterial({
    uniforms, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    vertexShader: `
      varying vec2 offset;
      void main() {
        offset = position.xy;
        vec4 center = modelViewMatrix[3];
        center.xy += offset * vec2(length(modelViewMatrix[0].xyz),length(modelViewMatrix[1].xyz));
        center.z += length(modelViewMatrix[2].xyz);
        gl_Position = projectionMatrix * center;
      }`,
    fragmentShader: `
      varying vec2 offset;
      uniform float power;
      void main() {
        float r = dot(offset,offset);
        vec3 flare = vec3(.08,.48,.98)*exp(-22.*r) + vec3(.29,.58,1.)*exp(-50.*r);
        gl_FragColor = vec4(flare,.59*sqrt(power));
      }`,
  }))
  group.add(halo)
  const volume = new THREE.Mesh(new THREE.BoxGeometry(5.2, 1, 5.2).translate(0, 0.5, 0), material)
  group.add(volume)

  let travel = 0, previous = 0
  function update(time: number, power: number, exitY: number, exitRadius: number, film = false) {
    const thrust = THREE.MathUtils.clamp(power, 0, 1)
    const dt = THREE.MathUtils.clamp(time - previous, 0, 0.1)
    previous = time
    volume.visible = halo.visible = thrust > 0.001
    if (!volume.visible) return
    const height = (film ? 21 : 13) * Math.pow(thrust, 0.72)
    halo.position.y = exitY + 0.012
    halo.scale.set(6.2 * exitRadius, 1.5 * exitRadius, exitRadius + 0.18)
    volume.position.y = exitY
    volume.scale.set(exitRadius, height, exitRadius)
    uniforms.power.value = thrust
    uniforms.aspect.value = height / exitRadius
    // Constant-density momentum approximation F ~ rho * A * v².
    // The noise field is measured in exit radii, so divide v by radius again.
    travel += dt * 5.5 * Math.sqrt(thrust) / (exitRadius * exitRadius)
    uniforms.travel.value = film ? time * 4.5 : travel
  }

  return { group, update }
}
