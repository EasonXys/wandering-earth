import assert from 'node:assert/strict'
import { test } from 'node:test'
import { matchScore, spaceElevator } from '../src/components/WanderingEarth/cues.ts'

test('Space Elevator plays from the opening and reaches the unbroken voyage at 32 s', () => {
  const { offset, filmTime, elapsed } = spaceElevator
  assert.equal(offset, 0)
  for (const [edit, music] of [[0,0], [12.95,12.765], [16,15.73], [18.9,19.045],
    [20.85,21.315], [24,24.105], [32,32], [60,60]]) {
    assert.equal(filmTime(music),edit)
    assert.equal(elapsed(edit),music)
  }
  for (let f=1; f<=1920; f++) {
    const t = f/60
    assert.ok(Math.abs(filmTime(elapsed(t)) - t) < 1e-10)
    const rate = (filmTime(t) - filmTime(t-1/60)) * 60
    assert.ok(rate > .85 && rate < 1.14)
  }
})

function recording(duration, hits = [], tone = 0, sampleRate = 8000) {
  const length = Math.round(sampleRate * duration)
  const data = Float32Array.from({ length }, (_, i) => tone * Math.sin(2 * Math.PI * 440 * i / sampleRate))
  for (const [time, level] of hits) {
    for (let i = 0; i < .12 * sampleRate; i++) {
      const t = i / sampleRate
      data[Math.round(time * sampleRate) + i] += level * Math.sin(2 * Math.PI * 75 * t) * Math.exp(-20 * t)
    }
  }
  const opposite = data.map(x => -x)
  return { duration, length, numberOfChannels: 2, sampleRate, getChannelData: i => i ? opposite : data }
}

test('boost lands on the main stereo attack, with nearby cuts on measured accents', () => {
  const hits = [[12.21, .5], [15.92, .55], [18.98, .4], [20.85, .85], [23.9, .5]]
  const track = recording(76, [[5, 1], [26, .82], ...hits.map(([t, v]) => [t + 31, v]), [74, 1]], .1, 44100)
  const { offset, elapsed, filmTime } = matchScore(track, 32)
  assert.ok(Math.abs(offset - 31) < .011)
  const cuts = [12.07, 16, 18.9, 20.85, 24]
  cuts.forEach((time, i) => assert.ok(Math.abs(elapsed(time) - hits[i][0]) < .011))
  for (const time of [-1, 0, 32, 33]) {
    assert.equal(filmTime(time), time)
    assert.equal(elapsed(time), time)
  }
  for (let i = 1; i <= 3200; i++) {
    const t = i / 100
    assert.ok(Math.abs(filmTime(elapsed(t)) - t) < 1e-10)
    assert.ok(Math.abs(elapsed(filmTime(t)) - t) < 1e-10)
    const rate = (filmTime(t) - filmTime(t - .01)) / .01
    assert.ok(rate > .89 && rate < 1.11)
  }
})

test('a film-length track can lock to a nearby hit without seeking past its end', () => {
  const { offset, elapsed } = matchScore(recording(32, [[20.90, .8]]), 32)
  assert.equal(offset, 0)
  assert.ok(Math.abs(elapsed(20.85) - 20.90) < .011)
  assert.equal(elapsed(32), 32)
})

test('short buffers, silence and steady notes keep the original timeline', () => {
  for (const track of [recording(28, [[21, .7]]), recording(32), recording(72, [], .5)]) {
    const { offset, filmTime, elapsed } = matchScore(track, 32)
    assert.equal(offset, 0)
    for (const t of [0, 8, 12.07, 20.85, 24, 32]) {
      assert.equal(filmTime(t), t)
      assert.equal(elapsed(t), t)
    }
  }
})
