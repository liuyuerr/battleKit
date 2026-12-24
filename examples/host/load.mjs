// Resolve either the runtime archive or the full source distribution for the Node examples.
import { existsSync, readFileSync } from 'node:fs'
import { createProject } from './project.mjs'
const root = new URL(
  existsSync(new URL('../../runtime/battlekit.mjs', import.meta.url)) ? '../../' : '../../dist/',
  import.meta.url,
)
const kit = await import(new URL('runtime/battlekit.mjs', root))
export const { compile } = kit
export const { createBattle, markedDash, registerMark } = createProject(kit)
export const skills = JSON.parse(readFileSync(new URL('data/skills.json', root), 'utf8'))
