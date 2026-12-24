import { label } from './shortcuts'
import { iconUrl } from '../../packages/renderer/sprites'
import { remainingDamage } from '../../packages/runtime'
import type { Training } from './training'

function text(node: HTMLElement, value: string) {
  if (node.textContent !== value) node.textContent = value
}

function visible(node: HTMLElement, show: boolean) {
  if (node.hidden === show) node.hidden = !show
}

/** Keep timers in simulation frames so a paused drill freezes the HUD as well. */
export function fireHud(arena: HTMLElement, toggle: () => void) {
  const bar = document.createElement('div')
  bar.className = 'fire-hud'
  bar.innerHTML = `
    <button type="button" id="fire-combo" aria-pressed="false" hidden>
      <kbd></kbd><strong>连招演示</strong><span class="fire-route" aria-hidden="true"></span>
    </button>
    <div id="burn-panel" hidden>
      <div id="burn-now" hidden>
        <div class="fire-title"><strong id="burn-stacks"></strong><span id="burn-target"></span><b id="burn-remaining"></b></div>
        <div class="fire-details"><span id="burn-expiry"></span><span id="burn-next"></span></div>
        <i id="burn-time"></i>
      </div>
      <div id="burn-result" role="status" hidden>
        <div class="fire-title"><strong>引爆伤害</strong><b id="detonate-damage"></b><span id="detonate-details"></span></div>
        <div class="fire-details" id="detonate-split"></div>
      </div>
    </div>`
  arena.append(bar)
  const get = (selector: string) => bar.querySelector<HTMLElement>(selector)!
  const button = get('#fire-combo')
  const caption = get('strong')
  const route = get('.fire-route')
  const panel = get('#burn-panel')
  const now = get('#burn-now')
  const stacks = get('#burn-stacks')
  const target = get('#burn-target')
  const remaining = get('#burn-remaining')
  const expiry = get('#burn-expiry')
  const next = get('#burn-next')
  const timer = get('#burn-time')
  const result = get('#burn-result')
  const damage = get('#detonate-damage')
  const details = get('#detonate-details')
  const split = get('#detonate-split')
  const guide = document.createElement('p')
  document.querySelector('#setup .guide')?.append(guide)
  button.addEventListener('click', toggle)
  let lastStep = -2
  let bounds: DOMRect | undefined
  // Do not force a layout read on every frame just to keep floaters clear of the panel.
  const invalidate = () => {
    bounds = undefined
  }
  window.addEventListener('resize', invalidate)
  if (typeof ResizeObserver !== 'undefined') new ResizeObserver(invalidate).observe(panel)

  function bind(game: Training, key: string) {
    const hotkey = label(key)
    button.setAttribute('aria-keyshortcuts', key)
    get('kbd').textContent = hotkey
    lastStep = -2
    const entries = game.combo.map((index) => game.book.entries[index])
    const names = entries.map((e) => e.skill.name).join(' → ')
    visible(button, entries.length > 0)
    visible(guide, entries.length > 0)
    button.title = names + '。按 ' + hotkey + ' 开始，再按取消后续动作。'
    guide.textContent =
      '按 ' + hotkey + ' 或点「连招演示」依次点按 ' + names + '。再次按下取消，蓄力和多段输入需手动操作。'
    route.replaceChildren()
    for (const entry of entries.slice(0, 3)) {
      const icon = document.createElement('img')
      icon.src = iconUrl(entry.skill.icon)
      icon.draggable = false
      icon.alt = ''
      route.append(icon)
    }
    paint(game)
  }

  function paint(game: Training) {
    if (lastStep !== game.comboStep) {
      lastStep = game.comboStep
      button.setAttribute('aria-pressed', String(lastStep >= 0))
      text(caption, lastStep >= 0 ? '取消连招' : '连招演示')
      for (let i = 0; i < route.children.length; i++) {
        route.children[i].classList.toggle('current', i === lastStep)
        route.children[i].classList.toggle('done', i < lastStep)
      }
    }

    const burn = game.burn
    const hit = game.detonation
    if (now.hidden === !!burn || result.hidden === !!hit) invalidate()
    if (!burn && !now.hidden) for (const el of [stacks, target, remaining, expiry, next]) text(el, '')
    if (!hit && !result.hidden) for (const el of [damage, details, split]) text(el, '')
    visible(panel, !!burn || !!hit)
    visible(now, !!burn)
    visible(result, !!hit)
    if (burn) {
      const left = burn.expires - game.world.time
      let nextTick = burn.nextTick < burn.expires ? burn.nextTick : Infinity
      if (burn.parts) {
        nextTick = Infinity
        for (const layer of burn.parts)
          if (layer.nextTick < layer.expires) nextTick = Math.min(nextTick, layer.nextTick)
      }
      text(stacks, burn.def.name.slice(0, 4) + ' ×' + burn.stacks)
      text(target, '#' + burn.owner.id)
      text(remaining, burn.def.scope === 'skill' ? '' : '预计余伤 ' + remainingDamage(burn))
      text(
        expiry,
        (burn.def.refresh === 'independent' && burn.stacks > 1 ? '首层余 ' : '剩余 ') + left + ' 帧',
      )
      text(next, Number.isFinite(nextTick) ? '下一跳 ' + (nextTick - game.world.time) + ' 帧' : '无后续跳伤')
      timer.style.transform = 'scaleX(' + Math.min(1, left / burn.def.duration) + ')'
    }
    if (hit) {
      text(damage, String(hit.direct + hit.settlement))
      text(details, hit.targets.size + ' 目标 · ' + hit.layers + ' 层')
      text(split, '直伤 ' + hit.direct + '  ＋  灼烧结算 ' + hit.settlement)
    }
    if (!panel.hidden) return (bounds ??= panel.getBoundingClientRect())
  }
  return { bind, paint }
}
