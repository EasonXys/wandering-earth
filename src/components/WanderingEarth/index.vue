<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, reactive, ref, shallowRef } from 'vue'
import { createDrive, type EngineCommand } from './kinematics'
import { duration, mountScene, type View } from './scene'
import { createScore, type Score, type ScoreStatus } from './score'

const views = { film: '电影模式', orbit: '地球全景', voyage: '航行跟拍', engine: '发动机', nozzle: '喷口特写' }
const chapters = ['远望', '掠地', '加力', '远航']
const view = ref<View>('film')
const viewport = ref<HTMLElement>()
const selector = ref<HTMLElement>()
const viewButton = ref<HTMLButtonElement>()
const timeline = ref<HTMLInputElement>()
const title = ref<HTMLElement>()
const menu = ref<'' | 'view' | 'score'>('')
const scoreButton = ref<HTMLButtonElement>()
const scorePicker = ref<HTMLInputElement>()
const themes = import.meta.glob('../../assets/ost/流浪地球主题音乐.{flac,mp3,m4a,wav,ogg}', { eager: true, as: 'url' })
const themeUrl: string | undefined = import.meta.env.VITE_MAIN_THEME_URL || Object.values(themes)[0]
const defaultTrack = themeUrl ? '自定义配乐' : '阿鲲 · 太空电梯'
const track = ref('')
const changing = ref(false)
const musicNotice = ref('')
const hidden = ref(false)
const playing = ref(false)
const music = ref<ScoreStatus>('blocked')
const musicOn = computed(() => music.value === 'on' || music.value === 'loading')
const musicLabel = computed(() => music.value === 'error' ? '重试配乐'
  : music.value === 'loading' ? '配乐加载中' : !musicOn.value ? '开启配乐'
  : track.value || themeUrl ? '配乐' : '太空电梯')
let score: Score | undefined
const second = ref(0)
const playbackLabel = computed(() => playing.value ? '暂停' : second.value === duration ? '重播' : '播放')
const drive = createDrive()
const command = reactive(drive.target)
const pose = shallowRef(drive.update(0))
const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)')
let scene: ReturnType<typeof mountScene> | undefined
let playhead = 0
let resumeAfterDrag = false

function setView(next: View) {
  if (!Object.hasOwn(views, next)) throw new RangeError('Unknown camera view')
  menu.value = ''
  view.value = next
  scene?.setView(next)
}

function set(options: Partial<EngineCommand>) {
  for (const key of ['opening', 'throttle'] as const) {
    const value = options[key]
    if (value !== undefined && (!Number.isFinite(value) || value < 0 || value > 1)) {
      throw new RangeError(key + ' must be a number between 0 and 1')
    }
  }
  for (const key of ['tiltX', 'tiltZ'] as const) {
    const value = options[key]
    if (value !== undefined && (!Number.isFinite(value) || Math.abs(value) > 8)) {
      throw new RangeError(key + ' must be a number between -8 and 8 degrees')
    }
  }
  if (options.running !== undefined && typeof options.running !== 'boolean') {
    throw new TypeError('running must be a boolean')
  }
  if (view.value === 'film') setView('orbit')
  command.opening = options.opening ?? command.opening
  command.throttle = options.throttle ?? command.throttle
  command.running = options.running ?? command.running
  command.tiltX = options.tiltX ?? command.tiltX
  command.tiltZ = options.tiltZ ?? command.tiltZ
}

function centerNozzle() {
  command.tiltX = command.tiltZ = 0
}
function limitTilt(value: number) {
  return Math.max(-8, Math.min(8, Math.round(value * 10) / 10))
}
function steer(event: PointerEvent) {
  const pad = event.currentTarget as HTMLElement
  if (event.type === 'pointerdown') {
    if (!event.isPrimary || event.button !== 0) return
    pad.setPointerCapture(event.pointerId)
    pad.focus({ preventScroll: true })
  } else if (!pad.hasPointerCapture(event.pointerId)) return
  // Looking along the shaft from above: right is +X, down is +Z.
  // The outer 10% on each side leaves room for the handle at full tilt.
  const rect = pad.getBoundingClientRect()
  command.tiltX = limitTilt(((event.clientX - rect.left) / rect.width - 0.5) * 20)
  command.tiltZ = limitTilt(((event.clientY - rect.top) / rect.height - 0.5) * 20)
}
function trim(event: KeyboardEvent) {
  const step = event.shiftKey ? 0.1 : 0.5
  switch (event.key) {
    case 'ArrowLeft': command.tiltX = limitTilt(command.tiltX - step); break
    case 'ArrowRight': command.tiltX = limitTilt(command.tiltX + step); break
    case 'ArrowUp': command.tiltZ = limitTilt(command.tiltZ - step); break
    case 'ArrowDown': command.tiltZ = limitTilt(command.tiltZ + step); break
    case 'Home': centerNozzle(); break
    default: return
  }
  event.preventDefault()
}

// The title and the seek bar follow the same clock as the camera, including
// during reverse scrubbing. Only whole seconds need to update the text.
function syncTime(time: number) {
  playhead = time
  second.value = Math.floor(time)
  if (timeline.value) {
    timeline.value.valueAsNumber = time
    timeline.value.style.setProperty('--progress', time / duration * 100 + '%')
  }
  if (title.value && time < 5) {
    const fade = Math.min(1, Math.max(0, (time - 3.55) / 1.45))
    title.value.style.opacity = String(1 - fade * fade * (3 - 2 * fade))
    if (!reducedMotion.matches) title.value.style.setProperty('--scale', String(1 + time * 0.009))
  }
}

function seek(seconds: number) {
  if (!Number.isFinite(seconds)) throw new TypeError('Expected time in seconds')
  if (view.value !== 'film') setView('film')
  const time = Math.max(0, Math.min(duration, seconds))
  scene?.seek(time)
  syncTime(time)
}
function play(active = true) {
  if (view.value !== 'film') setView('film')
  if (active && playhead >= duration) seek(0)
  scene?.play(active)
  playing.value = active
}
function playFromGesture() {
  if (!playing.value) score?.resume()
  play(!playing.value)
}
function beginDrag(event: PointerEvent) {
  if (!event.isPrimary || event.button !== 0) return
  resumeAfterDrag = playing.value
  play(false)
  window.addEventListener('pointerup', endDrag)
  window.addEventListener('pointercancel', endDrag)
}
function endDrag() {
  window.removeEventListener('pointerup', endDrag)
  window.removeEventListener('pointercancel', endDrag)
  if (resumeAfterDrag && view.value === 'film' && playhead < duration) play()
  resumeAfterDrag = false
}
function toggleUI() {
  menu.value = ''
  hidden.value = !hidden.value
}
function dismissMenu(event: Event) {
  if (!selector.value?.contains(event.target as Node)) menu.value = ''
}
async function selectTrack(file: File | null) {
  if (!score || changing.value) return
  changing.value = true
  musicNotice.value = ''
  const { ok, notice } = await score.select(file)
  changing.value = false
  if (!scene) return
  musicNotice.value = notice
  if (!ok) return
  if (!notice) menu.value = ''
  seek(0)
  play()
  if (!notice) scoreButton.value?.focus()
}
function pickTrack(event: Event) {
  const input = event.target as HTMLInputElement
  const file = input.files?.[0]
  input.value = ''
  if (file) void selectTrack(file)
}
function handleKey(event: KeyboardEvent) {
  if (event.altKey || event.ctrlKey || event.metaKey || event.repeat || event.isComposing) return
  if (event.key === 'Escape') {
    if (menu.value) {
      const button = menu.value === 'score' ? scoreButton : viewButton
      menu.value = ''
      button.value?.focus()
    } else if (hidden.value) toggleUI()
    else if (view.value !== 'film') setView('film')
  } else if (event.key.toLowerCase() === 'm') {
    score?.toggle()
  } else if (event.key.toLowerCase() === 'h') {
    toggleUI()
  } else if (event.code === 'Space' && view.value === 'film' &&
             !(event.target instanceof HTMLButtonElement && event.target.matches(':focus-visible'))) {
    event.preventDefault()
    playFromGesture()
  }
}
function onMotionChange() {
  if (reducedMotion.matches && view.value === 'film') play(false)
}

const controller = {
  set, setView, seek, play,
  getState: () => ({
    target: { ...command }, view: view.value, ...pose.value,
    angleDegrees: pose.value.angle * 180 / Math.PI,
    seconds: playhead, playing: view.value === 'film' && playing.value,
  }),
}
declare global {
  interface Window { planetEngine?: typeof controller }
}
defineExpose(controller)
onMounted(() => {
  score = createScore(duration, (status,name) => {
    music.value = status
    track.value = name
  }, themeUrl)
  scene = mountScene(viewport.value!, drive, (next, time, active, ended) => {
    if (pose.value.opening !== next.opening || pose.value.power !== next.power ||
        pose.value.tiltX !== next.tiltX || pose.value.tiltZ !== next.tiltZ) pose.value = next
    if (view.value === 'film') {
      if (time !== playhead) syncTime(time)
      playing.value = active
      if (ended) view.value = 'voyage'
    }
  }, score)
  syncTime(playhead)
  play(!reducedMotion.matches)
  const initialView = new URLSearchParams(window.location.search).get('view')
  if (initialView === 'engine' || initialView === 'nozzle') setView(initialView)
  reducedMotion.addEventListener('change', onMotionChange)
  window.addEventListener('keydown', handleKey)
  window.planetEngine = controller
})
onBeforeUnmount(() => {
  if (window.planetEngine === controller) delete window.planetEngine
  resumeAfterDrag = false
  endDrag()
  window.removeEventListener('keydown', handleKey)
  reducedMotion.removeEventListener('change', onMotionChange)
  scene?.dispose()
  score?.dispose()
})
</script>

<template>
  <main class="system" :class="{ immersive: hidden, film: view === 'film' }"
    @pointerdown="dismissMenu" @focusin="dismissMenu">
    <div ref="viewport" class="viewport" :aria-label="view === 'film' ? '流浪地球，三维影片' : views[view] + '，拖动旋转，滚轮缩放'"
      @click="hidden && toggleUI()"></div>
    <div class="interface">
      <h1 ref="title" v-show="view === 'film' && second < 5" class="opening">
        <strong>流浪地球</strong>
        <span lang="en">THE WANDERING EARTH</span>
      </h1>

      <header ref="selector">
        <div class="sound">
          <button class="music" :aria-pressed="musicOn" aria-keyshortcuts="M" aria-label="背景配乐"
            :title="(musicOn ? '关闭配乐' : musicLabel) + ' (M)'" @click="score?.toggle()">
            <svg viewBox="0 0 24 24" aria-hidden="true">
              <path d="M3 9h4l5-4v14l-5-4H3Z"/>
              <path v-if="musicOn" d="M15.5 8.5a5 5 0 0 1 0 7M18.5 5.5a9 9 0 0 1 0 13"/>
              <path v-else d="m16 9 6 6m0-6-6 6"/>
            </svg>
            {{ musicLabel }}
          </button>
          <button ref="scoreButton" class="choose-score" title="更换配乐" aria-label="更换配乐"
            aria-controls="score-menu" :aria-expanded="menu === 'score'"
            @click="menu = menu === 'score' ? '' : 'score'">
            <svg viewBox="0 0 24 24" aria-hidden="true"><path d="m5 9 7 7 7-7"/></svg>
          </button>
          <input ref="scorePicker" type="file" accept="audio/*,.flac,.mp3,.wav,.m4a,.ogg" hidden @change="pickTrack">
          <div id="score-menu" v-show="menu === 'score'" :aria-busy="changing">
            <span :title="track || defaultTrack">{{ track || defaultTrack }}</span>
            <button :disabled="changing" @click="scorePicker?.click()">选择本地配乐并重播</button>
            <button v-if="track" :disabled="changing" @click="selectTrack(null)">恢复默认配乐</button>
            <p role="status">{{ changing ? '正在分析重音…' : musicNotice || '至少 32 秒，自动卡点。仅保存在此浏览器。' }}</p>
          </div>
        </div>
        <nav aria-label="选择视角">
          <button ref="viewButton" class="choose-view" aria-controls="views" :aria-expanded="menu === 'view'" @click="menu = menu === 'view' ? '' : 'view'">
            {{ views[view] }}
            <svg viewBox="0 0 24 24" aria-hidden="true"><path d="m5 9 7 7 7-7"/></svg>
          </button>
          <div v-show="menu === 'view'" id="views">
            <button v-for="(label, id) in views" :key="id" :aria-pressed="view === id"
              @click="setView(id); viewButton?.focus()">{{ label }}</button>
          </div>
        </nav>
        <button class="hide-ui" title="隐藏界面 (H)" aria-label="隐藏界面" aria-keyshortcuts="H" @click="toggleUI">
          <svg viewBox="0 0 24 24" aria-hidden="true">
            <path d="M1.5 12S5.3 5 12 5s10.5 7 10.5 7S18.7 19 12 19 1.5 12 1.5 12Z"/>
            <circle cx="12" cy="12" r="3.2"/>
          </svg>
        </button>
      </header>

      <section v-show="view === 'film'" class="transport" aria-label="影片播放">
        <button class="play" :aria-label="playbackLabel" :title="playbackLabel + ' (空格)'" aria-keyshortcuts="Space" @click="playFromGesture">
          <svg v-if="playing" viewBox="0 0 24 24" aria-hidden="true"><path stroke-width="3" d="M7 4v16m10-16v16"/></svg>
          <svg v-else-if="second === duration" viewBox="0 0 24 24" aria-hidden="true"><path d="M3.5 10a8.5 8.5 0 1 1 .6 6M3 4v6h6"/></svg>
          <svg v-else viewBox="0 0 24 24" aria-hidden="true"><path fill="currentColor" stroke="none" d="M6 3v18l15-9Z"/></svg>
        </button>
        <time>00:{{ String(second).padStart(2, '0') }}</time>
        <div class="scrub">
          <div class="chapters">
            <button v-for="(label, index) in chapters" :key="label"
              :aria-current="Math.min(3, Math.floor(second / 8)) === index ? 'step' : undefined"
              @click="seek(index * 8)">{{ label }}</button>
          </div>
          <input ref="timeline" type="range" min="0" :max="duration" step="0.01" aria-label="影片进度"
            :aria-valuetext="second + ' 秒'" @input="seek(($event.target as HTMLInputElement).valueAsNumber)"
            @pointerdown="beginDrag"
            @keydown.left.prevent="seek(playhead - 1)" @keydown.right.prevent="seek(playhead + 1)">
        </div>
        <time class="total">00:{{ duration }}</time>
      </section>

      <section v-if="view !== 'film'" class="console" aria-label="发动机控制">
        <button class="power" :class="{ on: command.running }" :aria-pressed="command.running"
          :title="command.running ? '关闭发动机' : '启动发动机'" @click="command.running = !command.running">
          <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 2v9M6.5 5.5a9 9 0 1 0 11 0"/></svg>
          {{ command.running ? '停机' : '启动' }}
        </button>
        <label>
          <span class="reading">喷口开度 <small>{{ (pose.angle * 180 / Math.PI).toFixed(1) }}°</small>
            <output>{{ Math.round(command.opening * 100) }}%</output>
          </span>
          <input type="range" min="0" max="1" step="0.01" v-model.number="command.opening" aria-label="喷口开度"
            :aria-valuetext="Math.round(command.opening * 100) + '%'" :style="{ '--progress': command.opening * 100 + '%' }">
        </label>
        <label>
          <span class="reading">推力设定
            <small>{{ pose.power > 0 ? (command.running ? '运行中' : '停机中') : '待机' }}</small>
            <output>{{ Math.round(command.throttle * 100) }}%</output>
          </span>
          <input type="range" min="0" max="1" step="0.01" v-model.number="command.throttle" aria-label="推力设定"
            :aria-valuetext="Math.round(command.throttle * 100) + '%'" :style="{ '--progress': command.throttle * 100 + '%' }">
        </label>
        <div class="steering">
          <div class="joystick" role="group" tabindex="0" aria-roledescription="双轴摇杆"
            aria-label="喷口偏转，方向键调整，按住 Shift 微调，Home 回正" aria-describedby="tilt-values"
            title="向右 +X，向下 +Z，各 ±8°。拖动或按方向键，双击回正"
            @pointerdown="steer" @pointermove="steer" @dblclick="centerNozzle" @keydown="trim">
            <span class="stick" :style="{ left: 50 + command.tiltX * 5 + '%', top: 50 + command.tiltZ * 5 + '%' }"></span>
          </div>
          <span class="tilt-label">喷口偏转</span>
          <button class="center-nozzle" title="将喷口偏转角归零" @click="centerNozzle">回正</button>
          <output id="tilt-values" aria-label="喷口目标角度">
            <span>X {{ command.tiltX.toFixed(1) }}°</span>
            <span>Z {{ command.tiltZ.toFixed(1) }}°</span>
          </output>
        </div>
        <button class="reset" title="复位当前视角" @click="setView(view)">
          <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3.5 10a8.5 8.5 0 1 1 .6 6M3 4v6h6"/></svg>
          复位视角
        </button>
      </section>
    </div>
    <button v-if="hidden" class="restore" title="显示界面 (H)" aria-keyshortcuts="H" @click="toggleUI">显示界面</button>
  </main>
</template>
