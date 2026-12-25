import { drawSprite } from './sprites'
import { mountScale } from './presentation'
import { waveRadius, waveInbound } from '../runtime/wave'
import type { Bullet, Effect } from '../runtime/model'
import { accent } from './accents'
import { techniqueEffect } from './techniqueFx'
import { techniqueField, techniqueShot } from './techniqueProjectiles'
import { burst, glow, line, oval, palettes, rand, sat, spark, tau, type Palette } from './paint'
export { glow, palettes, rand, type Palette } from './paint'
import { clamp } from '../runtime/geometry'

type C = CanvasRenderingContext2D
export type ProjectilePaint = Pick<
  Bullet,
  'id' | 'age' | 'dx' | 'dz' | 'dy' | 'y' | 'path' | 'def' | 'action' | 'launchFacing' | 'mount'
> & { angle?: number }
const sin = Math.sin,
  cos = Math.cos
function thunder(
  g: C,
  p: Palette,
  x: number,
  y: number,
  ex: number,
  ey: number,
  seed: number,
  t: number,
  depth = 0,
) {
  const dx = ex - x,
    dy = ey - y,
    len = Math.hypot(dx, dy)
  if (len < 0.001) return
  const count = Math.max(5, Math.min(26, Math.ceil(len * 8)))
  const nodes = [[x, y]]
  for (let i = 1; i < count; i++) {
    const u = i / count,
      v = ((rand(seed + i) - 0.5) * Math.min(0.24, len * 0.3)) / len
    nodes.push([x + dx * u + dy * v, y + dy * u - dx * v])
  }
  nodes.push([ex, ey])
  g.beginPath()
  g.moveTo(x, y)
  for (const [u, v] of nodes) g.lineTo(u, v)
  for (const [index, size] of [0.12, 0.046, 0.016].entries()) {
    g.strokeStyle = p[index === 2 ? 3 : index] + ['40', 'bb', 'ff'][index]
    g.lineWidth = (size * (1 - t * 0.72)) / (1 + depth)
    g.stroke()
  }
  if (depth === 0)
    for (let i = 0; i < 2; i++) {
      const [u, v] = nodes[Math.ceil((0.32 + i * 0.3) * count)]
      thunder(
        g,
        p,
        u,
        v,
        u + dx * 0.25 + dy * (0.2 - i * 0.4),
        v + dy * 0.25 - dx * (0.2 - i * 0.4),
        seed + i * 41,
        t,
        1,
      )
    }
}
/** An asymmetric crescent with a thin incandescent cutting edge and flaring tail. */
function slash(g: C, p: Palette, t: number, key: number) {
  const q = sat(t * 2.2),
    cut = 0.28 + q * 0.72
  g.translate(0.02, -0.5)
  g.rotate((q - 0.57) * 0.42 - 0.1)
  g.scale(cut, 0.85 + q * 0.15)
  const col = g.createLinearGradient(-0.6, 0, 1.36, 0)
  col.addColorStop(0, p[0] + '00')
  col.addColorStop(0.45, p[0] + '66')
  col.addColorStop(0.9, p[1] + 'ee')
  col.addColorStop(1, p[2])
  const a = g.globalAlpha
  function wing(l: number, top: number, bend: number, fill: string | CanvasGradient) {
    g.beginPath()
    g.moveTo(-0.93, top)
    g.bezierCurveTo(0.25, top + 0.52, 1.03 + l, 0.26, 1.48 + l, -0.47)
    g.bezierCurveTo(1.32 + l, 0.12 + bend, 0.46, top + 0.82 + bend, -0.93, top)
    g.closePath()
    g.fillStyle = fill
    g.fill()
  }
  g.globalCompositeOperation = 'source-over'
  g.globalAlpha = a * 0.95
  wing(-0.09, 0.09, 0.14, col)
  g.globalAlpha = a
  wing(0.03, 0.07, -0.02, col)
  wing(0.07, 0.08, -0.11, p[1] + 'db')
  g.globalCompositeOperation = 'lighter'
  g.beginPath()
  g.moveTo(-0.77, 0.17)
  g.bezierCurveTo(0.5, 0.72, 1.32, 0.08, 1.56, -0.49)
  g.bezierCurveTo(1.41, 0.07, 0.63, 0.83, -0.77, 0.17)
  g.fillStyle = p[3]
  g.fill()
  g.beginPath()
  g.moveTo(-0.78, 0.04)
  g.bezierCurveTo(0.19, 0.64, 1.12, 0.15, 1.5, -0.48)
  g.bezierCurveTo(1.1, 0.09, 0.42, 0.46, -0.78, 0.04)
  g.fillStyle = p[2] + 'ea'
  g.fill()
  for (let i = 0; i < 5; i++) {
    const y = (i - 2) * 0.078
    g.beginPath()
    g.moveTo(-0.58 - i * 0.12, 0.13 + y)
    g.bezierCurveTo(0.36, 0.69 + y, 1.23, 0.18 + y, 1.58 + y, -0.49 + y)
    g.lineWidth = i % 2 ? 0.009 : 0.004
    g.strokeStyle = p[i % 3] + (i % 2 ? 'df' : '90')
    g.stroke()
  }
  for (let i = 0; i < 32; i++) {
    const u = rand(i + key),
      v = (rand(key * 11 + 3 * i) - 0.5) * 0.38
    const x = -1.05 + u * 2.53 + t * 0.28
    const y = 0.42 - (x - 0.14) ** 2 * 0.36 + v - 0.26 * t
    const size = 0.03 + rand(key + 71 * i) * 0.088
    spark(g, x, y, size, size * (0.1 - x) * 0.62, 0.005 + rand(2 * i + 7) * 0.011, p[i % 3])
  }
}
function ice(g: C, p: Palette, k: number) {
  for (let i = 0; i < 7; i++) {
    const x = (i - 3) * 0.1,
      h = (0.4 + rand(431 + 17 * i) * 0.66) * k
    g.beginPath()
    g.moveTo(x - 0.1, 0)
    g.lineTo(x * 1.85, -h)
    g.lineTo(x + 0.14, -0.1)
    g.lineTo(x, 0)
    g.fillStyle = p[i % 2] + 'a5'
    g.fill()
    g.beginPath()
    g.moveTo(x - 0.1, 0)
    g.lineTo(x * 1.85, -h)
    g.lineTo(x, -h * 0.15)
    g.fillStyle = p[2] + 'ee'
    g.fill()
    line(g, x - 0.1, 0, x * 1.85, -h, 0.01, p[3])
  }
}
/** Effects are fully sampled at a world tick. Seeking produces the same visible particles. */
export function effect(
  g: C,
  e: Effect,
  frame: number,
  x: number,
  y: number,
  height: number,
  dx: number,
  dy: number,
  intensity = 1,
) {
  // The chain resolves on one combat tick. Each link has three extra visual ticks per hop.
  const delay = e.cue === 'arc' ? e.value * 3 : 0
  const age = frame - e.t - delay,
    t = sat(age / Math.max(1, e.ticks - delay)),
    p = palettes[e.element]
  if (e.presentation || e.cue === 'sound' || age < 0) return
  const u = 1 - (1 - t) ** 2
  const size = e.scale * height,
    key = e.seq * 31
  if (drawSprite(g, e.cue, age, size, x, y - height * 0.48, e.facing)) return
  g.save()
  g.translate(x, y)
  g.scale(size * e.facing, size)
  g.globalCompositeOperation = 'lighter'
  g.globalAlpha = sat((1 - t) * 1.55) * intensity
  switch (e.cue) {
    case 'warning': {
      const r = 1.13
      g.globalAlpha = 0.8
      oval(g, 0, 0, r, 0.37, 0.013, p[1], p[0] + '27')
      oval(g, 0, 0, r * t, 0.37 * t, 0.011, p[1], p[0] + '34')
      for (let i = 0; i < 12; i++) {
        const a = (i * tau) / 12 + t * 0.6
        line(g, cos(a) * 1.07, sin(a) * 0.35, cos(a) * 1.18, sin(a) * 0.39, 0.015, p[2])
      }
      break
    }
    case 'slash':
      slash(g, p, t, key)
      break
    case 'trail':
    case 'dash': {
      for (let i = 0; i < 25; i++) {
        const x = rand(key + 18 * i) * 1.43 - 0.55 + t * 0.8,
          y = rand(key + i) * 0.88
        const l = (rand(i * 55 + key) * 0.78 + 0.36) * (1 - 0.58 * t)
        spark(g, x, -y, -l, 0.06, 0.004 + rand(i + 12) * 0.022, p[i % 3] + (i % 3 ? 'a8' : 'ce'))
      }
      glow(g, 0.45, -0.34, 0.59, p[0], 0.48)
      break
    }
    case 'muzzle': {
      // A single release at the launch point. The moving shaft / comet owns its own wake.
      const r = 0.07 + u * 0.2
      const bow = e.element === 'wind'
      glow(g, 0, 0, 0.32 * (1 - t) + 0.035, p[1], 0.75)
      oval(g, 0, 0, r * (bow ? 0.27 : 0.69), r, 0.019 * (1 - t), p[2])
      if (bow) {
        for (const d of [-1, 1]) spark(g, 0, d * 0.038, -0.11 * u, d * r * 1.35, 0.024 * (1 - t), p[1])
      } else {
        g.rotate(0.78 + t * 0.36)
        for (let i = 0; i < 4; i++) {
          g.rotate(tau / 4)
          spark(g, r * 0.8, 0, 0.15 * (1 - t), 0, 0.024, p[2])
        }
      }
      break
    }
    case 'burst':
    case 'spark':
    case 'death': {
      if (e.y === undefined) g.translate(0, -0.48 / e.scale)
      const sparkOnly = e.cue === 'spark'
      if (!sparkOnly) {
        glow(g, 0, 0, 0.61 + u * 0.18, p[0], 0.73)
        for (let i = 0; i < 11; i++) {
          const a = (i * tau) / 11
          const k = (i % 2 ? 0.88 : 0.72) * (1 - t)
          spark(g, 0, 0, k * cos(a), k * sin(a), 0.091 * (1 - t), p[i % 2] + 'a9')
        }
      }
      glow(g, 0, 0, 0.44 * (1 - t), p[2], 0.95)
      spark(g, 0, 0, 0.66 * (1 - u), -0.17, 0.05 * (1 - t), p[3])
      spark(g, 0, 0, 0.04, 0.5 * (1 - u), 0.042 * (1 - t), p[3])
      burst(g, p, t, sparkOnly ? 12 : 32, key, sparkOnly ? 0.88 : 1.24)
      break
    }
    case 'charge': {
      g.translate(0.2, -0.56)
      const k = 0.12 + t * 0.23
      glow(g, 0, 0, k * 1.7, p[0], 0.82)
      glow(g, 0, 0, k, p[2], 0.7)
      for (let i = 0; i < 26; i++) {
        const u = (t * 2 + rand(i + 72)) % 1,
          a = rand(i + 55) * tau + t * 1.25,
          r = (1 - u) * 0.68 + 0.12
        spark(g, cos(a) * r, sin(a) * r, cos(a) * 0.08, sin(a) * 0.08, 0.009, p[i % 3])
      }
      break
    }
    case 'vortex': {
      for (let i = 0; i < 9; i++) {
        const k = i / 9,
          a = k * tau + t * tau * 5
        const r = 0.54 + 0.73 * k
        g.beginPath()
        g.ellipse(0, -k * 0.96, r, 0.22, k * 0.29 - 0.15, a, a + Math.PI * 1.38)
        g.lineWidth = 0.018 + k * 0.04
        g.strokeStyle = p[i % 3] + (i % 3 ? 'a4' : 'a0')
        g.stroke()
        spark(g, r * cos(a), -k * 0.96 + sin(a) * 0.22, 0.18, 0.018, 0.012, p[2])
      }
      break
    }
    case 'shockwave':
    case 'pulse': {
      const r = 0.15 + u * 1.4
      oval(g, 0, 0, r, r * 0.28, 0.026 * (1 - t) + 0.01, p[2], p[0] + '28')
      oval(g, 0, 0, r * 0.89, r * 0.25, 0.017, p[1])
      for (let i = 0; i < 28; i++) {
        const a = (i * tau) / 28
        spark(g, cos(a) * r, sin(a) * r * 0.27, cos(a) * 0.13, rand(i + 33) * -0.32 * (1 - t), 0.02, p[i % 3])
      }
      if (e.cue === 'shockwave') glow(g, 0, -0.2, 0.52, p[0], 0.8)
      break
    }
    case 'arc':
    case 'incoming': {
      const reach = delay ? sat((age + 1) / 3) : 1
      thunder(
        g,
        p,
        0,
        -0.53,
        (dx * e.facing * reach) / size,
        (dy * reach) / size - 0.53,
        key + Math.floor(age * 0.6) * 53,
        t,
      )
      if (e.cue === 'arc')
        glow(g, (dx * e.facing * reach) / size, (dy * reach) / size - 0.53, 0.21, p[2], 0.72)
      break
    }
    case 'lightning': {
      const linked = e.y2 !== undefined
      thunder(
        g,
        p,
        linked ? (dx * e.facing) / size : -0.37,
        linked ? dy / size : -3,
        0,
        -0.2,
        key + Math.floor(age * 0.55) * 53,
        t,
      )
      glow(g, 0, -0.46, 0.48, p[1], 0.8)
      break
    }
    case 'frost':
      ice(g, p, sat(1 - (t - 0.62) * 2.64) * sat(t * 6 + 0.14))
      break
    case 'meteor': {
      const y = (1 - t) * -2.05
      g.beginPath()
      g.moveTo(-0.17, y)
      g.lineTo(-0.91, y - 1.38)
      g.lineTo(0.22, y - 0.08)
      g.fillStyle = p[0] + '88'
      g.fill()
      glow(g, 0, y, 0.48, p[1], 0.86)
      glow(g, 0, y, 0.22, p[3])
      burst(g, p, t, 16, key)
      break
    }
    case 'guard':
      g.translate(0, -0.47)
      glow(g, 0, 0, 0.51, p[0], 0.38)
      oval(g, 0, 0, 0.38 + t * 0.26, 0.52 + t * 0.2, 0.019, p[1])
      oval(g, 0, 0, 0.36 + t * 0.3, 0.5 + t * 0.23, 0.006, p[2])
      break
    default:
      if (techniqueEffect(g, e, p, t, key, (dx * e.facing) / size, dy / size) || accent(g, e, p, t, key))
        break
      // Projects may supply an ID before the artist has imported its sprite.
      glow(g, 0, -0.45, 0.32, p[1], 0.75)
      spark(g, 0, -0.45, 0.18, -0.21, 0.025, p[3])
      break
    case 'heal':
      for (let i = 0; i < 9; i++) {
        const x = rand(key + i) - 0.5,
          y = -t - rand(i + 31) * 0.53
        line(g, x - 0.04, y, x + 0.04, y, 0.019, '#5cff97')
        line(g, x, y - 0.04, x, y + 0.04, 0.019, '#5cff97')
      }
      break
  }
  g.restore()
}
function fieldRune(g: C, b: ProjectilePaint, scale: number, zScale: number, p: Palette) {
  const phase = b.age * 0.021,
    pulse = (b.age % (b.def.interval || 24)) / (b.def.interval || 24)
  const r = b.def.radius
  g.scale(scale * r, zScale * r)
  g.globalAlpha = Math.min(1, (b.def.lifetime - b.age + 1) / 12, b.age / 6)
  const gradient = g.createRadialGradient(0, 0, 0.16, 0, 0, 1)
  gradient.addColorStop(0, '#0c695029')
  gradient.addColorStop(0.8, '#0cb68e50')
  gradient.addColorStop(1, '#5affbe85')
  g.fillStyle = gradient
  g.beginPath()
  g.arc(0, 0, 1, 0, tau)
  g.fill()
  g.globalCompositeOperation = 'lighter'
  oval(g, 0, 0, 1, 1, 0.015, p[1])
  oval(g, 0, 0, 0.85, 0.85, 0.009, p[2])
  g.save()
  g.globalAlpha *= 1 - pulse
  oval(g, 0, 0, 0.17 + pulse * 0.8, 0.17 + pulse * 0.8, 0.024, p[2])
  g.restore()
  g.rotate(phase)
  const bloom = sin(Math.PI * pulse) ** 0.65
  for (let i = 0; i < 8; i++) {
    g.rotate(tau / 8)
    // Open one petal between pulses. The outer ring stays fixed at the real field radius.
    const reach = 0.48 + 0.32 * bloom
    g.beginPath()
    g.moveTo(0.09, 0)
    g.quadraticCurveTo(0.44, -0.29 * bloom, reach, 0)
    g.quadraticCurveTo(0.44, 0.29 * bloom, 0.09, 0)
    g.fillStyle = p[1] + '3a'
    g.fill()
    g.lineWidth = 0.014
    g.strokeStyle = p[2] + 'c0'
    g.stroke()
    spark(g, reach, 0, 0.13, 0, 0.042, '#ffe098')
    spark(g, 0.91, 0, 0.118, 0, 0.04, p[2])
    for (let j = 1; j < 4; j++) line(g, 0.89, j * 0.07, 0.94, j * 0.07, 0.007, p[1])
  }
}
function stormCloud(g: C, b: ProjectilePaint, h: number, p: Palette, low: boolean) {
  const t = b.age,
    key = b.id * 73,
    cycle = b.def.interval || 18
  const flash = Math.max(0, 1 - (t % cycle) / 7)
  g.scale(h, h)
  g.globalAlpha = Math.min(1, t / 7, (b.def.lifetime - t + 1) / 10)
  g.translate(0, Math.sin(t * 0.1) * 0.04)
  glow(g, 0, 0, 0.98, p[0], 0.42 + 0.25 * flash)
  for (let i = 0; i < 9; i++) {
    const x = (i - 4) * 0.146,
      y = sin(t * 0.06 + i * 3) * 0.04 + Math.abs(x) * 0.16
    const r = (0.34 - Math.abs(x) * 0.26) * (0.87 + rand(key + i) * 0.24)
    oval(g, x, y, r, r * 0.7, 0, '', '#252955e0')
    oval(g, x, y - 0.05, r * 0.96, r * 0.59, 0, '', i % 2 ? '#384180' : '#465898')
    g.beginPath()
    g.ellipse(x, y - 0.05, r * 0.96, r * 0.59, 0, Math.PI * 1.08, Math.PI * 1.69)
    g.lineWidth = 0.014
    g.strokeStyle = '#a8aeffad'
    g.stroke()
  }
  g.globalCompositeOperation = 'lighter'
  glow(g, 0, 0.11, 0.59, p[1], 0.21 + 0.26 * flash)
  if (!low) thunder(g, p, -0.6, 0.03, 0.61, 0.04, key + Math.floor(t / 4), 0.82, 1)
  for (let i = 0; i < 13; i++) {
    const x = rand(key + i * 4) * 1.34 - 0.67,
      y = (t * 0.05 + rand(i)) % 1
    spark(g, x, y * 0.45 + 0.1, -0.015, 0.09, 0.008, p[1] + 'b0')
  }
}
/** Draw the annulus in the same projected metres as the contact band.
 * A custom sheet replaces the procedural skin without changing the collision test. */
function drawWave(
  g: C,
  b: ProjectilePaint,
  scale: number,
  zScale: number,
  debug: boolean,
  low: boolean,
  p: Palette,
) {
  const { def, age } = b
  const radial = def.motion === 'wave' ? waveRadius(def, age) : def.radius
  const radius = Math.max(1, radial * scale),
    width = Math.max(1.5, def.radius * scale)
  const back = def.motion === 'wave' && waveInbound(def, age)
  g.translate(0, -(b.y ?? 0) * scale)
  g.scale(1, zScale / scale)
  if (debug && def.contact !== false && def.motion === 'wave') {
    oval(g, 0, 0, radius + width, radius + width, 1.2, '#ffdf91')
    if (radius > width) oval(g, 0, 0, radius - width, radius - width, 1.2, '#ffdf91')
  }
  if (drawSprite(g, def.appearance, Math.max(0, age - 1), 2 * radius)) return
  const t = age * (back ? -1 : 1),
    steps = Math.min(low ? 66 : 204, Math.max(36, Math.ceil(radius * 0.67)))
  const cyan = def.element === 'lightning' ? '#44ddff' : p[2]
  const base = back ? cyan : p[1],
    edge = back ? p[1] : cyan
  const rim = Math.min(radius * 0.48, Math.max(width * 0.95, 3))
  const phase = (b.id % 19) * 19 + Math.floor(age / 2) * 151
  g.globalCompositeOperation = 'lighter'
  if (!low) {
    const gd = g.createRadialGradient(0, 0, Math.max(0, radius - rim * 2.6), 0, 0, radius + rim * 2.6)
    gd.addColorStop(0, base + '00')
    gd.addColorStop(0.32, base + '23')
    gd.addColorStop(0.5, base + '91')
    gd.addColorStop(0.62, edge + '35')
    gd.addColorStop(1, base + '00')
    g.fillStyle = gd
    g.beginPath()
    g.arc(0, 0, radius + rim * 2.6, 0, tau)
    g.fill()
    const tail = radius + (back ? 1 : -1) * rim * 1.32
    oval(g, 0, 0, tail, tail, 1.2, edge + '84')
  }
  g.lineCap = g.lineJoin = 'round'
  for (let j = 0; j < (low ? 1 : 2); j++) {
    g.beginPath()
    for (let i = 0; i < steps; i++) {
      const a = (i * tau) / steps + t * 0.012 + j * 0.04
      const r =
        radius + rim * ((rand(phase + i + j * 243) - 0.5) * (j ? 1.55 : 0.95) + 0.25 * sin(11 * a + t * 0.21))
      g.lineTo(cos(a) * r, sin(a) * r)
    }
    g.closePath()
    g.strokeStyle = j ? edge + 'a2' : base + 'b6'
    g.lineWidth = j ? 1.6 : Math.min(6, 1.35 + rim * 0.5)
    g.stroke()
    if (!j) {
      g.strokeStyle = '#e6faff'
      g.lineWidth = 1.5
      g.stroke()
    }
  }
  if (low) return
  if (def.waveMode === 'return' && radius > rim * 3.4) {
    // Arrowheads change side and direction on the actual turn tick, even for edited waves.
    const size = Math.min(20, radius * 0.17, rim * 1.85)
    const dir = back ? -1 : 1
    g.save()
    g.rotate(t * 0.009)
    for (let i = 0; i < 12; i++) {
      g.rotate(tau / 12)
      const x = radius + dir * size * 0.37
      g.beginPath()
      g.moveTo(x - dir * size * 1.76, -size * 0.66)
      g.lineTo(x, 0)
      g.lineTo(x - dir * size * 1.76, size * 0.66)
      g.lineTo(x - dir * size, 0)
      g.closePath()
      g.fillStyle = back ? '#81ffef' : '#b699ff'
      g.fill()
    }
    g.restore()
  }
  for (let i = 0; i < 15; i++) {
    const a = (i * tau) / 15 + t * 0.022,
      r = radius + sin(i * 23 + t * 0.2) * rim * 0.47
    const x = cos(a) * r,
      z = sin(a) * r
    glow(g, x, z, Math.min(23, rim * 1.8), edge, 0.65)
    const k = rand(phase + i * 67)
    if (radius < 15 || k < 0.23) continue
    const dir = back ? 1 : -1,
      off = dir * Math.min(radius * 0.47, rim * (1.8 + k * 3.6))
    g.beginPath()
    g.moveTo(x, z)
    for (let n = 1; n <= 4; n++) {
      const ang = a + (0.32 * n + (rand(phase + 44 * i + n) - 0.5)) * Math.min(0.18, (1.43 * rim) / radius)
      g.lineTo(cos(ang) * (r + n * 0.25 * off), sin(ang) * (r + n * 0.25 * off))
    }
    g.strokeStyle = edge + 'b9'
    g.lineWidth = 1.3
    g.stroke()
  }
}
// The jade blade points along +X. A hovering sword keeps its heading.
function jadeSword(g: C, b: ProjectilePaint, h: number, low: boolean, p: Palette) {
  const t = b.age,
    hover = !!b.action && !b.dx && !b.dz,
    home = b.action?.move?.mode === 'return'
  const s = Math.max(0.3, Math.min(1.65, h / 98))
  g.scale(s, s)
  if (hover) g.translate(0, sin(t * 0.18) * 2.5)
  if (!low) {
    glow(g, 2, 0, 39, p[0], 0.5)
    if (hover) {
      for (let k = 0; k < 2; k++) {
        g.beginPath()
        const a = t * 0.115 + k * Math.PI
        g.ellipse(0, 0, 38, 16, -0.32, a, a + 2.2)
        g.strokeStyle = k ? p[2] + 'cc' : p[1]
        g.lineWidth = 1.65
        g.stroke()
      }
    } else {
      // A shorter, converging wake distinguishes the return from the outward thrust.
      const reach = home ? 64 : b.action?.move?.mode === 'track' ? 143 : 109
      for (const dir of [-1, 1]) {
        g.beginPath()
        g.moveTo(13, 0)
        g.quadraticCurveTo(-40, dir * (13 + 3 * sin(t * 0.24)), -reach, dir * 3)
        g.lineTo(-28, dir * 3)
        g.closePath()
        g.fillStyle = p[1] + '8d'
        g.fill()
        g.beginPath()
        g.moveTo(24, dir * 2)
        g.bezierCurveTo(-18, dir * 25, -reach * 0.66, -dir * 6, -reach, dir * (11 + 5 * sin(t * 0.32)))
        g.lineWidth = home ? 1 : 1.7
        g.strokeStyle = p[2] + 'cc'
        g.stroke()
        spark(g, -35 - ((t * 3 + dir * 13 + 58) % 58), dir * 9, -16, 0, 1.6, p[1])
      }
      spark(g, -12, 0, -65, 0, 4, p[0] + 'aa')
    }
  }
  g.lineJoin = 'round'
  line(g, -34, 0, -9, 0, 6, '#0d3948')
  line(g, -35, 0, -10, 0, 2, '#ffd68a')
  g.fillStyle = '#fff4b6'
  g.fillRect(-36, -3, 4, 6)
  g.beginPath()
  g.moveTo(-14, -5)
  g.lineTo(19, -4)
  g.lineTo(39, 0)
  g.lineTo(19, 4)
  g.lineTo(-14, 5)
  g.closePath()
  g.fillStyle = p[1]
  g.fill()
  g.strokeStyle = p[3]
  g.lineWidth = 1.3
  g.stroke()
  g.beginPath()
  g.moveTo(-11, -4)
  g.lineTo(20, -3)
  g.lineTo(39, 0)
  g.lineTo(-11, 1)
  g.fillStyle = p[3]
  g.fill()
  line(g, -9, 1, 22, 0, 1.4, p[0])
  g.beginPath()
  g.moveTo(-20, 0)
  g.lineTo(-12, -11)
  g.lineTo(-6, -13)
  g.lineTo(-10, 0)
  g.lineTo(-6, 13)
  g.lineTo(-12, 11)
  g.closePath()
  g.fillStyle = '#dda34e'
  g.fill()
  g.lineWidth = 1.4
  g.strokeStyle = '#fff1ad'
  g.stroke()
  oval(g, -14, 0, 4.4, 4.4, 1.3, '#fffdd8', p[0])
  if (!low) glow(g, 26, -1, 10, p[3], 0.8)
}
// Sweep back along the projected orbit, anchored to the actual sword tip.
function orbitTrail(g: C, b: ProjectilePaint, scale: number, zScale: number, p: Palette) {
  if (b.angle === undefined || !b.def.degreesPerSecond) return
  const a = b.launchFacing === -1 ? Math.PI - b.angle : b.angle,
    speed = (b.def.degreesPerSecond * Math.PI) / (180 * 60)
  const span = Math.min(1.15, Math.min(b.age, 14) * Math.abs(speed)) * Math.sign(speed)
  const rx = b.def.orbitRadius * scale,
    ry = b.def.orbitRadius * zScale
  if (!span || rx <= 0 || ry <= 0) return
  g.save()
  g.translate(-rx * cos(a), -ry * sin(a))
  g.globalCompositeOperation = 'lighter'
  g.lineCap = 'round'
  for (let i = 0; i < 10; i++) {
    const u = (10 - i) / 10,
      start = a - (span * i) / 10
    g.globalAlpha = u * 0.86
    g.beginPath()
    g.ellipse(0, 0, rx, ry, 0, start, start - span * 0.105, span > 0)
    g.strokeStyle = p[0] + '99'
    g.lineWidth = Math.max(1.5, rx * 0.086 * u)
    g.stroke()
    g.strokeStyle = p[2]
    g.lineWidth = Math.max(0.8, rx * 0.022 * u)
    g.stroke()
  }
  g.restore()
}
export function drawBullet(
  g: C,
  b: ProjectilePaint,
  x: number,
  y: number,
  h: number,
  scale: number,
  debugZScale: number,
  low = false,
  zScale = scale * 0.38,
) {
  const p = palettes[b.def.element],
    r = Math.max(4, b.def.radius * scale * 0.85)
  g.save()
  g.translate(x, y)
  // Work in the launcher's frame, including the first sample of a pinned flight.
  // Rotating the artwork by PI alone also turns feathers and orbit wakes upside down.
  const facing = b.launchFacing ?? 1
  if (facing < 0) g.scale(-1, 1)
  if (b.def.motion === 'wave' || b.def.appearance === 'arc_ring') {
    drawWave(g, b, scale, zScale, !!debugZScale, low, p)
    g.restore()
    return
  }
  if (
    debugZScale &&
    (!b.action || b.action.move?.contact) &&
    b.def.contact !== false &&
    b.def.motion !== 'arc' &&
    b.def.motion !== 'fall'
  )
    oval(g, 0, 0, b.def.radius * scale, b.def.radius * debugZScale, 1, '#ffe39a', '#ffac2828')
  if (techniqueField(g, b, h, scale, zScale, p, low)) {
    g.restore()
    return
  }
  if (b.def.appearance === 'mist') {
    const t = b.age
    g.scale(scale * b.def.radius, zScale * b.def.radius)
    const fade = Math.min(1, t / 7, (b.def.lifetime - t + 1) / 13)
    g.globalAlpha = fade
    const haze = g.createRadialGradient(0, 0, 0, 0, 0, 1)
    haze.addColorStop(0, p[1] + '50')
    haze.addColorStop(0.7, p[0] + '99')
    haze.addColorStop(1, p[1] + '12')
    g.fillStyle = haze
    g.beginPath()
    g.arc(0, 0, 1, 0, tau)
    g.fill()
    g.globalCompositeOperation = 'lighter'
    oval(g, 0, 0, 1, 1, 0.011, p[1] + 'b8')
    for (let i = 0; i < (low ? 6 : 19); i++) {
      const a = i * 2.4 + t * 0.009,
        dist = 0.15 + 0.68 * rand(i + 49)
      const phase = (t / 45 + rand(i + 90)) % 1
      const x = cos(a) * dist,
        y = sin(a) * dist - phase * 0.56
      g.globalAlpha = fade * Math.sin(phase * Math.PI)
      if (!low) glow(g, x, y, 0.29, p[1], 0.2)
      oval(g, x, y, 0.011 + phase * 0.03, 0.022 + phase * 0.06, 0.009, p[2] + 'c0', p[2] + '33')
    }
    g.restore()
    return
  }
  if (b.def.appearance === 'sanctuary') {
    fieldRune(g, b, scale, zScale, p)
    g.restore()
    return
  }
  const arc =
    !b.path && b.def.motion === 'arc'
      ? 4 * (b.age / b.def.lifetime) * (1 - b.age / b.def.lifetime) * b.def.height * scale
      : 0
  if (b.mount) {
    const delta = mountScale(h, b.mount.depth) - scale
    // Blend the horizontal offset away during release. Preserve the landing
    // point, including the final sample of a one-frame pinned flight.
    const stage = b.path ? (b.def.lifetime === 1 ? 1 : sat((b.age - 1) / (b.def.lifetime - 1))) : 0
    const height = b.path ? b.path.from.y * (1 - stage) : (b.y ?? 0)
    g.translate(facing * b.mount.offsetX * delta * (1 - Math.max(stage, sat(b.age / 4))), -height * delta)
  }
  g.translate(0, -(b.y === undefined ? h * 0.48 : b.y * scale) - arc)
  if (b.def.appearance === 'storm') {
    stormCloud(g, b, h, p, low)
    g.restore()
    return
  }
  if (
    !low &&
    (b.def.appearance === 'blade' || b.def.appearance === 'orbit_saber') &&
    b.def.motion === 'orbit'
  )
    orbitTrail(g, b, scale, zScale, p)
  if (b.path && b.age === 1) {
    const { from, to } = b.path
    const slope = from.y - (b.def.motion === 'arc' ? 4 * b.def.height : 0)
    g.rotate(Math.atan2((to.z - from.z) * zScale + slope * scale, (to.x - from.x) * scale * facing))
  } else if (b.action && !b.dx && !b.dz && b.angle !== undefined)
    g.rotate(Math.atan2(sin(b.angle) * zScale, cos(b.angle) * scale * facing))
  else if (b.dx || b.dz || b.dy)
    g.rotate(Math.atan2(b.dz * zScale - (b.dy ?? 0) * scale, b.dx * scale * facing))
  if (b.def.appearance === 'jade_sword') {
    jadeSword(g, b, h, low, p)
    g.restore()
    return
  }
  if (drawSprite(g, b.def.appearance, b.age - 1, h) || techniqueShot(g, b, h, p, low, scale)) {
    g.restore()
    return
  }
  if (low) {
    // Dense barrages shouldn't blow out the entire area to white under additive blending.
    const k = Math.min(r * 0.72, Math.max(3, h * 0.043))
    if (b.def.appearance === 'orb') {
      oval(g, 0, 0, k, k, Math.max(0.8, k * 0.15), p[0], p[1])
      oval(g, k * 0.17, 0, k * 0.52, k * 0.52, 0, '', p[2])
    } else {
      spark(g, -k * 0.55, 0, k * 2, 0, k * 0.55, p[0])
      spark(g, -k * 0.33, 0, k * 1.56, 0, k * 0.32, p[2])
    }
    g.restore()
    return
  }
  g.globalCompositeOperation = 'lighter'
  if (!low) glow(g, 0, 0, r * 2.4, p[0], 0.68)
  if (b.def.appearance === 'arrow' || b.def.appearance === 'dagger') {
    const shaft = b.def.appearance === 'arrow'
    const length = h * (shaft ? 0.47 : 0.32)
    const width = Math.max(1.2, h * 0.016)
    const wake = Math.min(length * 1.4, b.age * h * 0.14)
    spark(g, -length * 0.65, 0, -wake, 0, width * 1.4, p[0] + 'aa')
    spark(g, -length * 0.62, 0, -wake * 0.76, 0, width * 0.64, p[2] + '99')
    g.globalCompositeOperation = 'source-over'
    line(g, -length, 0, 0, 0, width * 1.9, '#171831')
    line(g, -length, 0, 0, 0, width, shaft ? '#ffdc8f' : '#c57993')
    if (shaft) {
      for (const d of [-1, 1])
        spark(g, -0.83 * length, 0, -0.24 * length, d * width * 2.6, width * 0.87, p[1])
    } else {
      line(g, -0.67 * length, -width * 3.4, -0.67 * length, width * 3.4, width * 1.23, '#ffce89')
      oval(g, -0.67 * length, 0, width * 1.8, width * 1.8, 0.6, '#371b40', p[1])
    }
    const tip = shaft ? 0.23 : 0.64
    spark(g, -length * tip * 0.78, 0, length * tip * 1.22, 0, width * 3.4, '#172035')
    spark(g, -length * tip * 0.75, 0, length * tip * 1.15, 0, width * 2.8, p[1])
    spark(g, -length * tip * 0.72, -width * 0.45, length * tip * 1.11, width * 0.48, width * 1.25, p[3])
  } else if (b.def.appearance === 'comet') {
    const radius = Math.max(r, h * 0.063)
    spark(g, 0, 0, -radius * 4.1, 0, radius * 0.6, p[0] + 'a1')
    spark(g, 0, 0, -radius * 2.9, 0, radius * 0.26, p[2] + 'ca')
    g.rotate(b.age * 0.16)
    for (let i = 0; i < 4; i++) {
      g.rotate(Math.PI * 0.5)
      spark(g, 0, 0, radius * 1.32, 0, radius * 0.53, p[1])
      spark(g, 0, 0, radius * 0.85, 0, radius * 0.26, p[3])
    }
    oval(g, 0, 0, radius, radius * 0.61, 1, p[2] + 'be')
  } else if (b.def.appearance === 'orb') {
    if (b.def.motion === 'fall') {
      spark(g, 0, 0, -r * 5.4, 0, r * 0.83, p[0] + 'aa')
      spark(g, -r * 0.25, -r * 0.24, -r * 3.1, -r * 0.24, r * 0.33, p[2] + 'ac')
      spark(g, -r * 0.25, r * 0.2, -r * 2.2, r * 0.32, r * 0.23, p[3] + 'ac')
    } else if (b.def.element === 'poison') {
      for (let i = 0; i < 9; i++) {
        const u = (b.age * 0.063 + i / 9) % 1
        const size = r * (0.1 + 0.46 * (1 - u))
        oval(g, -r * (0.5 + u * 5), r * sin(u * 6 + i) * 0.82, size, size, 1.1, p[1] + 'bc', p[0] + '61')
      }
    } else if (b.def.element === 'fire') {
      // Oriented with the current velocity so the ribbon turns with a homing orb.
      const length = r * Math.min(5.65, 1 + b.age * 0.54)
      for (let i = 0; i < 4; i++) {
        const side = i % 2 ? 1 : -1
        const y = side * (0.76 - 0.13 * i)
        const end = -length * (1 - i * 0.12)
        const wave = sin(b.age * 0.38 + i * 8)
        g.beginPath()
        g.moveTo(r * 0.46, r * y)
        g.bezierCurveTo(end * 0.4, r * y * 1.77, end * 0.58, r * wave, end, r * (y + wave * 0.5))
        g.quadraticCurveTo(end * 0.38, -r * y * 0.43, 0, 0)
        g.fillStyle = i < 2 ? p[0] + '99' : p[1] + 'a1'
        g.fill()
      }
      spark(g, 0, 0, -length * 0.65, 0, r * 0.28, p[2])
      oval(g, 0, 0, r * 1.1, r * 1.1, r * 0.085, p[2])
    } else spark(g, 0, 0, -r * 3.1, 0, r * 0.65, p[0] + 'c3')
    oval(g, 0, 0, r * 0.9, r * 0.9, 0, '', p[1] + 'ce')
    oval(g, 0, 0, r * 0.54, r * 0.54, 0, '', p[3])
    if (!low)
      for (let i = 0; i < 7; i++) {
        const u = (rand(i + 63) + b.age * 0.074) % 1
        spark(g, -r * 2 * u, (rand(i + 13) - 0.5) * r * 2.16, -r * u * 0.87, 0.02, r * 0.09, p[i % 3])
      }
  } else if (b.def.appearance === 'shard') {
    spark(g, -r * 0.56, 0, r * 1.86, 0, r * 0.69, p[1])
    spark(g, -r * 0.56, 0, r * 1.75, 0, r * 0.22, p[3])
  } else {
    if (b.def.motion === 'fall') {
      // A falling blade has a long straight wake, unlike the compact fan and orbit blades.
      const span = r * Math.min(7, b.age * 0.61)
      spark(g, -r, 0, -span, 0, r * 0.44, p[0] + '94')
      for (const sign of [-1, 1])
        spark(g, -r, sign * r * 0.4, -span * 0.82, sign * r * 0.58, r * 0.048, p[2] + 'bd')
    }
    spark(g, r * 0.42, 0, -r * 3.2, 0, r * 0.48, p[0] + 'bd')
    spark(g, -r * 0.65, 0, r * 1.94, 0, r * 0.4, p[2])
    spark(g, -r * 0.55, 0, r * 1.85, 0, r * 0.17, p[3])
    line(g, -r * 1.1, -r * 0.38, -r * 1.1, r * 0.38, r * 0.14, p[2])
  }
  g.restore()
}
/** Reserve the strip above each health bar first, then place the most recent hits closest to it. */
export class BattleLabels {
  private boxes: { x: number; top: number; bottom: number; half: number }[] = []
  width = 0
  top = 0
  panel?: Pick<DOMRectReadOnly, 'left' | 'bottom'>
  reset(width: number, height: number, panel?: Pick<DOMRectReadOnly, 'left' | 'bottom'>) {
    this.boxes.length = 0
    this.width = width
    this.panel = panel
    this.top = width < height ? Math.min(166, height * 0.26) : Math.min(76, height * 0.15)
  }
  reserve(x: number, top: number, bottom: number, half: number) {
    this.boxes.push({ x, top, bottom, half })
  }
  place(
    x: number,
    y: number,
    half: number,
    height: number,
    floating = false,
  ): { x: number; y: number } | undefined {
    x = clamp(x, half, this.width - half)
    let bottom = y + height / 2
    for (let i = 0; i < this.boxes.length; i++) {
      const other = this.boxes[i]
      if (
        Math.abs(x - other.x) >= half + other.half ||
        bottom <= other.top ||
        bottom - height >= other.bottom
      )
        continue
      bottom = other.top
      // Lifting past one bar may intersect another that was processed first.
      i = -1
    }
    if (floating && this.panel && x + half >= this.panel.left && bottom - height <= this.panel.bottom) {
      return this.place(this.panel.left - half - 3, y, half, height)
    }
    if (bottom - height < this.top) return
    this.boxes.push({ x, half, top: bottom - height, bottom })
    return { x, y: bottom - height / 2 }
  }
}

export function drawNumber(
  g: C,
  e: Effect,
  age: number,
  x: number,
  y: number,
  h: number,
  slot: number,
  layout?: BattleLabels,
) {
  const t = sat(age / e.ticks),
    q = sat(t * 5)
  const label =
    e.cue === 'blocked'
      ? defenseLabel(e)
      : e.cue === 'healNumber'
        ? '+' + e.value
        : e.cue === 'shieldNumber'
          ? '护盾 ' + e.value
          : String(e.value)
  const small = e.value < 60 || e.cue !== 'damage'
  const color =
    e.cue === 'damage'
      ? small && e.element !== 'poison' && e.element !== 'lightning'
        ? '#ffebad'
        : palettes[e.element][2]
      : e.cue === 'healNumber'
        ? '#6affa7'
        : '#baf1ff'
  const size = clamp(h * (small ? 0.167 : 0.246), small ? 13 : 17, 43) * (1.02 + 0.18 * sin(q * Math.PI))
  g.save()
  g.font = 'italic 1000 ' + Math.round(size) + 'px Arial,"Microsoft YaHei",sans-serif'
  const dx = x + (slot % 2 === 1 ? -0.19 : 0.11) * h + e.facing * h * 0.08 * t
  const dy = y - h * (1.05 + (slot % 3) * 0.19 + 0.19 * q + 0.18 * t)
  const at = layout?.place(dx, dy, g.measureText(label).width * 0.5 + 6, size + 3, true)
  if (layout && !at) {
    g.restore()
    return
  }
  g.translate(at?.x ?? dx, at?.y ?? dy)
  g.rotate(-0.065)
  g.globalAlpha = sat((1 - t) * 3.15)
  g.lineJoin = 'round'
  g.lineCap = 'round'
  g.textBaseline = 'middle'
  g.textAlign = 'center'
  g.lineWidth = Math.max(2.6, size * 0.145)
  g.strokeStyle = '#251622'
  g.strokeText(label, 0, 0)
  g.fillStyle = '#48202c'
  g.fillText(label, 0, 1.5)
  const gradient = g.createLinearGradient(0, -size * 0.35, 0, size * 0.4)
  gradient.addColorStop(0, '#ffffff')
  gradient.addColorStop(0.51, color)
  gradient.addColorStop(1, small ? color : palettes[e.element][1])
  g.fillStyle = gradient
  g.fillText(label, 0, 0)
  g.restore()
}

export function defenseLabel(e: Effect) {
  switch (e.defense) {
    case 'guard':
      return '格挡'
    case 'invulnerable':
      return '无敌'
    case 'absorbed':
      return '吸收'
    default:
      return '抵挡'
  }
}
