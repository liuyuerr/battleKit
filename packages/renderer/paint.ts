import type { Element } from '../runtime/model'
import { clamp } from '../runtime/geometry'

type C = CanvasRenderingContext2D
export type Palette = [string, string, string, string]
export const palettes: Record<Element, Palette> = {
  fire: ['#ff4e16', '#ff9329', '#ffeb71', '#fffce5'],
  ice: ['#108afb', '#23d8ff', '#a7f7ff', '#ffffff'],
  lightning: ['#6244ff', '#668bff', '#c1d8ff', '#ffffff'],
  wind: ['#10b090', '#34edb4', '#aeffd9', '#f0ffff'],
  physical: ['#3767ed', '#71a8ff', '#bdeaff', '#fffffe'],
  shadow: ['#8a23d9', '#cb69ff', '#faaaff', '#ffffff'],
  poison: ['#387522', '#83dc32', '#c7ff78', '#f7ffe2'],
}
export const tau = Math.PI * 2
const sin = Math.sin,
  cos = Math.cos
export const sat = (n: number) => clamp(n, 0, 1)
export function rand(k: number) {
  k = Math.imul(k ^ (k >>> 16), 0x45d9f3b)
  k = Math.imul(k ^ (k >>> 16), 0x45d9f3b)
  return ((k ^ (k >>> 16)) >>> 0) / 4294967296
}
export function glow(g: C, x: number, y: number, r: number, color: string, alpha = 0.65) {
  if (!r || alpha <= 0) return
  const old = g.globalAlpha
  const c = g.createRadialGradient(x, y, 0, x, y, r)
  c.addColorStop(0, color)
  c.addColorStop(1, color + '00')
  g.globalAlpha = old * sat(alpha)
  g.fillStyle = c
  g.fillRect(x - r, y - r, r * 2, r * 2)
  g.globalAlpha = old
}
export function line(g: C, x: number, y: number, ex: number, ey: number, width: number, color: string) {
  g.beginPath()
  g.moveTo(x, y)
  g.lineTo(ex, ey)
  g.lineWidth = width
  g.strokeStyle = color
  g.stroke()
}
export function spark(g: C, x: number, y: number, dx: number, dy: number, w: number, c: string) {
  const d = w / Math.max(0.0001, Math.hypot(dx, dy))
  g.beginPath()
  g.moveTo(x + dx, y + dy)
  g.lineTo(x + dx * 0.13 - dy * d, y + dy * 0.13 + dx * d)
  g.lineTo(x - dx * 0.35, y - dy * 0.35)
  g.lineTo(x + dx * 0.13 + dy * d, y + dy * 0.13 - dx * d)
  g.closePath()
  g.fillStyle = c
  g.fill()
}
export function oval(
  g: C,
  x: number,
  y: number,
  w: number,
  h: number,
  border: number,
  color: string,
  fill?: string,
) {
  g.beginPath()
  g.ellipse(x, y, Math.max(w, 0), Math.max(h, 0), 0, 0, tau)
  if (fill) {
    g.fillStyle = fill
    g.fill()
  }
  if (border) {
    g.lineWidth = border
    g.strokeStyle = color
    g.stroke()
  }
}
export function burst(g: C, p: Palette, t: number, n: number, key: number, range = 1) {
  const u = 1 - (1 - t) ** 2
  for (let i = 0; i < n; i++) {
    const a = rand(key + i * 19) * tau,
      d = (0.1 + rand(key + i * 17 + 7) * 0.96) * range
    const x = cos(a) * d,
      y = sin(a) * d * 0.89
    const length = (0.06 + rand(key + 3 * i) * 0.25) * (1 - u * 0.88)
    spark(
      g,
      u * x,
      u * y + t * t * 0.32,
      x * length,
      y * length,
      (0.007 + rand(i + 55) * 0.023) * (1 - 0.83 * t),
      p[(i + key) % 3],
    )
  }
}
