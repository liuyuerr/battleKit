import { preview } from 'vite'
import { mkdir, writeFile } from 'node:fs/promises'
import { chromium } from 'playwright'
import { pathToFileURL } from 'node:url'
import { resolve } from 'node:path'
import assert from 'node:assert/strict'

const browser = await chromium.launch({ channel: process.env.PW_BROWSER || 'chrome', headless: true })
const server = await preview({ preview: { host: '127.0.0.1', port: 0, open: false }, logLevel: 'error' })
const set = {
  service: 'local Vite preview or file://, empty browser cache',
  browser: browser.version(),
  samples: [],
}
const folder = 'artifacts/bench'
await mkdir(folder, { recursive: true })
try {
  for (const offline of [false, true]) {
    for (let n = 0; n < 5; n++) {
      const ctx = await browser.newContext({ viewport: { width: 1366, height: 768 }, offline })
      const page = await ctx.newPage()
      page.setDefaultTimeout(7000)
      await page.addInitScript(() => {
        const gaps = [],
          tasks = []
        Object.assign(window, { gaps, tasks })
        if (PerformanceObserver.supportedEntryTypes.includes('longtask')) {
          new PerformanceObserver((list) =>
            tasks.push(...list.getEntries().map((e) => [Math.round(e.startTime), Math.round(e.duration)])),
          ).observe({ type: 'longtask', buffered: true })
        }
        let last = 0
        const monitor = (t) => {
          if (last && t - last > 25) gaps.push([Math.round(t), Math.round(t - last)])
          last = t
          requestAnimationFrame(monitor)
        }
        requestAnimationFrame(monitor)
      })
      const url = offline
        ? pathToFileURL(resolve('dist/offline/BattleKit-Play.html')).href
        : server.resolvedUrls.local[0] + 'play.html'
      await page.goto(url)
      await page.waitForFunction(() => performance.getEntriesByName('battlekit-stage').length > 0)
      // A fresh swordsman starts in the three-target draw drill. A hotkey keeps that formation.
      assert.equal(await page.locator('#slots button').nth(1).getAttribute('data-skill-id'), 'ember_dash')
      await page.keyboard.press('2')
      await page.waitForFunction(() => document.getElementById('damage').textContent === '720')
      assert.equal(await page.locator('#hits').innerText(), '3')
      const sample = await page.evaluate(() => {
        const now = () => Math.round(performance.now())
        const mark = (k) => Number(performance.getEntriesByName(k)[0]?.startTime.toFixed(1))
        const resources = [
          ...performance.getEntriesByType('navigation'),
          ...performance.getEntriesByType('resource'),
        ].filter((t) => t.name.startsWith('http'))
        return {
          interactive: mark('battlekit-interactive'),
          sceneReady: mark('battlekit-stage'),
          fcp: mark('first-contentful-paint'),
          observed: now(),
          requests: resources.length,
          responseBytes: resources.reduce((sum, t) => sum + t.encodedBodySize, 0),
          slowIntervals: window.gaps,
          longTasks: window.tasks,
        }
      })
      assert.ok(sample.interactive >= 0 && sample.sceneReady >= sample.interactive)
      if (offline) assert.equal(sample.requests, 0)
      set.samples.push({ offline, n: n + 1, ...sample })
      await ctx.close()
    }
  }
  await writeFile(folder + '/startup.json', JSON.stringify(set, null, 2) + '\n')
  console.table(
    set.samples.map(({ slowIntervals, longTasks, ...s }) => ({
      ...s,
      slowIntervals: slowIntervals.length,
      longTasks: longTasks.length,
    })),
  )
} finally {
  await browser.close()
  await server.close()
}
