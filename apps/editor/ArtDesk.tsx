import { useEffect, useRef, useState, useMemo } from 'react'
import {
  Grid2x2,
  List,
  Film,
  Orbit,
  ChevronLeft,
  ChevronRight,
  Check,
  Download,
  ImagePlus,
  Plus,
  Trash2,
  Upload,
  ImageOff,
} from 'lucide-react'
import { frameCount, isLegacyArtId, MAX_ART_PACK, parsePack, type Sprite } from '../../packages/renderer/art'
import { SpritePlayer, Tile, spriteType } from './SpritePlayer'
import { raster, sequence } from './frameImport'
import type { Desk } from './useDesk'
import { issueText, jsonFile, unique } from './doc'
import { AssetPreview, PresetPlayer } from './AssetPreview'
import { effectsIn, type ArtEntry } from './assetIndex'
import { CatalogSearch, References, CopyAsset } from './CatalogParts'
import { NumberBox, Row, Tool } from './widgets'
const originNames = { builtin: '内置', local: '已导入', missing: '待补图' }

const pageSize = 36
function kindOf(row: ArtEntry) {
  return row.sprite
    ? spriteType(row.sprite)
    : row.kind === 'appearance'
      ? '投射物外观'
      : row.origin === 'missing'
        ? '待补图'
        : '内置特效'
}
export function ArtDesk({ d }: { d: Desk }) {
  const [grid, setGrid] = useState(true)
  const shelf = useRef<HTMLDivElement>(null)
  const multi = useRef<HTMLInputElement>(null)
  const [importing, received] = useState(false)
  const file = useRef<HTMLInputElement>(null),
    pack = useRef<HTMLInputElement>(null)
  const [editing, edit] = useState<Sprite>()
  const [active, pick] = useState('')
  const bind = useRef('')
  const [group, filter] = useState('全部')
  const [query, search] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, fail] = useState('')
  const [tip, status] = useState('')
  const all = d.art.sprites
  const bank = useMemo(
    () => effectsIn(d.list, all, d.buffLibrary, d.customPrototypes),
    [d.list, all, d.buffLibrary, d.customPrototypes],
  )
  const inGroup = (i: ArtEntry, k: string) =>
    k === '全部' ||
    originNames[i.origin] === k ||
    (k === '序列帧' && i.sprite && frameCount(i.sprite) > 1) ||
    (k === '无引用' && !i.links.length)
  const groups = ['全部', '内置', '已导入', '序列帧', '无引用', '待补图'].map(
    (k) => [k, k === '全部' ? bank.length : bank.filter((i) => inGroup(i, k)).length] as const,
  )
  const stepId = d.selection[0]
  const focus =
    d.skill.steps[stepId]?.cue ?? d.skill.projectiles?.[d.skill.steps[stepId]?.projectile ?? '']?.appearance
  const list = bank.filter(
    (i) =>
      inGroup(i, group) &&
      [
        i.id,
        i.name,
        kindOf(i),
        ...i.links.flatMap((u) => [u.label, u.skill?.name, u.skill?.id, u.prototypeId]),
      ]
        .join(' ')
        .toLowerCase()
        .includes(query.trim().toLowerCase()),
  )
  const entry = list.find((i) => i.id === (active || focus)) ?? list[0]
  const page = Math.max(0, Math.floor(list.indexOf(entry) / pageSize))
  const pages = Math.max(1, Math.ceil(list.length / pageSize))
  const visible = list.slice(page * pageSize, (page + 1) * pageSize)
  function goPage(n: number) {
    if (!busy && list[n * pageSize] && canChange()) choose(list[n * pageSize].id)
  }
  useEffect(() => {
    if (shelf.current) shelf.current.scrollTop = 0
  }, [page, group, query])
  useEffect(() => {
    shelf.current?.querySelector('[aria-pressed=true]')?.scrollIntoView({ block: 'nearest' })
  }, [page, grid, active, group, query, all])
  const selected = entry?.sprite
  const current = editing ?? selected
  const dirty = !!editing
  const blocked = d.artBusy || busy || !!d.artError
  const id = d.selection[0],
    step = d.skill.steps[id]
  const assign =
    step?.op === 'PlayCue'
      ? '特效'
      : step?.op === 'Pose'
        ? '动作'
        : step?.op === 'SpawnProjectile'
          ? '投射物外观'
          : ''
  const refs = (name: string) => bank.find((row) => row.id === name)?.links ?? []
  function choose(id = '') {
    edit(undefined)
    received(false)
    pick(id)
    fail('')
    status('')
  }
  function select(row: ArtEntry) {
    if (!busy && canChange()) choose(row.id)
  }
  function upload(key = '') {
    if (!canChange()) return
    bind.current = key
    file.current?.click()
  }
  function canChange() {
    return !dirty || window.confirm('当前图片的参数还未保存，要放弃本次修改吗？')
  }
  useEffect(() => {
    const guard = d.canCloseArt
    guard.current = () => !busy && canChange()
    return () => {
      guard.current = null
    }
  }, [d.canCloseArt, busy, dirty])
  async function job(fn: () => Promise<void>) {
    if (blocked) return
    setBusy(true)
    fail('')
    status('')
    try {
      await fn()
    } catch (e) {
      fail(issueText(e))
    } finally {
      setBusy(false)
    }
  }
  async function save(incoming: Sprite[], source: 'image' | 'pack' | 'projectile' = 'image') {
    const existing = new Set(all.map((s) => s.id))
    const restore = source === 'pack' || incoming.every((s) => existing.has(s.id))
    const checked = parsePack({ version: 1, sprites: incoming }, restore ? 'restore' : 'new')
    const updates = new Map(checked.sprites.map((s) => [s.id, s]))
    const overrides = [...updates.keys()].filter((id) => isLegacyArtId(id) && !existing.has(id))
    const conflicts = all.filter(
      (s) =>
        updates.has(s.id) && !(incoming.length === 1 && s.id === selected?.id && incoming[0].src === s.src),
    )
    const warnings = []
    if (conflicts.length)
      warnings.push('替换同名资源 ' + conflicts.map((s) => s.id).join('、') + '？引用它们的技能会一起更新。')
    if (overrides.length)
      warnings.push(
        '旧特效包中的 ' +
          overrides.join('、') +
          ' 现在有内置表现。继续导入会优先使用包内图片，包括内置示例。',
      )
    if (warnings.length && !window.confirm(warnings.join('\n'))) return
    const next = all.filter((item) => !updates.has(item.id)).concat(checked.sprites)
    await d.replaceArt({ version: 1, sprites: next })
    filter('全部')
    search('')
    choose(checked.sprites[0].id)
    status('已保存 ' + checked.sprites.length + ' 个资源，可在任意技能填写 ID。')
    if (source === 'projectile') d.open({ kind: 'projectiles', appearance: checked.sprites[0].id })
  }
  async function remove(s: Sprite) {
    const names = [...new Set(refs(s.id).map((u) => u.skill?.name ?? u.label))]
    if (
      !window.confirm(
        '移除资源「' +
          s.id +
          '」？' +
          (names.length ? '以下引用会保留原 ID 并使用替代表现。' + names.join('、') : '此操作不能撤销。'),
      )
    )
      return
    await d.replaceArt({ version: 1, sprites: all.filter((item) => item.id !== s.id) })
    choose()
    status('已移除图片，技能原有 ID 保留。')
  }
  function use(asset: ArtEntry, insert: boolean) {
    const s = asset.sprite ?? { id: asset.id, rows: 1, cols: 1, fps: 12 }
    const key = insert ? unique('effect', Object.keys(d.skill.steps)) : id
    const ok = d.edit((doc) => {
      const entry = doc.steps[key]
      if (insert)
        doc.steps[key] = {
          op: 'PlayCue',
          start: Math.max(0, Math.min(d.actionFrame, doc.duration - 1)),
          cue: s.id,
          ticks:
            frameCount(s) === 1 ? 18 : Math.max(1, Math.min(300, Math.ceil((frameCount(s) * 60) / s.fps))),
          label: asset.origin === 'builtin' ? asset.name : '自定义特效',
        }
      else if (entry.op === 'Pose') entry.pose = s.id
      else if (entry.op === 'PlayCue') entry.cue = s.id
      else if (entry.op === 'SpawnProjectile') doc.projectiles![entry.projectile!].appearance = s.id
    })
    if (ok) {
      d.dismiss()
      d.select([key], true)
    }
  }
  return (
    <>
      <div className="catalog-bar art-controls">
        <span>
          <strong>{bank.length}</strong> 项 · {bank.filter((b) => b.kind === 'cue').length} 个内置特效 ·{' '}
          {bank.filter((b) => b.kind === 'appearance').length} 个投射物外观
        </span>
        <span className="spacer" />
        <input
          ref={file}
          type="file"
          hidden
          accept="image/png,image/webp,image/jpeg"
          aria-label="选择特效图片"
          onChange={(e) => {
            const item = e.target.files?.[0]
            e.target.value = ''
            if (item)
              void job(async () => {
                const next = await raster(item)
                if (bind.current) next.id = bind.current
                bind.current = ''
                received(true)
                edit(next)
                status('')
              })
          }}
        />
        <input
          ref={multi}
          hidden
          type="file"
          multiple
          accept="image/png,image/webp,image/jpeg"
          aria-label="选择序列帧图片"
          onChange={(e) => {
            const files = Array.from(e.target.files ?? [])
            e.target.value = ''
            if (files.length)
              void job(async () => {
                const next = await sequence(files)
                received(true)
                edit(next)
                status(
                  '已将 ' +
                    files.length +
                    ' 张图片按文件名数字排序，合成 ' +
                    next.cols +
                    ' 列 × ' +
                    next.rows +
                    ' 行的图集。请预览后保存。',
                )
              })
          }}
        />
        <input
          ref={pack}
          type="file"
          hidden
          accept=".json"
          aria-label="选择特效包"
          onChange={(e) => {
            const f = e.target.files?.[0]
            e.target.value = ''
            if (f)
              void job(async () => {
                if (f.size > MAX_ART_PACK) throw new Error('特效包过大')
                const items = parsePack(JSON.parse(await f.text()), 'restore').sprites
                if (!items.length) throw new Error('特效包为空')
                await save(items, 'pack')
              })
          }}
        />
        <button className="secondary" disabled={blocked} onClick={() => upload()}>
          <ImagePlus size={16} />
          图片 / 图集
        </button>
        <button
          className="secondary"
          disabled={blocked}
          onClick={() => canChange() && multi.current?.click()}
          title="按文件名数字排序，同尺寸的多张图片自动合成一张图集"
        >
          <Film size={15} />
          导入帧序列
        </button>
        <button
          className="header-btn"
          disabled={blocked}
          onClick={() => canChange() && pack.current?.click()}
        >
          <Upload size={15} />
          导入特效包
        </button>
        <button
          className="header-btn"
          disabled={!all.length || blocked}
          onClick={() => jsonFile('battlekit.art.json', d.art, false)}
        >
          <Download size={15} />
          导出特效包
        </button>
      </div>
      <div className="art-instructions">
        <span>
          <b>单图</b> 1 × 1 静态显示
        </span>
        <span>
          <b>等格图集</b> 填列数、行数和帧率，从左到右逐行播放
        </span>
        <span>
          <b>多张序列帧</b> 选择同尺寸图片，按文件名数字排序
        </span>
      </div>
      {(error || d.artError) && (
        <p className="code-error" role="alert">
          {error || d.artError}
        </p>
      )}
      {tip && (
        <p className="art-success" role="status">
          {tip}
        </p>
      )}

      <div className="catalog-layout">
        <aside className="catalog-sidebar">
          <CatalogSearch
            title="特效"
            query={query}
            group={group}
            onQuery={(q) => {
              if (!busy && canChange()) {
                search(q)
                choose()
              }
            }}
            onGroup={(g) => {
              if (!busy && canChange()) {
                filter(g)
                choose()
              }
            }}
            groups={groups}
          />
          <div className="art-browse">
            <Tool label="网格视图" icon={Grid2x2} active={grid} onClick={() => setGrid(true)} />
            <Tool label="列表视图" icon={List} active={!grid} onClick={() => setGrid(false)} />
            <small>{list.length} 项</small>
            <span className="spacer" />
            {pages > 1 && (
              <>
                <Tool
                  label="特效上一页"
                  icon={ChevronLeft}
                  disabled={page === 0}
                  onClick={() => goPage(page - 1)}
                />
                <output>
                  {page + 1} / {pages}
                </output>
                <Tool
                  label="特效下一页"
                  icon={ChevronRight}
                  disabled={page + 1 >= pages}
                  onClick={() => goPage(page + 1)}
                />
              </>
            )}
          </div>
          <div ref={shelf} className={'catalog-list custom-scroll' + (grid ? ' art-grid' : ' art-list')}>
            {visible.map((row) => (
              <button
                key={row.id}
                data-art={row.id}
                title={row.name + ' · ' + row.id + ' · ' + kindOf(row)}
                aria-pressed={!editing && entry === row}
                onClick={() => select(row)}
              >
                {row.sprite ? (
                  <Tile sprite={row.sprite} />
                ) : row.origin === 'missing' ? (
                  <ImageOff size={21} />
                ) : (
                  <AssetPreview id={row.id} appearance={row.kind === 'appearance'} thumb />
                )}
                <span>
                  <b>{row.name}</b>
                  <code>{row.kind === 'sprite' ? originNames[row.origin] : row.id}</code>
                </span>
                <small>
                  <span>
                    {row.sprite
                      ? frameCount(row.sprite) > 1
                        ? frameCount(row.sprite) + ' 帧'
                        : '单图'
                      : row.kind === 'appearance'
                        ? '外观'
                        : row.kind === 'cue'
                          ? '特效'
                          : '缺图'}
                  </span>
                  <br />
                  <span>{row.links.length} 引用</span>
                </small>
              </button>
            ))}
            {!list.length && <p className="note">没有匹配的特效</p>}
          </div>
        </aside>
        {entry || editing ? (
          <div className="catalog-detail custom-scroll" key={entry?.id ?? 'new'}>
            <div className="catalog-heading">
              <div>
                <h3>
                  {editing ? (importing ? '导入图片' : '编辑图片') : entry.name}{' '}
                  <small>{current ? spriteType(current) : kindOf(entry)}</small>
                </h3>
                <code>{editing ? 'PNG · WebP · JPEG　单张至多 4 MiB' : entry.id}</code>
              </div>
              {!editing && <CopyAsset id={entry.id} d={d} />}
              {!editing && selected && (
                <Tool
                  label={'删除资源 ' + selected.id}
                  icon={Trash2}
                  disabled={blocked}
                  onClick={() => void job(() => remove(selected))}
                />
              )}
            </div>
            {current ? (
              <div className="art-layout">
                <SpritePlayer sprite={current} />
                <div className="art-form">
                  <Row title="资源 ID">
                    <input
                      className="text-box mono"
                      value={current.id}
                      maxLength={96}
                      aria-label="资源 ID"
                      onChange={(e) => edit({ ...current, id: e.target.value })}
                    />
                  </Row>
                  {(
                    [
                      ['cols', '列数', 1, 64],
                      ['rows', '行数', 1, 64],
                      ['frames', '有效帧数', 1, Math.min(current.cols * current.rows, 512)],
                      ['fps', '帧率', 1, 60],
                      ['scale', '绘制缩放', 0.05, 8],
                    ] as const
                  ).map(([k, title, min, max]) => (
                    <Row key={k} title={title}>
                      <NumberBox
                        name={title}
                        min={min}
                        max={max}
                        step={k === 'scale' ? 0.05 : 1}
                        value={k === 'frames' ? frameCount(current) : current[k]}
                        onChange={(n) =>
                          edit({
                            ...current,
                            [k]: n,
                            ...(k === 'cols' || k === 'rows' ? { frames: undefined } : {}),
                          })
                        }
                      />
                    </Row>
                  ))}
                  <button
                    disabled={blocked || !dirty}
                    className="secondary"
                    onClick={() => void job(() => save([current]))}
                  >
                    <Check size={15} />
                    {!importing && selected && selected.id !== current.id ? '另存为新 ID' : '保存资源'}
                  </button>
                </div>
              </div>
            ) : entry.origin === 'missing' ? (
              <button className="art-empty" disabled={blocked} onClick={() => upload(entry.id)}>
                <ImagePlus size={24} />
                <strong>为此 ID 补图</strong>
                <span>当前使用替代表现，导入后会沿用原 ID</span>
              </button>
            ) : (
              <>
                <PresetPlayer id={entry.id} appearance={entry.kind === 'appearance'} />
                <p className="note">
                  {entry.kind === 'appearance'
                    ? '内置投射物外观，选中发射事件后可以替换外观。'
                    : '内置特效。预览使用示例颜色，实际颜色和大小由事件决定。'}
                </p>
              </>
            )}
            {current && isLegacyArtId(current.id) && selected?.id === current.id && (
              <p className="note">旧图片优先于同名内置表现。移除此图片会恢复内置表现，建议先导出特效包。</p>
            )}
            {editing ? (
              <p className="note">
                末行有空格时，用有效帧数跳过尾部空格。修改已保存的 ID 将另存一份。每张图最多 512 帧。
              </p>
            ) : (
              <References d={d} links={entry.links} />
            )}
          </div>
        ) : (
          <div className="empty">
            <ImageOff />
            <p>选择特效或导入图片</p>
          </div>
        )}
      </div>
      <footer>
        <span className="catalog-target">自定义图片仅存本机，请单独导出特效包</span>
        <span className="spacer" />
        {dirty ? (
          <button
            className="secondary"
            disabled={blocked}
            onClick={() => {
              if (canChange()) choose(entry?.id)
            }}
          >
            取消编辑
          </button>
        ) : (
          <button className="header-btn" onClick={d.dismiss}>
            关闭
          </button>
        )}
        {dirty && current ? (
          <button
            className="primary"
            disabled={blocked}
            onClick={() => void job(() => save([current], 'projectile'))}
          >
            <Orbit size={15} />
            保存并新建投射物
          </button>
        ) : entry && entry.kind !== 'cue' && entry.origin !== 'missing' ? (
          <button
            className="primary"
            disabled={blocked}
            onClick={() => d.open({ kind: 'projectiles', appearance: entry.id })}
          >
            <Orbit size={15} />
            用此特效新建投射物
          </button>
        ) : null}
        {!dirty && entry && entry.kind !== 'appearance' && entry.origin !== 'missing' && (
          <button className="secondary" disabled={blocked} onClick={() => use(entry, true)}>
            <Plus size={15} />
            插入特效
          </button>
        )}
        {!dirty &&
          entry &&
          entry.origin !== 'missing' &&
          assign &&
          (entry.kind === 'sprite' ||
            (entry.kind === 'cue' && step.op === 'PlayCue') ||
            (entry.kind === 'appearance' && step.op === 'SpawnProjectile')) && (
            <button className="primary" disabled={blocked} onClick={() => use(entry, false)}>
              替换当前{assign}
            </button>
          )}
      </footer>
    </>
  )
}
