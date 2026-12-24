import { useEffect, useRef, useState } from 'react'
import {
  FileVideo,
  Flag,
  Link,
  Link2Off,
  Sparkles,
  StepBack,
  StepForward,
  Trash2,
  Upload,
} from 'lucide-react'
import { clamp, jsonFile } from './doc'
import { Tool } from './widgets'
import type { Desk } from './useDesk'

/** Uses only a browser-local object URL. Reference frames are sampled on a 60 Hz time base. */
export default function Video({ d }: { d: Desk }) {
  const [url, setUrl] = useState('')
  const [name, setName] = useState('')
  const [offset, setOffset] = useState(0)
  const [time, setTime] = useState(0)
  const [sync, setSync] = useState(false)
  const [label, setLabel] = useState('')
  const input = useRef<HTMLInputElement>(null)
  const video = useRef<HTMLVideoElement>(null)
  const visible = d.tab === 'video'
  useEffect(
    () => () => {
      if (url) URL.revokeObjectURL(url)
    },
    [url],
  )
  useEffect(() => {
    const el = video.current
    if (!el) return
    if (!visible) el.pause()
    else if (sync && el.readyState) {
      el.pause()
      el.currentTime = clamp(offset + d.frame / 60, 0, el.duration)
    }
  }, [visible, sync, offset, d.frame])
  useEffect(() => {
    setOffset(0)
    setSync(false)
  }, [d.skill.id])
  function choose(file?: File) {
    if (input.current) input.current.value = ''
    if (!file) return
    const change = () => {
      setSync(false)
      setTime(0)
      setOffset(0)
      setName(file.name)
      d.setMarks([])
      setUrl(URL.createObjectURL(file))
    }
    if (d.marks.length) d.confirm('更换参考视频？', '现有标记将被清除，可先下载标记文件。', '更换', change)
    else change()
  }
  function seek(t: number) {
    const el = video.current
    if (!el || !el.readyState) return
    el.pause()
    const target = clamp(t, 0, el.duration)
    el.currentTime = target
    setTime(target)
    if (sync) d.seek(Math.round((target - offset) * 60))
  }
  function zero() {
    const t = video.current?.currentTime ?? 0
    setOffset(t)
    d.seek(0)
    d.setMarks(d.marks.map((m) => ({ ...m, frame: Math.round((m.time - t) * 60) })))
    setSync(true)
  }
  const frame = Math.round((time - offset) * 60)
  function add() {
    if (!video.current?.readyState) return
    const time = video.current.currentTime
    const note = {
      time: +time.toFixed(4),
      frame: Math.round((time - offset) * 60),
      label: label.trim() || '标记 ' + (d.marks.length + 1),
    }
    d.setMarks([...d.marks, note].sort((a, b) => a.time - b.time))
    setLabel('')
  }
  return (
    <div hidden={!visible} className="video-panel">
      <input ref={input} type="file" hidden accept="video/*" onChange={(e) => choose(e.target.files?.[0])} />
      {!url ? (
        <div className="empty">
          <FileVideo size={26} />
          <strong>逐帧对照参考视频</strong>
          <p>选择本地视频，标记起手、位移和命中。视频只在浏览器中打开。</p>
          <button className="secondary" onClick={() => input.current?.click()}>
            <Upload size={14} />
            选择本地视频
          </button>
        </div>
      ) : (
        <>
          <div className="video-left">
            <video
              ref={video}
              src={url}
              controls
              muted
              playsInline
              preload="auto"
              aria-label="本地参考视频"
              onError={() => {
                d.notify('当前浏览器无法播放这个视频，请尝试其他编码', 'error')
                setUrl('')
              }}
              onPlay={() => {
                setSync(false)
                d.setPlaying(false)
              }}
              onTimeUpdate={(e) => setTime(e.currentTarget.currentTime)}
            />
            <div className="video-actions">
              <Tool label="视频后退 1/60 秒" icon={StepBack} onClick={() => seek(time - 1 / 60)} />
              <Tool label="视频前进 1/60 秒" icon={StepForward} onClick={() => seek(time + 1 / 60)} />
              <button className="text-link" onClick={zero}>
                设为 0 帧
              </button>
              <Tool
                label="跟随技能时间"
                icon={sync ? Link : Link2Off}
                active={sync}
                onClick={() => setSync(!sync)}
              />
              <code>{frame} F</code>
            </div>
          </div>
          <div className="video-right">
            <div className="spread">
              <strong title={name}>{name}</strong>
              <button className="text-link" onClick={() => input.current?.click()}>
                更换
              </button>
            </div>
            <div className="inline-choose">
              <input
                placeholder="标记动作，如「开始突进」"
                aria-label="标记动作"
                value={label}
                maxLength={120}
                onChange={(e) => setLabel(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' && !e.nativeEvent.isComposing) add()
                }}
              />
              <button className="secondary compact" onClick={add}>
                <Flag size={12} />
                标记
              </button>
            </div>
            <div className="markers custom-scroll">
              {!d.marks.length && (
                <p className="note">先把视频定位到起手并设为 0 帧。标记仅留在当前技能视图，切换前请下载。</p>
              )}
              {d.marks.map((m, i) => (
                <div className="marker" key={i}>
                  <button
                    title="回到标记处"
                    onClick={() => {
                      seek(m.time)
                      d.seek(m.frame)
                    }}
                  >
                    <code>{m.time.toFixed(3)}s</code>
                    <b>{m.frame} F</b>
                    <span>{m.label}</span>
                  </button>
                  <Tool
                    label="移除标记"
                    icon={Trash2}
                    size={12}
                    onClick={() => d.setMarks(d.marks.filter((_, k) => k !== i))}
                  />
                </div>
              ))}
            </div>
            <div className="spread">
              <button
                className="text-link"
                disabled={!d.marks.length}
                onClick={() =>
                  jsonFile(d.skill.id + '.marks.json', { fps: 60, zero: offset, marks: d.marks })
                }
              >
                下载标记
              </button>
              <button className="text-link" onClick={() => d.open({ kind: 'assistant' })}>
                <Sparkles size={13} />
                生成 AI 上下文
              </button>
            </div>
          </div>
        </>
      )}
    </div>
  )
}
