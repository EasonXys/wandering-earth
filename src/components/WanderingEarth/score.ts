import scoreUrl from '@/assets/score.flac?url'

export type ScoreStatus = 'off' | 'blocked' | 'loading' | 'on' | 'error'
export type Score = ReturnType<typeof createScore>

// One decoded recording contains the film followed by the cruise loop. Let
// Web Audio cross the join in the same source, independent of frame rate.
export function createScore(duration: number, notify: (state: ScoreStatus) => void) {
  const request = new AbortController()
  let context: AudioContext | undefined
  let buffer: AudioBuffer | undefined
  let voice: { source: AudioBufferSourceNode, volume: GainNode, zero: number } | undefined
  let wanted = true, failed = false, loading = false
  let away = document.hidden, cruisePosition = duration

  function stop() {
    if (!voice || !context) return
    const { source, volume, zero } = voice
    voice = undefined
    const now = context.currentTime
    if (now - zero >= duration) cruisePosition = duration + (now - zero - duration) % duration
    volume.gain.cancelScheduledValues(now)
    volume.gain.setTargetAtTime(0, now, .004)
    source.stop(now + .02)
  }

  function refresh() {
    if (request.signal.aborted) return
    const running = context?.state === 'running'
    if (!wanted || away || !running) stop()
    notify(!wanted ? 'off' : failed ? 'error' : !running ? 'blocked' : buffer ? 'on' : 'loading')
  }

  async function load(ctx: AudioContext) {
    loading = true
    try {
      const response = await fetch(scoreUrl, { signal: request.signal })
      if (!response.ok) throw new Error('Score download failed')
      const decoded = await ctx.decodeAudioData(await response.arrayBuffer())
      if (decoded.duration < 2 * duration - .001) throw new Error('Incomplete cruise loop')
      if (!request.signal.aborted) buffer = decoded
    } catch {
      failed = true
    } finally {
      loading = false
      refresh()
    }
  }

  function enable(gesture: boolean) {
    wanted = true
    failed = false
    try {
      context ??= new AudioContext({ latencyHint: 'interactive' })
      context.onstatechange = refresh
      // A suspended context must never block silent autoplay. Only request
      // resumption synchronously inside a user's play or sound gesture.
      if (gesture && context.state !== 'running') void context.resume().then(refresh, refresh)
      if (!buffer && !loading) void load(context)
    } catch {
      failed = true
    }
    refresh()
  }

  function start(offset: number) {
    if (voice || !wanted || away || !buffer || context?.state !== 'running') return
    const source = context.createBufferSource()
    const volume = context.createGain()
    const now = context.currentTime
    source.buffer = buffer
    source.loop = true
    source.loopStart = duration
    source.loopEnd = duration * 2
    source.connect(volume)
    volume.connect(context.destination)
    volume.gain.setValueAtTime(0, now)
    volume.gain.linearRampToValueAtTime(.85, now + .012)
    source.onended = () => { source.disconnect(); volume.disconnect() }
    source.start(now, offset)
    voice = { source, volume, zero: now - offset }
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
      start(seconds)
      if (!voice || !context) return undefined
      // Sample the output clock instead of accumulating requestAnimationFrame
      // deltas. A delayed frame skips to the correct musical beat.
      const audible = context.currentTime - (context.outputLatency || 0)
      return Math.max(seconds, audible - voice.zero)
    },
    voyage() { start(cruisePosition) },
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
