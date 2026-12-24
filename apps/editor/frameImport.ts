import { MAX_ART_FILE, validSpriteName, type Sprite } from '../../packages/renderer/art'

/** Choose the most compact near-square sheet within GPU and loader limits. */
export function atlasLayout(frames: number, width: number, height: number) {
  if (!Number.isInteger(frames) || frames < 2 || frames > 512)
    throw new Error('请选择 2 到 512 张同尺寸的序列帧图片')
  let best: { rows: number; cols: number } | undefined,
    penalty = Infinity
  for (let cols = 1; cols <= Math.min(frames, 64); cols++) {
    const rows = Math.ceil(frames / cols)
    const w = cols * width,
      h = rows * height
    if (cols * rows > 512 || rows > 64 || w > 4096 || h > 4096) continue
    const score = Math.abs(Math.log(w / h)) + (rows * cols - frames) / frames
    if (score <= penalty + 1e-9) {
      best = { cols, rows }
      penalty = score
    }
  }
  if (!best) throw new Error('合成后的图集超过 4096 像素或 512 格，请缩小图片或减少帧数')
  return best
}
const check = (f: File) => {
  if (!['image/png', 'image/webp', 'image/jpeg'].includes(f.type) || !f.size || f.size > MAX_ART_FILE)
    throw new Error(f.name + ' 需要是 4 MiB 以内的 PNG、WebP 或 JPEG 图片')
}
function base(file: File, sequence = false) {
  const stem = file.name
    .replace(/\.[^.]+$/, '')
    .trim()
    .slice(0, 88)
  const name = (sequence ? stem.replace(/[_. -]*\d+$/, '') : stem) || 'sequence'
  const safe = name.replace(/[^A-Za-z0-9_.:@/ \u3400-\u9fff-]/gu, '_')
  return validSpriteName(safe) ? safe : 'fx/' + safe
}
function read(blob: Blob) {
  return new Promise<string>((ok, fail) => {
    const reader = new FileReader()
    reader.onerror = () => fail(new Error('读取图片失败'))
    reader.onload = () => ok(String(reader.result))
    reader.readAsDataURL(blob)
  })
}
export async function raster(file: File): Promise<Sprite> {
  check(file)
  return { id: base(file), src: await read(file), cols: 1, rows: 1, fps: 12, scale: 1 }
}

export async function sequence(files: File[]): Promise<Sprite> {
  const sorted = [...files].sort((a, b) => a.name.localeCompare(b.name, 'zh-CN', { numeric: true }))
  if (sorted.length < 2 || sorted.length > 512) throw new Error('请选择 2 到 512 张同尺寸的序列帧图片')
  sorted.forEach(check)
  const canvas = document.createElement('canvas')
  const g = canvas.getContext('2d')
  if (!g) throw new Error('当前浏览器无法生成图集')
  let w = 0,
    h = 0,
    cols = 0,
    rows = 0
  for (const [i, f] of sorted.entries()) {
    let img: ImageBitmap
    try {
      img = await createImageBitmap(f)
    } catch {
      throw new Error('无法解码 ' + f.name)
    }
    try {
      if (i === 0) {
        w = img.width
        h = img.height
        const grid = atlasLayout(sorted.length, w, h)
        cols = grid.cols
        rows = grid.rows
        canvas.width = cols * w
        canvas.height = rows * h
      }
      if (img.width !== w || img.height !== h)
        throw new Error('每帧必须同尺寸。' + f.name + ' 应为 ' + w + ' × ' + h + ' 像素')
      g.drawImage(img, (i % cols) * w, Math.floor(i / cols) * h)
    } finally {
      img.close()
    }
  }
  const data = await new Promise<Blob | null>((ok) => canvas.toBlob(ok, 'image/png'))
  canvas.width = canvas.height = 0
  if (!data || data.size > MAX_ART_FILE)
    throw new Error('合成图集超过 4 MiB 或编码失败，请缩小尺寸或拆分序列')
  return {
    id: base(sorted[0], true),
    src: await read(data),
    cols,
    rows,
    frames: files.length,
    fps: 12,
    scale: 1,
  }
}
