import { useMemo, useState } from 'react'
import { Download, RotateCcw } from 'lucide-react'
import type { Trace } from '../../packages/runtime'
import { comboDefaults, comboIds, reasonName, trialCombo } from './combo'
import { jsonFile, issueText } from './doc'
import type { Desk } from './useDesk'
import { Choice, NumberBox, Tool } from './widgets'
import { trainingLabel } from './training'

function eventName(t: Trace) {
  if (t.kind === 'damage') return reasonName(t.reason) || '直接伤害'
  if (t.kind === 'remove') return '移除 ' + t.amount + ' 层'
  if (t.kind === 'expire') return '到期'
  if (t.kind === 'tick') return '周期触发'
  if (t.kind === 'add') return '施加状态'
  return t.note
}

export function Combo({ d }: { d: Desk }) {
  const [ids, setIds] = useState(comboIds)
  const [params, setParams] = useState(comboDefaults)
  const [revision, rerun] = useState(0)
  const { armor, multiplier } = d.drill
  const ruleName = trainingLabel(d.drill)
  const choices = d.list.map((s) => [s.id, s.name] as const)
  const result = useMemo(() => {
    try {
      const sequence = ids.map((id) => {
        const s = d.list.find((v) => v.id === id)
        if (!s) throw new Error('缺少技能 ' + id + '，请更换该段技能。')
        return s
      })
      return { run: trialCombo(sequence, params, { armor, multiplier }) }
    } catch (err) {
      return { error: issueText(err) }
    }
  }, [ids, params, d.list, revision, armor, multiplier])
  const { run } = result
  // A settle/tick marker and its damage event are distinct traces but only one actual hit.
  const rows = run?.events.filter((t, i, list) => {
    const damage = list[i + 1]
    return !(
      (t.kind === 'tick' || t.kind === 'settle') &&
      damage?.kind === 'damage' &&
      t.t === damage.t &&
      t.target === damage.target &&
      damage.reason === t.kind
    )
  })
  return (
    <div className="combo custom-scroll">
      <div className="combo-line">
        <h3>连续施放</h3>
        <span className="note">
          单目标 · {ruleName && ruleName + ' · '}保留站位、生命和状态，按冷却连续施放。
        </span>
        <span className="spacer" />
        <Tool
          label="导出连招日志"
          icon={Download}
          disabled={!run}
          onClick={() =>
            jsonFile('battlekit.combo.json', { sequence: ids, ...params, armor, multiplier, ...run })
          }
        />
        <button className="secondary compact" onClick={() => rerun(revision + 1)}>
          <RotateCcw size={13} />
          重新验证
        </button>
      </div>
      <div className="combo-stages">
        {ids.map((id, i) => (
          <div className="combo-stage" key={i}>
            <strong>0{i + 1}</strong>
            <Choice
              name={'第 ' + (i + 1) + ' 段技能'}
              value={id}
              options={choices.some(([k]) => k === id) ? choices : [[id, '缺少 ' + id], ...choices]}
              onChange={(next) => setIds(ids.map((old, j) => (i === j ? next : old)))}
            />
            <div className="combo-result">
              <code>{run?.casts[i] !== undefined ? 'F' + run.casts[i] : '未施放'}</code>
              <span>
                来源总伤害 <b>{run ? (run.damageBySkill[id] ?? 0) : '—'}</b>
              </span>
            </div>
          </div>
        ))}
      </div>
      <div className="combo-line combo-args">
        <label>
          初始距离
          <NumberBox
            name="连招初始距离"
            value={params.distance}
            min={0.5}
            max={12}
            step={0.1}
            unit="m"
            onChange={(distance) => setParams({ ...params, distance })}
          />
        </label>
        <label>
          目标生命
          <NumberBox
            name="连招目标生命"
            value={params.targetHp}
            min={1}
            max={100000000}
            onChange={(targetHp) => setParams({ ...params, targetHp })}
          />
        </label>
        <label>
          防御力
          <NumberBox
            name="连招目标防御"
            value={params.defense}
            min={0}
            onChange={(defense) => setParams({ ...params, defense })}
          />
        </label>
        <span className="spacer" />
        {run && (
          <div className="combo-total">
            剩余生命 <b>{run.hp}</b>累计伤害 <strong>{run.damage}</strong>
          </div>
        )}
      </div>
      {result.error && <p className="warning">{result.error}</p>}
      {run?.truncated && <p className="warning">演练或日志达到上限，以下结果可能不完整。</p>}
      {run && (
        <>
          <div className="combo-scroll custom-scroll">
            <table aria-label="连招结算明细">
              <thead>
                <tr>
                  <th>世界帧</th>
                  <th>来源技能</th>
                  <th>事件</th>
                  <th>状态</th>
                  <th>层数</th>
                  <th>下一跳 / 到期</th>
                  <th>实际伤害</th>
                  <th>剩余可结算</th>
                  <th>移除原因</th>
                </tr>
              </thead>
              <tbody>
                {rows?.map((t) => {
                  const source = d.list.find((k) => k.id === t.skill)
                  return (
                    <tr key={t.seq} data-kind={t.kind} data-source={t.skill} data-frame={t.t}>
                      <td>F{t.t}</td>
                      <td title={t.skill}>{source?.name ?? t.skill}</td>
                      <td title={t.step}>
                        {t.target < 100 && '自身 · '}
                        {eventName(t)}
                      </td>
                      <td title={t.buff}>{t.buff ? (source?.buffs?.[t.buff]?.name ?? t.buff) : '—'}</td>
                      <td>{t.stacks ?? '—'}</td>
                      <td>{t.stacks ? (t.nextTick ?? '—') + ' / ' + (t.expires ?? '—') : '—'}</td>
                      <td>{t.kind === 'damage' ? t.amount : '—'}</td>
                      <td>{t.remaining ?? '—'}</td>
                      <td>{t.kind === 'remove' || t.kind === 'expire' ? reasonName(t.reason) : '—'}</td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
            {!rows?.length && <p className="empty">没有命中或状态记录，请检查距离和技能条件。</p>}
          </div>
          <p className="note">
            来源总伤害按技能 ID
            汇总，包含延迟命中和后续跳伤。剩余可结算为该状态在护盾抵扣前的剩余伤害，实际扣血以伤害行为准。
          </p>
        </>
      )}
    </div>
  )
}
