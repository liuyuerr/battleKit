import type { Effect } from '../runtime/model'
import { line, oval, rand, sat, spark, tau, type Palette } from './paint'
import { edge, crystal } from './weaponFx'

type G = CanvasRenderingContext2D
const { sin, cos, PI } = Math

/** A sword along +X. Guard and grip stay opaque against overlapping trails. */
export function flyingSword(g: G, p: Palette, gold = false) {
  g.globalCompositeOperation = 'source-over'
  g.beginPath()
  g.moveTo(-0.19, -0.042)
  g.lineTo(0.29, -0.038)
  g.lineTo(0.47, 0)
  g.lineTo(0.29, 0.038)
  g.lineTo(-0.19, 0.042)
  g.closePath()
  g.fillStyle = p[0]
  g.fill()
  g.strokeStyle = '#19335a'
  g.lineWidth = 0.019
  g.stroke()
  g.beginPath()
  g.moveTo(-0.19, 0)
  g.lineTo(0.47, 0)
  g.lineTo(0.29, 0.038)
  g.lineTo(-0.19, 0.042)
  g.fillStyle = p[2]
  g.fill()
  line(g, -0.15, -0.029, 0.27, -0.027, 0.009, p[1])
  line(g, -0.43, 0, -0.19, 0, 0.049, '#372341')
  line(g, -0.42, 0, -0.19, 0, 0.02, '#be9459')
  const color = gold ? '#ffd589' : '#86efff'
  for (const d of [-1, 1]) {
    line(g, -0.24, 0, -0.15, d * 0.133, 0.039, '#593950')
    line(g, -0.24, 0, -0.15, d * 0.133, 0.024, color)
    line(g, -0.31, d * 0.015, -0.36, -d * 0.015, 0.011, color)
  }
  g.globalCompositeOperation = 'lighter'
  spark(g, -0.45, 0, 0.066, 0, 0.028, color)
  spark(g, -0.207, 0, 0.15, 0, 0.041, '#fff1c9')
}
export function swordEffect(g: G, e: Effect, p: Palette, t: number, key: number) {
  const u = 1 - (1 - t) ** 3
  switch (e.cue) {
    case 'draw_line': {
      g.translate(0.1, -0.54)
      g.rotate(-0.048)
      const x = -0.4 + 2.36 * sat(0.19 + t * 3.2)
      spark(g, x, 0, -1.86, 0, 0.085, p[0] + 'ba')
      spark(g, x, 0, -1.88, 0, 0.025, p[3])
      line(g, -0.57, -0.04, x, 0.012, 0.009, p[2])
      for (let i = 0; i < 8; i++) {
        const dx = rand(key + i * 13),
          y = (rand(key + i * 3) - 0.5) * u * 0.49
        spark(g, dx * 1.72 - 0.13, y, -0.16, 0.028, 0.008, p[2])
      }
      break
    }
    case 'ember_arc':
    case 'upstroke': {
      const flame = e.cue === 'ember_arc'
      g.translate(0.17, -0.59)
      const a = 1.04 - sat(0.06 + 2.37 * t) * 2.64
      const span = 0.13 + u * 2.23
      g.scale(1.04, 0.96)
      g.globalCompositeOperation = 'source-over'
      edge(g, 0.98, a + span, -span, 0.27, p[0] + 'b6')
      g.globalCompositeOperation = 'lighter'
      edge(g, 0.99, a + span, -span, 0.088, p[2])
      edge(g, 1.05, a + 0.83 * span, -0.86 * span, 0.028, p[1])
      for (let i = 0; i < 14; i++) {
        const q = rand(key + i * 5),
          b = a + q * span,
          r = 0.83 + rand(key + i * 18) * 0.25
        const h = (flame ? 0.12 : 0.035) + rand(key + i * 29) * 0.19
        spark(g, cos(b) * r, sin(b) * r, -0.1 + (flame ? 0.04 : 0.12), -h, 0.039, flame ? p[i % 2] : p[2])
      }
      break
    }
    case 'steel_wall': {
      for (let i = -1; i <= 1; i++) {
        const lift = sat(0.12 + t * 7 - (i + 1) * 0.11) * sat((1 - t) * 6)
        g.save()
        g.translate(0.59 - 0.12 * Math.abs(i) + i * 0.1, -0.46 + 0.23 * i + 0.46 * (1 - lift))
        g.rotate(-PI / 2 - i * 0.37 + 0.04 * sin(t * tau))
        g.scale(0.93 * lift, 0.92)
        flyingSword(g, p, true)
        g.restore()
      }
      if (t < 0.35) spark(g, 0.57, -0.03, 0, -u * 1.35, 0.035, p[2])
      break
    }
    case 'sword_plunge': {
      const drop = sat(t * 5.1)
      spark(g, 0.38, -1.48 + drop * 1.42, 0, -1.08, 0.09, p[2])
      if (t < 0.15) break
      for (let i = 0; i < 18; i++) {
        const q = sat((t - 0.14) / 0.86),
          d = rand(key + 13 * i) - 0.5
        const x = 0.24 + 2.22 * d * q,
          y = -sin(q * PI) * (0.16 + rand(key + i) * 0.56)
        g.save()
        g.translate(x, y)
        g.rotate(d * 7 * q)
        g.globalCompositeOperation = 'source-over'
        g.fillStyle = i % 3 ? '#263953' : '#56739a'
        g.strokeStyle = p[1]
        g.lineWidth = 0.008
        const w = 0.028 + 0.055 * rand(key + 7 * i)
        g.fillRect(-w, -w * 0.6, 2 * w, 1.2 * w)
        g.strokeRect(-w, -w * 0.6, 2 * w, 1.2 * w)
        g.restore()
      }
      break
    }
    case 'turning_edge':
      g.translate(0.14, -0.45)
      g.scale(1.09, 0.34)
      for (let i = 0; i < 2; i++) {
        const a = PI * i + tau * t
        edge(g, 1.26 - i * 0.07, a, 2.88, i ? 0.057 : 0.21, i ? p[1] : p[0] + 'ae')
        edge(g, 1.26, a, 2.84, 0.046, p[2])
        spark(g, 1.26 * cos(a), 1.26 * sin(a), -0.18 * sin(a), 0.18 * cos(a), 0.04, p[3])
      }
      break
    case 'sword_wedge':
      for (let i = 0; i < 6; i++) {
        const q = sat(t * 2.2 - i * 0.14)
        if (q === 0) continue
        g.save()
        g.translate(0.82 + i * 0.175, 0.012 * (i % 2))
        g.rotate(0.85 - 0.037 * i)
        g.globalCompositeOperation = 'source-over'
        crystal(g, 0.084, sin(q * PI) * (0.27 + i * 0.11), p)
        g.restore()
      }
      for (const d of [-1, 1]) spark(g, 0.81 + u * 1.04, d * 0.24 * u, -1.31, -d * 0.26 * u, 0.021, p[2])
      break
    case 'sword_oath':
      g.translate(0, -0.67)
      g.rotate(PI / 2)
      g.scale(0.48, 0.48)
      flyingSword(g, p, true)
      oval(g, 0, 0, 0.36, 0.38, 0.018, p[1])
      break
    default:
      return false
  }
  return true
}
