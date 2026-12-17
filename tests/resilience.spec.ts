import { expect, test } from '@playwright/test'

test('静态子路径下资源、Worker 与 Hash 刷新正常', async ({ page }) => {
  const requests: string[] = []
  page.on('request', (r) => requests.push(r.url()))
  await page.goto('http://127.0.0.1:4174/shelf/#/?work=10020')
  await expect(page.getByRole('heading', { name: '问刘十九', level: 1 })).toBeVisible()
  await page.getByRole('textbox', { name: '搜索诗文' }).fill('_')
  await expect(page.getByTestId('result-count')).toHaveText('2 篇')
  expect(requests.every((url) => new URL(url).pathname.startsWith('/shelf/'))).toBe(true)
  await page.reload()
  await expect(page.getByTestId('result-count')).toHaveText('2 篇')
  await expect(page.getByRole('heading', { name: '问刘十九', level: 1 })).toBeVisible()
})

test('搜索语料失败后重试，不将不完整语料显示为零结果', async ({ page, context }) => {
  // BrowserContext routes also cover fetch requests issued inside a Worker.
  await context.route('**/data/search.*.json', (route) => route.fulfill({ status: 503, body: 'unavailable' }))
  await page.goto('/')
  await expect(page.getByTestId('result-count')).toHaveText('10,273 篇')
  await page.getByRole('textbox', { name: '搜索诗文' }).fill('_')
  await expect(page.getByTestId('result-count')).toHaveText('暂不可用')
  await expect(page.getByRole('button', { name: '重试搜索' })).toBeVisible()
  await context.unroute('**/data/search.*.json')
  await page.getByRole('button', { name: '重试搜索' }).click()
  await expect(page.getByTestId('result-count')).toHaveText('2 篇')
})

test('同一会话固定版本，刷新后拒绝不兼容清单', async ({ page }) => {
  await page.goto('/')
  await expect(page.getByTestId('result-count')).toHaveText('10,273 篇')
  await page.route('**/manifest.json', (route) => route.fulfill({ contentType: 'application/json', body: '{"schema":99}' }))
  await page.goto('/#/?work=640167')
  await expect(page.getByTestId('poem')).toContainText('太祖武皇帝')
  await page.reload()
  await expect(page.getByText('数据版本不兼容，请刷新页面', { exact: true })).toBeVisible()
  await page.unroute('**/manifest.json')
  await page.getByRole('button', { name: '重新加载' }).click()
  await expect(page.getByTestId('poem')).toContainText('太祖武皇帝')
})

test('实际收藏事务写入失败时保留原状态', async ({ page }) => {
  await page.goto('/')
  await expect(page.getByRole('button', { name: '收藏作品', exact: true })).toBeEnabled()
  await page.evaluate(() => {
    IDBObjectStore.prototype.add = () => { throw new DOMException('full', 'QuotaExceededError') }
  })
  await page.getByRole('button', { name: '收藏作品', exact: true }).click()
  await expect(page.getByRole('status', { name: '通知' })).toContainText('收藏保存失败')
  await expect(page.getByRole('button', { name: '收藏作品', exact: true })).toBeEnabled()
  await page.reload()
  await expect(page.getByRole('button', { name: '收藏作品', exact: true })).toBeEnabled()
})

test('长文收藏前后滚动和展开章节保持不变', async ({ page }) => {
  await page.goto('/#/?work=10020')
  await page.getByText('赏析', { exact: true }).click()
  const scroll = page.getByTestId('reader-scroll')
  await scroll.evaluate((node) => { node.scrollTop = 150 })
  const before = await scroll.evaluate((node) => node.scrollTop)
  // Keyboard activation avoids Playwright scrolling the toolbar into view.
  await page.getByRole('button', { name: '收藏作品', exact: true }).evaluate((node: HTMLButtonElement) => node.click())
  await expect(page.getByRole('button', { name: '取消收藏', exact: true })).toBeAttached()
  expect(await scroll.evaluate((node) => node.scrollTop)).toBe(before)
  await expect(page.locator('details').filter({ has: page.getByText('赏析', { exact: true }) })).toHaveAttribute('open', '')
})

test('关闭并重新启动浏览器后收藏仍在', async ({ playwright, browserName }, testInfo) => {
  const directory = testInfo.outputPath('persistent-profile')
  let context = await playwright[browserName].launchPersistentContext(directory)
  try {
    let page = await context.newPage()
    await page.goto('http://127.0.0.1:4173/#/?work=10020')
    await page.getByRole('button', { name: '收藏作品', exact: true }).click()
    await expect(page.getByRole('button', { name: '取消收藏', exact: true })).toBeVisible()
    await context.close()
    context = await playwright[browserName].launchPersistentContext(directory)
    page = await context.newPage()
    await page.goto('http://127.0.0.1:4173/#/?work=10020')
    await expect(page.getByRole('button', { name: '取消收藏', exact: true })).toBeVisible()
  } finally { await context.close() }
})
