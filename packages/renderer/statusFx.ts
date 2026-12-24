import type { Status } from '../runtime/model'
import { glow, palettes, rand } from './fx'
type C = CanvasRenderingContext2D
const tau = 2 * Math.PI

// Everything is sampled from the world clock. No particles, timers or assets in the simulation.
export function stateColor(b: Pick<Status, 'def'>) {
  return b.def.category === 'bleed'
    ? '#ff8585'
    : b.def.kind === 'stun'
      ? '#ffe273'
      : palettes[b.def.element][2]
}
/** A threshold effect reads as progress. Ordinary stacks remain a count. */
export function statusLabel(b: Status) {
  const name = b.def.name.slice(0, 5)
  if (b.def.maxStacks <= 1) return name
  const threshold =
    b.def.consumeOnFull ||
    b.def.fullPower ||
    (b.def.scope === 'skill' && b.cast.program.listeners.has('buff.' + b.id + '.full'))
  return name + (threshold ? ' ' + b.stacks + '/' + b.def.maxStacks : ' ×' + b.stacks)
}
export function drawStatus(g: C, b: Pick<Status, 'def'>, x: number, y: number, h: number, t: number) {
  const d = b.def,
    p = palettes[d.element],
    hue = stateColor(b)
  g.save()
  g.translate(x, y)
  g.lineJoin = g.lineCap = 'round'
  g.strokeStyle = hue
  g.lineWidth = Math.max(1.35, h * 0.019)
  if (d.kind === 'stun') {
    g.translate(0, -h * 1.035)
    const r = Math.max(12, h * 0.25)
    g.strokeStyle = '#ffd453aa'
    g.beginPath()
    g.ellipse(0, 0, r, r * 0.27, -0.18, 0, tau)
    g.stroke()
    for (let i = 0; i < 3; i++) {
      const a = t * 0.09 + (i * tau) / 3,
        cx = Math.cos(a) * r,
        cy = Math.sin(a) * r * 0.27 - cx * 0.18
      glow(g, cx, cy, r * 0.43, '#ffb730', 0.8)
      g.beginPath()
      for (let j = 0; j < 10; j++) {
        const rad = (j % 2 ? 0.13 : 0.29) * r,
          b = a + (j * Math.PI) / 5
        g.lineTo(cx + Math.cos(b) * rad, cy + Math.sin(b) * rad)
      }
      g.closePath()
      g.fillStyle = '#fff69a'
      g.strokeStyle = '#98510e'
      g.stroke()
      g.fill()
    }
  } else if (d.kind === 'root') {
    const r = h * 0.34
    for (let i = 0; i < 3; i++) {
      g.strokeStyle = i === 1 ? '#91ffe1' : '#3fcbac'
      g.beginPath()
      g.ellipse(0, -h * (0.05 + i * 0.075), r, r * 0.24, (i - 1) * 0.4, 0, tau)
      g.stroke()
    }
    for (const f of [-1, 1]) {
      g.fillStyle = '#97ffba'
      g.beginPath()
      g.moveTo(f * r, 0)
      g.lineTo(f * r * 0.84, -h * 0.34)
      g.lineTo(f * r * 1.3, -h * 0.1)
      g.fill()
    }
  } else if (d.kind === 'silence') {
    const r = Math.max(7, h * 0.122)
    g.translate(h * 0.26, -h * 0.8)
    g.fillStyle = '#291636'
    g.strokeStyle = '#e59bfa'
    g.beginPath()
    g.arc(0, 0, r, 0, tau)
    g.fill()
    g.stroke()
    g.fillStyle = '#fff'
    for (let i = -1; i <= 1; i++) g.fillRect(i * r * 0.49 - 1, -1, 2, 2)
    g.beginPath()
    g.moveTo(-r * 0.8, -r * 0.8)
    g.lineTo(r * 0.8, r * 0.8)
    g.stroke()
  } else if (d.category === 'bleed') {
    for (let i = 0; i < 5; i++) {
      const u = (t / 31 + rand(72 + i)) % 1,
        cx = (rand(552 + i) - 0.5) * h * 0.6,
        cy = h * (u * u * 0.59 - 0.6)
      g.globalAlpha = 1 - u * 0.77
      g.beginPath()
      g.moveTo(cx, cy - h * 0.105)
      g.quadraticCurveTo(cx + h * 0.073, cy + h * 0.036, cx, cy)
      g.quadraticCurveTo(cx - h * 0.073, cy + h * 0.036, cx, cy - h * 0.105)
      g.fillStyle = '#e42442'
      g.fill()
      g.fillStyle = '#ffbac2'
      g.fillRect(cx, cy - h * 0.05, 1.5, 2)
    }
  } else if (d.category === 'shock') {
    g.strokeStyle = t % 9 < 4 ? '#eeeaff' : '#a391ff'
    g.beginPath()
    for (let j = 0; j <= 7; j++)
      g.lineTo((rand(Math.floor(t / 4) * 11 + j) - 0.5) * h * 0.63, h * (-0.85 + j * 0.12))
    g.stroke()
  } else if (d.kind === 'invulnerable' || d.kind === 'shield' || d.kind === 'armor') {
    g.globalCompositeOperation = 'lighter'
    g.beginPath()
    g.ellipse(0, -h * 0.48, h * 0.42, h * 0.56, 0, 0, tau)
    g.strokeStyle = d.kind === 'armor' ? '#ffcf6e' : p[1]
    g.stroke()
    g.fillStyle = p[0] + '3a'
    g.fill()
  } else if (d.kind === 'mark') {
    g.globalCompositeOperation = 'lighter'
    glow(g, 0, -h * 0.35, h * 0.42, p[0], 0.43)
    for (let i = 0; i < 10; i++) {
      const u = (t / 37 + rand(i + 31)) % 1,
        cx = h * (rand(i + 14) - 0.5) * 0.59
      g.fillStyle = p[i % 3]
      g.globalAlpha = 1 - u
      if (d.element === 'poison') {
        g.beginPath()
        g.arc(cx, -u * h * 0.85, 1 + h * 0.027 * u, 0, tau)
        g.stroke()
      } else g.fillRect(cx, -u * h * 0.85, 1.83, h * 0.048)
    }
  } else if (d.kind !== 'freeze') {
    const down =
      d.moveRate < 0 || d.dealtRate < 0 || d.healRate < 0 || d.takenRate > 0 || d.kind === 'vulnerable'
    const k = down ? 1 : -1
    g.translate(h * 0.29, -h * (d.moveRate < 0 ? 0.27 : 0.64) + k * ((t % 38) / 38 - 0.5) * h * 0.18)
    g.strokeStyle = hue
    for (let i = 0; i < 2; i++) {
      g.beginPath()
      g.moveTo(-h * 0.067, i * h * 0.075)
      g.lineTo(0, i * h * 0.075 + k * h * 0.05)
      g.lineTo(h * 0.067, i * h * 0.075)
      g.stroke()
    }
  }
  g.restore()
}
