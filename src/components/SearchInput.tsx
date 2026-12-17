import { useEffect, useRef, useState } from 'react'

export function SearchInput({ query, onCommit }: { query: string; onCommit: (query: string) => void }) {
  const [draft, setDraft] = useState(query)
  const composing = useRef(false)

  useEffect(() => {
    if (!composing.current) setDraft(query)
  }, [query])

  const commit = (value: string) => {
    const next = value.slice(0, 500)
    setDraft(next)
    if (next !== query) onCommit(next)
  }

  return <input
    aria-label="搜索诗文"
    placeholder="寻一句诗，一位故人…"
    value={draft}
    onCompositionStart={() => { composing.current = true }}
    onCompositionEnd={(event) => {
      composing.current = false
      commit(event.currentTarget.value)
    }}
    onChange={(event) => {
      // Keep IME candidates local; routing can otherwise interrupt composition.
      if (composing.current || (event.nativeEvent as InputEvent).isComposing) {
        setDraft(event.currentTarget.value)
      } else {
        commit(event.currentTarget.value)
      }
    }}
  />
}
