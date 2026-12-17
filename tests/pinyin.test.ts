import { describe, expect, it } from 'vitest'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { annotate } from '../src/data/pinyin'
import { PinyinText } from '../src/components/PinyinText'

describe('原文注音', () => {
  it('保留声调并按完整语句判断多音字', () => {
    expect(annotate('银行行长，重庆。').map((token) => token.reading))
      .toEqual(['yín', 'háng', 'háng', 'zhǎng', '', 'chóng', 'qìng', ''])
    expect(annotate('绿蚁新醅酒，').map((token) => token.reading))
      .toEqual(['lǜ', 'yǐ', 'xīn', 'pēi', 'jiǔ', ''])
  })
  it('支持繁体且不改写空格、标点、非汉字及补充平面字符', () => {
    const text = '學而時習之，ABC 123😀𠮷\n\n  晚来天欲雪。\r\n'
    const tokens = annotate(text)
    expect(tokens.map((token) => token.origin).join('')).toBe(text)
    expect(tokens[0]).toEqual({ origin: '學', reading: 'xué' })
    expect(tokens.find((token) => token.origin === '😀')?.reading).toBe('')
    expect(annotate('')).toEqual([])
  })
  it('使用安全的 ruby 文本节点，关闭时不调用转换函数', () => {
    const text = '<script>晚</script>'
    const enabled = renderToStaticMarkup(createElement(PinyinText, { text, convert: annotate }))
    expect(enabled).toContain('<rt aria-hidden="true">wǎn</rt>')
    expect(enabled).not.toContain('<script>')
    expect(enabled).toContain('&lt;script&gt;')
    const disabled = renderToStaticMarkup(createElement(PinyinText, { text, convert: null }))
    expect(disabled).not.toContain('<ruby')
    expect(disabled).toBe('&lt;script&gt;晚&lt;/script&gt;')
  })
})
