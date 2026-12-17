# 行星发动机

运行 `npm run dev` 后打开 http://localhost:8080/wandering-earth/ 。拖动视角旋转，滚轮或双指缩放。切换「喷口特写」后停机，可以单独观察机械动作。「地球全景」展示 109 台发动机，使用同一组开度和推力指令。

## 代码控制

在页面载入后的浏览器控制台运行，也可用 Vue 组件的模板引用调用同名方法。

```js
const engine = window.planetEngine
engine.setView('nozzle') // 'engine'、'nozzle' 或 'orbit'
engine.set({ running: false, opening: 0 }) // 停机并收至最小开度
// 观察收拢后，分步执行以下指令
engine.set({ opening: 1 })
engine.set({ running: true, throttle: 0.8 })
console.log(engine.getState())
```

`set` 只更新传入的字段。开度 `opening` 和推力设定 `throttle` 使用 0 到 1 的数值。停机时保留推力设定，重新启动后逐步恢复。`getState().target` 是指令值，`opening`、`power`、`angleDegrees`、`exitRadius`、`exitY` 和 `ramLength` 是当前状态。长度使用场景单位。

## 模型约束

- 16 片刚性主瓣以各自的切向销轴为中心转动，内层错列封片覆盖瓣间缝隙。0% 对应 −6°，100% 对应 24°，最小开度仍有通流截面。
- 作动筒底座固定，杆端随主瓣耳轴移动。两销轴之间的连线决定缸体角度与伸出量。控制器限制角速度与加速度，并为减速预留行程。
- 体积尾焰从实时出口位置发出，流动速度采用等密度、忽略出口压差的动量近似。推力为归一化视觉参数，未求解可压缩流场、热负荷或结构应力。
- 机械参数见 `src/components/WanderingEarth/kinematics.ts`。用 Node 22.18+ 执行 `node --test tests/engine.test.mjs` 验证行程、连接点与动态响应。运行 `npm run build` 进行类型检查和生产构建。

## 原项目资源参考

地球贴图地址:https://www.shadedrelief.com/natural3/pages/textures.html

蜡烛特效:https://codepen.io/prisoner849/pen/XPVGLp

尾焰+发动机: https://blendermarket.com/products/heat-engine

threejs指导: https://sbcode.net/threejs/

openGL电子教程: https://learnopengl-cn.github.io/01%20Getting%20started/01%20OpenGL/

unity教程: https://docs.unity3d.com/cn/current/Manual/SL-VertexFragmentShaderExamples.html
