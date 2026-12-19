import * as T from 'three'
import { Assembly } from './fabrication'
import { nozzle as n, type solveNozzle } from './kinematics'

const graphite = 0x30383d, joint = 0x12191e, steel = 0x59646a, alloy = 0x90999b
const ceramic = 0xb2b3ad, oxide = 0x874836, brass = 0x806651, chrome = 0xbacbd0

// Sheared plates and fins have planar faces, even at the smallest details.
// The profile is drawn in XY (front) or ZY (side), with +Z facing outwards.
function plate(profile: [number, number][], depth: number, side = false) {
  const shape = new T.Shape(profile.map(([a, b]) => new T.Vector2(a, b)))
  const g = new T.ExtrudeGeometry(shape, { depth, bevelEnabled: false })
  g.translate(0, 0, -depth / 2)
  return side ? g.rotateY(-Math.PI / 2) : g
}

function pin(part: Assembly, y: number, z: number, half: number, radius: number) {
  part.span(graphite, [-half, y, z], [half, y, z], radius)
  part.span(alloy, [-half - .01, y, z], [half + .01, y, z], radius * .7)
  part.span(brass, [-half - .015, y, z], [half + .015, y, z], radius * .37)
}

function petal(lights: Assembly) {
  const flap = new Assembly()
  const tip = n.tipWidth / 2, h = n.length
  flap.add(plate([[-.221, 0], [.221, 0], [tip, h - .034], [-tip, h - .034]], .084),
    graphite, 0, 0, .043)

  // Replaceable refractory tiles on the hot face. Leave the edges clear
  // for the overlapping seals and keep the inner exit lip at local Z = 0.
  for (let i = -3; i <= 3; i++) {
    const x = i * .047
    for (let row = 0; row < 3; row++) {
      flap.box((i + row) % 2 ? 0x746e64 : 0x858278, .043, .27, .011, x, .175 + row * .276, -.004)
    }
    flap.box(joint, .009, .81, .005, x, .45, -.01)
  }
  flap.box(ceramic, n.tipWidth, .045, .104, 0, h - .0225, .052, .005)
  lights.box(0x96dcff, .316, .009, .006, 0, h - .037, -.001)

  // A swept bank of radiators rises from the truss to the hardened lip.
  flap.box(joint, .336, .191, .036, 0, .801, .1)
  const fin = plate([[.102, .715], [.208, .715], [.196, .782],
    [.133, .887], [.094, .912], [.075, .877]], .014, true)
  for (let i = -4; i <= 4; i++) flap.add(fin.clone(), i % 2 ? alloy : steel, i * .039)

  // Double-shear clevis at the rod eye, supported by two tapered webs.
  // Split the outer rail into two bays so the load runs into the side ribs.
  flap.box(joint, .345, .531, .052, 0, .432, .107)
  flap.box(steel, .354, .064, .092, 0, .334, .127)
  flap.box(alloy, .357, .028, .079, 0, .72, .19)
  flap.box(steel, .339, .027, .066, 0, .574, .191)
  flap.box(alloy, .03, .14, .067, 0, .647, .187)
  for (const s of [-1, 1]) {
    flap.add(plate([[.083, .304], [.159, .331], [.263, .477],
      [.263, .531], [.213, .581], [.082, .581]], .039, true), steel, .083 * s)
    flap.add(plate([[.05, .036], [.138, .074], [.163, .388], [.238, .57],
      [.238, .726], [.15, .811], [.067, .813]], .027, true), alloy, .167 * s)
    flap.add(plate([[-.01 * s, 0], [.01 * s, 0], [.159 * s, .128], [.136 * s, .128]], .035),
      ceramic, 0, .582, .215)
    flap.add(plate([[-.01 * s, .128], [.01 * s, .128], [.159 * s, 0], [.136 * s, 0]], .022),
      steel, 0, .582, .184)
    flap.span(brass, [.124 * s, .04, .126], [.124 * s, .325, .126], .014)
    flap.box(oxide, .036, .046, .022, .167 * s, .625, .239)
    lights.box(0xffb363, .018, .012, .008, .167 * s, .632, .251)
  }
  for (let i = -2; i <= 2; i++) {
    flap.box(steel, .019, .225, .048, .04 * i, .189, .106)
  }
  pin(flap, n.lugHeight, n.lugOffset, .106, .055)
  return flap
}

export function crown(group: T.Group, metal: T.Material, lamps: T.Material) {
  function batch(name: string, part: Assembly, count: number = n.count, offset = 0) {
    const place = part.build(group, part === lights ? lamps : metal, count, offset)
    place.mesh.name = name
    return place
  }

  const lights = new Assembly()
  const collar = new Assembly()
  collar.ring(graphite,1.209,n.swivelHeight-.113,.105,1.0,1.293)
  collar.ring(alloy,1.362,n.swivelHeight-.047,.049,1.0,1.431)
  collar.ring(joint,1.108,n.swivelHeight+.077,.197,1.0)
  collar.ring(steel,1.477,2.358,.049,1.285,1.616)
  collar.ring(graphite,1.73,2.385,.041,1.295)
  collar.ring(alloy,1.794,2.401,.032,1.22)
  collar.ring(steel,1.79,2.42,.065,1.02,1.85)
  collar.ring(alloy,1.889,2.469,.056,1.04)
  collar.ring(graphite,1.55,2.60,.21,.99,1.389)
  collar.ring(steel,1.365,2.72,.08,1.02)
  collar.ring(joint,1.23,2.799,.11,1.065)
  batch('Collar', collar, 1)

  const mount = new Assembly()
  for (const x of [-.101, .101]) {
    mount.box(steel, .059, .162, .168, x, n.anchorHeight - .024, n.anchorRadius, .017)
    mount.box(steel, .074, .15, .16, x, n.pivotHeight - .049, n.pivotRadius, .013)
    mount.tube(brass, .021, [[x, 2.49, 1.704], [x, 2.66, 1.56], [x, 2.735, 1.39], [x, 2.78, 1.29]])
  }
  pin(mount, n.anchorHeight, n.anchorRadius, .133, .059)
  pin(mount, n.pivotHeight, n.pivotRadius, .15, .047)
  batch('Mount', mount)

  const seal = new Assembly()
  seal.box(graphite, n.sealWidth, n.length, .025, 0, n.length / 2, -.044)
  seal.box(brass, .064, n.length - .08, .012, 0, n.length / 2, -.026)
  const placeFlaps = batch('Flap', petal(lights))
  const placeLights = batch('FlapLights', lights)
  const placeSeals = batch('Seal', seal, n.count, Math.PI / n.count)

  const barrel = new Assembly()
  const piston = new Assembly()
  barrel.span(graphite, [0, 0, 0], [0, n.barrelLength, 0], .065)
  barrel.span(alloy, [0, .115, 0], [0, .465, 0], .067)
  barrel.span(oxide, [0, .12, 0], [0, .176, 0], .069)
  barrel.span(steel, [0, .412, 0], [0, .451, 0], .073)
  barrel.span(brass, [0, .475, 0], [0, .526, 0], .076)
  piston.span(chrome, [0, -n.rodLength, 0], [0, 0, 0], .036)
  piston.span(graphite, [0, -.091, 0], [0, 0, 0], .05)
  const placeBarrel = batch('Barrel', barrel)
  const placePiston = batch('Rod', piston)

  let lastAngle = NaN
  return (pose: ReturnType<typeof solveNozzle>) => {
    if (lastAngle === pose.angle) return
    lastAngle = pose.angle
    for (const place of [placeFlaps, placeLights, placeSeals]) {
      place(n.pivotHeight, n.pivotRadius, pose.angle)
    }
    placeBarrel(n.anchorHeight, n.anchorRadius, pose.ramAngle)
    placePiston(n.anchorHeight, n.anchorRadius, pose.ramAngle, pose.ramLength)
  }
}
