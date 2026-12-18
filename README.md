# 流浪地球 · 行星发动机

运行 `npm run dev`，打开 [本地预览](http://localhost:8080/wandering-earth/)。右上角菜单可切换视角。`M` 切换配乐，`H` 隐藏或恢复界面，`Esc` 返回电影，空格控制影片播放。系统启用「减少动态效果」时，影片初始暂停。

## 三维场景

- **电影模式** 长 32 秒，可在时间轴上拖动或点击「远望、掠地、加力、远航」跳转。镜头沿经线贴近北纬 45° 的一台发动机。全景和特写共用一条推力曲线，先以 48% 巡航，再加力至 92%。自然播放结束后自动进入「航行跟拍」，保持片尾的开度、推力、喷口朝向和尾流时间，用 4 秒平滑过渡到椭圆轨迹。手动拖到片尾会停在最后一帧。
- **地球全景** 展示 775 台实例化发动机。赤道附近两排共 192 台作为转向机，巡航时只保留导航灯，修正航向时沿切线短暂喷射。其余 583 台为推进机。喷口从当地地表法线向航行反方向偏转，静态安装角为 18° × cos²（纬度），北纬 12° 约 17.22°，北纬 45° 为 9°，北极为 0°。远景缩短高亮焰芯，让扩散的辉光逐渐汇入后方尾流。手动偏转时，各台推进机在自身安装角上叠加同一组微调指令。地球表面写入深度缓冲，遮挡背面的机器与光束。南极朝前，北半球一侧形成尾流。拖动旋转，滚轮或双指缩放。
- **航行跟拍** 延用项目最初的椭圆相机轨迹，约 62.8 秒一周。拖动或缩放转为自由观察，点击「复位视角」重新跟拍。
- **发动机** 可环绕查看七条支臂、桁架、液压作动筒和环座。**喷口特写** 便于观察开合和转向。可停机单看机械动作。
- 手动模式下拖动摇杆控制喷口，向右为 +X，向下为 +Z。聚焦摇杆后用方向键调整 0.5°，按住 Shift 微调 0.1°。双击、Home 或「回正」让喷口平缓回到中位。

## 配乐与自动卡点

右上角「配乐」旁的下拉菜单可选择本地音频并重播。文件至少需要 32 秒，支持浏览器可解码的 MP3、WAV、FLAC 等格式。文件只保存在当前浏览器的 IndexedDB 中，关闭存储时仅本次有效。「恢复默认配乐」会清除这份本地选择。若浏览器限制自动播放，点击「开启配乐」或按 M。

项目支持将阿鲲的[《流浪地球主题音乐》](https://music.apple.com/us/song/1517722761)设为默认配乐。使用可用于项目的音频，放在 `src/assets/ost/流浪地球主题音乐.flac`，也可使用同名的 `.mp3`、`.wav`、`.m4a` 或 `.ogg` 文件，保留一个版本即可。也可以在 `.env.local` 中设置 `VITE_MAIN_THEME_URL` 指向允许跨域读取的音频地址。地址优先于项目文件，改动后重启开发服务器或重新构建。

公开仓库仅附带《南极航线》，未配置原声时使用这首配乐。`src/assets/ost/` 受 Git 忽略，但其中匹配到的录音会进入本机的构建产物。公开发布前请核对素材使用范围。

对本地选曲和项目配置的主题音乐，`cues.ts` 以约 10 毫秒为单位分析音量和低频变化，从整曲挑出连续 32 秒。优先把强重音对准 20.85 秒的加力切镜，再对齐掠地、喷口和远航镜头附近的重音。只微调画面时间，保持音频原速，缺少明确重音时沿用原分镜。拖动进度条时会反算音乐位置，电影结束后继续播放余下的音乐，播完从曲首循环。

### 内置配乐《南极航线》

电影和航行共用一条 48 kHz 立体声轨。播放期间画面跟随 Web Audio 输出时钟，避免掉帧后音画逐渐错开。

| 影片时刻 | 画面与配乐 |
| --- | --- |
| 0 秒 | 片名出现，低频冲击后引入圆号 |
| 6.35 和 8 秒 | 转向机脉冲与大提琴短弓带入掠地段 |
| 12.07 秒 | 目标站渐入，工业打击乐落下 |
| 16 和 18.90 秒 | 喷口开度增大，金属节奏加密 |
| 20.85 秒 | 短暂收声后重击，镜头切至加力侧面 |
| 24 秒 | 长号与弦乐进入全景，群机推进 |
| 32 秒 | 无需换音源，进入 32 至 64 秒的低强度循环 |

配乐按 120 BPM 编写，管弦声部使用 [VSCO 2 Community Edition](https://github.com/sgossner/VSCO-2-CE) 的 CC0 采样，录音来自 Sam Gossner 和 Simon Dalzell。金属敲击、低频、合成器和转场音效由代码生成。项目已包含成品，运行网页无需安装音频工具。

要重新生成配乐，需要 Python、NumPy、SciPy、FFmpeg 以及 sound-studio 0.1.0。将 `SOUND_STUDIO` 设为该技能的根目录，在项目根目录执行以下命令。

```sh
export PYTHONPATH="$SOUND_STUDIO/scripts"
export SOUND_SAMPLE_DIR="$TMPDIR/wandering-earth-samples"
for part in FHornSus TromboneSus CelloEnsSpic ViolinEnsSusVib
do
  python3 "$SOUND_STUDIO/scripts/sound.py" libs fetch vsco2ce "$part.sfz"
done
python3 tools/score.py
python3 "$SOUND_STUDIO/scripts/sound.py" master score-mix.wav src/assets/score.flac --bits 16 --preset program --strategy limit --true-peak -1.5
```

## 代码控制

页面载入后可在浏览器控制台执行，也可通过 Vue 组件的模板引用调用同名方法。

```js
const engine = window.planetEngine
engine.setView('nozzle')
engine.set({ running: true, opening: 0.75, throttle: 0.8, tiltX: 6, tiltZ: -4 })
console.log(engine.getState())
```

`setView` 支持 `film`、`orbit`、`voyage`、`engine` 与 `nozzle`。在电影中直接调用 `set` 会切换至地球全景。`set` 只更新传入的字段。`opening` 和 `throttle` 取值 0 到 1，`tiltX` 和 `tiltZ` 分别取 −8° 到 +8°。`running` 为布尔值，停机保留推力设定。`getState().target` 是手动指令，`opening`、`power`、`tiltX`、`tiltZ`、`angleDegrees`、`exitRadius`、`exitY` 和 `ramLength` 是当前状态，长度以场景单位表示。

```js
engine.set({ tiltX: 0, tiltZ: 0 }) // 回正
engine.set({ running: false })     // 停机
engine.play(false)                 // 暂停影片
engine.seek(12.5)                  // 定位到掠地镜头
engine.play()                      // 继续播放
```

## 运动与渲染

- `kinematics.ts` 根据销轴位置求解连杆角度与长度。16 片主瓣各绕自己的切向铰链转动，开度 0% 至 100% 对应 −17° 至 +11°，最小开度仍保留通流截面。
- 北纬 45° 的示范站采用倾斜 9° 的承力座。喷口环座绕球心摆动，波纹防护环随两端法兰间距伸缩。瓣片、作动筒、内腔和尾焰共用同一局部坐标系。双轴指令为两个正交平面内的斜角，合成极限约 11.24°。手动转向速度在指令平面内限制为每秒 14°。
- `flight.ts` 以绝对时间计算镜头和机构姿态。掠地时把同一条相机路径从地心坐标系转换到发动机局部坐标系，`scene.ts` 在两套细节层级间过渡。`voyage.ts` 在随地球平移的参考系中表现星尘视差、冰粒与尾流。
- 体积尾焰的手动流速使用等密度、忽略出口压差的动量近似。场景压缩了空间和时间尺度，航行轨迹与推力用于视觉演示，未求解轨道动力学、可压缩流场或结构应力。

使用 Node 22.18+ 执行 `node --test tests/*.test.mjs` 验证机构行程、双轴限位、各纬度偏角和配乐切点。运行 `npm run build` 做类型检查和生产构建。

## 新增素材与视觉参考

- 夜间城市灯光使用 [NASA Earth Observatory 的 Black Marble 2016](https://science.nasa.gov/earth/earth-observatory/earth-at-night/maps/)，通过着色器调整颜色和亮度。
- 片名字形取自 [志莽行书 Zhi Mang Xing](https://github.com/googlefonts/zhimangxing)，项目只包含「流浪地球」四字的 WOFF2 子集，附 [SIL OFL 1.1 许可](public/zhimangxing-OFL.txt)。
- 结构参考[用户提供的发动机造型](https://wangyuxin82.artstation.com/projects/1nEX9q)和截图。冰盖朝向及尾流参考[横版动态壁纸](https://www.bilibili.com/video/BV1mG4y1S7hJ/)。场景和分镜由 Three.js 实时生成。

## 原项目资源参考

地球贴图地址:https://www.shadedrelief.com/natural3/pages/textures.html

蜡烛特效:https://codepen.io/prisoner849/pen/XPVGLp

尾焰+发动机: https://blendermarket.com/products/heat-engine

threejs指导: https://sbcode.net/threejs/

openGL电子教程: https://learnopengl-cn.github.io/01%20Getting%20started/01%20OpenGL/

unity教程: https://docs.unity3d.com/cn/current/Manual/SL-VertexFragmentShaderExamples.html
