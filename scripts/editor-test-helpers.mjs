// Inspect the actual in-memory author draft without making a save or touching localStorage.
export async function activeSkill(page) {
  const previous = await page.locator('.bench-nav button[aria-pressed="true"]').getAttribute('title')
  const tab = (name) => page.locator('.bench-nav button[title="' + name + '"]')
  if (previous !== 'JSON') await tab('JSON').click()
  const doc = JSON.parse(await page.getByLabel('技能 JSON 源码', { exact: true }).inputValue())
  if (previous !== 'JSON') await tab(previous).click()
  return doc
}
export async function storeDraft(page) {
  const button = page.locator('header.topbar button.save-skill')
  if (await button.isVisible()) {
    await button.click()
    await page.locator('.save-success').waitFor()
  }
}
