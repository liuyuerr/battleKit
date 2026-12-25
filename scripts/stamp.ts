import { readFileSync, readdirSync } from 'node:fs'
import { createHash } from 'node:crypto'

// Embed only the short design reference in both editors. The full guide stays in docs.
const craftBrief = readFileSync('docs/skill-craft-guide.md', 'utf8')
  .replaceAll('\r\n', '\n')
  .match(/<!-- battlekit:brief -->([\s\S]*?)<!-- \/battlekit:brief -->/)?.[1]
  .trim()

export function buildDefines(label = buildLabel()) {
  return {
    __BK_LABEL__: JSON.stringify(label),
    __BK_CRAFT_BRIEF__: JSON.stringify(craftBrief ?? ''),
  }
}

/** The same source produces the same build label in both web and offline builds. */
export function buildLabel() {
  const h = createHash('sha256')
  h.update(craftBrief ?? '').update('\0')
  const files = [
    'index.html',
    'play.html',
    'package.json',
    'package-lock.json',
    'vite.config.ts',
    'scripts/build-runtime.mjs',
    'scripts/stamp.ts',
  ]
  for (const root of ['apps', 'packages', 'content', 'public']) {
    for (const p of readdirSync(root, { recursive: true, encoding: 'utf8' })) {
      const name = root + '/' + p.replaceAll('\\', '/')
      if (/\.(tsx?|json|css|svg|webp)$/.test(name) && !name.includes('.test.') && !name.includes('/cases/'))
        files.push(name)
    }
  }
  for (const f of files.sort()) {
    const bytes = readFileSync(f)
    h.update(f)
      .update('\0')
      .update(f.endsWith('.webp') ? bytes : bytes.toString('utf8').replaceAll('\r\n', '\n'))
      .update('\0')
  }
  return 'v' + JSON.parse(readFileSync('package.json', 'utf8')).version + ' · ' + h.digest('hex').slice(0, 8)
}
