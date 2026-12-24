import { compile, validate } from '../compiler'
import type { Skill } from '../schema/model'

export type SkillInput = string | ArrayBuffer | Uint8Array
export const MAX_PAYLOAD = 2 * 1024 * 1024

/** Read JSON or gzip(JSON) by signature. No network or platform-specific package is required. */
export async function decodePayload(data: SkillInput, maxBytes = MAX_PAYLOAD): Promise<unknown> {
  let raw: string
  if (typeof data === 'string') {
    if (data.length > maxBytes || new TextEncoder().encode(data).byteLength > maxBytes)
      throw new Error('技能数据超出大小限制')
    raw = data
  } else {
    const bytes = data instanceof Uint8Array ? data : new Uint8Array(data)
    if (bytes.byteLength > maxBytes) throw new Error('技能数据超出大小限制')
    const utf8 = new TextDecoder('utf-8', { fatal: true })
    if (bytes[0] === 31 && bytes[1] === 139) {
      if (typeof DecompressionStream === 'undefined')
        throw new Error('当前环境不支持 gzip，请先解压成 UTF-8 JSON')
      const reader = new Blob([new Uint8Array(bytes)])
        .stream()
        .pipeThrough(new DecompressionStream('gzip'))
        .getReader()
      let size = 0
      const chunks: string[] = []
      try {
        while (true) {
          const part = await reader.read()
          if (part.done) break
          size += part.value.byteLength
          if (size > maxBytes) throw new Error('解压后的技能数据超出大小限制')
          chunks.push(utf8.decode(part.value, { stream: true }))
        }
        raw = chunks.join('') + utf8.decode()
      } catch (err) {
        await reader.cancel().catch(() => {})
        throw err
      } finally {
        reader.releaseLock()
      }
    } else raw = utf8.decode(bytes)
  }
  return JSON.parse(raw.replace(/^\uFEFF/, ''))
}
export async function decodeSkill(data: SkillInput): Promise<Skill> {
  const s = await decodePayload(data)
  validate(s)
  return s
}
export async function loadProgram(data: SkillInput) {
  return compile(await decodePayload(data))
}
