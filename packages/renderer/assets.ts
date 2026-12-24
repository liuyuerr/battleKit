declare global {
  var __battleAssets: Record<string, string> | undefined
  var __battlePlay: ((art?: string) => string) | undefined
}
export const asset = (path: string) => globalThis.__battleAssets?.[path] ?? './' + path
export const playUrl = (art?: string) => globalThis.__battlePlay?.(art) ?? './play.html'
