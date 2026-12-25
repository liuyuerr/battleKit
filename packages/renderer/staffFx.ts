import type { Effect } from '../runtime/model'
import { glow, line, oval, rand, sat, spark, tau, type Palette } from './paint'
import { edge, crystal } from './weaponFx'

type G = CanvasRenderingContext2D
const { sin, cos, PI } = Math

/** A chipped rock with a hot leading edge, seen in the local flight direction. */
export function moltenRock(g: G, h: number, age: number, p: Palette, low: boolean) {
  g.scale(h, h)
  g.globalCompositeOperation = 'lighter'
  glow(g, 0.05, 0, 0.56, p[0])
  const tail = sat(age / 7)
  for (let i = -3; i <= 3; i++) {
    const phase = sin(age * 0.37 + i * 2)
    spark(g, -0.14, i * 0.051, -tail * (1 + 0.41 * phase), 0.09 * phase, 0.098, i % 2 ? p[1] : p[0])
  }
  g.globalCompositeOperation = 'source-over'
  g.rotate(0.07 * age)
  for (let i = 0; i < 10; i++) {
    const a = (i * tau) / 10,
      b = a + tau / 10,
      r = 0.244 + rand(i * 7) * 0.079,
      s = 0.244 + rand(((i + 1) % 10) * 7) * 0.079
    g.beginPath()
    g.moveTo(0.03, 0.02)
    g.lineTo(r * cos(a), r * sin(a))
    g.lineTo(s * cos(b), s * sin(b))
    g.closePath()
    g.fillStyle = ['#5c2e31', '#36273a', '#7b3a2c', '#432435'][i % 4]
    g.fill()
    g.lineWidth = 0.013
    g.strokeStyle = '#f46624'
    g.stroke()
    line(g, r * cos(a), r * sin(a), s * cos(b), s * sin(b), 0.022, p[2])
    if (!low && i % 2 === 0) {
      const d = 0.39 + 0.13 * sin(i + age * 0.21)
      g.fillRect(d * cos(a), d * sin(a), 0.063, 0.067)
    }
  }
  glow(g, 0.04, 0, 0.132, p[1])
}

function brand(g: G, p: Palette, t: number, count: number) {
  // The last stroke closes a triangle. A new inscription takes the place of
  // the previous one, rather than stacking three additive flashes.
  g.translate(0, -0.57)
  const radius = 0.5
  const q = sat(t * 3.15 + 0.07)
  for (let j = 0; j < count; j++) {
    const a = PI * 0.5 + (tau * j) / 3,
      b = a + tau / 3
    const x = radius * sin(a),
      y = radius * cos(a)
    const dx = radius * sin(b) - x,
      dy = radius * cos(b) - y
    const cut = j + 1 === count ? q : 1
    line(g, x, y, x + dx * cut, y + dy * cut, 0.078, p[0] + '76')
    line(g, x, y, x + dx * cut, y + dy * cut, 0.023, p[2])
    spark(g, x, y, dy * 0.15, -dx * 0.15, 0.046, p[3])
    const cx = x + dx / 2,
      cy = y + dy / 2
    spark(g, cx, cy, cx * 0.47, cy * 0.47, 0.041, p[1])
  }
  if (count === 3) {
    glow(g, 0, 0, 0.46, p[1], 0.38)
    spark(g, 0, 0, 0, -0.22, 0.05, p[3])
  }
}

export function staffEffect(g: G, e: Effect, p: Palette, t: number, key: number) {
  const u = 1 - (1 - t) ** 3
  switch (e.cue) {
    case 'fire_coil':
      g.translate(0.31, -0.75)
      glow(g, 0, 0, 0.26, p[0], 0.66)
      for (let j = 0; j < 3; j++) {
        const a = t * tau + (j * tau) / 3
        const r = 0.34 - 0.241 * t
        edge(g, r, a, 1.82, 0.054, p[1])
        spark(g, r * cos(a), r * sin(a), 0.13 * sin(a), -0.13 * cos(a), 0.026, p[2])
      }
      break
    case 'brand_one':
    case 'brand_two':
    case 'brand_three':
      brand(g, p, t, e.cue === 'brand_one' ? 1 : e.cue === 'brand_two' ? 2 : 3)
      break
    case 'cinder_pinch': {
      g.translate(0.07, -0.49)
      const radius = 1.18 * (1 - sat(t * 1.49)) ** 1.24
      for (let j = 0; j < 15; j++) {
        const a = t * 0.93 + (tau * j) / 15
        const d = radius * (0.59 + 0.38 * rand(j + key))
        spark(g, d * cos(a), d * sin(a), 0.29 * cos(a - 0.25), 0.29 * sin(a - 0.25), 0.036, p[1])
      }
      glow(g, 0, 0, 0.58 * u, p[0])
      if (t > 0.5) spark(g, 0, 0, 0, -0.67, 0.073, p[2])
      break
    }
    case 'comet_sky':
      g.translate(0, -1.97)
      g.rotate(-0.45)
      for (let j = 0; j < 3; j++) {
        g.save()
        g.scale(1, 0.42)
        edge(g, 0.57 + 0.14 * j, t * 4 + j, 4.86, 0.052, j === 1 ? p[2] : p[0])
        g.restore()
      }
      glow(g, 0, 0, 0.49, p[0], 0.46)
      break
    case 'ice_bloom': {
      const reach = sat(0.12 + u)
      for (let j = 0; j < 6; j++) {
        const a = PI / 6 + (j * PI) / 3
        const x = cos(a) * reach,
          y = sin(a) * reach * 0.36
        line(g, 0, 0, x, y, 0.024, p[1] + 'bb')
        line(g, 0, 0, x, y, 0.008, p[3])
        for (const d of [-1, 1]) {
          const b = a + (d * PI) / 3
          line(
            g,
            x * 0.55,
            y * 0.55,
            x * 0.55 + cos(b) * reach * 0.27,
            y * 0.55 + sin(b) * 0.36 * reach * 0.27,
            0.013,
            p[2],
          )
          line(
            g,
            x * 0.74,
            y * 0.74,
            x * 0.74 + cos(b) * reach * 0.15,
            y * 0.74 + sin(b) * 0.36 * reach * 0.15,
            0.01,
            p[1],
          )
        }
        g.save()
        g.translate(x, y)
        g.rotate(x * 0.4)
        g.globalCompositeOperation = 'source-over'
        crystal(g, 0.054, 0.31 * sat(t * 4), p)
        g.restore()
      }
      break
    }
    case 'cloud_spiral':
      for (let j = 0; j < 4; j++) {
        const phase = (t + j * 0.25) % 1
        g.save()
        g.translate(phase * 0.62, -0.27 - phase * 1.21)
        g.scale(1, 0.32)
        edge(g, 0.26 + 0.32 * phase, phase * 6, 4.23, 0.067, j % 2 ? p[1] : p[2])
        g.restore()
      }
      break
    case 'chime':
      g.translate(0.28, -0.51)
      for (const d of [-1, 1]) {
        const x = d * (0.06 + 0.22 * u)
        line(g, x, 0.37, x, -0.45, 0.014, p[2])
        spark(g, x, -0.32, 0, -0.24, 0.036, p[1])
        for (let j = 0; j < 3; j++) {
          const r = 0.22 + 0.26 * u + 0.17 * j
          g.beginPath()
          g.arc(0, 0, r, d < 0 ? PI - 0.61 : -0.61, d < 0 ? PI + 0.61 : 0.61)
          g.lineWidth = 0.013
          g.strokeStyle = j % 2 ? p[2] : p[1]
          g.stroke()
        }
      }
      break
    case 'life_tree': {
      // Short companion saplings grow on either side of the planted staff.
      const rise = sat(t * 4)
      for (const d of [-1, 1]) {
        g.save()
        g.translate(0.65 * d, 0)
        g.scale(d * rise, rise)
        g.globalCompositeOperation = 'source-over'
        g.beginPath()
        g.moveTo(0, 0)
        g.bezierCurveTo(0.35, -0.45, -0.21, -0.53, 0.16, -0.95)
        g.lineWidth = 0.033
        g.strokeStyle = '#ffda89'
        g.stroke()
        for (let i = 0; i < 7; i++) {
          const sign = i % 2 ? 1 : -1
          g.save()
          g.translate(0.093 + 0.045 * sin(i), -0.21 - 0.115 * i)
          g.rotate(sign * 0.49 + 0.13 * cos(t * 11 + i))
          oval(g, sign * 0.12, -0.14, 0.076, 0.169, 0.012, '#d3ffac', '#2cbe89db')
          g.restore()
        }
        g.globalCompositeOperation = 'lighter'
        spark(g, 0.15, -0.93, 0, -0.21, 0.067, '#fff282')
        spark(g, 0.15, -0.93, 0.23, 0, 0.05, '#b2ffac')
        g.restore()
      }
      break
    }
    default:
      return false
  }
  return true
}
