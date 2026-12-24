import { readFileSync, readdirSync } from 'node:fs'
import { createHash } from 'node:crypto'

/** The same source produces the same build label in both web and offline builds. */
export function buildLabel() {
  const h = createHash('sha256')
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
