import * as T from 'three'
import { Assembly } from './fabrication'

// All bearings are defined in the fixed seat's coordinates. Each upper
// knuckle is carried by the swivel while both base pins stay on the deck.
export const steering = {
  count: 7, phase: .13, head: [0, .055, 2.02],
  stays: [
    { name: 'Brace', foot: [0, -.415, 3.18] },
    { name: 'Jack', foot: [0, -1.06, 2.72] },
  ],
}

const iron = 0x59646a, edge = 0x949b9e, carbon = 0x222c32
const voids = 0x11171b, ochre = 0xa66143, silver = 0xc2ced2
type Point = [number, number, number]

function pin(a: Assembly, y: number, z: number, r: number, half: number) {
  for (const [color, h, k] of [[carbon, half, 1], [edge, half+.011, .8],
      [iron, half+.022, .67], [voids, half+.03, .48], [ochre, half+.035, .32]]) {
    a.span(color, [-h,y,z], [h,y,z], k*r)
  }
}

function frame(a: Assembly, lamps: Assembly) {
  // Forked pedestal with a clear passage for the two hydraulic cylinders.
  a.box(carbon,.86,.39,1.13,0,-1.36,2.223,.048)
  a.box(iron,.93,.1,1.21,0,-1.19,2.23,.019)
  a.box(voids,.72,.276,.058,0,-1.374,2.791)
  for (let i=0;i<8;i++) {
    a.box(iron,.698,.014,.062,0,-1.486+i*.033,2.824,0,.37)
  }
  for (const s of [-1,1]) {
    const x = s*.315
    const path: Point[] = [[x,-1.16,2.44],[x,-1.023,2.78],[x,-.76,3.089],[x,-.415,3.18]]
    for (let i=1;i<path.length;i++) {
      a.span(iron,path[i-1],path[i],.18,.226,.025)
    }
    a.span(edge,[s*.405,-1.048,2.704],[s*.405,-.748,3.11],.048,.083)
    a.span(carbon,[x,-1.081,2.49],[x,-.74,3.05],.108,.115)
    a.box(iron,.198,.338,.346,x,-.451,3.15,.03,-.24)
    a.box(edge,.215,.062,.34,x,-.296,3.127,.013,-.24)
    a.box(voids,.16,.223,.031,x,-.455,3.342,0,-.24)
    for (let j=0;j<4;j++) {
      lamps.box(0xffaa6c,.039,.012,.013,x,-.518+j*.044,3.373-j*.011)
    }
    a.span(carbon,[x,-1.18,2.523],[x,-.78,1.504],.19,.192,.021)
    a.span(edge,[x,-1.177,2.36],[x,-.927,1.577],.031)
    a.tube(ochre,.026,[[x,-1.08,2.64],[x,-.945,2.56],[x,-.834,2.02],[x,-.694,1.548]])
    a.span(iron,[0,-1.225,2.851],[s*.347,-1.53,2.845],.044,.039)
    a.span(edge,[0,-1.526,2.85],[s*.348,-1.225,2.847],.027,.032)
  }
  for (const { foot } of steering.stays) pin(a,foot[1],foot[2],.138,.429)
}

function brace(body: Assembly, shaft: Assembly) {
  // Rectangular sliding upper tie with replaceable side plates.
  body.box(carbon,.446,.776,.224,0,.401,0,.021)
  body.box(iron,.482,.49,.257,0,.379,0,.023)
  body.box(edge,.482,.091,.26,0,.719,0,.013)
  shaft.box(iron,.335,.839,.14,0,-.415,0,.011)
  shaft.box(silver,.21,.693,.148,0,-.447,0)
  for (const s of [-1,1]) {
    body.box(edge,.036,.486,.148,s*.24,.379,0,.01)
    body.box(carbon,.011,.206,.089,s*.262,.318,0)
    for (let k=0;k<5;k++) body.box(iron,.017,.017,.075,s*.272,.247+k*.035,0)
    body.box(ochre,.016,.037,.133,s*.265,.557,0)
    shaft.box(edge,.059,.349,.166,s*.179,-.225,0,.012)
  }
}

function jack(body: Assembly, shaft: Assembly) {
  for (const s of [-1,1]) {
    const x = s*.123
    for (const [color, y0, y1, radius] of [[carbon,0,.864,.095],[iron,.12,.729,.102],
        [edge,.164,.207,.106],[carbon,.706,.765,.113],[ochre,.791,.832,.101]]) {
      body.span(color,[x,y0,0],[x,y1,0],radius)
    }
    body.span(edge,[x+s*.105,.162,0],[x+s*.105,.74,0],.013)
    shaft.span(silver,[x,-.876,0],[x,0,0],.061)
    shaft.span(iron,[x,-.149,0],[x,0,0],.08)
  }
}

export function addSteering(mount: T.Group, pivot: T.Group, metal: T.Material, lamps: T.Material) {
  const { phase, count, head } = steering
  const base = new Assembly(), lights = new Assembly(), clevis = new Assembly()
  frame(base,lights)
  base.build(mount,metal,count,phase).mesh.name = 'Pedestal'
  lights.build(mount,lamps,count,phase).mesh.name = 'PedestalLights'
  clevis.box(iron,.6,.23,.398,0,.049,1.86,.046)
  for (const x of [-.275,.275]) clevis.box(edge,.074,.26,.314,x,.052,1.96,.021)
  pin(clevis,head[1],head[2],.154,.348)
  clevis.build(pivot,metal,count,phase).mesh.name = 'Knuckle'

  const stages = steering.stays.map(({ name, foot }) => {
    const body = new Assembly(), shaft = new Assembly()
    if (name === 'Brace') brace(body,shaft)
    else jack(body,shaft)
    const cylinder = body.build(mount,metal,count).mesh
    const rod = shaft.build(mount,metal,count).mesh
    cylinder.name = name
    rod.name = name+'Slide'
    return { cylinder, rod, foot: new T.Vector3().fromArray(foot) }
  })
  const up = new T.Vector3(0,1,0), end = new T.Vector3(), axis = new T.Vector3()
  const headPoint = new T.Vector3().fromArray(head)
  const prev = new T.Quaternion(0,0,0,0), rotation = new T.Quaternion()
  const matrix = new T.Matrix4(), azimuth = new T.Matrix4()
  return () => {
    if (prev.equals(pivot.quaternion)) return
    prev.copy(pivot.quaternion)
    for (let i=0;i<count;i++) {
      const yaw = phase + i*Math.PI*2/count
      azimuth.makeRotationY(yaw)
      end.copy(headPoint).applyMatrix4(azimuth).applyQuaternion(pivot.quaternion).applyAxisAngle(up,-yaw)
      for (const { cylinder, rod, foot } of stages) {
        // Solve both ends independently. No scale change, even at full throw.
        rotation.setFromUnitVectors(up,axis.subVectors(end,foot).normalize())
        matrix.makeRotationFromQuaternion(rotation).setPosition(foot).premultiply(azimuth)
        cylinder.setMatrixAt(i,matrix)
        rod.setMatrixAt(i,matrix.setPosition(axis.copy(end).applyMatrix4(azimuth)))
      }
    }
    for (const { cylinder, rod } of stages) {
      for (const mesh of [cylinder,rod]) {
        mesh.instanceMatrix.needsUpdate = true
        mesh.boundingSphere = null
      }
    }
  }
}
