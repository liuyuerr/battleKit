import { TICKS, type Cast } from '../../packages/runtime'
import { iconUrl } from '../../packages/renderer/sprites'
import { castState, modeName } from './cast-state'
import type { Training } from './training'

export function markSkill(button: HTMLButtonElement, { skill, guide, followPress }: Training['current']) {
  if (skill.ultimate) button.dataset.ultimate = 'true'
  const tags = [
    skill.ultimate ? '奥义' : '',
    guide ? modeName[guide.mode] : '',
    followPress ? '连段，按提示再按同一键' : '',
    skill.description,
  ]
  button.setAttribute('aria-description', tags.filter(Boolean).join('。'))
  function badge(name: string, label: string) {
    const mark = document.createElement('i')
    mark.className = name
    mark.textContent = label
    mark.setAttribute('aria-hidden', 'true')
    button.append(mark)
  }
  if (guide) {
    button.dataset.castMode = guide.mode
    badge('mode-mark', guide.mode === 'charge' ? '蓄' : '引')
  }
  if (followPress) {
    button.dataset.combo = 'true'
    badge('mode-mark combo-mark', '连')
  }
}

function text(el: HTMLElement, value: string) {
  if (el.textContent !== value) el.textContent = value
}

export function castHud(card: HTMLElement, keyFor: (slot: number) => string) {
  const icon = document.createElement('img')
  icon.alt = ''
  const title = card.querySelector('strong')!
  const key = card.querySelector('kbd')!
  const description = card.querySelector('p')!
  const grade = card.querySelector('em')!
  const branch = card.querySelector('i')!
  const hint = card.querySelector('b')!
  const status = card.querySelector('span')!
  const percent = card.querySelector('small')!
  const meter = card.querySelector<HTMLElement>('[role=progressbar]')!
  let shown: Training['lastCast']
  let previous: Cast | undefined
  let until = -1
  function clear() {
    if (card.hidden) return
    card.hidden = true
    meter.hidden = true
    text(hint, '')
  }

  return (game: Training, pressHint: string, slot?: HTMLButtonElement) => {
    const entry = game.lastCast
    const cast = game.world.hero.cast
    const now = game.world.time
    if (!entry || !cast || cast.program !== entry.program) {
      clear()
      shown = previous = undefined
      return
    }
    // Use simulation time so a pause, a short cast between renders or a repeated basic attack
    // never loses its description. Selection and rejected inputs do not extend the timer.
    if (cast !== previous || cast.active) {
      previous = cast
      until = now + 3 * TICKS
    }
    if (now >= until) {
      clear()
      return
    }

    const { skill, guide } = entry
    if (entry !== shown) {
      shown = entry
      icon.src = iconUrl(skill.icon)
      if (!icon.parentNode) title.before(icon)
      text(title, skill.name)
      text(description, skill.description || skill.design || '')
      grade.hidden = !skill.ultimate
      card.dataset.castId = skill.id
      card.dataset.castMode = guide?.mode ?? ''
    }
    const binding = keyFor(entry.slot)
    text(key, binding)
    if (key.hidden === !!binding) key.hidden = !binding
    if (card.hidden) card.hidden = false

    const state = castState(cast, guide)
    text(branch, game.castHint)
    const hideCopy = !description.textContent && !skill.ultimate && !game.castHint
    if (description.parentElement!.hidden !== hideCopy) description.parentElement!.hidden = hideCopy
    text(hint, pressHint)
    slot?.classList.toggle('input-open', !!pressHint)
    text(status, pressHint ? '' : skill.actionType === 'basic' && !cast.interrupted ? '普攻' : state.label)
    const value = state.percent
    if (value !== undefined) {
      const progress = String(value)
      text(percent, progress + '%')
      if (meter.getAttribute('aria-valuenow') !== progress) {
        meter.setAttribute('aria-valuenow', progress)
        card.style.setProperty('--progress', String(value / 100))
      }
      if (meter.hidden) meter.hidden = false
      const ratio = String(value / 100)
      if (slot && slot.style.getPropertyValue('--progress') !== ratio)
        slot.style.setProperty('--progress', ratio)
    } else {
      if (!meter.hidden) meter.hidden = true
      text(percent, '')
      if (guide) slot?.style.removeProperty('--progress')
    }
    return cast.active && guide ? state : undefined
  }
}
