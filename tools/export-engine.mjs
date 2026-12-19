// Run from the project root. Share the web model with Blender without
// baking instanced geometry or converting the mechanism to sampled animation.
import { writeFileSync } from 'node:fs'
import { createServer } from 'vite'
import { Matrix4 } from 'three'

const path = process.argv[2]
if (!path) throw Error('Usage: node tools/export-engine.mjs <engine.json>')
const vite = await createServer({
  configFile: false, appType: 'custom',
  server: { middlewareMode: true, hmr: false, watch: null },
  optimizeDeps: { disabled: true },
})
try {
  const load = name => vite.ssrLoadModule('/src/components/WanderingEarth/' + name + '.ts')
  const { steering } = await load('steering')
  const { createEngine } = await load('engine')
  const { nozzle, solveNozzle, initialCommand } = await load('kinematics')
  const { group, moving, update } = createEngine()
  const { opening, throttle } = initialCommand
  update({ ...initialCommand, power: throttle, ...solveNozzle(opening) })
  group.updateMatrixWorld(true)
  const pivot = moving.parent.matrixWorld
  const batches = []
  group.traverse(mesh => {
    if (!mesh.isMesh || mesh.material.isShaderMaterial) return
    const { position, color } = mesh.geometry.attributes
    const indices = mesh.geometry.index?.array
    const positions = indices ? new Float32Array(indices.length * 3) : position.array
    if (indices) {
      indices.forEach((idx, i) => positions.set(position.array.subarray(3*idx, 3*idx+3), 3*i))
    }
    const palette = new Map()
    const faces = new Uint16Array(positions.length / 9)
    for (let i = 0; i < faces.length; ++i) {
      const k = indices ? indices[3*i] : 3*i
      const rgb = [color.getX(k), color.getY(k), color.getZ(k)].join(',')
      if (!palette.has(rgb)) palette.set(rgb, palette.size)
      faces[i] = palette.get(rgb)
    }
    const turns = mesh.parent === moving || mesh.parent === moving.parent
    const base = turns ? pivot.clone().invert().multiply(mesh.matrixWorld) : mesh.matrixWorld
    const copies = Array.from({ length: mesh.count ?? 1 }, (_, i) => {
      const m = new Matrix4()
      if (mesh.isInstancedMesh) mesh.getMatrixAt(i, m)
      return m.premultiply(base).toArray()
    })
    const encode = array => Buffer.from(array.buffer, array.byteOffset, array.byteLength).toString('base64')
    batches.push({
      name: mesh.name || (mesh.isInstancedMesh ? 'Deck' : 'Bellows'),
      turns, lights: !!mesh.material.isMeshBasicMaterial, copies,
      palette: [...palette.keys()].map(key => key.split(',').map(Number)),
      xyz: encode(positions), faces: encode(faces),
    })
  })
  writeFileSync(path, JSON.stringify({ steering, nozzle, pivot: pivot.toArray(), initialCommand, batches }))
  console.log('Wrote', batches.length, 'batches and', batches.reduce((n, b) => n + b.copies.length, 0), 'parts')
} finally {
  await vite.close()
}
