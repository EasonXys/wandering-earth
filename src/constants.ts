export const RADIUS = 36
export const focusLongitude = 2 * Math.PI * 29.5 / 56

// Staggered equatorial belts, then progressively shorter latitude rings.
// Distances between neighbours remain comparable even close to the pole.
export const stationRings = [
  // latitude (degrees), count, model scale
  [-5, 96, .056], [0, 96, .061],
  [12, 84, .046], [17, 80, .045], [24, 76, .048], [31, 72, .05],
  [38, 64, .055], [45, 56, .063], [52, 48, .061], [59, 40, .065],
  [66, 32, .064], [74, 20, .063], [82, 10, .058], [90, 1, .082],
] as const

export const focusRing = stationRings[7]
