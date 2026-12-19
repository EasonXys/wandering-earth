import * as T from 'three'
import { Assembly } from './fabrication'

const recess = 0x111920, dark = 0x293641, iron = 0x59676e, trim = 0xc9d0cf
const plate = 0x929fa4, oxide = 0x764b3b, amber = 0xffc585, signal = 0xff4831
const supports = 7, phase = 0.13, gap = phase + Math.PI / supports
type Profile = [number, number][]
type Point = [number, number, number]

// The same longitudinal section drives both the shell and all top fittings.
// Radius runs out along +Z. Height is measured to the deck, not the crown trim.
const section = [
  // radius, deck level, half width
  [1.95, 1.26, 0.913], [2.86, 1.245, 1.266], [3.46, 1.229, 1.082],
  [4.04, 1.109, 0.915], [5.14, 0.761, 0.862], [5.83, 0.571, 0.788],
  [6.29, 0.516, 0.784], [7.30, 0.516, 0.784],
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

// Lightweight straight braces have square edges. Keep circular sections for
// pressure lines and hinge pins, with a shroud and a polished inner piston.
function strut(a: Assembly, color: number, start: Point, end: Point, w: number, h: number) {
  const from = new T.Vector3(...start), to = new T.Vector3(...end)
  const g = new T.BoxGeometry(w, h, from.distanceTo(to))
  g.lookAt(to.clone().sub(from))
  a.add(g, color, ...from.lerp(to, 0.5).toArray())
}

function ram(a: Assembly, start: Point, end: Point, radius: number) {
  const p = (t: number): Point => new T.Vector3(...start).lerp(new T.Vector3(...end), t).toArray()
  a.span(trim, p(0.53), end, radius * 0.62)
  a.span(plate, start, p(0.62), radius)
  a.span(dark, p(0.49), p(0.63), radius * 1.12)
  a.span(trim, p(0.51), p(0.58), radius * 1.18)
  a.span(iron, p(0.9), end, radius * 0.97)
}

function buildWeb(a: Assembly, lamps: Assembly) {
  for (let i = 1; i < section.length - 1; i++) {
    const [z0, h0, w0] = section[i - 1], [z1, h1, w1] = section[i]
    const z = (z0 + z1) / 2, d = z1 - z0
    const outline: Profile = [[-w0, z0], [w0, z0], [w1, z1], [-w1, z1]]
    armor(a, outline, 0.071, -0.071, iron)
    armor(a, outline, 0.036, -0.477, dark)
    deckBox(a, recess, 0, z, 0.73, d, 0.39, -0.447)
    for (const s of [-1, 1]) {
      // Lay the services inside the alternating Warren truss diagonals. The
      // node points follow the taper so the brackets land on both chords.
      const p = (t: number, y: number, inset = 0): Point =>
        [s * (T.MathUtils.lerp(w0, w1, t) - inset), T.MathUtils.lerp(h0, h1, t) - y, z0 + d * t]
      strut(a, iron, p(0, 0.252, 0.265), p(1, 0.252, 0.265), 0.44, 0.025)
      strut(a, plate, p(0, 0.462), p(1, 0.462), 0.037, 0.044)
      strut(a, trim, p(0, 0.038), p(1, 0.038), 0.033, 0.022)
      for (const [y, inset, r, shade] of [[0.15, 0.195, 0.064, iron], [0.206, 0.122, 0.018, trim],
        [0.347, 0.137, 0.048, plate], [0.404, 0.185, 0.023, oxide]]) {
        a.span(shade, p(0, y, inset), p(1, y, inset), r)
      }
      for (const t of [0.19, 0.74]) {
        a.box(iron, 0.2, 0.146, 0.128, ...p(t, 0.156, 0.189))
        a.box(plate, 0.081, 0.068, 0.086, ...p(t, 0.151, 0.086))
        a.box(dark, 0.19, 0.152, 0.047, ...p(t, 0.352, 0.173))
        lamps.box(t < 0.5 ? amber : 0xe07c44, 0.018, 0.015, 0.05, ...p(t, 0.284, 0.072))
      }
      const y0 = i % 2 ? 0.418 : 0.072, y1 = 0.49 - y0
      for (const t of [0, 0.5]) {
        const u = t ? y1 : y0, v = t ? y0 : y1
        strut(a, iron, p(t, u, 0.024), p(t + 0.5, v, 0.024), 0.068, 0.047)
        strut(a, plate, p(t, u, -0.011), p(t + 0.5, v, -0.011), 0.018, 0.024)
      }
      a.box(plate, 0.119, 0.498, 0.073, ...p(0, 0.245, 0.018))
      a.box(iron, 0.023, 0.427, 0.038, ...p(0, 0.237, -0.041))
      for (const y of [0.061, 0.444]) a.box(dark, 0.193, 0.067, 0.14, ...p(0, y, 0.027))
      if (i === 4 || i === 2) {
        ram(a, p(0, 0.062, -0.087), p(1, 0.426, -0.087), 0.063)
        for (const [t, y] of [[0, 0.062], [1, 0.426]]) {
          a.span(iron, p(t, y, 0.094), p(t, y, -0.167), 0.101)
          a.span(trim, p(t, y, -0.164), p(t, y, -0.183), 0.076)
          a.span(dark, p(t, y, -0.18), p(t, y, -0.19), 0.044)
        }
      }
    }
  }
}

function buildDeck(a: Assembly) {
  // Paired pressure trunks emerge from a recessed centre gallery. Each bay
  // has its own armour, with deep cut-outs for valves and off-centre hatches.
  for (let i = 1; i < section.length - 1; i++) {
    const [r0, , w0] = section[i - 1], [r1, , w1] = section[i]
    const z0 = r0 + 0.009, z1 = r1 - 0.009, d = z1 - z0, z = (z1 + z0) / 2
    const p = (x: number, r: number, y: number): Point => [x, deckHeight(r) + y, r]
    deckBox(a, recess, 0, z, 0.55, d, 0.016)
    deckBox(a, iron, 0, z, 0.062, d, 0.095)
    deckBox(a, trim, 0, z, 0.027, d, 0.018, 0.095)
    for (const s of [-1, 1]) {
      const panel = (outline: Profile, height: number, lift: number, shade: number) =>
        armor(a, outline.map(([x, r]) => [x * s, r]), height, lift, shade)
      const edge = (t: number) => T.MathUtils.lerp(w0, w1, t)
      const edgePlate: Profile = [[0.251, z0 + 0.056], [0.34, z0], [w0 - 0.159, z0],
        [edge(0.18) - 0.022, z0 + d * 0.18], [edge(0.73) - 0.022, z0 + d * 0.73],
        [w1 - 0.123, z1], [0.337, z1], [0.251, z1 - 0.102]]
      panel(edgePlate, 0.041, 0, i === 4 ? iron : plate)
      panel([[w0 - 0.173, z0 + 0.04], [edge(0.18) - 0.057, z0 + d * 0.18],
        [edge(0.73) - 0.057, z0 + d * 0.73], [w1 - 0.148, z1 - 0.032],
        [w1 - 0.209, z1 - 0.032], [w0 - 0.209, z0 + 0.04]], 0.026, 0.041, trim)
      for (const [x, radius, shade] of [[0.112, 0.064, plate], [0.207, 0.024, iron]]) {
        a.span(shade, p(s * x, r0, 0.085), p(s * x, r1, 0.085), radius)
      }
      deckBox(a, trim, s * 0.263, z, 0.028, d, 0.083, 0.036)
      const width = Math.min(w0, w1) - 0.548, cx = 0.304 + width * 0.5
      deckBox(a, dark, s * cx, z, width, d * 0.76, 0.02, 0.04)
      if (i === 4 || i === 2) {
        for (const j of [-1, 1]) {
          const x = s * (cx + j * width * 0.235)
          ram(a, p(x, z0 + 0.092, 0.119), p(x, z1 - 0.092, 0.119), 0.058)
        }
        for (const r of [z0 + 0.092, z1 - 0.092]) {
          deckBox(a, iron, s * cx, r, width + 0.03, 0.085, 0.08, 0.042)
          a.span(plate, p(s * (cx - width * 0.54), r, 0.121), p(s * (cx + width * 0.54), r, 0.121), 0.059)
        }
      } else {
        const k = i === 5 ? 10 : 7
        for (let j = 0; j < k; j++) {
          deckBox(a, j % 4 ? iron : plate, s * cx, z0 + d * (0.15 + (j + 0.5) * 0.7 / k),
            width * 0.95, d * 0.35 / k, 0.023, 0.06)
        }
        deckBox(a, plate, s * (cx - width * 0.19), z - d * 0.052, width * 0.55, d * 0.39, 0.048, 0.084)
        deckBox(a, trim, s * (cx - width * 0.19), z - d * 0.052, width * 0.39, d * 0.27, 0.01, 0.132)
      }
    }
    const cross = z0 + 0.057
    deckBox(a, iron, 0, cross, 0.523, 0.097, 0.121, 0.048)
    deckBox(a, trim, 0, cross, 0.384, 0.061, 0.014, 0.169)
    deckBox(a, dark, 0, cross, 0.109, 0.037, 0.018, 0.183)
  }
  // The two locking yokes tie the service spine to the flared shoulders.
  for (const z of [3.44, 5.81]) {
    const w = z < 4 ? 1.083 : 0.788
    for (const s of [-1, 1]) {
      const outline: Profile = [[0, z + 0.22], [0.21, z + 0.22], [w - 0.19, z - 0.031],
        [w + 0.06, z - 0.031], [w + 0.06, z - 0.152], [w - 0.19, z - 0.152],
        [0.18, z + 0.112], [0, z + 0.112]]
      armor(a, outline.map(([x, r]) => [x * s, r]), 0.06, 0.148, trim)
      deckBox(a, iron, s * (w - 0.041), z - 0.09, 0.186, 0.162, 0.147)
      deckBox(a, dark, s * (w - 0.04), z - 0.09, 0.101, 0.083, 0.012, 0.208)
    }
  }
}

function footing(a: Assembly, lights: Assembly) {
  const block: Profile = [[-0.784, 6.27], [0.784, 6.27], [0.784, 6.78], [0.862, 6.87],
    [0.862, 7.135], [0.65, 7.3], [-0.65, 7.3], [-0.862, 7.135], [-0.862, 6.87], [-0.784, 6.78]]
  armor(a, block, 0.547, -0.547, iron)
  armor(a, block, 0.017, 0, plate)
  for (let i = -3; i <= 3; i++) {
    const yaw = i * Math.PI * 2 / (7 * supports)
    const r = 7.407
    a.add(new T.BoxGeometry(0.893, 0.035, 0.101).rotateY(yaw), i ? plate : iron,
      r * Math.sin(yaw), 0.162, r * Math.cos(yaw))
    a.add(new T.BoxGeometry(0.202, 0.021, 0.047).rotateY(yaw), dark,
      r * Math.sin(yaw), 0.183, r * Math.cos(yaw))
  }
  for (const s of [-1, 1]) {
    // Forked foundation shoes seat each bridge on the segmented outer sill.
    web(a, [[6.82, 0.465], [7.12, 0.465], [7.487, 0.188], [7.487, 0.094],
      [6.82, 0.094]], 0.183, s * 0.683, plate)
    a.box(dark, 0.245, 0.042, 0.205, s * 0.68, 0.162, 7.415)
    a.add(new T.CylinderGeometry(0.062, 0.062, 0.054, 8), iron, s * 0.68, 0.208, 7.427)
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
