import type { Cast, Command, Skill } from '../../packages/runtime'

type Window = Command<'InputWindow'>
export interface CastGuide {
  mode: 'charge' | 'channel'
  hold?: Window
  release?: Window
}

/** Old books have input windows but no explicit display mode. A one-frame hold chains basic attacks. */
export function castGuide(skill: Skill, windows: Window[]): CastGuide | undefined {
  if (skill.actionType === 'basic') return
  const hold = windows.find((w) => w.input !== 'dodge' && w.mode === 'hold' && w.holdTicks > 1)
  const release = windows.find((w) => w.input !== 'dodge' && w.mode === 'release')
  const mode = skill.castMode ?? (hold || release ? 'charge' : undefined)
  if (mode) return { mode, hold, release }
}

export const modeName = { charge: '蓄力', channel: '引导' }

export type CastState = {
  label: string
  percent?: number
  action?: '按住' | '松开'
}

/** Read the simulation, including accepted inputs whose spans a transition has already removed. */
export function castState(cast: Cast, guide?: CastGuide): CastState {
  if (cast.interrupted) return { label: cast.endReason === 'move' ? '已收招' : '已打断' }
  if (!guide) return { label: cast.active ? '施放中' : '已施放' }

  const { mode, hold, release } = guide
  const channel = mode === 'channel'
  const full = hold && cast.flagged.has(hold.id + '.accept')
  const released = release && cast.flagged.has(release.id + '.accept')
  const end = release?.endExclusive ?? hold?.endExclusive ?? cast.program.duration
  if (released || !cast.active || cast.frame >= end) {
    if (channel) return { label: hold && !full ? '提前收束' : released ? '已收束' : '引导完成' }
    return { label: full ? '满蓄释放' : '已释放' }
  }
  if (full)
    return { label: channel ? '引导完成' : '已蓄满', percent: 100, action: release ? '松开' : undefined }

  // A release can be buffered before the release window opens, including during slow motion.
  if (release && cast.frame < release.start && Number.isFinite(cast.released[release.input]))
    return { label: '已松开' }
  const span = hold && cast.spans.find((s) => s.step === hold)
  if (hold && !span) return { label: '准备' + modeName[mode] }
  if (hold && span && !span.hold && !release) return { label: channel ? '未完成' : '未蓄满' }

  const percent = hold && span ? (100 * span.hold) / hold.holdTicks : (100 * (cast.frame + 1)) / end
  return {
    label: modeName[mode] + '中',
    percent: Math.floor(percent),
    action: hold || release ? '按住' : undefined,
  }
}
