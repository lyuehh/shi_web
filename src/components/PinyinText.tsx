import { memo, useEffect, useMemo, useState } from 'react'
import type { annotate } from '../data/pinyin'
import s from '../App.module.css'

type Annotator = typeof annotate

export function usePinyin(enabled: boolean) {
  const [convert, setConvert] = useState<Annotator | null>(null)
  const [error, setError] = useState(false)
  useEffect(() => {
    if (!enabled || convert) return
    let alive = true
    setError(false)
    import('../data/pinyin').then((module) => {
      if (alive) setConvert(() => module.annotate)
    }).catch(() => { if (alive) setError(true) })
    return () => { alive = false }
  }, [enabled, convert])
  return { convert: enabled ? convert : null, error: enabled && error, loading: enabled && !convert && !error }
}

export const PinyinText = memo(function PinyinText({ text, convert }: { text: string; convert: Annotator | null }) {
  const tokens = useMemo(() => convert?.(text), [text, convert])
  if (!tokens) return <>{text}</>
  return <>{tokens.map(({ origin, reading }, index) => reading
    ? <ruby className={s.pinyinRuby} key={index}>{origin}<rt aria-hidden="true">{reading}</rt></ruby>
    : origin)}</>
})

export function PinyinStatus({ loading, error }: { loading: boolean; error: boolean }) {
  if (error) return <p className={s.dataNote} role="alert">拼音资源加载失败，原文仍可阅读。请刷新页面重试。</p>
  if (loading) return <p className={s.dataNote} role="status">正在准备拼音…</p>
  return null
}
