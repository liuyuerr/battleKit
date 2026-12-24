import { useEffect, useRef, useState } from 'react'
import { ArrowLeft, Save, Plus, Trash2, Images } from 'lucide-react'
import { PROJECTILE_FIELDS, CATALOG, isId, ELEMENT_LABELS } from '../../packages/schema/catalog'
import type { Projectile, ProjectileMarker } from '../../packages/schema/model'
import { changes } from '../../packages/ai-tools/patch'
import { clean, unique, issueText } from './doc'
import type { Desk } from './useDesk'
import { Fields, Row, Tool, Choice, NumberBox, TextBox } from './widgets'
import { AssetPreview } from './AssetPreview'
import { ProjectileActions } from './ProjectileActions'
import { changeMotion } from './authorActions'
import { ShotFigure } from './ShotFigure'
import { validateShelf } from './projectileBank'

export type ShotDraft = {
  id: string
  def: Projectile
  original?: string
  actions?: boolean
  snapshot?: boolean
}
const options = PROJECTILE_FIELDS.find((f) => f.key === 'appearance')!.options!
const controls = PROJECTILE_FIELDS.filter((f) => !['name', 'appearance', 'element'].includes(f.key))
export function ProjectileForm({
  d,
  initial,
  onCancel,
  onSaved,
}: {
  d: Desk
  initial: ShotDraft
  onCancel: () => void
  onSaved: (id: string) => void
}) {
  const [def, change] = useState(initial.def)
  const [editing, editActions] = useState(!!initial.actions)
  const snapshot = initial.snapshot
  const showActions = editing && !!def.actions
  const [id, type] = useState(initial.id)
  const [error, fail] = useState('')
  const [choosing, show] = useState(false)
  const [query, search] = useState('')
  const [page, setPage] = useState(0)
  const [marker, pick] = useState<string>()
  const form = useRef<HTMLDivElement>(null)
  const saved = initial.original
  const dirty = !!changes(initial.def, def).length || id !== initial.id
  const users = saved ? d.list.filter((s) => d.shotLinks[s.id]?.includes(saved)) : []
  const ok = () => !dirty || window.confirm('投射物尚未保存，放弃修改并返回？')
  const saveRef = useRef(save)
  saveRef.current = save
  useEffect(() => {
    d.canCloseShots.current = ok
    function key(e: KeyboardEvent) {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 's') {
        e.preventDefault()
        if (document.activeElement instanceof HTMLElement) document.activeElement.blur()
        queueMicrotask(() => saveRef.current())
      }
    }
    function unload(e: BeforeUnloadEvent) {
      e.preventDefault()
      e.returnValue = ''
    }
    window.addEventListener('keydown', key)
    if (dirty) window.addEventListener('beforeunload', unload)
    return () => {
      d.canCloseShots.current = null
      window.removeEventListener('keydown', key)
      window.removeEventListener('beforeunload', unload)
    }
  }, [dirty, d.canCloseShots])
  function save() {
    try {
      if (snapshot) {
        if (
          dirty &&
          !d.edit((s) => {
            s.projectiles![id] = clean(def)
          })
        ) {
          fail('无法更新当前技能，请检查引用和动作配置')
          return
        }
        d.canCloseShots.current = null
        d.dismiss()
        return
      }
      const next = { ...d.customPrototypes }
      if (saved) delete next[saved]
      if (Object.hasOwn(next, id)) throw new Error('此投射物 ID 已存在，请更换 ID')
      next[id] = clean(def)
      validateShelf(next)
      d.replacePrototypes(next)
      onSaved(id)
    } catch (err) {
      fail(issueText(err))
    }
  }
  function patch(data: Partial<Projectile>) {
    change((old) => clean({ ...old, ...data }))
    fail('')
    return true
  }
  const markers = Object.entries(def.timeline ?? {}).sort((a, b) => a[1].start - b[1].start)
  const edit = marker && def.timeline?.[marker]
  const here = edit ? marker : markers[0]?.[0]
  const row = here ? def.timeline?.[here] : undefined
  function add(frame: number) {
    const key = unique('point', Object.keys(def.timeline ?? {}))
    patch({ timeline: { ...def.timeline, [key]: { start: frame } } })
    pick(key)
  }
  function alter(row: Partial<ProjectileMarker>) {
    const mark = { ...def.timeline![here!], ...row }
    if ((mark.repeat ?? 1) > 1) mark.every ??= 1
    if (row.repeat === 1) {
      delete mark.repeat
      delete mark.every
    }
    return patch({ timeline: { ...def.timeline, [here!]: mark } })
  }
  function rename(next?: string) {
    if (next === here) return true
    const timeline = { ...def.timeline }
    if (
      next !== undefined &&
      (!isId(next) || CATALOG.SpawnProjectile.signals.includes(next) || Object.hasOwn(timeline, next))
    ) {
      fail('时间点 ID 需以小写字母开头，且不能与已有事件重名')
      return false
    }
    if (next) timeline[next] = timeline[here!]
    delete timeline[here!]
    pick(next)
    return patch({ timeline: Object.keys(timeline).length ? timeline : undefined })
  }
  const appearance = def.appearance ?? 'blade'
  const skins = [...d.art.sprites.map((s) => [s.id, s.id] as const), ...options]
  const results = skins.filter((s) => s.join(' ').toLowerCase().includes(query.trim().toLowerCase()))
  const size = 12
  const pageCount = Math.ceil(results.length / size)
  const available = skins.some((s) => s[0] === appearance)
  return (
    <>
      <div className="catalog-bar">
        <button
          className="header-btn"
          onClick={() => {
            if (ok()) onCancel()
          }}
        >
          <ArrowLeft size={15} />
          {snapshot ? '返回技能' : '返回投射物库'}
        </button>
        <span>
          <strong>
            {snapshot
              ? '当前技能 · ' + def.name
              : showActions
                ? def.name
                : saved
                  ? '编辑独立投射物'
                  : '新建独立投射物'}
          </strong>
          　
          {snapshot
            ? ''
            : showActions
              ? ' · ' + id
              : users.length
                ? '更新 ' + users.length + ' 个已链接技能'
                : '保存后可供多个技能引用'}
        </span>
        {def.actions && !snapshot && (
          <div className="shot-pages">
            <button aria-pressed={!editing} onClick={() => editActions(false)}>
              基础与时间点
            </button>
            <button aria-pressed={editing} onClick={() => editActions(true)}>
              动作编辑 · {Object.keys(def.actions).length}
            </button>
          </div>
        )}
      </div>
      {showActions ? (
        <ProjectileActions def={def} skill={d.skill} patch={patch} fail={fail} />
      ) : (
        <div className="prototype-layout" ref={form}>
          <section className="prototype-view custom-scroll">
            <ShotFigure def={def} add={add} />
            <div className="spread prototype-cap">
              <h4>
                投射物时间轴 <small>{markers.length} / 32</small>
              </h4>
              <button className="text-link" onClick={() => add(0)} disabled={markers.length >= 32}>
                <Plus size={14} />
                添加时间点
              </button>
            </div>
            {markers.length === 0 ? (
              <p className="note">生成首帧为 F0。可添加落雷、分裂等时间点，在技能中监听并配置对应效果。</p>
            ) : (
              <>
                <div className="prototype-points">
                  {markers.map(([key, m]) => (
                    <button key={key} title={key} onClick={() => pick(key)} aria-pressed={key === here}>
                      F{m.start}　{m.label || key}
                      {(m.repeat ?? 1) > 1 ? ' × ' + m.repeat : ''}
                    </button>
                  ))}
                </div>
                {row && (
                  <div key={here} className="prototype-marker">
                    <Row title="时间点 ID">
                      <TextBox name="时间点 ID" value={here!} onChange={rename} mono />
                    </Row>
                    <Row title="显示名称">
                      <TextBox
                        name="时间点名称"
                        value={row.label ?? ''}
                        placeholder={here}
                        onChange={(label) => alter({ label: label || undefined })}
                      />
                    </Row>
                    <div className="shot-numbers">
                      <label>
                        首帧
                        <NumberBox
                          name="时间点首帧"
                          min={0}
                          max={def.lifetime - 1}
                          value={row.start}
                          onChange={(start) => alter({ start })}
                        />
                      </label>
                      <label>
                        间隔
                        <NumberBox
                          name="时间点间隔"
                          min={1}
                          max={1799}
                          value={row.every ?? 1}
                          onChange={(every) => alter({ every })}
                        />
                      </label>
                      <label>
                        次数
                        <NumberBox
                          name="时间点次数"
                          min={1}
                          max={64}
                          value={row.repeat ?? 1}
                          onChange={(repeat) => alter({ repeat })}
                        />
                      </label>
                    </div>
                    <div className="spread">
                      <small>
                        末次 F{row.start + ((row.repeat ?? 1) - 1) * (row.every ?? 1)} · 上限 F
                        {def.lifetime - 1}
                      </small>
                      <Tool label="删除时间点" onClick={() => rename()} icon={Trash2} />
                    </div>
                  </div>
                )}
              </>
            )}
          </section>
          <section className="prototype-fields custom-scroll">
            <h4>资源与外观</h4>
            <Row title="投射物 ID">
              <input
                className="text-box mono"
                aria-label="投射物资源 ID"
                value={id}
                maxLength={96}
                autoComplete="off"
                readOnly={!!users.length}
                title={users.length ? '已链接的 ID 不可直接改名，可另存新定义' : ''}
                onChange={(e) => {
                  type(e.target.value)
                  fail('')
                }}
              />
            </Row>
            <Row title="投射物名称">
              <input
                className="text-box"
                aria-label="投射物名称"
                value={def.name}
                maxLength={48}
                onChange={(e) => patch({ name: e.target.value })}
              />
            </Row>
            <Row title="外观 ID">
              <div className="prototype-art">
                <input
                  className="text-box mono"
                  aria-label="外观 ID"
                  value={appearance}
                  maxLength={96}
                  autoComplete="off"
                  onChange={(e) => patch({ appearance: e.target.value })}
                />
                <button className="header-btn" aria-expanded={choosing} onClick={() => show(!choosing)}>
                  <Images size={15} />
                  选特效
                </button>
              </div>
            </Row>
            {!available && <p className="catalog-warning">未在特效库找到此 ID，预览使用替代表现。</p>}
            {choosing && (
              <div className="skin-pick">
                <input
                  className="text-box"
                  aria-label="搜索投射物外观"
                  placeholder="搜索已导入图片和内置外观"
                  value={query}
                  onChange={(e) => {
                    search(e.target.value)
                    setPage(0)
                  }}
                />
                <div>
                  {results.slice(page * size, page * size + size).map(([key, title]) => (
                    <button
                      key={key}
                      title={key}
                      aria-pressed={appearance === key}
                      onClick={() => {
                        patch({ appearance: key })
                        show(false)
                      }}
                    >
                      <AssetPreview id={key} appearance thumb />
                      <span>{title}</span>
                    </button>
                  ))}
                </div>
                {!results.length && <small>未找到匹配外观</small>}
                {pageCount > 1 && (
                  <div className="spread">
                    <button className="text-link" disabled={!page} onClick={() => setPage(page - 1)}>
                      上一页
                    </button>
                    <small>
                      {page + 1} / {pageCount}
                    </small>
                    <button
                      className="text-link"
                      disabled={page + 1 >= pageCount}
                      onClick={() => setPage(page + 1)}
                    >
                      下一页
                    </button>
                  </div>
                )}
              </div>
            )}
            <Row title="表现元素">
              <Choice
                name="表现元素"
                value={def.element ?? ''}
                options={[['', '继承技能元素'], ...ELEMENT_LABELS]}
                onChange={(element) => patch({ element: (element || undefined) as Projectile['element'] })}
              />
            </Row>
            <h4>运动与接触</h4>
            <Fields
              skill={d.skill}
              fields={controls}
              data={def}
              onChange={(key, value) => {
                const next: Partial<Projectile> | undefined =
                  key === 'motion' ? changeMotion(def, value as Projectile['motion']) : { [key]: value }
                if (!next) return false
                if (key === 'motion' && value === 'wave' && ['orb', 'blade'].includes(appearance))
                  next.appearance = 'arc_ring'
                return patch(next)
              }}
            />
            {def.actions && (
              <button className="secondary open-shot-actions" onClick={() => editActions(true)}>
                编辑投射物动作 · {Object.keys(def.actions).length}
              </button>
            )}
            {def.motion === 'wave' && (
              <p className="note">
                接触只沿环带检测，扩散与回收各可命中同一目标一次。命中后伤害、减速等在技能里配置。
              </p>
            )}
          </section>
        </div>
      )}
      {(error || d.prototypeError) && (
        <div role="alert" className="catalog-error">
          {error || d.prototypeError}
        </div>
      )}
      <footer>
        <span className="catalog-target">
          {snapshot
            ? '应用后仅更新当前技能副本，需另存技能'
            : (dirty ? '尚未保存' : '独立资源') + ' · 不修改当前技能时间轴'}
        </span>
        <span className="spacer" />
        <button
          className="secondary"
          onClick={() => {
            if (ok()) onCancel()
          }}
        >
          取消
        </button>
        <button className="primary" onClick={save} disabled={!!d.prototypeError}>
          <Save size={15} />
          {snapshot ? '应用到当前技能' : '保存投射物'}
        </button>
      </footer>
    </>
  )
}
