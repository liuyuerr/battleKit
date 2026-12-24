import { useMemo, useRef, useState } from 'react'
import {
  BookOpenText,
  Check,
  CircleDot,
  Copy,
  Download,
  ExternalLink,
  Plus,
  Redo2,
  Trash2,
  Undo2,
  Upload,
  Zap,
} from 'lucide-react'
import { validateBuffLibrary } from '../../packages/compiler'
import { decodePayload } from '../../packages/runtime/codec'
import type { Buff, Skill } from '../../packages/schema/model'
import {
  conflicts,
  deleteBuff,
  editBuff,
  linked,
  publicFields,
  references,
  renameBuff,
  setReference,
  updateBuffs,
  type BuffLibrary,
} from './buffs'
import { BuffPreview, describeState } from './BuffPreview'
import { Combo } from './ComboPanel'
import { STORE, download, jsonFile, nameOf, unique, skillSearchName } from './doc'
import type { Desk } from './useDesk'
import { Fields, Row, TextBox, Tool } from './widgets'

const layers = ['duration', 'maxStacks', 'refresh', 'overflow']
const damage = ['interval', 'timing', 'dotPower', 'dotFlat', 'tickCue', 'fullPower', 'consumeOnFull']
const rates = ['moveRate', 'dealtRate', 'takenRate', 'healRate']
const sections = [
  [
    '状态属性',
    publicFields.filter((f) => !layers.includes(f.key) && !damage.includes(f.key) && !rates.includes(f.key)),
  ],
  ['时长与叠层', publicFields.filter((f) => layers.includes(f.key))],
  ['周期与结算', publicFields.filter((f) => damage.includes(f.key))],
  ['属性增减 · 每层比例', publicFields.filter((f) => rates.includes(f.key))],
] as const

function References({ d, id }: { d: Desk; id: string }) {
  const [query, search] = useState('')
  const users = d.list.filter((s) => linked(s, id))
  const rows = d.list
    .map((s) => ({
      skill: s,
      used: linked(s, id),
      own: s === d.skill,
      local: !!s.buffs?.[id] && !linked(s, id),
    }))
    .filter(({ skill: s }) => (s.name + ' ' + s.id).toLowerCase().includes(query.trim().toLowerCase()))
  rows.sort((a, b) => Number(b.own) - Number(a.own) || Number(b.used) - Number(a.used))
  return (
    <section className="buff-users">
      <h3>
        技能引用{' '}
        <small>
          {users.length} / {d.list.length}
        </small>
      </h3>
      <p className="note">修改会同步到所有引用技能。同名私有状态保持独立。</p>
      <input
        type="text"
        placeholder="查找技能"
        aria-label="查找引用技能"
        value={query}
        onChange={(e) => search(e.target.value)}
      />
      <div className="buff-user-list custom-scroll">
        {rows.map(({ skill: s, used, own, local }) => {
          const refs = used ? references(s, id) : []
          return (
            <div key={s.id} data-user={s.id} data-current={own}>
              <button
                className="buff-user-name"
                disabled={!used}
                aria-label={'查看「' + s.name + '」中的引用'}
                title={used ? '定位技能状态定义和引用事件' : s.id}
                onClick={() => {
                  d.dismiss()
                  d.changeSkill(s.id, () => d.seeResource({ type: 'buffs', id }))
                }}
              >
                <span>
                  {s.name}
                  {used && <ExternalLink size={11} />}
                </span>
                <small>
                  {own && '当前 · '}
                  {local ? '同名私有状态' : used ? refs.length + ' 个关联事件' : s.id}
                </small>
              </button>
              <button
                className="buff-link"
                aria-pressed={used}
                disabled={local}
                title={refs.length ? '请先处理引用事件 ' + refs.map(([k]) => k).join('、') : undefined}
                aria-label={(used ? '解除引用' : '引用') + '「' + s.name + '」'}
                onClick={() => d.editLibrary((book) => setReference(book, s.id, id, !used))}
              >
                {used ? (
                  '解除引用'
                ) : (
                  <>
                    <Plus size={12} />
                    引用
                  </>
                )}
              </button>
            </div>
          )
        })}
        {!rows.length && <p className="note">未找到匹配的技能</p>}
      </div>
    </section>
  )
}

function Definition({ d, id, select }: { d: Desk; id: string; select: (s: string) => void }) {
  return (
    <div className="buff-form custom-scroll">
      <BuffPreview d={d} id={id} />
      {sections.map(([title, fields], i) => (
        <section key={title}>
          <h3>{title}</h3>
          {!i && (
            <Row title="状态 ID" hint="修改 ID 时同步重命名引用和条件。">
              <TextBox
                name="公共 Buff ID"
                value={id}
                mono
                onChange={(name) => {
                  if (d.editLibrary((book) => renameBuff(book, id, name))) select(name)
                }}
              />
            </Row>
          )}
          <Fields
            skill={d.skill}
            data={d.buffLibrary[id]}
            fields={fields}
            onChange={(k, value) =>
              d.editLibrary((book) => editBuff(book, id, k, value), 'shared:' + id + ':' + k)
            }
          />
        </section>
      ))}
      <p className="note">
        周期时间以帧为单位，60 帧为 1 秒。结算命令会消耗指定层数，立即扣除其尚未触发的周期伤害。
      </p>
    </div>
  )
}

type Exclusive = { skill: Skill; id: string; def: Buff; key: string }

function exclusiveEntries(skills: Skill[], active: string) {
  const entries: Exclusive[] = []
  for (const skill of skills) {
    for (const [id, def] of Object.entries(skill.buffs ?? {})) {
      if (!linked(skill, id)) entries.push({ skill, id, def, key: skill.id + '/' + id })
    }
  }
  return entries.sort((a, b) => Number(b.skill.id === active) - Number(a.skill.id === active))
}

// Cross-skill inspection stays read-only here. Edits use the owner's normal
// save prompt and create a custom copy when the source is a built-in example.
function ExclusiveDetail({ d, entry }: { d: Desk; entry: Exclusive }) {
  const { skill, id, def } = entry
  const refs = references(skill, id)
  const prefix = 'buff.' + id + '.'
  const when: Record<string, string> = {
    applied: '施加后',
    tick: '周期',
    full: '满层',
    expire: '到期',
    remove: '移除后',
  }
  const limit = def.maxStacks ?? 3
  const triggers = refs.filter(([, s]) => !s.disabled && s.on === prefix + 'full')
  return (
    <>
      <div className="buff-edit">
        <div className="buff-head">
          <h3>{def.name}</h3>
          <code>{id}</code>
          <span className="spacer" />
          <small>技能专属</small>
        </div>
        <div className="buff-form custom-scroll buff-exclusive">
          <section>
            <h3>{skill.name}</h3>
            <p className="note">
              此状态由「{skill.name}」单独定义，只统计同一施法者通过这招施加的层数。修改它不会改变公共 Buff。
            </p>
            <div className="shared-note">
              <div>
                持续 {def.duration} 帧 · 上限 {limit} 层
                {def.interval ? ' · 每 ' + def.interval + ' 帧触发一次周期事件' : ''}
              </div>
              {triggers.length > 0 && (
                <div>
                  达到 {limit} 层时触发 {triggers.map(([, s]) => nameOf(s)).join('、')}。
                </div>
              )}
              {(def.kind !== 'mark' || def.dotPower || def.dotFlat || def.fullPower) && (
                <div>{describeState(def)}</div>
              )}
            </div>
            <button
              className="secondary compact"
              onClick={() => {
                d.dismiss()
                d.changeSkill(skill.id, () => d.seeResource({ type: 'buffs', id }))
              }}
            >
              <ExternalLink size={13} />
              查看技能内定义
            </button>
          </section>
          {skill.description && (
            <section>
              <h3>技能效果</h3>
              <p className="note">{skill.description}</p>
            </section>
          )}
          {skill.design && (
            <section>
              <h3>设计逻辑</h3>
              <p className="note">{skill.design}</p>
            </section>
          )}
        </div>
      </div>
      <section className="buff-users">
        <h3>
          关联事件 <small>{refs.length}</small>
        </h3>
        <div className="buff-items custom-scroll">
          {refs.map(([step, s]) => {
            const signal = s.on?.startsWith(prefix) ? when[s.on.slice(prefix.length)] : undefined
            const timing = signal ?? s.on ?? 'F' + (s.start ?? 0)
            return (
              <button
                key={step}
                title={'定位 ' + step}
                onClick={() => {
                  d.dismiss()
                  d.revealStep(skill.id, step)
                }}
              >
                <span>
                  <strong>{nameOf(s)}</strong>
                  <code>
                    {s.disabled ? '已停用 · ' : ''}
                    {timing} · {step}
                  </code>
                </span>
                <ExternalLink size={13} />
              </button>
            )
          })}
          {!refs.length && <p className="note">该状态还没有被技能事件使用。</p>}
        </div>
      </section>
    </>
  )
}

type Pending = { remove: string } | { updates: BuffLibrary }
export function BuffDesk({ d, initial, combo }: { d: Desk; initial?: string; combo?: boolean }) {
  const [review, showReview] = useState(!!combo)
  const [selected, pick] = useState(initial ?? 'burn')
  const [pending, ask] = useState<Pending>()
  const [query, search] = useState('')
  const input = useRef<HTMLInputElement>(null)
  const ids = Object.keys(d.buffLibrary)
  const exclusive = useMemo(() => exclusiveEntries(d.list, d.skill.id), [d.list, d.skill.id])
  const initialLocal = initial && d.skill.buffs?.[initial] && !linked(d.skill, initial)
  const [preferLocal, showLocal] = useState(!!initialLocal)
  const [selectedKey, setKey] = useState(initialLocal ? d.skill.id + '/' + initial : '')
  const term = query.trim().toLowerCase()
  const found = exclusive.filter(({ skill, id, def }) =>
    [skillSearchName(skill), skill.id, def.name, id, def.kind, def.kind === 'mark' ? '印记 烙印 标记' : '']
      .join(' ')
      .toLowerCase()
      .includes(term),
  )
  const changed = pending && 'updates' in pending ? conflicts(d.buffLibrary, pending.updates) : []
  const filtered = ids.filter((key) => {
    const b = d.buffLibrary[key]
    const terms = [
      key,
      b.name,
      b.tag,
      b.kind,
      b.category,
      b.element,
      key === 'bleed' ? '出血' : '',
      key === 'stun' ? '晕眩' : '',
      key === 'root' ? '束缚' : '',
      key === 'freeze' ? '冻结' : '',
    ]
    return terms.join(' ').toLowerCase().includes(term)
  })

  const local = term && (!found.length || !filtered.length) ? found.length > 0 : preferLocal
  const active = found.find((entry) => entry.key === selectedKey) ?? found[0]
  const id = filtered.includes(selected) ? selected : filtered[0]
  const current = d.buffLibrary[id]

  function select(next: string) {
    showLocal(false)
    pick(next)
    search('')
  }
  function create(copy = false) {
    const base = copy ? id.slice(0, 42) + '_copy' : 'shared'
    const key = unique(base, [...ids, ...d.list.flatMap((s) => Object.keys(s.buffs ?? {}))])
    const def: Buff = copy
      ? { ...current, name: current.name.slice(0, 42) + ' 副本' }
      : { name: '新公共状态', kind: 'mark', scope: 'caster', duration: 120, maxStacks: 1 }
    if (d.editLibrary((book) => updateBuffs(book, { [key]: def }))) select(key)
  }
  async function read(file?: File) {
    if (!file) return
    try {
      const raw = await decodePayload(await file.arrayBuffer())
      const data =
        raw && typeof raw === 'object' && 'name' in raw && typeof raw.name === 'string'
          ? { [file.name.replace(/(?:\.buff)?\.json$/i, '')]: raw }
          : raw
      validateBuffLibrary(data)
      if (!Object.keys(data).length) throw new Error('文件中没有公共 Buff')
      ask({ updates: data })
    } catch (err) {
      d.fail(err)
    }
  }
  function confirm() {
    if (!pending) return
    if ('remove' in pending) {
      if (!d.editLibrary((book) => deleteBuff(book, pending.remove))) return
      select(ids.find((k) => k !== pending.remove) ?? '')
    } else {
      if (!d.editLibrary((book) => updateBuffs(book, pending.updates))) return
      select(Object.keys(pending.updates)[0])
      d.notify('已导入 ' + Object.keys(pending.updates).length + ' 个公共 Buff', 'success')
    }
    showReview(false)
    ask(undefined)
  }
  function backup() {
    try {
      const raw = localStorage.getItem(STORE)
      if (!raw) throw new Error('未找到原始草稿')
      download('battlekit.draft.backup.json', new Blob([raw], { type: 'application/json' }))
    } catch (err) {
      d.fail(err)
    }
  }
  return (
    <>
      <div className="buff-tools">
        <div className="tabs">
          <button aria-pressed={!review} onClick={() => showReview(false)}>
            <BookOpenText size={14} />
            定义与引用
          </button>
          <button aria-pressed={review} onClick={() => showReview(true)}>
            <Zap size={14} />
            连招验证
          </button>
        </div>
        <span className="spacer" />
        {(!local || review) && (
          <>
            <Tool label="撤销修改" icon={Undo2} disabled={!d.canUndo} onClick={() => d.history(true)} />
            <Tool label="重做修改" icon={Redo2} disabled={!d.canRedo} onClick={() => d.history(false)} />
            <i className="divider" />
            <input
              hidden
              ref={input}
              aria-label="选择公共 Buff 文件"
              type="file"
              accept=".json,.gz"
              onChange={(e) => {
                void read(e.target.files?.[0])
                e.target.value = ''
              }}
            />
            <Tool label="导入 Buff JSON" icon={Upload} onClick={() => input.current?.click()}>
              <span>导入</span>
            </Tool>
            <Tool
              label="导出 Buff JSON"
              icon={Download}
              onClick={() => jsonFile('battlekit.buffs.json', d.buffLibrary)}
            >
              <span>导出 JSON</span>
            </Tool>
          </>
        )}
      </div>
      {pending && (
        <div className="buff-confirm" role="alert">
          <span>
            {'remove' in pending
              ? '删除公共 Buff「' + pending.remove + '」？'
              : '合并 ' +
                Object.keys(pending.updates).length +
                ' 个公共 Buff。' +
                (changed.length
                  ? '将覆盖 ' + changed.join('、') + ' 并同步所有引用技能。'
                  : '没有同名定义冲突。')}
          </span>
          <button className="secondary compact" onClick={() => ask(undefined)}>
            取消
          </button>
          <button className="primary compact" onClick={confirm}>
            {'remove' in pending ? '确认删除' : '确认导入'}
          </button>
        </div>
      )}
      {review ? (
        <Combo d={d} />
      ) : (
        <div className="buff-grid custom-scroll" inert={!!pending}>
          <section className="buff-rail">
            <div className="buff-line">
              <h3>状态清单</h3>
              <button className="text-link" aria-label="新增公共 Buff" onClick={() => create()}>
                <Plus size={13} />
                新增公共
              </button>
            </div>
            <input
              type="text"
              placeholder="状态名、ID 或专属技能"
              aria-label="查找公共 Buff"
              aria-description="同时搜索公共状态和技能专属状态"
              value={query}
              onChange={(e) => search(e.target.value)}
            />
            <div className="buff-scopes">
              <button
                aria-pressed={!local}
                onClick={() => {
                  showLocal(false)
                  if (!filtered.length) search('')
                }}
              >
                公共 <small>{filtered.length}</small>
              </button>
              <button
                aria-pressed={local}
                onClick={() => {
                  showLocal(true)
                  if (!found.length) search('')
                }}
              >
                技能专属 <small>{found.length}</small>
              </button>
            </div>
            <div className="buff-items custom-scroll" key={local ? 'local' : 'shared'}>
              {local
                ? found.map((entry) => (
                    <button
                      key={entry.key}
                      data-exclusive={entry.key}
                      aria-pressed={entry === active}
                      onClick={() => setKey(entry.key)}
                    >
                      <CircleDot size={15} />
                      <span>
                        <strong>{entry.def.name}</strong>
                        <code>{entry.skill.name}</code>
                      </span>
                      {entry.skill.id === d.skill.id && <small>当前</small>}
                    </button>
                  ))
                : filtered.map((key) => (
                    <button key={key} data-buff={key} aria-pressed={id === key} onClick={() => pick(key)}>
                      <CircleDot size={15} />
                      <span>
                        <strong>{d.buffLibrary[key].name}</strong>
                        <code>{key}</code>
                      </span>
                      <small title="引用技能数">{d.list.filter((s) => linked(s, key)).length}</small>
                    </button>
                  ))}
              {!(local ? found : filtered).length && <p className="note">没有匹配的状态</p>}
            </div>
          </section>
          {local && active ? (
            <ExclusiveDetail key={active.key} d={d} entry={active} />
          ) : !local && current ? (
            <>
              <div className="buff-edit">
                <div className="buff-head">
                  <h3>{current.name}</h3>
                  <span className="spacer" />
                  <Tool label="复制公共 Buff" icon={Copy} onClick={() => create(true)} />
                  <Tool
                    label="导出当前定义"
                    icon={Download}
                    onClick={() => jsonFile(id + '.buff.json', current)}
                  />
                  <Tool
                    label="删除公共 Buff"
                    icon={Trash2}
                    onClick={() => {
                      if (d.list.some((s) => linked(s, id)))
                        return d.notify('请先解除所有技能的引用', 'error')
                      ask({ remove: id })
                    }}
                  />
                </div>
                <Definition key={id} d={d} id={id} select={select} />
              </div>
              <References d={d} id={id} />
            </>
          ) : (
            <div className="empty">
              <BookOpenText size={24} />
              <p>{term ? '未找到相关状态' : local ? '当前技能库没有专属状态' : '还没有公共定义'}</p>
              {term ? (
                <button className="secondary" onClick={() => search('')}>
                  清空搜索
                </button>
              ) : (
                !local && (
                  <button className="primary" onClick={() => create()}>
                    新增公共 Buff
                  </button>
                )
              )}
            </div>
          )}
        </div>
      )}
      <footer>
        {d.persisted ? (
          <span className="buff-saved">
            <Check size={13} /> 已保存至本地
          </span>
        ) : d.locked ? (
          <button className="text-link" onClick={backup}>
            保存已暂停 · 下载原始草稿
          </button>
        ) : d.dirty ? (
          <button className="primary compact" onClick={d.save}>
            保存
          </button>
        ) : (
          <span className="note">
            {local && !review ? '专属状态随所属技能保存与导出' : '公共定义由引用技能共享'}
          </span>
        )}
        <span className="spacer" />
        <button className="secondary compact" onClick={d.dismiss}>
          完成
        </button>
      </footer>
    </>
  )
}
