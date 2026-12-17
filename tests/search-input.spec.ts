import { test, expect, type Locator } from '@playwright/test'

async function compose(input: Locator, value: string) {
  await input.evaluate((element, text) => {
    const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!
    setter.call(element, text)
    element.dispatchEvent(new CompositionEvent('compositionupdate', { bubbles: true, data: text }))
    element.dispatchEvent(new InputEvent('input', { bubbles: true, data: text, inputType: 'insertCompositionText', isComposing: true }))
  }, value)
}

test('中文组词期间不更新路由或检索，确认后支持连续输入、清空和历史恢复', async ({ page }) => {
  await page.goto('/')
  await expect(page.getByTestId('result-count')).toHaveText('10,273 篇')
  const input = page.getByRole('textbox', { name: '搜索诗文' })
  await input.focus()
  const initialUrl = page.url()
  await input.dispatchEvent('compositionstart', { data: '' })
  for (const draft of ['wen', '问', '问liu', '问刘']) {
    await compose(input, draft)
    // Exceed the search debounce to catch accidental searches of unfinished text.
    await page.waitForTimeout(300)
    await expect(input).toHaveValue(draft)
    await expect(input).toBeFocused()
    expect(page.url()).toBe(initialUrl)
    await expect(page.getByTestId('result-count')).toHaveText('10,273 篇')
  }
  await input.dispatchEvent('compositionend', { data: '问刘' })
  await expect(page).toHaveURL(/q=%E9%97%AE%E5%88%98/)
  await expect(page.getByTestId('work-10020')).toBeVisible()
  await expect(page.getByTestId('result-count')).not.toHaveText('检索中')
  const committedUrl = page.url()
  const count = await page.getByTestId('result-count').textContent()
  await input.dispatchEvent('compositionstart', { data: '' })
  await compose(input, '问刘shi jiu')
  await page.waitForTimeout(300)
  expect(page.url()).toBe(committedUrl)
  await expect(page.getByTestId('result-count')).toHaveText(count!)
  await compose(input, '问刘十九')
  await input.dispatchEvent('compositionend', { data: '十九' })
  // Some browsers emit a final input event after compositionend.
  await input.dispatchEvent('input', { data: '十九', inputType: 'insertText', isComposing: false })
  await expect(input).toHaveValue('问刘十九')
  await expect(page.getByTestId('result-count')).toHaveText('1 篇')
  await expect(input).toBeFocused()
  await page.getByRole('button', { name: '清除搜索', exact: true }).click()
  await expect(input).toHaveValue('')
  await expect(page.getByTestId('result-count')).toHaveText('10,273 篇')
  await page.goBack()
  await expect(input).toHaveValue('问刘十九')
  await expect(page.getByTestId('result-count')).toHaveText('1 篇')
  await page.goForward()
  await expect(input).toHaveValue('')
})

test('Chromium 原生 IME 组词保持焦点且只提交最终汉字', async ({ page, context, browserName }) => {
  test.skip(browserName !== 'chromium', '原生 IME 调试协议仅 Chromium 支持')
  await page.goto('/')
  await expect(page.getByTestId('result-count')).toHaveText('10,273 篇')
  const input = page.getByRole('textbox', { name: '搜索诗文' })
  await input.focus()
  const url = page.url()
  const cdp = await context.newCDPSession(page)
  for (const text of ['wen', '问', '问刘十九']) {
    await cdp.send('Input.imeSetComposition', { text, selectionStart: text.length, selectionEnd: text.length })
    await page.waitForTimeout(300)
    await expect(input).toHaveValue(text)
    await expect(input).toBeFocused()
    expect(page.url()).toBe(url)
  }
  await cdp.send('Input.insertText', { text: '问刘十九' })
  await expect(input).toHaveValue('问刘十九')
  await expect(page.getByTestId('result-count')).toHaveText('1 篇')
  await cdp.detach()
})
