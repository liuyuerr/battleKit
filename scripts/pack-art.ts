import { readFileSync, statSync } from 'node:fs'
import { basename, extname } from 'node:path'
import { parseArgs } from 'node:util'
import sharp from 'sharp'
import { MAX_ART_FILE, parsePack } from '../packages/renderer/art'
import { writeArtifact } from '../packages/ai-tools/files'

/** The optional desktop tool validates source rasters. It is never bundled into the player. */
async function pack() {
  const { positionals, values } = parseArgs({
    allowPositionals: true,
    options: {
      id: { type: 'string' },
      cols: { type: 'string' },
      rows: { type: 'string' },
      fps: { type: 'string' },
      scale: { type: 'string' },
      out: { type: 'string' },
    },
  })
  const [path] = positionals
  if (!path || positionals.length !== 1 || !values.out?.endsWith('.json'))
    throw new Error(
      '用法 npm run art -- 图集.png --id fx/莲花 --cols 4 --rows 2 --fps 24 --out lotus.art.json',
    )
  if (statSync(path).size > MAX_ART_FILE) throw new Error('图片最大 4 MiB')
  const bytes = readFileSync(path)
  const meta = await sharp(bytes, { limitInputPixels: 4096 ** 2 }).metadata()
  if (
    !['png', 'webp', 'jpeg'].includes(meta.format) ||
    meta.width > 4096 ||
    meta.height > 4096 ||
    (meta.pages ?? 1) > 1
  )
    throw new Error('请使用单边不大于 4096 像素的静态 PNG、WebP 或 JPEG')
  const pack = parsePack({
    version: 1,
    sprites: [
      {
        id: values.id ?? basename(path, extname(path)),
        src: 'data:image/' + meta.format + ';base64,' + bytes.toString('base64'),
        fps: Number(values.fps ?? 12),
        rows: Number(values.rows ?? 1),
        cols: Number(values.cols ?? 1),
        scale: Number(values.scale ?? 1),
      },
    ],
  })
  const s = pack.sprites[0]
  if (meta.width % s.cols || meta.height % s.rows) throw new Error('请检查图集行列数，帧尺寸必须为整数')
  writeArtifact(values.out, Buffer.from(JSON.stringify(pack) + '\n'), path)
  console.log(s.id + ' · ' + s.cols * s.rows + ' 帧 · ' + bytes.byteLength + ' B → ' + values.out)
}
pack().catch((err) => {
  console.error(err.message)
  process.exitCode = 1
})
