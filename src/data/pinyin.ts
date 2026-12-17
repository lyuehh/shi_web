import { pinyin } from 'pinyin-pro'

export function annotate(text: string) {
  // Convert whole lines for contextual readings without rewriting the source text.
  return pinyin(text, { type: 'all', toneType: 'symbol', traditional: true, toneSandhi: false })
    .map(({ origin, pinyin: reading, isZh }) => ({ origin, reading: isZh ? reading : '' }))
}
