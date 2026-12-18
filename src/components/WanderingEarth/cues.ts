export interface CueMap {
  offset: number
  filmTime: (elapsed: number) => number
  elapsed: (filmTime: number) => number
}

type Recording = Pick<AudioBuffer, 'getChannelData' | 'numberOfChannels' | 'sampleRate' | 'duration' | 'length'>

// Measure 10 ms of energy per frame. Mix channel powers rather than samples
// so a wide stereo hit survives, with extra weight for bass drum attacks.
function accents(buffer: Recording) {
  const hop = Math.max(1, Math.round(buffer.sampleRate / 100))
  const alpha = 1 - Math.exp(-2 * Math.PI * 160 / buffer.sampleRate)
  const levels = new Float32Array(Math.floor(buffer.length / hop))
  for (let channel = 0; channel < buffer.numberOfChannels; channel++) {
    const data = buffer.getChannelData(channel)
    let low = 0
    for (let i = 0; i < levels.length; i++) {
      let energy = 0
      for (let j = i * hop; j < (i + 1) * hop; j++) {
        const sample = data[j]
        low += alpha * (sample - low)
        energy += sample * sample + low * low
      }
      levels[i] += energy
    }
  }
  let peak = 0
  for (let i = 0; i < levels.length; i++) {
    levels[i] = Math.sqrt(levels[i])
    peak = Math.max(peak, levels[i])
  }

  // Compare the attack with the previous 40 ms, ignoring sustained notes.
  const hits = new Float32Array(levels.length)
  for (let i = 4; i < levels.length - 2; i++) {
    const before = (levels[i-4] + levels[i-3] + levels[i-2] + levels[i-1]) / 4
    const after = .5 * levels[i] + .3 * levels[i+1] + .2 * levels[i+2]
    if (after - before > peak * .12 + before * .10) hits[i] = after - before
  }
  // Keep actual peaks only, even if a cut window clips an attack.
  let previous = 0
  for (let i = 1; i < hits.length - 1; i++) {
    const current = hits[i]
    if (current < hits[i+1] || current <= previous) hits[i] = 0
    previous = current
  }
  return { hits, step: hop / buffer.sampleRate }
}

// Only retime the camera. Interpolating the same knots in reverse recovers
// the exact audio position on a seek, without changing pitch or tempo.
function interpolate(from: number[], to: number[]) {
  return (t: number) => {
    if (t <= 0 || t >= from[from.length - 1]) return t
    let i = 1
    while (from[i] < t) i++
    return to[i] + (t - from[i]) * (to[i] - to[i-1]) / (from[i] - from[i-1])
  }
}

// Measured attacks in the bundled recording. Keep the opening swell and
// the first downbeat of the full ensemble. Only the camera changes speed.
const edit = [0, 3, 6.35, 8, 12.07, 12.95, 16, 18.9, 20.85, 24, 32]
const track = [0, 2.995, 6.41, 7.875, 11.895, 12.765, 15.73, 19.045, 21.315, 24.105, 32]
export const spaceElevator: CueMap = {
  offset: 0,
  filmTime: interpolate(track, edit),
  elapsed: interpolate(edit, track),
}

export function matchScore(buffer: Recording, duration: number): CueMap {
  const film = [0, 12.07, 16, 18.9, 20.85, 24, duration]
  // Limit adjacent shifts to keep camera speed within 11% of the edit.
  const windows = [0, .20, .14, .11, .07, .19, 0]
  const boost = 4
  const room = buffer.duration - duration
  // The last cut needs two seconds of tail to absorb a 190 ms shift.
  if (room < 0 || duration < film[film.length - 2] + 2) return { offset: 0, filmTime: t => t, elapsed: t => t }
  const { hits, step } = accents(buffer)

  // Centre a continuous excerpt on a strong boost hit. Prefer passages
  // with supporting accents at the approach, hinge, nozzle and wide shots.
  let offset = 0, best = -1, audio = film
  function tryStart(start: number) {
    const times = film.slice()
    let score = 0
    for (let i = 1; i < film.length - 1; i++) {
      const target = start + film[i], window = windows[i]
      let strength = 0
      for (let j = Math.ceil((target - window) / step); j <= (target + window) / step; j++) {
        const delta = j * step - target
        const weight = hits[j] * (1 - .35 * Math.abs(delta) / window)
        if (weight > strength) {
          strength = weight
          times[i] = film[i] + delta
        }
      }
      score += strength * (i === boost ? 5 : 1)
    }
    if (score > best) {
      best = score
      offset = start
      audio = times
    }
  }
  tryStart(0)
  for (let i = 1; i < hits.length - 1; i++) {
    if (!hits[i]) continue
    const start = i * step - film[boost]
    if (start > 0 && start < room) tryStart(start)
  }
  if (room > 0) tryStart(room)
  return { offset, filmTime: interpolate(audio, film), elapsed: interpolate(film, audio) }
}
