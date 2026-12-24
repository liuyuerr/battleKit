import { ICONS } from '../schema/model'
import { asset } from './assets'
import { parsePack, frameCount, spriteFrame, type Sprite, type ArtPack } from './art'

type Sheet = { sprite: Sprite; image: HTMLImageElement; width: number; height: number; icon?: string }
let sheets = new Map<string, Sheet>()
let active: ArtPack = { version: 1, sprites: [] }
const icons = new Set<string>(ICONS)
export const currentArt = () => active
export const hasSprite = (id: string) => sheets.has(id)

/** Decode away from the simulation. A failed pack leaves the previous registry unchanged. */
export async function prepareArt(input: unknown) {
  const pack = parsePack(input, 'restore')
  let pixels = 0
  const prepared = new Map<string, Sheet>()
  for (const sprite of pack.sprites) {
    const prev = sheets.get(sprite.id)
    const image = prev?.sprite.src === sprite.src ? prev.image : new Image()
    if (image !== prev?.image) {
      image.src = sprite.src
      try {
        await image.decode()
      } catch {
        throw new Error('无法解码图片 ' + sprite.id)
      }
    }
    const w = image.naturalWidth,
      h = image.naturalHeight
    if (w > 4096 || h > 4096 || (pixels += w * h) > 16777216)
      throw new Error('单边上限 4096 像素，特效库合计上限 1,677 万像素')
    if (!w || !h || w % sprite.cols || h % sprite.rows)
      throw new Error(sprite.id + ' 的像素尺寸无法按指定列数和行数均分')
    prepared.set(sprite.id, { sprite, image, width: w / sprite.cols, height: h / sprite.rows })
  }
  return {
    pack,
    commit() {
      active = pack
      sheets = prepared
    },
  }
}
export function iconUrl(id: string) {
  const s = sheets.get(id)
  if (!s) return asset('skills/' + (icons.has(id) ? id : 'ember_dash') + '.svg')
  if (s.sprite.cols * s.sprite.rows === 1) return s.sprite.src
  if (!s.icon) {
    const c = document.createElement('canvas')
    c.width = c.height = 96
    c.getContext('2d')!.drawImage(s.image, 0, 0, s.width, s.height, 0, 0, 96, 96)
    s.icon = c.toDataURL()
  }
  return s.icon
}

/** Caller supplies a center / baseline in canvas coordinates, or a transformed projectile origin. */
export function drawSprite(
  g: CanvasRenderingContext2D,
  id: string,
  age: number,
  size: number,
  x = 0,
  y = 0,
  facing = 1,
  poseProgress?: number,
) {
  const s = sheets.get(id)
  if (!s) return false
  const { image, width, height, sprite } = s,
    n = frameCount(sprite)
  const frame =
    poseProgress === undefined
      ? spriteFrame(sprite, age)
      : Math.max(0, Math.min(n - 1, Math.floor(poseProgress * n)))
  const h = size * sprite.scale,
    w = (h * width) / height
  g.save()
  g.translate(x, y)
  if (facing < 0) g.scale(-1, 1)
  g.drawImage(
    image,
    (frame % sprite.cols) * width,
    Math.floor(frame / sprite.cols) * height,
    width,
    height,
    -w / 2,
    poseProgress === undefined ? -h / 2 : -h,
    w,
    h,
  )
  g.restore()
  return true
}
