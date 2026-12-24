import { useMemo, useState, useRef, useEffect } from 'react'
import { Download, ExternalLink, Orbit, Plus, Send, Upload, Copy, Trash2, PenLine } from 'lucide-react'
import type { Desk } from './useDesk'
import { issueText, jsonFile, unique } from './doc'
import type { Projectile } from '../../packages/schema/model'
import { projectilesIn, assignProjectile, motionNames, type ProjectileEntry } from './assetIndex'
import { AssetPreview } from './AssetPreview'
import { CopyAsset, CatalogSearch } from './CatalogParts'
import { Tool } from './widgets'
import { parseProjectileFile, SHELF_BYTES } from './projectileBank'
import { ProjectileForm, type ShotDraft } from './ProjectileForm'
import { ShotFigure } from './ShotFigure'

function identity(item: ProjectileEntry) {
  return item.id + '|' + (item.registered ? '' : item.owners[0]?.skill.id)
}
function nameMotion(def: Projectile) {
  return def.motion === 'line' && def.speed === 0
    ? '定点'
    : def.motion === 'wave'
      ? { return: '扩散后回收', out: '向外扩散', in: '向内收缩' }[def.waveMode ?? 'return']
      : motionNames[def.motion]
}
export function ProjectileDesk({ d }: { d: Desk }) {
  const dialog = d.dialog?.kind === 'projectiles' ? d.dialog : undefined
  const custom = d.customPrototypes
  const bank = useMemo(() => projectilesIn(d.list, d.prototypes), [d.list, d.prototypes])
  const ids = bank.map((s) => s.id)
  const mine = (r: ProjectileEntry) => r.owners.some((o) => o.skill === d.skill)
  const standalone = (r: ProjectileEntry) => !!r.registered && Object.hasOwn(custom, r.id)
  const origin = (r: ProjectileEntry) => (standalone(r) ? '自定义' : r.registered ? '内置' : '技能内')
  const file = useRef<HTMLInputElement>(null)
  const listRef = useRef<HTMLDivElement>(null)
  const [group, filter] = useState('全部')
  const [query, search] = useState('')
  const [error, fail] = useState('')
  const [note, message] = useState('')
  const [chosen, choose] = useState(() => {
    const row =
      bank.find((s) => s.id === dialog?.id && (dialog?.replace ? mine(s) : s.registered)) ??
      bank.find((s) => mine(s) && s.id === d.skill.steps[d.selection[0]]?.projectile) ??
      bank.find(mine)
    return row ? identity(row) : ''
  })
  function blank(): ShotDraft {
    const appearance = dialog?.appearance
    const wave = appearance === 'arc_ring'
    return {
      id: unique('shot', ids),
      def: {
        name: '新投射物',
        motion: wave ? 'wave' : 'line',
        lifetime: wave ? 96 : 75,
        appearance: appearance ?? 'orb',
        ...(wave ? { radius: 0.14 } : {}),
      },
    }
  }
  const [draft, setDraft] = useState<ShotDraft | undefined>(() =>
    dialog?.snapshot && dialog.id && d.skill.projectiles?.[dialog.id]?.actions
      ? { id: dialog.id, def: d.skill.projectiles[dialog.id], actions: true, snapshot: true }
      : dialog?.appearance || dialog?.create
        ? blank()
        : undefined,
  )
  const unused = bank.filter((s) => !s.uses),
    local = bank.filter(mine),
    owned = bank.filter(standalone)
  const list = (
    group === '自定义' ? owned : group === '当前技能' ? local : group === '未发射' ? unused : bank
  ).filter((item) =>
    [
      item.id,
      item.def.name,
      item.def.appearance,
      item.def.motion,
      origin(item),
      motionNames[item.def.motion],
      nameMotion(item.def),
      ...Object.values(item.def.actions ?? {}).map((a) => a.name),
      ...item.owners.flatMap((o) => [o.skill.name, o.skill.id]),
    ]
      .join(' ')
      .toLowerCase()
      .includes(query.trim().toLowerCase()),
  )
  const item = list.find((s) => identity(s) === chosen) ?? list[0]
  const def = item?.def
  const loaded = item?.owners.find((o) => o.skill === d.skill)
  const linked = item?.owners.filter((o) => d.shotLinks[o.skill.id]?.includes(item.id)) ?? []
  const skills = new Set(bank.flatMap((r) => r.owners.map((o) => o.skill.id)))
  useEffect(() => {
    if (!draft) listRef.current?.querySelector('[aria-pressed=true]')?.scrollIntoView({ block: 'nearest' })
  }, [chosen, draft, group])
  if (draft)
    return (
      <ProjectileForm
        d={d}
        initial={draft}
        onCancel={() => {
          if (draft.snapshot) {
            d.canCloseShots.current = null
            d.dismiss()
          } else setDraft(undefined)
        }}
        onSaved={(id) => {
          setDraft(undefined)
          show(id, '已保存独立投射物 · ' + id)
        }}
      />
    )
  function show(id: string, note: string) {
    search('')
    filter('全部')
    fail('')
    choose(id + '|')
    message(note)
  }
  function definition(skillId: string, id: string) {
    d.dismiss()
    d.changeSkill(skillId, () => d.seeResource({ type: 'projectiles', id }))
  }
  function apply(id: string, def: Projectile, insert = false) {
    let result: ReturnType<typeof assignProjectile> | undefined
    const replace = insert && dialog?.replace
    if (
      !d.edit(
        (s) => {
          result = assignProjectile(s, { id, def }, insert && !replace ? d.actionFrame : undefined)
          if (replace) {
            const step = s.steps[replace]
            if (step?.op !== 'SpawnProjectile') throw new Error('原发射事件不存在')
            step.projectile = result.id
          }
        },
        '',
        standalone(item) ? id : undefined,
      )
    ) {
      fail('无法引用，请检查未应用的草稿、投射物时间点和监听事件。')
      return
    }
    d.dismiss()
    if (replace) d.select([replace], true)
    else if (result?.launch) d.select([result.launch], true)
    else d.seeResource({ type: 'projectiles', id: result!.id })
    if (result?.id !== id) d.notify('同名定义不同，已复制为私有定义 ' + result?.id)
  }
  function erase() {
    const next = { ...custom }
    delete next[item.id]
    try {
      if (linked.length) throw new Error('请先解除「' + linked[0].skill.name + '」的链接并保存技能')
      if (!window.confirm('删除独立投射物「' + item.def.name + '」？')) return
      d.replacePrototypes(next)
      show('', '已删除独立投射物')
    } catch (e) {
      fail(issueText(e))
    }
  }
  async function read(f: File) {
    try {
      fail('')
      message('')
      if (f.size > SHELF_BYTES) throw new Error('投射物库文件不能超过 2 MiB')
      const entries = Object.entries(parseProjectileFile(JSON.parse(await f.text())))
      const [key, definition] = entries[0]
      if (entries.length === 1) {
        setDraft({ id: unique(key, ids), def: definition })
        return
      }
      const next = { ...custom },
        names = [...ids]
      let changed = 0
      for (const [base, def] of entries) {
        const id = unique(base, names)
        if (id !== base) changed++
        names.push(id)
        next[id] = def
      }
      if (
        !window.confirm(
          '导入 ' + entries.length + ' 个独立定义。' + changed + ' 个同名 ID 将自动改名，已有数据保持不变。',
        )
      )
        return
      d.replacePrototypes(next)
      show(names[ids.length], '已导入 ' + entries.length + ' 个独立投射物')
    } catch (err) {
      fail(issueText(err))
    }
  }
  return (
    <>
      <div className="catalog-bar">
        <span>
          <strong>{bank.length}</strong> 个定义 · {skills.size} 个技能 ·{' '}
          {bank.reduce((sum, it) => sum + it.uses, 0)} 个引用
        </span>
        <div className="spacer" />
        <input
          type="file"
          ref={file}
          hidden
          accept=".json"
          aria-label="选择投射物文件"
          onChange={(e) => {
            const f = e.currentTarget.files?.[0]
            e.currentTarget.value = ''
            if (f) void read(f)
          }}
        />

        <button className="header-btn" onClick={() => file.current?.click()}>
          <Upload size={14} />
          导入定义
        </button>
        {owned.length > 0 && (
          <button className="header-btn" onClick={() => jsonFile('projectiles.json', custom)}>
            <Download size={14} />
            导出自定义库
          </button>
        )}
        <button className="primary" onClick={() => setDraft(blank())}>
          <Plus size={14} />
          新建投射物
        </button>
      </div>
      {d.prototypeError || error ? (
        <div className="catalog-error" role="alert">
          {d.prototypeError || error}
        </div>
      ) : note ? (
        <p role="status" className="shelf-tip">
          {note}
        </p>
      ) : null}
      <div className="catalog-layout">
        <aside className="catalog-sidebar">
          <CatalogSearch
            title="投射物"
            query={query}
            onQuery={search}
            group={group}
            onGroup={filter}
            groups={[
              ['全部', bank.length],
              ['自定义', owned.length],
              ['当前技能', local.length],
              ['未发射', unused.length],
            ]}
          />
          <div className="catalog-list custom-scroll" ref={listRef}>
            {list.map((row) => (
              <button
                key={identity(row)}
                data-shot={row.id}
                onClick={() => {
                  choose(identity(row))
                  fail('')
                  message('')
                }}
                aria-pressed={row === item}
              >
                <AssetPreview
                  id={row.def.appearance ?? 'blade'}
                  def={row.def}
                  element={row.owners[0]?.skill.element}
                  appearance
                  thumb
                />
                <span>
                  <b>
                    {row.def.name}
                    {row.conflict && <em>同名</em>}
                  </b>
                  <code>{row.id}</code>
                </span>
                <small>
                  {origin(row)}
                  <br />
                  {row.uses} 引用
                </small>
              </button>
            ))}
            {!list.length && <p className="note">没有匹配的投射物</p>}
          </div>
        </aside>
        {item ? (
          <div className="catalog-detail custom-scroll" key={identity(item)}>
            <div className="catalog-heading">
              <div>
                <h3>
                  {def.name} <small>{origin(item)}</small>
                </h3>
                <code>{item.id}</code>
              </div>
              {standalone(item) && (
                <>
                  <button
                    className="secondary"
                    onClick={() => setDraft({ id: item.id, def, original: item.id })}
                  >
                    <PenLine size={14} />
                    编辑投射物
                  </button>
                  <Tool icon={Trash2} label="删除独立投射物" onClick={erase} />
                </>
              )}
              <button
                className="header-btn"
                onClick={() => setDraft({ id: unique(item.id.slice(0, 88) + '_copy', ids), def })}
              >
                <Copy size={14} />
                另存为独立投射物
              </button>
              <CopyAsset id={item.id} d={d} />
              <Tool
                icon={Download}
                label="导出投射物定义"
                onClick={() =>
                  jsonFile(item.id.replace(/[^\w\u3400-\u9fff-]/gu, '_') + '.projectile.json', {
                    id: item.id,
                    definition: def,
                  })
                }
              />
            </div>
            <div className="shot-summary">
              <ShotFigure def={def} />
              <dl>
                <dt>轨迹</dt>
                <dd>{nameMotion(def)}</dd>
                {def.motion === 'wave' && (
                  <>
                    <dt>半径</dt>
                    <dd>
                      {def.waveStart ?? 0} ～ {def.waveEnd ?? 4.5} m
                    </dd>
                    <dt>中心</dt>
                    <dd>{def.followCenter === false ? '生成时固定' : '跟随原点'}</dd>
                  </>
                )}
                {(def.motion === 'line' || def.motion === 'homing') && (
                  <>
                    <dt>速度</dt>
                    <dd>{def.speed ?? 9} m/s</dd>
                  </>
                )}
                {def.motion === 'orbit' && (
                  <>
                    <dt>环绕</dt>
                    <dd>
                      {def.orbitRadius ?? 2} m · {def.degreesPerSecond ?? 240}°/s
                    </dd>
                  </>
                )}
                <dt>生存</dt>
                <dd>{def.lifetime} 帧</dd>
                <dt>外观</dt>
                <dd>{def.appearance ?? 'blade'}</dd>
                <dt>接触</dt>
                <dd>
                  {def.contact === false
                    ? '关闭'
                    : (def.motion === 'wave' ? '环带半宽 ' : '半径 ') + (def.radius ?? 0.32) + ' m'}
                </dd>
                <dt>取消后</dt>
                <dd>
                  {def.onCancel === 'destroy'
                    ? '销毁'
                    : def.onCancel === 'keep'
                      ? '保留'
                      : def.onInterrupt === 'destroy'
                        ? '随打断销毁'
                        : '随打断保留'}
                </dd>
                <dt>打断后</dt>
                <dd>{def.onInterrupt === 'destroy' ? '销毁' : '保留'}</dd>
              </dl>
            </div>
            {def.actions && (
              <div className="catalog-frames action-overview">
                <div className="spread">
                  <h4>独立动作 · {Object.keys(def.actions).length}</h4>
                  <button
                    className="secondary"
                    onClick={() =>
                      setDraft(
                        standalone(item)
                          ? { id: item.id, def, original: item.id, actions: true }
                          : { id: unique(item.id.slice(0, 88) + '_copy', ids), def, actions: true },
                      )
                    }
                  >
                    <PenLine size={14} />
                    {standalone(item) ? '编辑动作' : '复制并编辑动作'}
                  </button>
                </div>
                <p>
                  {Object.entries(def.actions).map(([k, a]) => (
                    <span key={k} title={k}>
                      {def.startAction === k ? '起始 · ' : ''}
                      {a.name} <code>{a.duration}f</code>
                    </span>
                  ))}
                </p>
              </div>
            )}
            {!!Object.keys(def.timeline ?? {}).length && (
              <div className="catalog-frames">
                <h4>投射物时间轴</h4>
                {Object.entries(def.timeline ?? {})
                  .sort((a, b) => a[1].start - b[1].start)
                  .map(([key, m]) => (
                    <div key={key}>
                      <code>F{m.start}</code>
                      <span>{m.label ?? key}</span>
                      <small>{(m.repeat ?? 1) > 1 ? '每 ' + m.every + ' 帧 × ' + m.repeat : '一次'}</small>
                    </div>
                  ))}
              </div>
            )}
            {item.conflict && (
              <p className="catalog-warning">其他技能有同 ID 的不同配置。复制时会自动避开同名定义。</p>
            )}
            <section className="catalog-links shot-owners">
              <h4>
                所属技能与引用 <small>{item.owners.length}</small>
              </h4>
              {item.owners.map(({ skill, events }) => (
                <div className="shot-owner" key={skill.id}>
                  <button className="owner-row" onClick={() => definition(skill.id, item.id)}>
                    <strong>{skill.name}</strong>
                    <span>{d.shotLinks[skill.id]?.includes(item.id) ? '已链接 · ' : ''}编辑定义</span>
                    <ExternalLink size={13} />
                  </button>
                  {events.map((id) => (
                    <button
                      key={id}
                      onClick={() => {
                        d.dismiss()
                        d.revealStep(skill.id, id)
                      }}
                    >
                      <code>{id}</code>
                      <span>
                        {skill.steps[id].label ?? id}
                        {skill.steps[id].disabled ? ' · 已禁用' : ''}
                      </span>
                      <ExternalLink size={12} />
                    </button>
                  ))}
                  {!events.length && <small>未被发射事件引用</small>}
                </div>
              ))}
            </section>
            <details className="catalog-json">
              <summary>完整定义 JSON</summary>
              <pre>{JSON.stringify(def, null, 2)}</pre>
            </details>
            <p className="note">
              {standalone(item)
                ? '此投射物独立保存。修改会同步已链接的技能，单独编辑技能内定义会解除链接。'
                : item.registered
                  ? '内置定义只读，可另存后编辑。'
                  : '此定义属于技能，另存到库后可独立编辑。'}
              {def.actions
                ? '动作自行索敌与判定。技能只需发射，时长为各段上限。'
                : '发射位置、命中和时间点触发的行为由技能配置。'}
            </p>
          </div>
        ) : (
          <div className="empty">
            <Orbit />
            <p>选择或新建投射物</p>
          </div>
        )}
      </div>
      <footer>
        <span className="catalog-target">当前技能 · {d.skill.name}</span>
        <span className="spacer" />
        {loaded ? (
          <button className="secondary" onClick={() => definition(d.skill.id, item.id)}>
            编辑当前定义
          </button>
        ) : (
          <button className="secondary" disabled={!item} onClick={() => apply(item.id, def)}>
            {standalone(item) ? '链接到当前技能' : '复制到当前技能'}
          </button>
        )}
        <button className="primary" disabled={!item} onClick={() => apply(item.id, def, true)}>
          <Send size={14} />
          {dialog?.replace ? '替换当前发射' : '插入发射事件'}
        </button>
      </footer>
    </>
  )
}
