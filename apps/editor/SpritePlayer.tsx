import { useEffect, useRef, useState, type MouseEvent } from 'react'
import { frameCount, type Sprite } from '../../packages/renderer/art'
import { FrameControls, usePlayback } from './FrameControls'
import { iconUrl } from '../../packages/renderer/sprites'

/** One decoded, representative cell per visible tile. Only the detail view has a timer. */
export function Tile({ sprite }: { sprite: Sprite }) {
  return <img className="asset-thumb" alt="" loading="lazy" src={iconUrl(sprite.id)} />
}
export const spriteType = (s: Sprite) => (frameCount(s) > 1 ? '序列帧' : '静态单图')
export function SpritePlayer({ sprite: s }: { sprite: Sprite }) {
  const ref = useRef<HTMLCanvasElement>(null)
  const [image, setImage] = useState<HTMLImageElement>()
  const [failed, fail] = useState(false)
  const [sheet, overview] = useState(false)
  const [light, background] = useState(false)
  const n = frameCount(s)
  const clock = usePlayback(n, s.fps, s.src)
  const { frame } = clock
  const grid = sheet && s.cols * s.rows > 1
  const rect = useRef({ x: 0, y: 0, w: 1, h: 1 })
  const width = image?.naturalWidth ?? 0,
    height = image?.naturalHeight ?? 0
  const w = width / s.cols,
    h = height / s.rows
  const valid = !!width && !!height && Number.isInteger(w) && Number.isInteger(h) && s.cols * s.rows <= 512
  useEffect(() => {
    const img = new Image()
    setImage(undefined)
    fail(false)
    overview(false)
    img.onload = () => setImage(img)
    img.onerror = () => fail(true)
    img.src = s.src
    return () => {
      img.onload = img.onerror = null
    }
  }, [s.src])
  useEffect(() => {
    const g = ref.current?.getContext('2d')
    if (!g) return
    const { width: W, height: H } = g.canvas
    g.clearRect(0, 0, W, H)
    if (!image) return
    const c = frame % s.cols,
      r = Math.floor(frame / s.cols)
    const sw = grid ? width : w,
      sh = grid ? height : h,
      k = Math.min((W - 24) / sw, (H - 24) / sh) * (grid ? 1 : s.scale)
    const dx = (W - sw * k) / 2,
      dy = (H - sh * k) / 2
    g.drawImage(image, grid ? 0 : c * w, grid ? 0 : r * h, sw, sh, dx, dy, sw * k, sh * k)
    if (grid) {
      rect.current = { x: dx, y: dy, w: w * k, h: h * k }
      g.strokeStyle = '#a2c1d855'
      for (let i = 0; i < s.cols * s.rows; i++)
        g.strokeRect(dx + (i % s.cols) * w * k, dy + Math.floor(i / s.cols) * h * k, w * k, h * k)
      g.strokeStyle = '#ffad56'
      g.lineWidth = 3
      g.strokeRect(dx + c * w * k, dy + r * h * k, w * k, h * k)
    }
  }, [image, s.cols, s.rows, s.scale, frame, grid, width, height, w, h])
  function select(e: MouseEvent<HTMLCanvasElement>) {
    if (!grid) return
    const bounds = e.currentTarget.getBoundingClientRect()
    const { x, y, w, h } = rect.current
    const col = Math.floor((((e.clientX - bounds.left) * e.currentTarget.width) / bounds.width - x) / w)
    const row = Math.floor((((e.clientY - bounds.top) * e.currentTarget.height) / bounds.height - y) / h)
    if (col >= 0 && col < s.cols && row >= 0 && row * s.cols + col < n) clock.seek(row * s.cols + col)
  }
  return (
    <div className="art-preview">
      <div className="spread art-viewbar">
        <strong>
          {spriteType(s)} · {n} 帧
        </strong>
        <span className="spacer" />
        {s.cols * s.rows > 1 && (
          <button className="text-link" aria-pressed={grid} onClick={() => overview(!grid)}>
            {grid ? '单帧预览' : '查看图集'}
          </button>
        )}
        <button className="text-link" onClick={() => background(!light)}>
          {light ? '深色背景' : '浅色背景'}
        </button>
      </div>
      <canvas
        className={'art-sample' + (light ? ' light' : '') + (grid ? ' atlas' : '')}
        width={680}
        height={392}
        ref={ref}
        onClick={select}
        aria-label="特效预览"
      />
      {n > 1 ? (
        <FrameControls title="特效" clock={clock} />
      ) : (
        <p className="art-quiet">当前为静态图。若是序列帧图集，请填写列数和行数。</p>
      )}
      {(!valid && image) || failed ? (
        <p role="alert" className="catalog-error">
          {failed
            ? '图片解码失败'
            : s.cols * s.rows > 512
              ? '图集最多 512 格'
              : '原图 ' + width + ' × ' + height + ' 像素无法按当前行列均分'}
        </p>
      ) : (
        <small>
          {image
            ? width +
              ' × ' +
              height +
              ' px　' +
              (n > 1
                ? '每帧 ' + w + ' × ' + h + '　' + s.fps + ' fps · ' + (n / s.fps).toFixed(2) + ' s'
                : '单图')
            : '加载中'}
          　{((s.src.length * 0.75) / 1024).toFixed(1)} KiB
        </small>
      )}
      {grid && <small>点击格子可定位并暂停。橙框为当前帧。</small>}
    </div>
  )
}
