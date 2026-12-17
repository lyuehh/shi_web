import { test, expect } from '@playwright/test'

test('记录首屏、首次与热搜索、主线程任务和 Worker 堆内存', async ({ page, browserName, browser, context }, testInfo) => {
  test.skip(browserName !== 'chromium', 'Worker 堆采样使用 Chromium DevTools Protocol')
  await page.addInitScript(() => {
    const durations: number[] = []
    Object.assign(window, { shiLongTasks: durations })
    new PerformanceObserver((list) => {
      durations.push(...list.getEntries().map((entry) => entry.duration))
    }).observe({ type: 'longtask', buffered: true })
  })
  const start = performance.now()
  await page.goto('/')
  await expect(page.getByTestId('poem')).toBeVisible()
  await expect(page.getByTestId('result-count')).toHaveText('10,273 篇')
  const firstReadMs = performance.now() - start
  const initialBytes = await page.evaluate(() => performance.getEntriesByType('resource').reduce((n, r) => n + (r as PerformanceResourceTiming).decodedBodySize, 0))
  const input = page.getByRole('textbox', { name: '搜索诗文' })
  const first = performance.now()
  await input.fill('_')
  await expect(page.getByTestId('result-count')).toHaveText('2 篇')
  const firstSearchMs = performance.now() - first
  const repeat = performance.now()
  await input.fill('%')
  await expect(page.getByTestId('result-count')).toHaveText('0 篇')
  const hotSearchMs = performance.now() - repeat
  const main = await context.newCDPSession(page)
  const mainHeap = await main.send('Runtime.getHeapUsage')
  const root = await browser.newBrowserCDPSession()
  const { targetInfo: pageTarget } = await main.send('Target.getTargetInfo')
  const { targetInfos } = await root.send('Target.getTargets')
  const target = targetInfos.find((t) => t.type === 'worker' && t.url.includes('search.worker') && t.browserContextId === pageTarget.browserContextId)
  expect(target).toBeTruthy()
  const { sessionId } = await root.send('Target.attachToTarget', { targetId: target!.targetId })
  const workerHeap = await new Promise<unknown>((resolve, reject) => {
    const timeout = setTimeout(() => reject(new Error('Worker 堆采样超时')), 5000)
    root.on('Target.receivedMessageFromTarget', (event) => {
      const response = JSON.parse(event.message)
      if (event.sessionId === sessionId && response.id === 1) {
        clearTimeout(timeout)
        resolve(response.result)
      }
    })
    void root.send('Target.sendMessageToTarget', { sessionId, message: JSON.stringify({ id: 1, method: 'Runtime.getHeapUsage' }) })
  })
  const longTasks = await page.evaluate(() => (window as unknown as { shiLongTasks: number[] }).shiLongTasks)
  const result = { firstReadMs, initialDecodedBytes: initialBytes, firstSearchMs, hotSearchMs, mainHeap, workerHeap, mainLongTasks: longTasks }
  console.log('PERFORMANCE', JSON.stringify(result))
  await testInfo.attach('本地性能采样.json', { body: JSON.stringify(result, null, 2), contentType: 'application/json' })
  await root.detach()
  await main.detach()
})
