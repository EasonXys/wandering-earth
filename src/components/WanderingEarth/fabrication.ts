import * as T from 'three'
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js'
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js'

type Point = [number, number, number]
const up = new T.Vector3(0, 1, 0)

// Build one rigid sector in local coordinates (+Z out, +X along the hinge).
// Batch the pieces once, then repeat the complete sector around the shaft.
export class Assembly {
  private pieces: T.BufferGeometry[] = []

  add(shape: T.BufferGeometry, color: number, x = 0, y = 0, z = 0) {
    const g = shape.index ? shape.toNonIndexed() : shape
    g.translate(x, y, z)
    const tint = new T.Color(color)
    const rgb = new Float32Array(g.attributes.position.count * 3)
    for (let i = 0; i < rgb.length; i += 3) tint.toArray(rgb, i)
    g.setAttribute('color', new T.BufferAttribute(rgb, 3))
    this.pieces.push(g)
  }

  box(color: number, w: number, h: number, d: number, x: number, y: number, z: number,
      bevel = 0, pitch = 0) {
    const g = bevel ? new RoundedBoxGeometry(w, h, d, 1, bevel) : new T.BoxGeometry(w, h, d)
    this.add(g.rotateX(pitch), color, x, y, z)
  }

  span(color: number, a: Point, b: Point, width: number, depth?: number, bevel = 0) {
    const start = new T.Vector3(...a), end = new T.Vector3(...b)
    const length = start.distanceTo(end)
    const middle = start.clone().lerp(end, 0.5)
    const dir = end.sub(start).normalize()
    const shape = depth
      ? new RoundedBoxGeometry(width, length, depth, 1, bevel)
      : new T.CylinderGeometry(width, width, length, 12)
    shape.applyQuaternion(new T.Quaternion().setFromUnitVectors(up, dir))
    this.add(shape, color, middle.x, middle.y, middle.z)
  }

  tube(color: number, radius: number, points: Point[]) {
    const curve = new T.CatmullRomCurve3(points.map(p => new T.Vector3(...p)))
    this.add(new T.TubeGeometry(curve, points.length * 4, radius, 8), color)
  }

  ring(color: number, outer: number, y: number, height: number, inner: number, top = outer, segments = 128) {
    const bottom = y - height / 2, upper = y + height / 2
    const edge = Math.min(0.012, height * 0.2, (Math.min(outer, top) - inner) * 0.2)
    const profile = [
      [inner, bottom], [outer - edge, bottom], [outer, bottom + edge],
      [top, upper - edge], [top - edge, upper], [inner, upper], [inner, bottom],
    ].map(([r, h]) => new T.Vector2(r, h))
    this.add(new T.LatheGeometry(profile, segments), color)
  }

  build(parent: T.Group, material: T.Material, count = 1, offset = 0) {
    const geometry = mergeGeometries(this.pieces)
    this.pieces = []
    const mesh = new T.InstancedMesh(geometry, material, count)
    mesh.castShadow = mesh.receiveShadow = material instanceof T.MeshStandardMaterial
    parent.add(mesh)
    const transform = new T.Matrix4()
    const rotation = new T.Matrix4()
    const position = new T.Vector3()
    function place(y: number, radius: number, pitch: number, travel = 0) {
      position.set(0, y + travel * Math.cos(pitch), radius + travel * Math.sin(pitch))
      transform.makeRotationX(pitch).setPosition(position)
      for (let i = 0; i < count; i++) {
        rotation.makeRotationY(offset + 2 * Math.PI * i / count)
        mesh.setMatrixAt(i, rotation.multiply(transform))
      }
      mesh.instanceMatrix.needsUpdate = true
      mesh.boundingSphere = null
    }
    place(0, 0, 0)
    return Object.assign(place, { mesh })
  }
}
