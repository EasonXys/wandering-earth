import scoreUrl from '@/assets/score.flac?url'
import { matchScore, type CueMap } from './cues'
import { localScore } from './localScore'

export type ScoreStatus = 'off' | 'blocked' | 'loading' | 'on' | 'error'
export type Score = ReturnType<typeof createScore>

// Keep one source across the film-to-voyage cut. The original composition
// loops its second half; an imported score continues to the end, then repeats.
export function createScore(duration: number, notify: (state: ScoreStatus, fileName: string) => void,
  themeUrl?: string) {
  const request = new AbortController()
  let context: AudioContext | undefined
  let buffer: AudioBuffer | undefined
  let cues: CueMap | undefined
  let fileName = ''
  let voice: { source: AudioBufferSourceNode, volume: GainNode, zero: number, cruise: boolean } | undefined
  let wanted = true, failed = false, loading = false
  let away = document.hidden, cruisePosition = duration

  function stop() {
    if (!voice || !context) return
    const { source, volume, zero, cruise } = voice
    voice = undefined
    const now = context.currentTime
    if (cruise) {
      const length = source.loopEnd - source.loopStart
      cruisePosition = source.loopStart + (now - zero - source.loopStart) % length
    }
    volume.gain.cancelScheduledValues(now)
    volume.gain.setTargetAtTime(0, now, .004)
    source.stop(now + .02)
  }

  function refresh() {
    if (request.signal.aborted) return
    const running = context?.state === 'running'
    if (!wanted || away || !running) stop()
    notify(!wanted ? 'off' : failed ? 'error' : !running ? 'blocked' : buffer ? 'on' : 'loading', fileName)
  }

  async function projectScore(ctx: AudioContext) {
    const response = await fetch(themeUrl || scoreUrl, { signal: request.signal })
    if (!response.ok) throw new Error('Score download failed')
    const decoded = await ctx.decodeAudioData(await response.arrayBuffer())
    const minimum = themeUrl ? duration : 2 * duration - .001
    if (decoded.duration < minimum) throw new Error('Incomplete score')
    return decoded
  }

  function install(decoded: AudioBuffer, file?: File | null) {
    stop()
    buffer = decoded
    cues = file || themeUrl ? matchScore(decoded, duration) : undefined
    fileName = file?.name || ''
    cruisePosition = cues ? (cues.offset + duration) % decoded.duration : duration
    failed = false
  }

  async function restore(ctx: AudioContext) {
    loading = true
    try {
      const file = await localScore().catch(() => undefined)
      if (request.signal.aborted || buffer) return
      const saved = file && await file.arrayBuffer().then(data => ctx.decodeAudioData(data)).catch(() => undefined)
      const valid = saved && saved.duration >= duration
      const decoded = valid ? saved : await projectScore(ctx)
      // A successful file choice during startup always wins. A failed
      // choice leaves this request and the user's mute setting intact.
      if (!request.signal.aborted && !buffer) install(decoded, valid ? file : null)
    } catch {
      failed = !buffer
    } finally {
      loading = false
      refresh()
    }
  }

  function audioContext(gesture: boolean) {
    context ??= new AudioContext({ latencyHint: 'interactive' })
    context.onstatechange = refresh
    // Request resumption in a gesture, before any async file operations.
    if (gesture && context.state !== 'running') void context.resume().then(refresh, refresh)
    return context
  }

  function enable(gesture: boolean) {
    wanted = true
    failed = false
    try {
      const ctx = audioContext(gesture)
      if (!buffer && !loading) void restore(ctx)
    } catch {
      failed = true
    }
    refresh()
  }

  async function select(file: File | null) {
    let decoded: AudioBuffer
    try {
      const ctx = audioContext(true)
      decoded = file ? await ctx.decodeAudioData(await file.arrayBuffer()) : await projectScore(ctx)
    } catch {
      return { ok: false, notice: file ? '无法播放这个文件，请换用 MP3、WAV 或 FLAC' : '配乐加载失败，请重试' }
    }
    if (decoded.duration < duration) return { ok: false, notice: '请选择至少 ' + duration + ' 秒的配乐' }
    if (request.signal.aborted) return { ok: false, notice: '' }
    let notice = ''
    try {
      await localScore(file)
    } catch {
      notice = file ? '已切换，浏览器仅允许本次播放' : '已恢复，浏览器未能清除本地记录'
    }
    if (request.signal.aborted) return { ok: false, notice: '' }
    install(decoded, file)
    wanted = true
    refresh()
    return { ok: true, notice }
  }

  function start(offset: number) {
    if (voice || !wanted || away || !buffer || context?.state !== 'running') return
    const source = context.createBufferSource()
    const volume = context.createGain()
    const now = context.currentTime
    source.buffer = buffer
    source.loop = true
    source.loopStart = cues ? 0 : duration
    source.loopEnd = cues ? buffer.duration : duration * 2
    source.connect(volume)
    volume.connect(context.destination)
    volume.gain.setValueAtTime(0, now)
    volume.gain.linearRampToValueAtTime(.85, now + (cues && offset === cues.offset ? .24 : .012))
    source.onended = () => { source.disconnect(); volume.disconnect() }
    source.start(now, offset)
    voice = { source, volume, zero: now - offset, cruise: false }
  }

  function deactivate() { away = true; stop() }
  function activate() { away = document.hidden }
  function visibility() { if (document.hidden) deactivate(); else activate() }
  document.addEventListener('visibilitychange', visibility)
  window.addEventListener('blur', deactivate)
  window.addEventListener('focus', activate)
  enable(false)

  return {
    stop,
    select,
    toggle() {
      if (wanted && !failed && context?.state === 'running') {
        wanted = false
        refresh()
      } else enable(true)
    },
    resume() {
      if (wanted && context?.state === 'suspended') enable(true)
    },
    filmTime(seconds: number) {
      if (away) return seconds
      start(cues ? cues.offset + cues.elapsed(seconds) : seconds)
      if (!voice || !context) return undefined
      // Sample the output clock instead of accumulating requestAnimationFrame
      // deltas. A delayed frame skips to the correct musical beat.
      const audible = context.currentTime - (context.outputLatency || 0)
      const position = audible - voice.zero
      return Math.max(seconds, cues ? cues.filmTime(position - cues.offset) : position)
    },
    voyage() {
      start(cruisePosition)
      if (voice) voice.cruise = true
    },
    dispose() {
      request.abort()
      document.removeEventListener('visibilitychange', visibility)
      window.removeEventListener('blur', deactivate)
      window.removeEventListener('focus', activate)
      stop()
      buffer = undefined
      if (context) {
        context.onstatechange = null
        void context.close().catch(() => {})
      }
    },
  }
}
