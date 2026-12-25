import type { Effect } from '../runtime/model'
import type { ProjectilePaint } from './fx'
import { glow, line, oval, rand, sat, spark, tau, type Palette } from './paint'

type G = CanvasRenderingContext2D
const { sin, cos, PI } = Math
const heads = new Set(['steel_arrow', 'crystal_arrow', 'echo_arrow', 'hawk_arrow', 'briar_seed', 'gale_bolt'])

// The collider is the arrowhead. A common shaft and fletching make the smaller
// ammunition types recognisable even without the wake.
export function ammunition(g: G, b: ProjectilePaint, h: number, p: Palette, low: boolean) {
  const id = b.def.appearance
  if (!heads.has(id)) return false
  const t = b.age
  g.scale(h, h)
  const length = id === 'steel_arrow' ? 0.76 : id === 'gale_bolt' ? 0.39 : 0.57
  const tip = id === 'gale_bolt' ? 0.15 : 0.24
  g.globalCompositeOperation = 'lighter'
  const tail = sat(t * 0.17)
  if (!low) {
    spark(g, -length * 0.8, 0, -length * tail, 0, 0.027, p[1] + 'bc')
    if (id === 'steel_arrow') {
      for (let i = 0; i < 2; i++) oval(g, -0.4 - 0.45 * i, 0, 0.081, 0.16 + 0.08 * i, 0.014, p[1] + 'cb')
      spark(g, -0.11, 0, -1.22 * tail, 0, 0.041, p[0] + '94')
    }
    if (id === 'echo_arrow') {
      const spread = (t % 13) / 13
      for (let i = 0; i < 2; i++)
        oval(g, -0.11, 0, 0.1 + 0.11 * spread, 0.14 + 0.14 * spread + 0.1 * i, 0.014, p[2])
    }
  }
  g.globalCompositeOperation = 'source-over'
  if (id === 'briar_seed') {
    g.rotate(t * 0.26)
    for (let j = 0; j < 6; j++) {
      g.rotate(PI / 3)
      line(g, 0, 0.04, 0, 0.19, 0.074, '#162631')
      line(g, 0, 0.04, 0.07, 0.19, 0.034, '#d5ad64')
      spark(g, 0.073, 0.16, 0.104, -0.02, 0.028, p[2])
    }
    oval(g, 0, 0, 0.085, 0.085, 0.025, '#e3bb67', '#324846')
    spark(g, 0, 0, 0, -0.084, 0.041, '#9af46a')
    return true
  }
  line(g, -length, 0, -0.04, 0, 0.041, '#152139')
  line(g, -length, 0, -0.04, 0, 0.018, id === 'steel_arrow' ? '#daeee9' : '#e8b85c')
  for (const d of [-1, 1]) {
    spark(g, -length * 0.88, 0, -0.12, d * 0.059, 0.031, p[1])
    line(g, -length * 0.86, 0, -length * 0.99, d * 0.038, 0.011, p[3])
    if (id === 'hawk_arrow') {
      for (let i = 0; i < 3; i++) {
        const x = -0.15 - i * 0.078
        spark(g, x, 0.022 * d, -0.19, (0.21 - 0.045 * i) * d, 0.055, i ? '#ffcd79' : '#f5eee3')
        line(g, x, 0, x - 0.19, d * (0.17 - 0.04 * i), 0.012, '#9b5528')
      }
    } else if (id === 'crystal_arrow') {
      spark(g, -0.27, 0, -0.13, 0.105 * d, 0.031, '#81faff')
      spark(g, -0.18, 0, -0.1, 0.124 * d, 0.017, '#ffffff')
    }
  }
  if (id === 'echo_arrow') {
    oval(g, -0.13, 0, 0.092, 0.084, 0.027, '#ffeaad', '#5538ab')
    oval(g, -0.117, 0, 0.038, 0.038, 0, '', p[2])
  } else {
    g.beginPath()
    g.moveTo(0.027, 0)
    g.lineTo(-tip, -0.089)
    g.lineTo(-tip * 0.72, 0)
    g.lineTo(-tip, 0.089)
    g.closePath()
    g.strokeStyle = '#19233b'
    g.lineWidth = 0.025
    g.stroke()
    g.fillStyle = id === 'hawk_arrow' ? '#df8c33' : p[1]
    g.fill()
    line(g, -tip, -0.089, 0.027, 0, 0.016, p[3])
    line(g, -tip * 0.72, 0, 0.017, 0, 0.014, p[2])
  }
  return true
}

export function bowEffect(g: G, e: Effect, p: Palette, t: number, key: number) {
  const u = 1 - (1 - t) ** 3
  switch (e.cue) {
    case 'fork_feathers':
      g.translate(0.14, -0.54)
      for (let i = -2; i <= 2; i++) {
        g.save()
        g.rotate(i * 0.34)
        const x = sat(0.12 + u) * 0.76
        for (const d of [-1, 1]) {
          spark(g, x - 0.12, 0, -0.22, 0.092 * d, 0.029, p[1])
          spark(g, x - 0.23, 0, -0.14, 0.086 * d, 0.019, p[2])
        }
        line(g, 0, 0, x + 0.06, 0, 0.012, p[2])
        g.restore()
      }
      break
    case 'bow_sight':
      g.translate(0.46, -0.56)
      for (let i = 0; i < 2; i++) {
        const radius = 0.46 - i * 0.092
        g.beginPath()
        g.ellipse(-i * 0.078, 0, radius * 0.29, radius, 0, -PI * 0.5, -PI * 0.5 + tau * sat(0.16 + t * 2))
        g.lineWidth = i ? 0.011 : 0.021
        g.strokeStyle = i ? p[1] : '#f7d187'
        g.stroke()
      }
      for (const d of [-1, 1]) {
        line(g, -0.56, 0, -0.14, d * 0.38, 0.009, '#fff5b3')
        line(g, 0.012, d * 0.35, 0.012, d * 0.52, 0.016, p[2])
        spark(g, 0.98 - 0.79 * t, d * 0.22 * (1 - t), -0.12, 0, 0.022, '#ffdfa0')
      }
      line(g, -0.54, 0, 1.43, 0, 0.009, p[2] + 'ce')
      break
    case 'punch_wake':
      g.translate(0.29, -0.59)
      for (const d of [-1, 1]) {
        spark(g, 0.83 * u, 0, -0.77, d * (0.11 + u * 0.22), 0.041, p[2])
        spark(g, 0.92 * u, 0, -1.13, d * 0.11, 0.017, p[1])
      }
      oval(g, 0.41 * u, 0, 0.094, 0.18 + 0.38 * u, 0.019, p[2])
      break
    case 'armor_break':
      g.translate(0, -0.46)
      for (let i = 0; i < 8; i++) {
        const a = (i * tau) / 8,
          x = cos(a) * 0.58 * u,
          y = sin(a) * 0.63 * u + t * t * 0.73
        g.save()
        g.translate(x, y)
        g.rotate(a + 3 * t)
        g.globalCompositeOperation = 'source-over'
        g.fillStyle = i % 2 ? '#343348' : '#84533b'
        g.beginPath()
        g.moveTo(-0.094, -0.12)
        g.lineTo(0.15, -0.09)
        g.lineTo(0.044, 0.034)
        g.lineTo(-0.089, 0.11)
        g.closePath()
        g.fill()
        line(g, -0.094, -0.12, 0.15, -0.09, 0.026, '#ffd698')
        line(g, 0.15, -0.09, 0.044, 0.034, 0.013, '#da8256')
        g.restore()
      }
      spark(g, 0, 0, 0.22, -0.62, 0.032, '#fff2ac')
      break
    case 'thorn_jaws': {
      const close = sat(t * 3.5)
      g.globalCompositeOperation = 'source-over'
      for (const d of [-1, 1]) {
        g.save()
        g.translate(d * 0.56, -0.04)
        g.rotate(-d * close * 1.31)
        line(g, 0, 0, 0.09 * d, -0.93, 0.138, '#212933')
        line(g, 0, 0, 0.09 * d, -0.93, 0.094, '#a87e48')
        for (let j = 0; j < 5; j++) {
          spark(g, 0.02 * j * d, -0.14 - j * 0.17, -0.26 * d, -0.09, 0.077, '#2f4a3a')
          spark(g, 0.02 * j * d, -0.15 - j * 0.17, -0.25 * d, -0.09, 0.042, p[2])
        }
        oval(g, 0, 0, 0.09, 0.09, 0.022, '#f5ca7c', '#243b33')
        g.restore()
      }
      break
    }
    case 'fuse_spark':
    case 'fuse_burst': {
      const burst = e.cue === 'fuse_burst'
      g.translate(burst ? 0 : 0.37, burst ? -0.48 : -0.68)
      const count = burst ? 10 : 5
      for (let i = 0; i < count; i++) {
        const a = (tau * i) / count + t * 0.6
        const radius = burst ? 0.38 + u * 0.74 : 0.45 - 0.34 * t
        let x = 0,
          y = 0
        for (let j = 1; j <= 5; j++) {
          const r = (radius * j) / 5,
            b = a + (rand(key + i * 5 + j + Math.floor(t * 12)) - 0.5) * 0.44
          const nx = cos(b) * r,
            ny = sin(b) * r
          line(g, x, y, nx, ny, 0.044, p[0] + '83')
          line(g, x, y, nx, ny, 0.012, p[2])
          x = nx
          y = ny
        }
      }
      glow(g, 0, 0, 0.27, p[1])
      break
    }
    case 'bolt_rack':
      for (let j = -2; j <= 2; j++) {
        g.save()
        g.rotate(j * 0.375 * u)
        const y = -0.15 - 0.56 * u
        line(g, 0.11, -0.1, 0.11, y, 0.019, '#ffd892')
        spark(g, 0.11, y, 0, -0.16, 0.046, p[2])
        g.restore()
      }
      break
    default:
      return false
  }
  return true
}
