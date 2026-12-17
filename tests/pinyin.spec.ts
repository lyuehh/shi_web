import { test, expect } from '@playwright/test'
import { readFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

test('拼音默认关闭、按需加载、设置与备份持久化且复制保留原文', async ({ page }) => {
  const requests: string[] = []
  page.on('request', (request) => requests.push(request.url()))
  await page.addInitScript(() => {
    Object.defineProperty(navigator, 'clipboard', {
      value: { writeText: async (text: string) => { document.documentElement.dataset.copied = text } },
    })
  })
  await page.goto('/')
  const poem = page.getByTestId('poem')
  await expect(poem).toContainText('绿蚁新醅酒')
  const original = await poem.locator('p').allTextContents()
  await expect(poem.locator('rt')).toHaveCount(0)
  expect(requests.some((url) => /\/assets\/pinyin-.*\.js/.test(url))).toBe(false)
  await page.getByRole('button', { name: '阅读设置', exact: true }).click()
  const toggle = page.getByRole('switch', { name: '显示拼音' })
  await expect(toggle).not.toBeChecked()
  await toggle.check()
  await expect(page.getByTestId('reading-preview').locator('rt').first()).toHaveText('wǎn')
  await expect(poem.locator('rt').first()).toHaveText('lǜ')
  expect(requests.some((url) => /\/assets\/pinyin-.*\.js/.test(url))).toBe(true)
  expect(requests.every((url) => new URL(url).origin === 'http://127.0.0.1:4173')).toBe(true)
  const download = page.waitForEvent('download')
  await page.getByRole('button', { name: '导出备份', exact: true }).click()
  const backup = readFileSync((await (await download).path())!, 'utf8')
  expect(JSON.parse(backup).preferences.showPinyin).toBe(true)
  await toggle.uncheck()
  await expect(poem.locator('rt')).toHaveCount(0)
  expect(await poem.locator('p').allTextContents()).toEqual(original)
  await page.getByLabel('导入备份文件').setInputFiles({ name: 'backup.json', mimeType: 'application/json', buffer: Buffer.from(backup) })
  await expect(toggle).toBeChecked()
  await page.getByRole('button', { name: '关闭设置', exact: true }).click()
  await page.reload()
  await expect(poem.locator('rt').first()).toHaveText('lǜ')
  await expect(page.getByRole('heading', { name: '问刘十九', exact: true, level: 1 })).toBeVisible()
  await page.getByRole('button', { name: '复制', exact: true }).click()
  const copied = await page.locator('html').getAttribute('data-copied')
  expect(copied).toContain('绿蚁新醅酒')
  expect(copied).not.toContain('lǜ')
  await page.getByRole('button', { name: '阅读设置', exact: true }).click()
  await toggle.uncheck()
  await page.reload()
  await expect(poem).toBeVisible()
  await expect(poem.locator('rt')).toHaveCount(0)
})

test('注音兼容窄屏大字号与最小行距', async ({ page }, testInfo) => {
  await page.goto('/')
  await page.getByRole('button', { name: '阅读设置', exact: true }).click()
  await page.getByRole('switch', { name: '显示拼音' }).check()
  await page.getByLabel('正文字号').fill('36')
  await page.getByLabel('行间距').fill('1.4')
  await page.getByRole('button', { name: '关闭设置', exact: true }).click()
  const poem = page.getByTestId('poem')
  await expect(poem.locator('rt').first()).toBeVisible()
  for (const width of [390, 768, 1440]) {
    await page.setViewportSize({ width, height: 900 })
    expect(await poem.evaluate((element) => element.scrollWidth <= element.clientWidth)).toBe(true)
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true)
    await page.screenshot({ path: join(tmpdir(), `shi-pinyin-${testInfo.project.name}-${width}.png`) })
  }
})

test('注音资源失败不影响原文，关闭开关可消除提示', async ({ page }) => {
  await page.route('**/assets/pinyin-*.js', (route) => route.abort())
  await page.goto('/')
  await expect(page.getByTestId('poem')).toContainText('绿蚁新醅酒')
  await page.getByRole('button', { name: '阅读设置', exact: true }).click()
  await page.getByRole('switch', { name: '显示拼音' }).check()
  await expect(page.getByRole('dialog').getByRole('alert')).toContainText('拼音资源加载失败')
  await expect(page.getByTestId('poem').locator('rt')).toHaveCount(0)
  await page.getByRole('switch', { name: '显示拼音' }).uncheck()
  await expect(page.getByRole('dialog').getByRole('alert')).toHaveCount(0)
  await page.getByRole('button', { name: '关闭设置', exact: true }).click()
  await expect(page.getByTestId('poem')).toContainText('绿蚁新醅酒')
})

test('子路径下长文注音保留缩进、段落和阅读展开状态', async ({ page }) => {
  await page.goto('http://127.0.0.1:4174/shelf/#/?work=640167')
  const poem = page.getByTestId('poem')
  await expect(poem).toContainText('太祖武皇帝')
  const original = await poem.locator('p').allTextContents()
  await page.getByRole('button', { name: '阅读设置', exact: true }).click()
  await page.getByRole('switch', { name: '显示拼音' }).check()
  await page.getByRole('button', { name: '关闭设置', exact: true }).click()
  await expect(poem.locator('rt').first()).toBeVisible()
  await expect(poem.locator('p').first()).toHaveCSS('text-indent', '48px')
  const restored = await poem.locator('p').evaluateAll((paragraphs) => paragraphs.map((paragraph) => {
    const clone = paragraph.cloneNode(true) as HTMLElement
    clone.querySelectorAll('rt').forEach((rt) => rt.remove())
    return clone.textContent
  }))
  expect(restored).toEqual(original)
  const details = page.locator('details').first()
  await details.locator('summary').click()
  await expect(details).toHaveAttribute('open', '')
  await page.getByRole('button', { name: '阅读设置', exact: true }).click()
  await page.getByRole('switch', { name: '显示拼音' }).uncheck()
  await page.getByRole('button', { name: '关闭设置', exact: true }).click()
  await expect(details).toHaveAttribute('open', '')
  expect(await poem.locator('p').allTextContents()).toEqual(original)
})
