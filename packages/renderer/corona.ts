import type { Effect } from '../runtime/model'
import { glow, line, oval, rand, sat, spark, tau } from './paint'

type G = CanvasRenderingContext2D
const { sin, cos, PI } = Math
const gold = '#ffcd61',
  ivory = '#fff7b3',
  hot = '#ff7725',
  red = '#ff363d'
const axis = 0.64

// A dial behind the caster and an edge-on lens in front share the same gilded teeth.
function dial(g: G, turn: number, n: number, depth: number) {
  g.save()
  g.rotate(turn)
  for (let i = 0; i < n; i++) {
    g.rotate(tau / n)
    if (i % 3) {
      line(g, 0.84, 0, 0.92, 0, 0.012, gold)
      continue
    }
    const long = i % 6 === 0
    g.beginPath()
    g.moveTo(0.73, 0)
    g.lineTo(0.93, -0.083)
    g.lineTo(long ? 1 + depth : 1.045, 0)
    g.lineTo(0.93, 0.083)
    g.closePath()
    g.fillStyle = long ? '#ba3815' : '#562039'
    g.fill()
    g.strokeStyle = gold
    g.lineWidth = 0.017
    g.stroke()
    spark(g, 0.93, 0, long ? depth + 0.05 : 0.09, 0, long ? 0.045 : 0.024, ivory)
  }
  g.restore()
}

function halo(g: G, t: number) {
  const grow = 1 - (1 - sat(t * 3)) ** 3
  const radius = 0.17 + 0.64 * grow + 0.065 * sin(t * PI)
  g.globalAlpha = grow * sat((1 - t) * 8)
  g.translate(-0.08, -0.65 - 0.09 * grow)
  g.scale(radius, radius)
  glow(g, 0, 0, 1.5, hot, 0.4)
  g.globalCompositeOperation = 'source-over'
  oval(g, 0, 0, 0.82, 0.82, 0.038, '#ed5e25', '#4d162ced')
  oval(g, 0, 0, 0.82, 0.82, 0.012, ivory, '#281632bc')
  oval(g, 0, 0, 0.95, 0.95, 0.008, gold)
  oval(g, 0, 0, 0.64, 0.64, 0.009, gold)
  dial(g, -t * 0.96 - 0.7 * grow, 36, 0.21)
  g.globalCompositeOperation = 'lighter'
  g.rotate(t * 1.84)
  for (let i = 0; i < 8; i++) {
    g.rotate(PI / 4)
    g.beginPath()
    g.arc(0, 0, 0.715, 0.07, 0.68)
    g.lineWidth = 0.037
    g.strokeStyle = i % 2 ? hot : gold
    g.stroke()
    line(g, 0.51, 0, 0, 0.51, 0.012, '#ff9e5dbd')
    spark(g, 0.71, 0, 0.087, 0, 0.041, ivory)
  }
}

// Rendered from the two actual projectiles. In particular, the travelling core has
// no separate timer here. Its position is sampled on the start-to-end flight path.
export function sunOptics(g: G, lens: boolean, age: number, h: number) {
  const open = lens ? sat(age / 13) : 1
  g.scale(h, h)
  g.translate(0, -axis)
  g.globalCompositeOperation = 'lighter'
  if (!lens) {
    // Visible above and below the beam even when the core overlaps its white centre.
    const gate = 0.41 + 0.049 * cos(age * 0.43)
    glow(g, 0, 0, gate * 1.72, hot, 0.83)
    for (const d of [-1, 1]) {
      spark(g, -0.06, gate * d, -0.58, d * 0.095, 0.03, gold)
      spark(g, 0, gate * d, 0, d * 0.24, 0.058, ivory)
      spark(g, 0.06, gate * d, 0.12, d * 0.15, 0.035, red)
    }
    g.scale(gate * 0.39, gate)
    g.globalCompositeOperation = 'source-over'
    oval(g, 0, 0, 1, 1, 0.069, gold, '#ff895433')
    dial(g, age * -0.14, 18, 0.24)
    oval(g, 0, 0, 0.73, 0.73, 0.045, ivory)
    return
  }
  const radius = 0.11 + 0.51 * (1 - (1 - open) ** 3) + 0.018 * sin(age * 0.31)
  glow(g, 0, 0, radius * 1.2, hot, 0.46)
  g.scale(radius * 0.32, radius)
  g.globalCompositeOperation = 'source-over'
  oval(g, 0, 0, 0.88, 0.88, 0.085, '#a94724', '#6a16366e')
  oval(g, 0, 0, 0.88, 0.88, 0.023, ivory)
  oval(g, 0, 0, 0.68, 0.68, 0.027, gold)
  dial(g, age * 0.057, 24, 0.22)
  g.globalCompositeOperation = 'lighter'
  glow(g, 0, 0, 0.63, gold)
  spark(g, 0, 0, 0, -0.59, 0.12, ivory)
  spark(g, 0, 0, 0, 0.59, 0.12, ivory)
}

function ribbon(g: G, length: number, width: number, phase: number, color: string) {
  g.beginPath()
  for (const side of [1, -1]) {
    for (let j = 0; j <= 32; j++) {
      const u = side === 1 ? j / 32 : 1 - j / 32
      const wave = 1 + 0.105 * sin(u * 20 - phase) + 0.076 * cos(u * 41 - phase * 3 + side)
      const y = side * width * (0.64 + 0.36 * sin(u * PI)) * wave
      g.lineTo(u * length, y)
    }
  }
  g.closePath()
  g.fillStyle = color
  g.fill()
}

function ray(g: G, t: number, length: number, key: number, overload: boolean) {
  const phase = t * tau * (overload ? 2 : 5.83)
  const pulse = 0.5 + 0.5 * cos(phase)
  const swell = overload ? (0.32 + 0.2 * sin(PI * sat(t * 2.2))) * (1 - t ** 2) : 0.146 + 0.034 * pulse
  if (overload) {
    const tail = sat((t - 0.34) / 0.66) ** 1.6
    g.translate(tail * length, 0)
    length *= 1 - tail
  }
  g.globalAlpha = sat((1 - t) * (overload ? 1.47 : 5))
  g.save()
  g.translate(length / 2, 0)
  g.scale(length / 2 + swell * 2.4, swell * 2.75)
  glow(g, 0, 0, 1, '#ff2e23', 0.94)
  g.restore()
  g.globalCompositeOperation = 'source-over'
  ribbon(g, length, swell * 1.16, phase, '#ff2749ca')
  ribbon(g, length, swell, phase, '#ff7421')
  ribbon(g, length, swell * 0.72, phase, '#ffcd4f')
  ribbon(g, length, swell * 0.44, phase, '#fffbd4')
  g.globalCompositeOperation = 'lighter'
  for (const side of [-1, 1]) {
    g.beginPath()
    for (let j = 0; j <= 48; j++) {
      const u = j / 48
      const y = side * swell * (1.26 + 0.25 * sin(16 * u - phase)) * (0.66 + 0.34 * sin(PI * u))
      g.lineTo(length * u, y)
    }
    g.lineWidth = 0.014 + pulse * 0.005
    g.strokeStyle = ivory
    g.stroke()
  }
  for (let j = 0; j < (overload ? 38 : 21); j++) {
    const f = (rand(j * 2 + key) + t * (overload ? 1.04 : 2.27)) % 1
    const x = length * f
    const y = (j % 2 ? 1 : -1) * swell * (1.07 + rand(key + j + 2) * 1.89)
    spark(g, x, y, 0.13 + 0.4 * rand(j), y * 0.042, j % 4 ? 0.008 : 0.024, j % 3 ? gold : '#fff')
  }
  for (const x of [0, length]) {
    glow(g, x, 0, 0.56 + swell, hot, 0.81)
    glow(g, x, 0, 0.16 + swell, ivory, 0.89)
    for (let j = 0; j < 6; j++) {
      const a = (j * PI) / 3 + phase * 0.07
      const r = (j % 3 ? 0.4 : 0.22) + swell
      spark(g, x, 0, r * cos(a), r * sin(a), 0.054, ivory)
    }
  }
}

export function corona(g: G, e: Effect, t: number, key: number, dx: number, dy: number) {
  switch (e.cue) {
    case 'corona_halo':
      halo(g, t)
      break
    case 'corona_sight':
    case 'corona_ray':
    case 'corona_break': {
      g.translate(0, -axis / e.scale)
      g.rotate(Math.atan2(dy, dx))
      const length = Math.hypot(dx, dy)
      if (e.cue !== 'corona_sight') ray(g, t, length, key, e.cue === 'corona_break')
      else {
        g.globalAlpha = sat(t * 5)
        const reach = length * sat(t * 2.9)
        line(g, 0, 0, reach, 0, 0.024, red)
        line(g, 0, 0, reach, 0, 0.007, ivory)
        for (const d of [-1, 1]) {
          const spread = d * (1 - t) ** 2 * 0.69
          line(g, 0, spread, reach, 0, 0.013, gold)
        }
        glow(g, 0, 0, 0.41 * t, ivory)
        spark(g, reach, 0, 0, -0.32, 0.028, ivory)
      }
      break
    }
    case 'corona_flare':
    case 'corona_shard': {
      const end = e.cue === 'corona_flare',
        r = end ? 0.94 : 0.48
      const u = 1 - (1 - t) ** 3
      g.translate(0, -(end ? axis : 0.54) / e.scale)
      glow(g, 0, 0, r * (1 - t), hot, 0.82)
      if (end) {
        oval(g, 0, 0, r * u * 0.45, r * u, 0.019, ivory)
        spark(g, 0, 0, 0, -1.35 * (1 - t), 0.18, gold)
        spark(g, 0, 0, 0, 0.69, 0.13, ivory)
      }
      for (let j = 0; j < (end ? 21 : 9); j++) {
        const angle = j * 2.399 + rand(key)
        const x = r * cos(angle) * (end ? 0.93 : 0.76) + (end ? 0 : 0.38)
        const y = r * sin(angle) * (0.39 + rand(j + key))
        spark(
          g,
          x * u,
          y * u + t * t * 0.27,
          x * 0.42,
          y * 0.54,
          0.009 + 0.031 * (1 - t),
          j % 3 ? gold : ivory,
        )
      }
      break
    }
    default:
      return false
  }
  return true
}
