import { chromium } from 'playwright'
import { preview } from 'vite'
import { mkdir, writeFile } from 'node:fs/promises'

const server = await preview({ preview: { host: '127.0.0.1', port: 0, open: false }, logLevel: 'error' })
const records = []
try {
  const cases = [
    ['default', []],
    ['software-2d', ['--disable-accelerated-2d-canvas']],
    ['software-all', ['--disable-gpu']],
    ['desync', []],
    ['default', []],
  ]
  for (const [name, args] of cases) {
    const b = await chromium.launch({ channel: process.env.PW_BROWSER || 'chrome', args, headless: true })
    try {
      const page = await b.newPage({ viewport: { width: 1366, height: 768 } })
      page.setDefaultTimeout(9000)
      await page.addInitScript((mode) => {
        const trace = (window.samples = { gaps: [], cpu: [], longTasks: [] })
        if (PerformanceObserver.supportedEntryTypes.includes('longtask')) {
          new PerformanceObserver((list) =>
            trace.longTasks.push(
              ...list.getEntries().map((v) => [Math.round(v.startTime), Math.round(v.duration)]),
            ),
          ).observe({ type: 'longtask', buffered: true })
        }
        if (mode === 'desync') {
          const orig = HTMLCanvasElement.prototype.getContext
          HTMLCanvasElement.prototype.getContext = function (kind, options) {
            return orig.call(this, kind, kind === '2d' ? { ...options, desynchronized: true } : options)
          }
        }
        let old = 0
        const watch = (t) => {
          if (old && t - old > 25) trace.gaps.push([Math.round(t), Math.round(t - old)])
          old = t
          requestAnimationFrame(watch)
        }
        requestAnimationFrame(watch)
      }, name)
      await page.goto(server.resolvedUrls.local[0] + 'play.html')
      await page.waitForFunction(() => performance.getEntriesByName('battlekit-stage').length)
      for (let cast = 1; cast <= 2; cast++) {
        await page.keyboard.press('r')
        await page.locator('[data-action=attack]').click()
        await page.waitForFunction(() => document.querySelector('#damage').textContent === '240')
        const values = await page.evaluate(() => {
          const mark = (k) => Math.round(performance.getEntriesByName(k)[0]?.startTime)
          return {
            interactive: mark('battlekit-interactive'),
            stage: mark('battlekit-stage'),
            fcp: mark('first-contentful-paint'),
            until: Math.round(performance.now()),
            longTasks: window.samples.longTasks.splice(0),
            gaps: window.samples.gaps.splice(0),
          }
        })
        records.push({ name, cast, ...values })
        console.log(name, cast, values.stage, values.gaps.map((a) => a[1]).join('/'))
      }
    } finally {
      await b.close()
    }
  }
  await mkdir('artifacts/bench', { recursive: true })
  await writeFile('artifacts/bench/startup-compare.json', JSON.stringify(records, null, 2) + '\n')
} finally {
  await server.close()
}
