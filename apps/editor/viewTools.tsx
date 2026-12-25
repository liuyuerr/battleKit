import { useEffect, useRef, useState } from 'react'
import {
  ChevronDown,
  ChevronRight,
  Crosshair,
  Focus,
  Grid2X2,
  Maximize,
  Minimize,
  Scan,
  Settings2,
  SlidersHorizontal,
  Swords,
  ZoomIn,
  ZoomOut,
  LocateFixed,
} from 'lucide-react'
import type { Desk } from './useDesk'
import type { Camera, Display, Overlay } from './collision'
import { DEFAULT_DISPLAY, MIN_ZOOM, MAX_ZOOM } from './collision'
import { display, nameOf } from './doc'
import { Switch, Tool } from './widgets'

type Menu = 'collision' | 'scene' | null
type Props = {
  d: Desk
  effects: boolean
  setEffects: (v: boolean) => void
  motion: boolean
  setMotion: (v: boolean) => void
  health: boolean
  setHealth: (v: boolean) => void
  numbers: boolean
  setNumbers: (v: boolean) => void
  zoom: number
  setZoom: (n: number) => void
  camera: Camera
  zoomMap: (factor: number) => void
  resetCamera: () => void
  fit: () => void
}
const rows = [
  ['attacks', '技能判定范围', '#ffa65d'],
  ['bodies', '角色受击圈', '#ff767e'],
  ['shots', '投射物碰撞范围', '#56dcf0'],
  ['contacts', '本帧命中标记', '#ffda61'],
] as const
const modes = [
  ['current', '仅当前帧'],
  ['selected', '选中常显'],
  ['all', '全部常显'],
] as const
function CollisionControls({ d }: { d: Desk }) {
  const cfg = d.display
  const set = (v: Partial<Display>) => d.configure({ boxes: true, ...v })
  return (
    <>
      <header>
        <strong>碰撞显示</strong>
        <div className="group">
          <kbd>B</kbd>
          <Switch label="显示全部判定图层" checked={cfg.boxes} onChange={d.toggleBoxes} />
        </div>
      </header>
      <div className="range-modes" aria-label="范围显示时机">
        {modes.map(([key, title]) => (
          <button
            key={key}
            type="button"
            aria-pressed={cfg.references === key}
            onClick={() => set({ references: key })}
          >
            {title}
          </button>
        ))}
      </div>
      <p className="range-tip">
        {cfg.references === 'current'
          ? '只画当前世界帧的判定范围。'
          : '紫色虚线标出首次判定位置。点击参考帧可跳转。'}
      </p>
      {rows.map(([key, title, color]) => (
        <div key={key} data-layer={key} className="range-row">
          <button type="button" onClick={() => set({ [key]: !cfg[key] })} tabIndex={-1}>
            <i style={{ borderColor: color, backgroundColor: color + '28' }} />
            {title}
          </button>
          <Switch label={title} checked={cfg[key]} onChange={(v) => set({ [key]: v })} />
        </div>
      ))}
      <div className="range-opacity">
        <span>范围填充</span>
        <input
          type="range"
          min={0}
          max={60}
          step={1}
          aria-label="范围填充不透明度"
          value={cfg.fill}
          onChange={(e) => set({ fill: e.currentTarget.valueAsNumber })}
        />
        <output>{cfg.fill}%</output>
      </div>
      <footer>
        <span>{cfg.boxes ? '仅影响预览' : '总开关已关闭'}</span>
        <button
          type="button"
          className="text-link"
          onClick={() =>
            d.configure({ ...DEFAULT_DISPLAY, top: cfg.top, topGrid: cfg.topGrid, gameGrid: cfg.gameGrid })
          }
        >
          恢复默认
        </button>
      </footer>
    </>
  )
}
export function ViewTools({
  d,
  numbers,
  setNumbers,
  effects,
  setEffects,
  motion,
  setMotion,
  health,
  setHealth,
  zoom,
  setZoom,
  camera,
  zoomMap,
  resetCamera,
  fit,
}: Props) {
  const [menu, open] = useState<Menu>(null)
  const toolbar = useRef<HTMLDivElement>(null),
    popup = useRef<HTMLDivElement>(null)
  const top = d.display.top
  const drill = Object.keys(d.drill).length > 0
  useEffect(() => {
    if (!menu) return
    const close = (e: PointerEvent) => {
      const node = e.target as HTMLElement
      if (!popup.current?.contains(node) && !toolbar.current?.contains(node.closest('[data-menu]')))
        open(null)
    }
    const escape = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault()
        open(null)
      }
    }
    document.addEventListener('pointerdown', close)
    document.addEventListener('keydown', escape, true)
    return () => {
      document.removeEventListener('pointerdown', close)
      document.removeEventListener('keydown', escape, true)
    }
  }, [menu])
  useEffect(() => {
    open(null)
  }, [d.display.top, d.dialog])
  const switchMenu = (m: Menu) => open(menu === m ? null : m)
  return (
    <>
      <div ref={toolbar} className="scene-actions">
        <div className="group">
          <div className="glass projection">
            <Tool icon={Swords} label="游戏视角" active={!top} onClick={() => d.configure({ top: false })}>
              <span>游戏</span>
            </Tool>
            <Tool icon={Scan} label="XZ 顶视图 (T)" active={top} onClick={() => d.configure({ top: true })}>
              <span>
                顶视<em> XZ</em>
              </span>
            </Tool>
          </div>
          <div className="glass collision-tools">
            <Tool icon={Crosshair} label="显示判定区域 (B)" active={d.boxes} onClick={d.toggleBoxes}>
              <span className="collision-caption">
                <span>碰撞</span>范围
              </span>
            </Tool>
            <button
              className={'tool drop-layers' + (menu === 'collision' ? ' active' : '')}
              data-menu="collision"
              type="button"
              aria-expanded={menu === 'collision'}
              title="碰撞显示设置"
              aria-label="碰撞显示设置"
              onClick={() => switchMenu('collision')}
            >
              <ChevronDown size={13} />
            </button>
            <i />
            <Tool icon={Grid2X2} label="显示地面网格 (G)" active={d.grid} onClick={d.toggleGrid}>
              <span className="grid-caption">网格</span>
            </Tool>
          </div>
        </div>
        <div className="group">
          <div className="glass">
            <Tool
              icon={SlidersHorizontal}
              label="训练参数"
              active={drill}
              onClick={() => d.open({ kind: 'drill' })}
            >
              <span>训练参数</span>
            </Tool>
          </div>
          <div className="glass">
            <button
              type="button"
              className={'tool' + (menu === 'scene' ? ' active' : '')}
              data-menu="scene"
              title="显示设置"
              aria-label="显示设置"
              aria-expanded={menu === 'scene'}
              onClick={() => switchMenu('scene')}
            >
              <Settings2 size={14} />
            </button>
            <Tool
              icon={d.focus ? Minimize : Maximize}
              label={d.focus ? '退出专注 (F)' : '专注预览 (F)'}
              active={d.focus}
              onClick={() => d.setFocus(!d.focus)}
            />
          </div>
        </div>
      </div>
      {menu && (
        <div
          className={
            'pop field-menu custom-scroll ' + (menu === 'collision' ? 'collision-menu' : 'appearance-menu')
          }
          ref={popup}
          role="group"
          aria-label={menu === 'collision' ? '碰撞显示' : '预览显示'}
        >
          {menu === 'collision' ? (
            <CollisionControls d={d} />
          ) : (
            <>
              <header>
                <strong>显示设置</strong>
              </header>
              <button className="open-layers" onClick={() => open('collision')}>
                <Crosshair size={14} />
                碰撞显示设置
                <ChevronRight size={14} />
              </button>
              <div>
                {top ? '生命条' : '生命与状态'}
                <Switch label={top ? '生命条' : '生命与状态'} checked={health} onChange={setHealth} />
              </div>
              {!top && (
                <>
                  <div>
                    伤害数字
                    <Switch label="伤害数字" checked={numbers} onChange={setNumbers} />
                  </div>
                  <div>
                    技能特效
                    <Switch label="技能特效" checked={effects} onChange={setEffects} />
                  </div>
                  <div title="按技能配置预览镜头。编辑器会记住此选择，下次试玩也会沿用。">
                    震屏与推近
                    <Switch label="震屏与推近" checked={motion} onChange={setMotion} />
                  </div>
                </>
              )}
              <div>
                {top ? '顶视缩放' : '场景缩放'}
                <div className="group">
                  <Tool
                    icon={ZoomOut}
                    label="缩小场景"
                    disabled={top ? camera.zoom <= MIN_ZOOM : zoom <= 0.6}
                    onClick={() => (top ? zoomMap(1 / 1.2) : setZoom(Math.max(0.6, zoom - 0.1)))}
                  />
                  <button onClick={() => (top ? resetCamera() : setZoom(1))} title="重置缩放">
                    {Math.round((top ? camera.zoom : zoom) * 100)}%
                  </button>
                  <Tool
                    icon={ZoomIn}
                    label="放大场景"
                    disabled={top ? camera.zoom >= MAX_ZOOM : zoom >= 1.6}
                    onClick={() => (top ? zoomMap(1.2) : setZoom(Math.min(1.6, zoom + 0.1)))}
                  />
                </div>
              </div>
            </>
          )}
        </div>
      )}
      {top && (
        <div className="glass field-zoom">
          <Tool
            icon={ZoomIn}
            label="放大顶视图"
            disabled={camera.zoom >= MAX_ZOOM}
            onClick={() => zoomMap(1.2)}
          />
          <button className="zoom-level" title="重置顶视图" aria-label="重置顶视图" onClick={resetCamera}>
            {Math.round(camera.zoom * 100)}%
          </button>
          <Tool
            icon={ZoomOut}
            label="缩小顶视图"
            disabled={camera.zoom <= MIN_ZOOM}
            onClick={() => zoomMap(1 / 1.2)}
          />
          <i />
          <Tool icon={Focus} label="适配可见判定范围" onClick={fit} />
        </div>
      )}
    </>
  )
}

export function RangeReadout({ d, ranges }: { d: Desk; ranges: Overlay }) {
  const { owner, ghost, live } = ranges
  const ref =
    ghost.find((r) => r.areas.length && r.id === owner) ??
    ghost.find((r) => r.areas.length) ??
    ghost.find((r) => r.id === owner) ??
    ghost[0]
  const others = ghost.filter((r) => r.tick !== ref.tick)
  const area = live.areas.find((v) => v.id === owner) ?? live.areas[0]
  const link = live.chains[0]
  const shot = live.shots[0]
  const label = area
    ? area.shape === 'box'
      ? '矩形 ' + display(area.width) + ' × ' + display(area.depth) + ' m'
      : area.shape === 'sector'
        ? '扇形 ' + display(area.radius) + ' m · ' + display(area.angle) + '°'
        : area.shape === 'segment'
          ? '连线 · 宽 ' + display(2 * area.radius) + ' m'
          : '圆形 ' + display(area.radius) + ' m'
    : link
      ? '连锁 ' + display(link.range) + ' m'
      : shot
        ? shot.wave
          ? (shot.wave.inbound ? '回收' : '扩散') +
            ' R ' +
            display(shot.wave.radius) +
            ' m · 环宽 ' +
            display(shot.radius * 2) +
            ' m'
          : shot.guideOnly
            ? shot.airborne
              ? '抛投中 · 不碰撞'
              : '已落地 · 不碰撞'
            : shot.airborne
              ? '空中 · 落地判定'
              : '弹体 R ' + display(shot.radius) + ' m'
        : ''
  if (!d.boxes || (!ref && (!label || !d.display.top))) return null
  return (
    <div className="field-info">
      {label && d.display.top && (
        <span className="range-active" data-kind={area || link ? 'area' : 'shot'} title="当前世界帧">
          {label}
        </span>
      )}
      {ref && (
        <button
          className="range-reference"
          type="button"
          title={nameOf(d.skill.steps[ref.id]) + ' · 首次判定位置，点击跳转'}
          aria-label={'定位参考范围 ' + ref.id}
          onClick={() => d.locateRange(ref.id)}
        >
          <LocateFixed size={13} />
          <span>{nameOf(d.skill.steps[ref.id])} · </span>参考 F{ref.tick}
        </button>
      )}
      {others.length > 0 && (
        <label className="more-ranges" title="跳转到其他参考帧">
          +{others.length}
          <ChevronDown size={12} />
          <select aria-label="其他参考帧" value="" onChange={(e) => d.locateRange(e.currentTarget.value)}>
            <option value="" disabled>
              其他参考帧
            </option>
            {others.map((r) => (
              <option key={r.id} value={r.id}>
                {nameOf(d.skill.steps[r.id])} · F{r.tick}
              </option>
            ))}
          </select>
        </label>
      )}
    </div>
  )
}
