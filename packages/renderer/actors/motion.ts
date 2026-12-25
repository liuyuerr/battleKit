import type { ActorPose } from '../actors'
import { idle, jobTracks } from './jobMotion'

// Origin at ground under the actor. Weapon and off-hand positions are
// offsets from the hips. Foot targets stay in ground space as weight shifts.
export type Key = [
  phase: number,
  rootX: number,
  rootY: number,
  bodyDeg: number,
  headDeg: number,
  wristX: number,
  wristY: number,
  bladeDeg: number,
  palmX: number,
  palmY: number,
  rearX: number,
  rearY: number,
  frontX: number,
  frontY: number,
  wind: number,
]

const rest = idle.swordsman
const tracks: Partial<Record<ActorPose['pose'], Key[]>> = {
  ...jobTracks,
  slam: [
    [0, -3, -38, 15, 9, -10, -12, -6, 29, -18, -24, -4, 17, -4, 0.8],
    [0.16, -7, -44, -9, -10, -17, -36, -121, 11, -26, -23, -4, 16, -8, 0.26],
    [0.32, -6, -48, -15, -9, -9, -48, -168, 4, -38, -22, -4, 18, -13, 0.36],
    [0.39, 0, -44, 12, 4, 15, -46, -81, 13, -32, -22, -4, 25, -6, 0.78],
    [0.48, 9, -30, 49, 16, 33, -1, 27, 23, -8, -23, -7, 26, -4, 1],
    [0.59, 10, -29, 52, 18, 31, 1, 26, 21, -6, -24, -7, 26, -4, 0.78],
    [0.76, 6, -34, 36, 9, 25, 0, 27, 12, -8, -23, -6, 24, -4, 0.42],
    [1, ...rest.slice(1)] as Key,
  ],
  sweep: [
    rest,
    [0.18, -4, -39, -5, 0, -17, -9, -183, 30, -16, -19, -4, 14, -7, 0.48],
    [0.31, -6, -38, 10, 3, -20, -21, -139, 28, -29, -21, -4, 17, -9, 0.76],
    [0.4, 0, -38, 17, 4, 12, -28, -57, 6, -18, -22, -5, 25, -4, 1],
    [0.48, 6, -35, 30, 8, 39, -14, -2, -11, -15, -21, -8, 24, -4, 1],
    [0.62, 9, -34, 36, 13, 26, -2, 18, -15, -8, -19, -11, 24, -4, 1],
    [0.82, 4, -39, 18, 6, 3, -4, 37, 0, -6, -19, -5, 21, -4, 0.65],
    [1, ...rest.slice(1)] as Key,
  ],
  slash: [
    rest,
    [0.19, -4, -42, -6, -6, -15, -32, -130, 23, -19, -20, -4, 14, -4, 0.2],
    [0.32, -3, -43, 4, 3, -4, -46, -166, 31, -20, -20, -4, 17, -8, 0.4],
    [0.41, 3, -41, 19, 6, 20, -40, -84, 19, -12, -21, -6, 24, -5, 0.8],
    [0.49, 7, -37, 30, 9, 36, -23, -9, -4, -11, -21, -6, 25, -4, 1.0],
    [0.62, 7, -35, 36, 13, 27, -4, 27, -13, -6, -21, -7, 25, -4, 0.9],
    [0.78, 4, -39, 25, 7, 16, -1, 25, 0, -4, -20, -5, 24, -4, 0.7],
    [1, ...rest.slice(1)] as Key,
  ],
  thrust: [
    rest,
    [0.23, -7, -39, 3, -2, -14, -18, -3, 32, -24, -21, -4, 12, -5, 0.3],
    [0.35, -3, -39, 11, 4, -9, -20, -3, 35, -24, -20, -4, 14, -9, 0.6],
    [0.45, 8, -37, 32, 6, 36, -25, -2, -8, -12, -20, -7, 27, -4, 1.0],
    [0.57, 10, -35, 40, 7, 42, -22, -1, -11, -9, -20, -8, 27, -4, 1.0],
    [0.72, 8, -36, 37, 8, 35, -22, 2, -7, -15, -19, -7, 26, -4, 0.7],
    [1, ...rest.slice(1)] as Key,
  ],
  cast: [
    rest,
    [0.18, -4, -44, -7, -8, -12, -15, -9, 14, -35, -19, -4, 15, -4, 0.42],
    [0.32, -1, -46, -3, -9, -5, -21, -7, 19, -44, -20, -4, 16, -6, 0.5],
    [0.48, 4, -41, 19, 4, 13, -9, 10, 44, -26, -21, -5, 22, -4, 1.0],
    [0.67, 3, -42, 15, 4, 15, -6, 14, 40, -25, -20, -5, 22, -4, 0.65],
    [1, ...rest.slice(1)] as Key,
  ],
  dash: [
    [0, -3, -39, 27, 9, -9, -5, 169, 27, -20, -23, -4, 17, -4, 0.5],
    [0.2, 1, -32, 49, 16, -10, -5, 168, 34, -15, -30, -9, 21, -7, 1.0],
    [0.68, 3, -32, 45, 12, -6, -10, 172, 33, -16, -32, -9, 17, -13, 1.0],
    [1, 4, -35, 35, 7, -8, -7, 178, 25, -24, -25, -5, 24, -4, 0.8],
  ],
  jump: [
    [0, 0, -38, 20, -2, 16, -10, -25, 17, -32, -18, -6, 16, -6, 0.5],
    [0.42, 1, -42, 8, -9, -9, -41, -138, 26, -12, -26, -10, 12, -26, 0.85],
    [0.72, 1, -40, 19, 6, 11, -43, -88, 20, -6, -23, -10, 18, -19, 0.65],
    [1, 0, -35, 24, 13, 21, -13, 16, 15, -18, -24, -5, 22, -4, 0.75],
  ],
  hit: [
    rest,
    [0.15, -7, -43, -24, -29, -6, -1, 29, 14, -13, -19, -4, 14, -11, -0.7],
    [0.38, -6, -42, -16, -17, 1, 0, 34, 11, -10, -19, -4, 15, -8, -0.4],
    [0.65, -2, -39, 18, 20, 15, -5, 32, 20, -12, -21, -4, 17, -4, 0.3],
    [1, ...rest.slice(1)] as Key,
  ],
  fall: [
    rest,
    [0.17, -6, -49, -24, -27, -5, -9, -15, 10, -20, -21, -12, 12, -17, -0.6],
    [0.42, -7, -31, -52, -63, -15, -7, -47, -14, -22, 13, -5, 27, -15, -0.4],
    [0.68, -6, -11, -86, -95, -5, 5, 4, -16, -14, 28, -4, 40, -5, 0.35],
    [0.8, -6, -15, -74, -73, -10, 1, -14, -14, -10, 29, -6, 40, -6, 0.15],
    [1, -6, -11, -86, -92, -5, 5, 4, -19, -5, 31, -4, 41, -4, 0],
  ],
}

// All coordinates are functions of time, so scrubbing or replaying yields
// exactly the same frame without integrating spring state.
const key: Key = [...rest]

function interpolate(track: Key[], progress: number, out: Key) {
  const t = Math.max(0, Math.min(1, progress))
  let idx = 1
  while (idx < track.length - 1 && track[idx][0] < t) idx++
  const a = track[idx - 1],
    b = track[idx]
  const dt = (t - a[0]) / (b[0] - a[0])
  const u = dt + (dt * dt * (3 - 2 * dt) - dt) * 0.55
  for (let j = 1; j < out.length; j++) out[j] = a[j] + (b[j] - a[j]) * u
}

// A pose may start or finish in midair. Reserve space above the current hips
// until the boots touch down, including across pose and action speed changes.
const flight: Key = [...rest]
export function flightHeight(p: Pick<ActorPose, 'pose' | 'progress'>) {
  const track = Object.hasOwn(tracks, p.pose) ? tracks[p.pose] : undefined
  if (!track) return 0
  interpolate(track, p.progress, flight)
  const headroom = p.pose.startsWith('staff_') ? 80 : 60
  return Math.max(flight[11], flight[13]) < -8 ? (headroom - flight[2]) / 100 : 0
}

export function sampleMotion(p: ActorPose, time: number) {
  const t = Math.max(0, Math.min(1, p.progress))
  const hero = p.kind === 'hero'
  const job = hero && p.job ? p.job : 'swordsman'
  const wave = Math.sin(time * 3.45 + p.variant * 1.59)
  const track = Object.hasOwn(tracks, p.pose) ? tracks[p.pose] : undefined
  if (track) {
    interpolate(track, t, key)
  } else {
    const stance = idle[job]
    for (let j = 1; j < stance.length; j++) key[j] = stance[j]
    if (p.pose === 'run') {
      const cycle = time * 17.5 + p.variant * 0.5
      const s = Math.sin(cycle),
        c = Math.cos(cycle)
      key[2] = -40 - Math.abs(s) * 4
      key[3] = 27 + c * 3
      key[4] = 5 + Math.sin(cycle * 2) * 2.3
      key[5] = -4 - 15 * s
      key[6] = -10 - Math.max(0, s) * 6
      key[7] = 166 + s * 8
      key[8] = 21 + 18 * s
      key[9] = -15 - 9 * s
      key[10] = -2 + s * 24
      key[11] = -4 - Math.max(c, 0) * 15
      key[12] = -2 - s * 24
      key[13] = -4 - Math.max(-c, 0) * 15
      key[14] = 0.85
      if (job === 'assassin') {
        key[2] += 4
        key[3] += 13
        key[5] -= 6
        key[7] += 4
      } else if (job === 'archer') {
        key[8] = 27 + 5 * s
        key[9] = -11 + c * 3
        key[7] = 23 + 6 * s
      } else if (job === 'mage') {
        key[3] -= 11
        key[5] = 11 + 5 * s
        key[6] = -10 + c * 2
        key[7] = -120 - s * 12
      }
    } else if (p.pose === 'guard') {
      key[2] = -40 - wave
      key[3] = 14
      key[4] = 6 + wave
      key[5] = 18
      key[6] = -9 + wave
      key[7] = -75 + wave * 1.8
      key[8] = 22
      key[9] = -14
      key[10] = -20
      key[12] = 21
      key[14] = 0.25
    } else if (p.pose === 'charge') {
      key[1] = -3
      key[2] = -38 - Math.sin(t * Math.PI) * 1.5 + wave * 0.4
      key[3] = 15
      key[4] = 9 + wave
      key[5] = -10
      key[6] = -12 - wave
      key[7] = -6 + wave * 3
      key[8] = 29
      key[9] = -18 + wave
      key[10] = -24
      key[12] = 17
      key[14] = 0.45 + t * 0.4
    } else {
      key[2] += wave * 0.95
      key[3] += Math.sin(time * 2.6 + p.variant) * 1.3
      key[4] += wave * 1.4
      key[5] += wave * 0.6
      key[6] += Math.sin(time * 3.45 + 0.6 + p.variant * 1.59) * 1.1
      key[7] += wave * 2.2
      key[9] -= wave * 0.6
      if (!hero) {
        key[2] += 2
        key[3] += 4
        key[6] -= 2
        key[7] -= 7 + Math.cos(p.variant * 2.2) * 11
        key[8] += 2
      }
    }
  }
  // Recover to the matching stance even for shared dodge, hurt and counter tracks.
  if (hero && job !== 'swordsman' && track && !Object.hasOwn(jobTracks, p.pose)) {
    const stance = idle[job]
    if (track[0] === rest && t < track[1][0]) {
      const mix = 1 - t / track[1][0]
      for (let j = 1; j < key.length; j++) key[j] += (stance[j] - rest[j]) * mix
    }
    const last = track[track.length - 2][0]
    if (p.pose !== 'fall' && t > last) {
      const mix = (t - last) / (1 - last)
      for (let j = 1; j < key.length; j++) key[j] += (stance[j] - rest[j]) * mix
    }
  }
  return key
}
