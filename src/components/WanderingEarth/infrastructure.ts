import * as T from 'three'
import { Assembly } from './fabrication'

const recess = 0x111920, dark = 0x293641, iron = 0x54616a, trim = 0x94a0a4
const plate = 0x6f7d85, oxide = 0x764b3b, amber = 0xffc585, signal = 0xff4831
const supports = 7, phase = 0.13, gap = phase + Math.PI / supports
type Profile = [number, number][]
type Point = [number, number, number]

// The same longitudinal section drives both the shell and all top fittings.
// Radius runs out along +Z. Height is measured to the deck, not the crown trim.
const section: Profile = [
  [1.95, 1.26], [2.86, 1.245], [3.38, 1.2], [4.04, 1.055],
  [4.87, 0.793], [5.53, 0.605], [6.29, 0.516], [7.30, 0.516],
]

function deckHeight(z: number) {
  for (let i = 1; i < section.length; i++) {
    const [r, h] = section[i], [prevR, prevH] = section[i - 1]
    if (z <= r) return T.MathUtils.lerp(prevH, h, (z - prevR) / (r - prevR))
  }
  return section[section.length - 1][1]
}

function web(a: Assembly, profile: Profile, width: number, x: number, color: number) {
  const shape = new T.Shape(profile.map(([z, h]) => new T.Vector2(-z, h)))
  const g = new T.ExtrudeGeometry(shape, { depth: width, bevelEnabled: false })
  a.add(g.rotateY(Math.PI / 2), color, x - width / 2)
}

function armor(a: Assembly, outline: Profile, thickness: number, lift: number, color: number) {
  const shape = new T.Shape(outline.map(([x, z]) => new T.Vector2(x, -z)))
  const g = new T.ExtrudeGeometry(shape, { depth: thickness, bevelEnabled: false })
  g.rotateX(-Math.PI / 2)
  const verts = g.attributes.position
  for (let i = 0; i < verts.count; i++) {
    verts.setY(i, verts.getY(i) + lift + deckHeight(verts.getZ(i)))
  }
  g.computeVertexNormals()
  a.add(g, color)
}

function deckBox(a: Assembly, color: number, x: number, z: number, w: number, d: number, h: number, lift = 0) {
  const pitch = Math.atan2(deckHeight(z - d / 2) - deckHeight(z + d / 2), d)
  a.box(color, w, h, d / Math.cos(pitch), x, deckHeight(z) + lift + h / 2, z, 0, pitch)
}

function buildWeb(a: Assembly, lamps: Assembly) {
  // The hollow spans have solid crowns and lower chords. Leave the lateral
  // galleries open so the cross-frames and nested pipe runs read in silhouette.
  for (let i = 1; i < section.length - 1; i++) {
    const [z0, h0] = section[i - 1], [z1, h1] = section[i]
    const z = (z0 + z1) / 2, d = z1 - z0
    deckBox(a, iron, 0, z, 1.57, d, 0.067, -0.067)
    deckBox(a, dark, 0, z, 1.51, d, 0.052, -0.489)
    deckBox(a, recess, 0, z, 0.77, d, 0.42, -0.453)
    for (const side of [-1, 1]) {
      const x = side * 0.681
      const point = (t: number, below: number, offset = 0): Point =>
        [x + side * offset, T.MathUtils.lerp(h0, h1, t) - below, z0 + t * d]
      for (const y of [0.139, 0.362]) {
        a.span(iron, point(0, y, -0.141), point(1, y, -0.141), 0.041)
        deckBox(a, dark, x * 0.84, z, 0.33, d, 0.026, -y - 0.063)
        for (const t of [0.22, 0.68]) {
          const [u, v, r] = point(t, y, -0.144)
          a.box(iron, 0.169, 0.103, d * 0.21, u, v, r)
          a.box(plate, 0.103, 0.047, d * 0.16, u + side * 0.106, v, r)
        }
      }
      a.span(trim, point(0, 0.442, 0.048), point(1, 0.442, 0.048), 0.014)
      a.span(iron, point(0, 0.423, 0.021), point(0.51, 0.057, 0.021), 0.047, 0.042)
      a.span(iron, point(0.51, 0.057, 0.021), point(1, 0.423, 0.021), 0.047, 0.042)
      a.box(iron, 0.135, 0.527, 0.072, side * 0.73, h0 - 0.236, z0)
      a.box(trim, 0.027, 0.498, 0.045, side * 0.804, h0 - 0.236, z0)
      for (const offset of [0.082, 0.399]) {
        a.box(dark, 0.142, 0.061, 0.112, side * 0.751, h0 - offset, z0)
      }
      for (let k = 0; k < 9; k++) {
        if ((k + i) % 4 === 0) continue
        const [u, v, r] = point((k + 0.5) / 9, 0.263, -0.181)
        lamps.box(k % 3 ? amber : 0xe07c44, 0.024, 0.016, 0.031, u, v, r)
      }
    }
  }
}

function buildDeck(a: Assembly) {
  for (let i = 1; i < section.length - 1; i++) {
    const z0 = section[i - 1][0] + 0.01, z1 = section[i][0] - 0.01
    const d = z1 - z0, z = (z1 + z0) / 2
    deckBox(a, dark, 0, z, 0.366, d, 0.056)
    for (const side of [-1, 1]) {
      // Clipped corners, side seams and diagonal gussets break up the top plane.
      const outline: Profile = [[0.193, z0], [0.641, z0], [0.766, z0 + 0.105],
        [0.766, z1 - 0.122], [0.677, z1], [0.274, z1], [0.193, z1 - 0.099]]
      armor(a, outline.map(([x, r]) => [x * side, r]), 0.026, 0, i % 3 ? plate : iron)
      const x = side * 0.456
      deckBox(a, dark, x, z, 0.377, d * 0.67, 0.01, 0.026)
      const x0 = side * (i % 2 ? 0.24 : 0.689), x1 = side * (i % 2 ? 0.689 : 0.24)
      a.span(trim, [x0, deckHeight(z0) + 0.052, z0], [x1, deckHeight(z1) + 0.052, z1], 0.033, 0.025)
      deckBox(a, plate, side * 0.681, z, 0.124, d * 0.593, 0.044, 0.028)
      deckBox(a, trim, side * 0.662, z, 0.018, d * 0.493, 0.012, 0.072)
      deckBox(a, iron, side * 0.356, z, 0.146, d * 0.39, 0.048, 0.04)
      deckBox(a, trim, side * 0.358, z, 0.094, d * 0.274, 0.011, 0.088)
      for (let j = 0; j < 6; j++) {
        deckBox(a, iron, side * 0.528, z0 + d * (0.2 + j * 0.096), 0.135, 0.021, 0.012, 0.036)
      }
      const pipe = side * 0.095
      a.span(plate, [pipe, deckHeight(z0) + 0.082, z0 - 0.018],
        [pipe, deckHeight(z1) + 0.082, z1 + 0.018], 0.047)
      deckBox(a, trim, side * 0.17, z, 0.022, d, 0.052, 0.04)
    }
    for (const t of [0.17, 0.51, 0.86]) {
      const r = z0 + d * t
      deckBox(a, iron, 0, r, 0.339, 0.062, 0.063, 0.074)
      deckBox(a, plate, 0, r, 0.205, 0.057, 0.013, 0.137)
    }
  }

  // A wide locking yoke around the outside of each arm's pipe cassette.
  for (const side of [-1, 1]) {
    const edge: Profile = [[0, 5.704], [0.176, 5.704], [0.531, 5.482], [0.811, 5.482],
      [0.811, 5.331], [0.59, 5.331], [0.59, 5.064], [0.53, 5.064],
      [0.53, 5.409], [0.176, 5.608], [0, 5.608]]
    armor(a, edge.map(([x, z]) => [x * side, z]), 0.069, 0.077, trim)
    for (let i = 0; i < 8; i++) {
      deckBox(a, iron, side * (0.197 + 0.04 * i), 5.68 - 0.024 * i, 0.014, 0.045, 0.068, 0.071)
    }
  }
}

function footing(a: Assembly, lights: Assembly) {
  const block: Profile = [[-0.784, 6.27], [0.784, 6.27], [0.784, 6.78], [0.862, 6.87],
    [0.862, 7.135], [0.65, 7.3], [-0.65, 7.3], [-0.862, 7.135], [-0.862, 6.87], [-0.784, 6.78]]
  armor(a, block, 0.547, -0.547, iron)
  armor(a, block, 0.017, 0, plate)
  for (const s of [-1, 1]) {
    web(a, [[6.29, 0.506], [6.56, 0.506], [6.85, 0.071], [6.85, 0.006],
      [6.69, 0.006], [6.62, 0.085], [6.48, 0.085], [6.40, 0.006], [6.29, 0.006]], 0.052, s * 0.791, plate)
    web(a, [[6.621, 0.513], [6.856, 0.513], [6.856, 0.158]], 0.049, s * 0.791, trim)
    for (const x of [0.116, 0.274, 0.596]) {
      const length = x < 0.2 ? 0.78 : 0.628
      a.box(iron, 0.114, 0.061, length, s * x, 0.554, 6.29 + length / 2)
      a.box(trim, 0.066, 0.031, length * 0.8, s * x, 0.588, 6.29 + length * 0.53)
    }
    deckBox(a, dark, s * 0.439, 6.489, 0.171, 0.379, 0.017, 0.017)
    for (let k = 0; k < 8; k++) deckBox(a, plate, s * 0.44, 6.34 + 0.042 * k, 0.171, 0.021, 0.023, 0.034)
    a.box(dark, 0.431, 0.087, 0.022, s * 0.394, 0.306, 7.303)
    for (let i = 0; i < 9; i++) {
      lights.box(i % 3 ? amber : 0xe68a4c, 0.025, 0.017, 0.01, s * (0.208 + i * 0.046), 0.309, 7.317)
    }
    lights.box(signal, 0.027, 0.024, 0.027, s * 0.728, 0.54, 7.124)
  }
}

function clamp(a: Assembly, lights: Assembly) {
  // The fixed fork stops at Y=2.00 to clear the two-axis moving collar.
  a.box(iron, 0.824, 0.186, 0.745, 0, 1.326, 2.081, 0.019)
  a.box(dark, 0.691, 0.052, 0.54, 0, 1.419, 2.077)
  for (const s of [-1, 1]) {
    web(a, [[1.784, 1.405], [1.876, 1.646], [2.091, 1.779], [2.21, 1.721],
      [2.312, 1.404]], 0.115, s * 0.242, plate)
    web(a, [[1.462, 1.81], [1.513, 1.967], [1.973, 1.967], [2.197, 1.823],
      [2.141, 1.666], [1.993, 1.666], [1.811, 1.79]], 0.161, s * 0.119, iron)
    a.box(plate, 0.154, 0.039, 0.372, s * 0.118, 1.972, 1.763)
    a.box(dark, 0.133, 0.1, 0.344, s * 0.404, 1.392, 2.557)
    a.box(plate, 0.126, 0.086, 0.314, s * 0.405, 1.467, 2.557)
    a.span(plate, [s * 0.286, 1.583, 2.221], [s * 0.831, 1.316, 2.826], 0.051)
    a.span(trim, [s * 0.574, 1.444, 2.54], [s * 0.834, 1.319, 2.83], 0.055)
    a.box(iron, 0.141, 0.16, 0.199, s * 0.802, 1.261, 2.815)
    lights.box(signal, 0.023, 0.025, 0.025, s * 0.805, 1.348, 2.819)
  }
  for (const [radius, x, color] of [[0.118, 0.309, dark], [0.093, 0.325, trim], [0.068, 0.332, iron], [0.038, 0.345, oxide]]) {
    a.span(color, [-x, 1.674, 2.07], [x, 1.674, 2.07], radius)
  }
  for (const z of [1.66, 1.921]) a.box(iron, 0.433, 0.06, 0.044, 0, 1.955, z)
}

function exchanger(parent: T.Group, metal: T.Material, lights: T.Material) {
  const a = new Assembly(), lamps = new Assembly()
  a.box(dark, 0.696, 0.408, 0.922, 0, 0.828, 2.402)
  a.box(iron, 0.752, 0.087, 0.942, 0, 1.056, 2.416)
  a.box(iron, 0.676, 0.051, 0.839, 0, 0.62, 2.458)
  a.box(recess, 0.609, 0.316, 0.039, 0, 0.836, 2.869)
  for (let k = 0; k < 6; k++) {
    const x = (k - 2.5) * 0.096
    lamps.box(0xc06942, 0.057, 0.199, 0.014, x, 0.837, 2.893)
    a.box(iron, 0.018, 0.305, 0.067, x - 0.047, 0.835, 2.908)
    a.box(dark, 0.043, 0.014, 0.491, x, 1.106, 2.508)
  }
  for (let k = 0; k < 6; k++) a.box(iron, 0.617, 0.023, 0.067, 0, 0.736 + k * 0.041, 2.935, 0, 0.34)
  for (const s of [-1, 1]) {
    a.span(iron, [0, 0.65, 2.982], [s * 0.314, 1.01, 2.982], 0.036, 0.035)
    a.span(plate, [0, 1.013, 2.987], [s * 0.314, 0.655, 2.987], 0.033, 0.031)
    a.add(new T.CylinderGeometry(0.084, 0.084, 0.029, 12), trim, s * 0.191, 1.121, 2.737)
  }
  a.build(parent, metal, supports, gap)
  lamps.build(parent, lights, supports, gap)
}

export function addStation(parent: T.Group, metal: T.Material, lights: T.Material) {
  const frame = new Assembly(), lamps = new Assembly()
  buildWeb(frame, lamps)
  buildDeck(frame)
  footing(frame, lamps)
  clamp(frame, lamps)
  frame.build(parent, metal, supports, phase)
  lamps.build(parent, lights, supports, phase)
  exchanger(parent, metal, lights)
  addBeacons(parent)
}

// Depth-tested glows on the red obstruction lamps and amber access galleries.
function addBeacons(parent: T.Group) {
  const material = new T.ShaderMaterial({
    transparent: true, depthWrite: false, blending: T.AdditiveBlending,
    vertexShader: `
      varying vec2 v;
      varying vec3 tint;
      void main() {
        vec4 center = modelViewMatrix * instanceMatrix[3];
        center.z += .024;
        center.xy += position.xy * vec2(instanceMatrix[0].x,instanceMatrix[1].y);
        v = position.xy * 2.;
        tint = instanceColor;
        gl_Position = projectionMatrix * center;
      }`,
    fragmentShader: `
      varying vec2 v;
      varying vec3 tint;
      void main() {
        float r = length(v);
        gl_FragColor = vec4(tint, .49*exp(-r*5.) + .37*exp(-r*r*125.));
      }`,
  })
  const mesh = new T.InstancedMesh(new T.PlaneGeometry(), material, supports * 6)
  let count = 0
  function beacon(x: number, h: number, z: number, yaw: number, width: number, color: number) {
    const p = new T.Vector3(x, h, z).applyAxisAngle(new T.Vector3(0, 1, 0), yaw)
    mesh.setMatrixAt(count, new T.Matrix4().makeScale(width, 0.45, 1).setPosition(p))
    mesh.setColorAt(count++, new T.Color(color))
  }
  for (let i = 0; i < supports; i++) {
    const yaw = phase + 2 * Math.PI * i / supports
    for (const x of [-0.805, 0.805]) beacon(x, 1.348, 2.819, yaw, 0.32, signal)
    beacon(0, 0.835, 3.008, yaw + Math.PI / supports, 0.98, 0xff6736)
    beacon(0, 0.309, 7.324, yaw, 1.01, 0xffb865)
    for (const x of [-0.728, 0.728]) beacon(x, 0.54, 7.124, yaw, 0.24, signal)
  }
  parent.add(mesh)
}
