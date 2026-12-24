import type { ActorPose } from '../actors'
import { armor, weapons } from './armor'
import { masks } from './masks'

export type Kind = ActorPose['kind']
export type PaintContext = OffscreenCanvasRenderingContext2D | CanvasRenderingContext2D
export type Surface = HTMLCanvasElement | OffscreenCanvas
export type Piece =
  | 'trousers'
  | 'shin'
  | 'boot'
  | 'coat'
  | 'chest'
  | 'belt'
  | 'sleeve'
  | 'gauntlet'
  | 'shoulder'
  | 'weapon'
  | 'grip'
  | 'hand'
  | 'head'
  | 'mane'
  | 'collar'

export function makeSurface(width: number, height: number): Surface {
  if (typeof OffscreenCanvas !== 'undefined') return new OffscreenCanvas(width, height)
  const canvas = document.createElement('canvas')
  canvas.width = width
  canvas.height = height
  return canvas
}

// Local coordinates throughout the rig use a standing height of 100 units.
// Rasterize cel-shaded vector art once. Keep the paths out of the frame loop.
const resolution = 4
const boxes: Record<Piece, [number, number, number, number]> = {
  trousers: [-13, -7, 25, 35],
  shin: [-8, -5, 17, 31],
  boot: [-8, -7, 24, 13],
  coat: [-35, -7, 48, 36],
  chest: [-16, -35, 34, 42],
  belt: [-13, -7, 30, 26],
  sleeve: [-9, -5, 18, 27],
  gauntlet: [-8, -4, 16, 23],
  shoulder: [-15, -9, 26, 24],
  weapon: [-19, -13, 92, 26],
  grip: [-6, -6, 13, 13],
  hand: [-5, -6, 18, 14],
  head: [-25, -31, 45, 39],
  mane: [-38, -11, 45, 37],
  collar: [-14, -7, 27, 19],
}
export type Brush = {
  fill(color: string, d: string, stroke?: string, width?: number): void
  line(color: string, d: string, width?: number): void
}
export type Illustration = Record<Piece, [number, number]>
export type Atlas = { surface: Surface; offsets: Illustration }
const atlases: Partial<Record<Kind, Atlas>> = {}

export function atlasFor(kind: Kind): Atlas {
  const cached = atlases[kind]
  if (cached) return cached
  const shapes = { ...armor(kind), ...weapons(kind), ...masks(kind) }
  const parts = (Object.keys(boxes) as Piece[]).sort((a, b) => boxes[b][3] - boxes[a][3])
  const offsets = {} as Illustration
  // Pack one transparent texel margin around every part for bilinear filtering.
  const width = 730
  let x = 1,
    y = 1,
    height = 0
  for (const id of parts) {
    const w = boxes[id][2] * resolution,
      h = boxes[id][3] * resolution
    if (x + w >= width) {
      x = 1
      y = height + 2
    }
    offsets[id] = [x, y]
    x += w + 2
    height = Math.max(height, y + h)
  }
  const surface = makeSurface(width, height + 1)
  const g = surface.getContext('2d') as PaintContext
  g.lineJoin = 'round'
  g.lineCap = 'round'
  const brush: Brush = {
    fill(color, d, stroke, w = 0.95) {
      const path = new Path2D(d)
      g.fillStyle = color
      g.fill(path)
      if (stroke) {
        g.strokeStyle = stroke
        g.lineWidth = w
        g.stroke(path)
      }
    },
    line(color, d, w = 0.75) {
      g.strokeStyle = color
      g.lineWidth = w
      g.stroke(new Path2D(d))
    },
  }
  for (const id of parts) {
    const [a, b] = offsets[id]
    const [dx, dy, w, h] = boxes[id]
    g.save()
    g.setTransform(resolution, 0, 0, resolution, a - dx * resolution, b - dy * resolution)
    g.beginPath()
    g.rect(dx, dy, w, h)
    g.clip()
    shapes[id](brush)
    g.restore()
  }
  return (atlases[kind] = { surface, offsets })
}

export function part(
  g: PaintContext,
  atlas: Atlas,
  id: Piece,
  x: number,
  y: number,
  angle: number,
  sx = 1,
  sy = 1,
) {
  const [u, v] = atlas.offsets[id]
  const [dx, dy, w, h] = boxes[id]
  const c = Math.cos(angle),
    s = Math.sin(angle)
  g.save()
  g.transform(c * sx, s * sx, -s * sy, c * sy, x, y)
  g.drawImage(atlas.surface, u, v, w * resolution, h * resolution, dx, dy, w, h)
  g.restore()
}
