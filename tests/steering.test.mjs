import assert from 'node:assert/strict'
import { test } from 'node:test'
import { Matrix4, Vector3 } from 'three'
import { createServer } from 'vite'

test('steering links share the moving knuckle, stay seated and retain piston overlap', async () => {
  const vite = await createServer({
    configFile: false, appType: 'custom',
    server: { middlewareMode: true, hmr: false, watch: null },
    optimizeDeps: { disabled: true },
  })
  try {
    const load = name => vite.ssrLoadModule('/src/components/WanderingEarth/' + name + '.ts')
    const { createEngine } = await load('engine')
    const { steering } = await load('steering')
    const { solveNozzle } = await load('kinematics')
    const engine = createEngine()
    const matrices = new Map()
    engine.group.traverse(mesh => {
      if (mesh.isInstancedMesh && mesh.name) matrices.set(mesh.name, mesh)
    })
    function inspect(name, i) {
      const mesh = matrices.get(name)
      const m = new Matrix4()
      mesh.getMatrixAt(i, m)
      return m.premultiply(mesh.matrixWorld)
    }
    const up = new Vector3(0, 1, 0)
    const mount = engine.moving.parent.parent
    for (let tiltX = -8; tiltX <= 8; tiltX += 2) {
      for (let tiltZ = -8; tiltZ <= 8; tiltZ += 2) {
        const opening = (tiltX + 8) / 16
        engine.update({ opening, power: .6, tiltX, tiltZ, ...solveNozzle(opening) })
        engine.group.updateMatrixWorld(true)
        for (let i = 0; i < steering.count; ++i) {
          const tip = new Vector3(...steering.head).applyMatrix4(inspect('Knuckle', i))
          for (const { name, foot } of steering.stays) {
            const body = inspect(name, i)
            const slide = inspect(name + 'Slide', i)
            const base = new Vector3(...foot).applyAxisAngle(up, steering.phase + i * Math.PI * 2 / steering.count)
              .applyMatrix4(mount.matrixWorld)
            assert.ok(base.distanceTo(new Vector3().setFromMatrixPosition(body)) < 1e-5)
            assert.ok(tip.distanceTo(new Vector3().setFromMatrixPosition(slide)) < 1e-5)
            const axis = tip.clone().sub(base).normalize()
            for (const part of [body, slide]) {
              assert.ok(up.clone().transformDirection(part).distanceTo(axis) < 1e-5)
              assert.ok(Math.abs(part.determinant() - 1) < 1e-5)
            }
            const [barrel, rod] = name === 'Jack' ? [.864, .876] : [.789, .839]
            const insertion = barrel + rod - tip.distanceTo(base)
            assert.ok(insertion > .025 && insertion < barrel - .08, name + ' overlap ' + insertion)
          }
        }
      }
    }
  } finally {
    await vite.close()
  }
})
