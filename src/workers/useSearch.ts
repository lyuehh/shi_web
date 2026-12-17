import { useEffect, useRef, useState } from 'react'
import type { Library } from '../data/client'
import type { Favorite, Filter } from '../data/types'
import type { Request, Response } from './search.worker'

export function useSearch(library: Library, filter: Filter, favorites: Favorite[]) {
  const worker = useRef<Worker>(null)
  const seq = useRef(0)
  const [attempt, setAttempt] = useState(0)
  const [state, setState] = useState({ ids: [] as number[], busy: true, error: '', progress: 0, ms: 0, key: '' })
  const key = JSON.stringify([filter, favorites, attempt])
  useEffect(() => {
    const instance = new Worker(new URL('./search.worker.ts', import.meta.url), { type: 'module' })
    worker.current = instance
    const init: Request = { type: 'init', base: library.base, manifest: library.manifest, catalog: library.catalog, summaries: library.summaries }
    instance.postMessage(init)
    instance.onerror = () => setState((s) => ({ ...s, busy: false, error: '搜索线程无法启动，请重试或刷新页面' }))
    return () => { instance.terminate(); worker.current = null }
  }, [library, attempt])
  useEffect(() => {
    const current = ++seq.current
    const instance = worker.current!
    instance.postMessage({ type: 'cancel', seq: current } satisfies Request)
    setState((s) => ({ ...s, busy: true, error: '', progress: 0, key }))
    instance.onmessage = ({ data }: MessageEvent<Response>) => {
      if (data.seq !== seq.current) return
      if (data.type === 'progress') setState((s) => ({ ...s, progress: data.loaded / data.total }))
      if (data.type === 'error') setState((s) => ({ ...s, busy: false, error: data.message }))
      if (data.type === 'result') setState((s) => ({ ...s, busy: false, error: '', ids: data.ids, ms: data.ms }))
    }
    const timer = setTimeout(() => instance.postMessage({ type: 'query', seq: current, filter, favorites } satisfies Request), filter.query.trim() ? 240 : 0)
    return () => { clearTimeout(timer); ++seq.current }
    // The serialized key captures filter and favorite values, not URL page/selection changes.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [library, key])
  return { ...state, busy: state.busy || state.key !== key, retry: () => setAttempt((n) => n + 1) }
}
