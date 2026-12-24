import { useMemo, useRef, useState } from 'react'
import {
  Braces,
  NotebookText,
  ChartNoAxesGantt,
  Check,
  CircleAlert,
  Copy,
  CornerDownRight,
  Download,
  FileVideo,
  GitBranch,
  Plus,
  Search,
  Sparkles,
  SquareTerminal,
} from 'lucide-react'
import { nameOf, asFrames, jsonFile, signalText, validateJson } from './doc'
import type { Desk } from './useDesk'
import { LinkRow, Tool } from './widgets'
import { CATALOG, isExtension } from '../../packages/schema/catalog'
import { changes } from '../../packages/ai-tools/patch'
import type { Trace, TraceKind } from '../../packages/runtime'
import type { Step } from '../../packages/schema/model'
import Timeline from './timeline'
import Video from './video'
import Design from './Design'

const tabs = [
  ['timeline', '时间轴', ChartNoAxesGantt],
  ['design', '技能设计', NotebookText],
  ['logic', '触发逻辑', GitBranch],
  ['log', '战斗日志', SquareTerminal],
  ['code', 'JSON', Braces],
  ['video', '视频参考', FileVideo],
] as const
export function Workbench({ d }: { d: Desk }) {
  const listeners = Object.values(d.skill.steps).filter((a) => a.on).length
  return (
    <div className="bench">
      <div className="bench-nav tabs">
        {tabs.map(([id, label, Icon]) => (
          <button key={id} aria-pressed={d.tab === id} onClick={() => d.setTab(id)} title={label}>
            <Icon size={15} />
            {label}
            {id === 'logic' && listeners > 0 ? (
              <small>{listeners}</small>
            ) : id === 'code' && d.jsonDraft !== null ? (
              <em />
            ) : null}
          </button>
        ))}
        <span className="spacer" />
        <button
          className="brief"
          title="给 AI 准备技能描述和当前配置"
          onClick={() => d.open({ kind: 'assistant' })}
        >
          <Sparkles size={14} />
          <span>AI 上下文</span>
        </button>
      </div>
      <div className="bench-area">
        {d.tab === 'timeline' && (
          <Timeline
            key={d.skill.id}
            items={d.timelineItems}
            duration={d.skill.duration}
            frame={d.timelineFrame}
            clock={d.rehearsal.clock}
            worldFrame={d.frame}
            onTicks={(id, ticks) => d.patchStep(id, { ticks }, 'ticks')}
            tail={d.rehearsal.tail}
            selection={d.selection}
            onSelect={(ids) => d.select(ids, true)}
            onSeek={d.seekAction}
            onSeekWorld={d.seek}
            onResult={(item) => {
              if (item.buff && d.skill.buffs?.[item.buff])
                d.seeResource({ type: 'buffs', id: item.buff, focus: 'dotPower' })
              else if (item.owner && d.skill.steps[item.owner]) d.select([item.owner], true)
              if (item.worldFrame !== undefined) d.seek(item.worldFrame)
            }}
            onChange={(patches) =>
              d.edit((s) => {
                for (const p of patches) {
                  s.steps[p.id].start = p.start
                  s.steps[p.id].endExclusive = p.endExclusive
                }
              })
            }
            onAdd={d.add}
            onDelete={() => d.remove()}
            onCopy={() => d.copy()}
            onPaste={d.paste}
            onToggle={d.toggle}
            onDuration={d.length}
          />
        )}
        {d.tab === 'design' && <Design key={d.skill.id} d={d} />}
        {d.tab === 'logic' && <Logic d={d} />}
        {d.tab === 'code' && <Code d={d} />}
        {d.tab === 'log' && <Log d={d} />}
        <Video d={d} />
      </div>
    </div>
  )
}
function Logic({ d }: { d: Desk }) {
  const [search, setSearch] = useState('')
  const roots = Object.entries(d.skill.steps),
    groups = new Map<string, [string, Step][]>()
  for (const [id, a] of roots)
    if (a.on) {
      const current = groups.get(a.on) ?? []
      current.push([id, a])
      groups.set(a.on, current)
    }
  const lower = search.trim().toLowerCase()
  const match = (s: string) => s.toLowerCase().includes(lower)
  const visible = [...groups].filter(
    ([sig, items]) =>
      match(sig + ' ' + signalText(d.skill, sig)) ||
      items.some(([id, s]) => match(id + ' ' + nameOf(s) + ' ' + s.op)),
  )
  return (
    <div className="stack">
      <div className="bench-bar">
        <div className="input-icon">
          <Search size={13} />
          <input
            type="search"
            aria-label="搜索触发事件"
            placeholder="搜索事件或信号"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
        </div>
        <span className="spacer" />
        <span className="muted">{groups.size} 组监听</span>
        <button
          className="secondary compact"
          onClick={() =>
            d.add(
              undefined,
              d.frame,
              roots.find(([, a]) => CATALOG[a.op].signals.includes('hit'))?.[0]?.concat('.hit') ??
                'combat.incoming',
            )
          }
        >
          <Plus size={14} />
          添加触发
        </button>
      </div>
      <div className="logic-list custom-scroll">
        {!visible.length && (
          <div className="empty">
            <GitBranch size={24} />
            <p>{search ? '没有匹配项' : '选择判定事件，用「关联事件」添加命中后的响应。'}</p>
          </div>
        )}
        {visible.map(([sig, items]) => {
          const root = sig.split('.')[0],
            s = d.skill.steps[root],
            r = signalText(d.skill, sig)
          return (
            <div className="logic-row" key={sig}>
              <div className="logic-from">
                <button
                  title={sig}
                  disabled={!s && !sig.startsWith('buff.')}
                  onClick={() =>
                    s ? d.jump(root, true) : d.seeResource({ type: 'buffs', id: sig.split('.')[1] })
                  }
                >
                  <strong>{r}</strong>
                  <code>{sig}</code>
                </button>
                <Tool
                  icon={Plus}
                  label={'为 ' + r + ' 添加事件'}
                  size={14}
                  onClick={() => d.add(undefined, d.frame, sig)}
                />
              </div>
              <CornerDownRight size={16} />
              <div className="logic-targets">
                {items
                  .sort((a, b) => (a[1].order ?? 0) - (b[1].order ?? 0) || a[0].localeCompare(b[0]))
                  .map(([id, a]) => (
                    <LinkRow
                      key={id}
                      id={id}
                      step={a}
                      selected={d.selection.includes(id)}
                      onClick={() => d.jump(id, true)}
                    />
                  ))}
              </div>
            </div>
          )
        })}
      </div>
    </div>
  )
}
const label: Record<TraceKind, string> = {
  cast: '施放',
  finish: '结束',
  interrupt: '中断',
  hit: '命中',
  damage: '伤害',
  heal: '治疗',
  blocked: '抵挡',
  death: '击倒',
  shield: '护盾',
  add: '添加状态',
  remove: '移除状态',
  expire: '状态结束',
  tick: '周期',
  settle: '提前结算',
  move: '移动',
  spawn: '发射',
  projectileEnd: '投射结束',
  projectileAction: '投射动作',
  point: '记录位置',
  targets: '目标列表',
  input: '输入成功',
  miss: '错过输入',
  signal: '信号',
  branch: '阶段切换',
  cue: '表现',
  warn: '警告',
  counter: '计数',
  knockback: '击退',
}
function details(t: Trace, step?: Step) {
  if (t.kind === 'cue' && t.cueX !== undefined && t.cueZ !== undefined)
    return (
      <>
        {t.note}{' '}
        <span className="cue-position" title={`播放位置（世界坐标） X ${t.cueX} Z ${t.cueZ} m`}>
          X {+t.cueX.toFixed(2)} Z {+t.cueZ.toFixed(2)} m
        </span>
      </>
    )
  if (t.kind === 'interrupt')
    return (
      (t.reason === 'hit'
        ? '受击打断'
        : t.reason === 'move'
          ? '移动收招'
          : t.reason === 'skill'
            ? '主动换招'
            : t.reason === 'death'
              ? '死亡打断'
              : '强制打断') +
      ' · ' +
      t.note
    )
  if (t.kind === 'blocked' && t.reason === 'control_immune')
    return '霸体免控' + (step ? ' · ' + nameOf(step) : '')
  if (t.kind === 'signal' && step && isExtension(step.op)) return nameOf(step) + ' · ' + t.note
  if (t.kind === 'projectileAction') return t.note + ' · 上限 ' + t.amount + ' 帧'
  if (t.kind === 'projectileEnd' && t.shot) return t.note + ' · ' + t.amount + ' 次命中'
  if (t.kind === 'targets') return t.note + ' · ' + (t.targets?.join(' → ') || '空列表')
  if (t.kind === 'settle') return (t.buff ?? t.note) + ' · 结算 ' + t.amount
  if (t.kind === 'remove' && t.reason) return t.note + ' · ' + t.reason
  if (t.kind === 'damage')
    return (
      (t.step === 'incoming' && t.caster >= 100 ? '敌方来袭 · ' : '') + '−' + t.amount + ' HP · 剩余 ' + t.hp
    )
  if (t.kind === 'add') return t.note + ' × ' + t.amount
  if (t.kind === 'spawn') return t.note + ' × ' + t.amount
  if (t.kind === 'move' || t.kind === 'knockback') return t.note + ' ' + t.amount + 'm'
  return t.note + (t.amount ? ' ' + t.amount : '')
}
const filters = [
  ['all', '全部'],
  ['hit', '命中 / 伤害'],
  ['buff', '状态'],
  ['other', '其他'],
] as const
function group(t: Trace) {
  return ['hit', 'damage', 'blocked', 'death', 'shield', 'heal'].includes(t.kind)
    ? 'hit'
    : ['add', 'remove', 'expire', 'tick', 'settle'].includes(t.kind)
      ? 'buff'
      : 'other'
}
function Log({ d }: { d: Desk }) {
  const [filter, setFilter] = useState('all')
  const all = d.world.traces,
    entries = filter === 'all' ? all : all.filter((e) => group(e) === filter)
  return (
    <div className="stack">
      <div className="bench-bar">
        {filters.map(([k, s]) => (
          <button key={k} aria-pressed={filter === k} onClick={() => setFilter(k)}>
            {s}
          </button>
        ))}
        <span className="spacer" />
        <span className="muted">{entries.length} 条</span>
        <Tool
          label="导出当前战斗日志"
          icon={Download}
          onClick={() =>
            jsonFile(d.skill.id + '.trace.json', {
              skill: d.skill.id,
              until: d.frame,
              drill: d.drill,
              summary: d.preview.summary(),
              events: all,
            })
          }
        />
      </div>
      <div className="log-list custom-scroll">
        <div className="log-head">
          <span>世界 / 动作</span>
          <span>类别</span>
          <span>事件 ID</span>
          <span>对象</span>
          <span>结果</span>
        </div>
        {!entries.length && (
          <div className="empty">
            <p>到当前世界帧还没有匹配的事件</p>
          </div>
        )}
        {entries
          .slice(-260)
          .reverse()
          .map((t) => (
            <button
              key={t.seq}
              className={'trace t-' + t.kind}
              data-reason={t.reason}
              title="回到此世界帧"
              onClick={() => {
                d.seek(t.t)
                if (t.buff && d.skill.buffs?.[t.buff] && (t.reason === 'tick' || !d.skill.steps[t.step]))
                  d.seeResource({
                    type: 'buffs',
                    id: t.buff,
                    focus: t.reason === 'tick' ? 'dotPower' : undefined,
                  })
                else if (t.launcher && d.skill.steps[t.launcher]) d.select([t.launcher], true)
                else if (d.skill.steps[t.step]) d.select([t.step], true)
              }}
            >
              <code>
                {asFrames(t.t)} /{' '}
                {d.rehearsal.finishedAt !== undefined && t.t >= d.rehearsal.finishedAt
                  ? '—'
                  : asFrames(t.frame)}
              </code>
              <strong>
                {t.kind === 'blocked' && t.reason === 'control_immune' ? '免控' : label[t.kind]}
              </strong>
              <code title={t.step}>{t.action ? t.action + ' · F' + t.localFrame : t.step || '—'}</code>
              <span>
                {t.kind === 'targets'
                  ? t.amount + ' 人'
                  : t.target >= 100
                    ? '目标 ' + (t.target - 99)
                    : '主角'}
              </span>
              <span>{details(t, d.skill.steps[t.step])}</span>
            </button>
          ))}
        {entries.length > 260 && <p className="note">显示最近 260 条，可导出当前日志缓冲区。</p>}
      </div>
    </div>
  )
}
export async function copyText(text: string) {
  try {
    await navigator.clipboard.writeText(text)
    return true
  } catch {
    const el = document.createElement('textarea')
    el.style.cssText = 'position:fixed;top:-80px;left:0;opacity:0'
    document.body.appendChild(el)
    el.value = text
    el.select()
    try {
      return document.execCommand('copy')
    } finally {
      el.remove()
    }
  }
}
function Code({ d }: { d: Desk }) {
  const source = useMemo(() => JSON.stringify(d.skill, null, 2), [d.skill])
  const raw = d.jsonDraft ?? source
  const area = useRef<HTMLTextAreaElement>(null),
    lines = useRef<HTMLPreElement>(null)
  const parsed = useMemo(
    () => validateJson(raw, d.skill, d.buffLibrary, d.prototypes),
    [raw, d.skill, d.buffLibrary, d.prototypes],
  )
  const edits = useMemo(() => (parsed.data ? changes(d.skill, parsed.data) : []), [parsed, d.skill])
  const invalid = parsed.errors.length > 0,
    warning = parsed.warnings.length > 0
  const issue = parsed.errors[0] ?? parsed.warnings[0]
  const active = d.jsonDraft !== null
  function apply() {
    if (parsed.data) d.applyJson(parsed.data)
  }
  return (
    <div className="stack json-panel">
      <div className="bench-bar">
        <span className={invalid ? 'error' : warning ? 'warning' : 'good'}>
          {invalid || warning ? <CircleAlert size={14} /> : <Check size={15} />}
          {invalid ? '有错误' : warning ? '有提示' : '校验通过'}
        </span>
        <span className="spacer" />
        <button
          title="可将完整 JSON 或补丁数组粘贴到此处"
          disabled={active}
          onClick={() =>
            d.setJsonDraft(
              JSON.stringify(
                [
                  { op: 'test', path: '/id', value: d.skill.id },
                  { op: 'replace', path: '/name', value: d.skill.name },
                ],
                null,
                2,
              ),
            )
          }
        >
          补丁模板
        </button>
        <Tool
          icon={Copy}
          label="复制当前 JSON"
          onClick={async () => {
            if (await copyText(raw)) d.notify('JSON 已复制', 'success')
            else {
              area.current?.focus()
              area.current?.select()
              d.notify('请按 Ctrl+C 复制所选内容')
            }
          }}
        />
        <button onClick={() => d.setJsonDraft(null)} disabled={!active}>
          还原
        </button>
        <button className="primary compact" disabled={!active || invalid} onClick={apply}>
          应用 JSON
        </button>
      </div>
      {issue && (
        <div className="code-error" title={[...parsed.errors, ...parsed.warnings].join('\n')}>
          {issue}
        </div>
      )}
      {edits.length > 0 && (
        <div className="patch-preview" title={edits.map((e) => e.op + ' ' + e.path).join('\n')}>
          待应用 {edits.length} 处　
          {edits
            .slice(0, 3)
            .map((e) => e.path)
            .join('　')}
        </div>
      )}
      <div className="source-code">
        <pre ref={lines} aria-hidden>
          {raw
            .split('\n')
            .map((_, i) => String(i + 1))
            .join('\n')}
        </pre>
        <textarea
          spellCheck={false}
          autoCapitalize="off"
          autoCorrect="off"
          aria-label="技能 JSON 源码"
          value={raw}
          ref={area}
          wrap="off"
          onFocus={() => d.setPlaying(false)}
          onScroll={(e) => {
            if (lines.current) lines.current.scrollTop = e.currentTarget.scrollTop
          }}
          onKeyDown={(e) => {
            if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) {
              e.preventDefault()
              apply()
            }
          }}
          onChange={(e) => d.setJsonDraft(e.target.value === source ? null : e.target.value)}
        />
      </div>
    </div>
  )
}
