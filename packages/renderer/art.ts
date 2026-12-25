import {
  ACCENT_CUES,
  TECHNIQUE_APPEARANCES,
  TECHNIQUE_CUES,
  TECHNIQUE_POSES,
  ACCENT_POSES,
  ART_ID_PATTERN,
  APPEARANCES,
  CUES,
  ICONS,
  POSES,
  TICKS,
  type Skill,
} from '../schema/model'

/** A separate, optional visual resource pack. It never enters Program or gameplay data. */
export interface Sprite {
  id: string
  src: string
  cols: number
  rows: number
  /** Number of live cells, excluding optional padding in the last row. */
  frames?: number
  fps: number
  scale: number
}
export interface ArtPack {
  version: 1
  sprites: Sprite[]
}
const defaults = new Set<string>(['none', ...APPEARANCES, ...CUES, ...ICONS, ...POSES])
const formerlyCustom = new Set<string>([
  ...ACCENT_CUES,
  ...ACCENT_POSES,
  ...TECHNIQUE_APPEARANCES,
  ...TECHNIQUE_CUES,
  ...TECHNIQUE_POSES,
])
export const isLegacyArtId = (id: string) => formerlyCustom.has(id)
const pattern = new RegExp(ART_ID_PATTERN, 'u')
export const MAX_ART_FILE = 4 * 1024 * 1024
export const MAX_ART_PACK = 18 * 1024 * 1024
const valid = (n: number, limit: number) => Number.isInteger(n) && n > 0 && n <= limit
export const validSpriteName = (id: string) => pattern.test(id) && !defaults.has(id)

function checkImage(src: string) {
  if (typeof src !== 'string' || src.length > 4 * Math.ceil(MAX_ART_FILE / 3) + 32)
    throw new Error('单张图片上限为 4 MiB')
  const m = /^data:image\/(png|webp|jpeg);base64,([A-Za-z0-9+/]+={0,2})$/.exec(src)
  if (!m || m[2].length % 4) throw new Error('仅支持 PNG、WebP、JPEG 图片数据')
  const magic = atob(m[2].slice(0, 32))
  if (!(
    (m[1] === 'png' && magic.startsWith('\x89PNG\r\n\x1a\n') && magic.slice(12, 16) === 'IHDR') ||
    (m[1] === 'webp' && magic.startsWith('RIFF') && magic.slice(8, 12) === 'WEBP') ||
    (m[1] === 'jpeg' && magic.startsWith('\xff\xd8\xff'))
  ))
    throw new Error('图片格式与内容不一致')
}
export const frameCount = (s: Pick<Sprite, 'cols' | 'rows' | 'frames'>) => s.frames ?? s.cols * s.rows
export function parsePack(value: unknown, mode: 'new' | 'restore' = 'new'): ArtPack {
  const data = value as ArtPack
  if (data?.version !== 1 || !Array.isArray(data.sprites) || data.sprites.length > 512)
    throw new Error('需要版本 1 的特效包，最多 512 张图')
  const seen = new Set<string>()
  let size = 0
  const sprites = data.sprites.map((item) => {
    if (
      !item ||
      typeof item.id !== 'string' ||
      (!validSpriteName(item.id) && !(mode === 'restore' && isLegacyArtId(item.id)))
    )
      throw new Error('资源 ID 无效或已被内置资源占用。可用 fx/赤羽_01 这类名称。')
    const { id, src, cols = 1, rows = 1, frames, fps = 12, scale = 1 } = item
    if (seen.has(id)) throw new Error('重复资源 ID ' + id)
    seen.add(id)
    if (
      !valid(cols, 64) ||
      !valid(rows, 64) ||
      cols * rows > 512 ||
      (frames !== undefined && !valid(frames, cols * rows)) ||
      !valid(fps, TICKS) ||
      !Number.isFinite(scale) ||
      scale < 0.05 ||
      scale > 8
    )
      throw new Error('请检查 ' + id + ' 的分格、帧率和缩放，最多 512 帧')
    checkImage(src)
    size += src.length
    if (size > 16 * 1024 * 1024) throw new Error('特效库图片编码总量超过 16 MiB，请压缩或移除未使用的图片')
    return { id, src, cols, rows, fps, scale, ...(frames === undefined ? {} : { frames }) }
  })
  return { version: 1, sprites }
}

export function referencedArt(skills: readonly Skill[]) {
  const ids = new Set<string>()
  for (const s of skills) {
    ids.add(s.icon)
    for (const step of Object.values(s.steps)) {
      if (step.disabled) continue
      if (step.op === 'Pose' && step.pose) ids.add(step.pose)
      if (step.op === 'PlayCue' && step.cue) ids.add(step.cue)
      if (step.op === 'SpawnProjectile' && step.projectile) {
        const def = s.projectiles?.[step.projectile]
        if (def?.appearance) ids.add(def.appearance)
        for (const a of Object.values(def?.actions ?? {}))
          for (const cmd of Object.values(a.steps))
            if (cmd.op === 'PlayCue' && cmd.cue && !cmd.disabled) ids.add(cmd.cue)
      }
    }
    for (const b of Object.values(s.buffs ?? {})) if (b.tickCue) ids.add(b.tickCue)
  }
  return ids
}
export function artTag(pack: ArtPack | undefined, skills: readonly Skill[]) {
  if (!pack?.sprites.length) return ''
  const refs = referencedArt(skills)
  const sprites = pack.sprites.filter((s) => refs.has(s.id))
  if (!sprites.length) return ''
  const json = JSON.stringify(parsePack({ version: 1, sprites }, 'restore')).replaceAll('<', '\\u003c')
  return '<script type="application/json" id="battlekit-art">' + json + '<' + '/script>'
}
export const spriteFrame = (s: Sprite, age: number) =>
  Math.floor((Math.max(0, age) * s.fps) / TICKS) % frameCount(s)
