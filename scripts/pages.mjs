import assert from 'node:assert/strict'
import { mkdir, readFile, readdir, writeFile } from 'node:fs/promises'
import { zipSync, unzipSync } from 'fflate'

// Only deploy the two web entry points, their assets, and the player used by HTML export.
const files = { '.nojekyll': new Uint8Array(), LICENSE: await readFile('LICENSE') }
for (const name of [
  'index.html',
  'play.html',
  'temple.webp',
  'logo.svg',
  'THIRD-PARTY-NOTICES.txt',
  'offline/BattleKit-Play.html',
]) {
  files[name] = await readFile('dist/' + name)
}
for (const dir of ['assets', 'skills']) {
  for (const item of await readdir('dist/' + dir, { withFileTypes: true })) {
    assert.ok(
      item.isFile() && /^[\w-]+\.(js|css|svg|webp)$/.test(item.name),
      'Unexpected web asset: ' + item.name,
    )
    const key = dir + '/' + item.name
    files[key] = await readFile('dist/' + key)
  }
}
for (const name of ['index.html', 'play.html']) {
  const html = files[name].toString()
  for (const [, ref] of html.matchAll(/(?:src|href)="([^"]+)"/g)) {
    assert.ok(
      ref.startsWith('./') && Object.hasOwn(files, ref.slice(2)),
      name + ' missing relative asset ' + ref,
    )
  }
}
assert.ok(files['index.html'].toString().includes('content="./offline/BattleKit-Play.html"'))
const pack = (entries) => {
  const bytes = zipSync(entries, { level: 8, mtime: new Date(2000, 0, 1) })
  const unzipped = unzipSync(bytes)
  assert.deepEqual(Object.keys(unzipped).sort(), Object.keys(entries).sort())
  for (const [path, expected] of Object.entries(entries))
    assert.ok(Buffer.from(unzipped[path]).equals(expected), path)
  return bytes
}
files['BattleKit-Offline.zip'] = pack({
  'BattleKit.html': await readFile('dist/offline/BattleKit.html'),
  'BattleKit-Play.html': files['offline/BattleKit-Play.html'],
  LICENSE: files.LICENSE,
  'THIRD-PARTY-NOTICES.txt': files['THIRD-PARTY-NOTICES.txt'],
})
await mkdir('releases', { recursive: true })
const site = pack(files)
await writeFile('releases/BattleKit-Pages.zip', site)
console.log('releases/BattleKit-Pages.zip', Object.keys(files).length, 'files', site.length, 'B')
