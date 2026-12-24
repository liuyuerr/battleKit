import { Copy, ExternalLink, Search } from 'lucide-react'
import type { Desk } from './useDesk'
import type { Usage } from './assetIndex'
import { Tool } from './widgets'
import { copyText } from './workbench'

export function CatalogSearch({
  title,
  query,
  onQuery,
  groups,
  group,
  onGroup,
}: {
  title: string
  query: string
  onQuery: (q: string) => void
  groups: readonly (readonly [string, number])[]
  group: string
  onGroup: (name: string) => void
}) {
  return (
    <div className="catalog-filter">
      <div className="catalog-search">
        <Search size={15} />
        <input
          type="search"
          value={query}
          aria-label={'搜索' + title}
          placeholder="名称、ID 或引用技能"
          onChange={(e) => onQuery(e.target.value)}
        />
      </div>
      <div className="catalog-tabs">
        {groups.map(([key, n]) => (
          <button key={key} onClick={() => onGroup(key)} aria-pressed={key === group}>
            {key} <small>{n}</small>
          </button>
        ))}
      </div>
    </div>
  )
}
export function CopyAsset({ id, d }: { id: string; d: Desk }) {
  return (
    <Tool
      label={'复制 ID ' + id}
      icon={Copy}
      onClick={async () => d.notify((await copyText(id)) ? '已复制 ' + id : '请手动复制 ' + id)}
    />
  )
}
export function References({ d, links }: { d: Desk; links: Usage[] }) {
  return (
    <section className="catalog-links">
      <h4>
        引用位置 <small>{links.length}</small>
      </h4>
      {links.length === 0 && <p className="note">当前没有引用</p>}
      {links.map((link, i) => {
        const { skill, event, buff, resource, label } = link
        return (
          <button
            key={i}
            onClick={() => {
              d.dismiss()
              if (link.prototypeId) {
                d.open({ kind: 'projectiles', id: link.prototypeId })
                return
              }
              if (buff) {
                d.openBuffs(buff)
                return
              }
              if (!skill) return
              if (event) d.revealStep(skill.id, event)
              else
                d.changeSkill(skill.id, () => {
                  if (resource) d.seeResource(resource)
                  else d.select([], true)
                })
            }}
          >
            <span>{skill?.name ?? (link.prototypeId ? '投射物库' : '公共 Buff 库')}</span>
            <span>
              {label}
              {link.disabled ? ' · 已禁用' : ''}
            </span>
            <ExternalLink size={13} />
          </button>
        )
      })}
    </section>
  )
}
