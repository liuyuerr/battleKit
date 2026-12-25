// Run directly with node scripts/extensions-browser.mjs. Load a host extension before
// mounting the editor without changing the product entry point or writing a bundle.
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { basename } from 'node:path'
import { build } from 'esbuild'
import { chromium } from 'playwright'

const entry = `
import { registerCommand } from './packages/runtime'
registerCommand({
  op:'Probe', name:'自定义探针', track:'逻辑', color:'#4ad1b2', hint:'捕获时发出 detected 信号。', signals:['detected'],
  fields:[
    {key:'shape',type:'choice',title:'模式',default:'east',options:[['east','东'],['west','西']]},
    {key:'kind',type:'text',title:'方案',required:true,default:'example'},
    {key:'value',type:'number',title:'强度',min:0,max:10,step:0.1,default:3},
    {key:'buff',type:'text',title:'口令',default:''},
    {key:'target',type:'choice',title:'对象',options:[['nearest','最近敌人'],['self','施法者']],default:'nearest'}
  ],
  handler: ({emit}) => emit('detected')
})
import('./apps/editor/main.tsx')
`
const result = await build({
  stdin: { contents: entry, resolveDir: process.cwd() },
  jsx: 'automatic',
  bundle: true,
  format: 'iife',
  write: false,
  outfile: 'editor.js',
  minify: true,
})
const files = new Map(result.outputFiles.map((f) => ['/' + basename(f.path), f.text]))
const html = (await readFile('index.html', 'utf8'))
  .replace('</head>', '<link rel="stylesheet" href="./editor.css"></head>')
  .replace('/apps/editor/main.tsx', './editor.js')
const browser = await chromium.launch({ channel: process.env.PW_BROWSER || 'chrome', headless: true })
const issues = []
async function exercise(width, height, touch) {
  const page = await browser.newPage({
    viewport: { width, height },
    isMobile: touch,
    hasTouch: touch,
    locale: 'zh-CN',
  })
  page.setDefaultTimeout(6000)
  page.on('pageerror', (e) => issues.push(e.message))
  page.on('console', (m) => {
    if (m.type() === 'error') issues.push(m.text())
  })
  await page.route('http://editor.test/**', (route) => {
    const key = new URL(route.request().url()).pathname
    if (key === '/') return route.fulfill({ contentType: 'text/html', body: html })
    if (!files.has(key)) return route.fulfill({ path: 'public' + key })
    return route.fulfill({
      contentType: key.endsWith('.js') ? 'text/javascript' : 'text/css',
      body: files.get(key),
    })
  })
  const button = (name) => page.getByRole('button', { name, exact: true }).first()
  const field = (name) => page.getByLabel(name, { exact: true })
  const command = (op) => page.locator('.op-card').filter({ hasText: op })
  const act = (control) => (touch ? control.tap() : control.click())
  const change = async (name, value) => {
    await field(name).fill(String(value))
    await field(name).press('Enter')
  }
  await page.goto('http://editor.test/')
  await act(button('训练参数'))
  await act(button('霸体免控'))
  await change('伤害倍率', 2)
  assert(
    await page
      .locator('.modal-body')
      .evaluate((e) => e.scrollWidth === e.clientWidth && e.scrollHeight === e.clientHeight),
  )
  await act(button('应用参数'))
  await act(button('战斗日志'))
  assert.match(await page.locator('.trace.t-blocked').innerText(), /霸体免控/)
  assert.match(await page.locator('.trace.t-damage').innerText(), /372/)
  assert.match(await page.locator('.trace.t-add').innerText(), /灼烧/)
  await act(button('时间轴'))
  await act(button('添加事件'))
  assert.equal(await command('Damage').count(), 0)
  assert.equal(await command('HitEvent').count(), 1)
  await field('搜索命令').fill('detected')
  await act(command('Probe'))
  await field('模式').selectOption('west')
  await change('强度', 4.8)
  await change('口令', 'other')
  await field('新增事件的触发点').selectOption('detected')
  await act(button('添加下游事件'))
  await act(command('HitEvent'))
  if (touch) await act(button('关闭属性'))
  await act(button('战斗日志'))
  assert.match(await page.locator('.trace.t-signal').innerText(), /probe\.detected/)
  assert.match(await page.locator('.trace.t-damage').first().innerText(), /200/)
  await act(page.locator('.trace.t-signal'))
  assert.equal(await field('强度').inputValue(), '4.8')
  if (touch) await act(button('关闭属性'))
  await act(page.locator('.brief'))
  const prompt = await field('AI 上下文预览').inputValue()
  const instructions = prompt.split('\n当前技能\n')[0]
  assert(instructions.includes('默认经验包　按本次玩法和操作目标安排节奏。'))
  assert(instructions.includes('probe.detected'))
  assert(instructions.includes('buff.burn.applied'))
  assert(!instructions.includes('buff.burn.tick'))
  for (const phrase of [
    'Probe 自定义探针',
    'value=0..10',
    'start|detected',
    'HitEvent 命中事件',
    'Summon 召唤伙伴',
  ])
    assert(prompt.includes(phrase), phrase)
  const skill = JSON.parse(prompt.split('\n当前技能\n').at(-1))
  assert.equal(skill.steps.probe.shape, 'west')
  assert.equal(skill.steps.probe.value, 4.8)
  assert.equal(skill.steps.probe.buff, 'other')
  assert.equal(skill.steps.hit_event.on, 'probe.detected')
  for (const field of ['armor', 'multiplier', 'rules', 'attack', 'defense', 'targetHp'])
    assert(!Object.hasOwn(skill, field))
  await act(page.locator('.ai-skills summary'))
  const help = await page.locator('.ai-skills').innerText()
  for (const name of ['battlekit-design', 'battlekit-extend']) assert(help.includes('.agents/skills/' + name))
  await act(button('关闭弹窗'))
  await act(button('训练参数'))
  await act(button('恢复技能预设'))
  await act(button('应用参数'))
  assert.equal(await page.locator('.training-label').count(), 0)
  assert.equal(await page.locator('.trace.t-blocked').count(), 0)
  assert.match(await page.locator('.trace.t-damage').first().innerText(), /100/)
  assert(await page.evaluate(() => document.body.clientWidth === document.body.scrollWidth))
  await page.close()
  console.log('✓ editor command and local battle rules', width, height, touch ? 'touch' : 'mouse')
}
try {
  await exercise(1280, 720, false)
  await exercise(390, 844, true)
  assert.deepEqual(issues, [])
} finally {
  await browser.close()
}
