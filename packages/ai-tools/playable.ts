import { artTag, type ArtPack } from '../renderer/art'
import { validate } from '../compiler'
import type { Skill } from '../schema/model'

/** Add the authored skill as inert, URL-encoded metadata. The reader validates it again. */
export function playable(template: string, skill: Skill, art?: ArtPack) {
  validate(skill)
  if (
    !template.includes('<main id="arena">') ||
    !template.includes('</head>') ||
    !template.includes('__battleAssets')
  )
    throw new Error('请先运行 npm run build 生成离线试玩模板')
  const encoded = encodeURIComponent(JSON.stringify(skill))
  return template.replace(
    '</head>',
    () => artTag(art, [skill]) + '<meta name="battlekit-skill" content="' + encoded + '">\n</head>',
  )
}
