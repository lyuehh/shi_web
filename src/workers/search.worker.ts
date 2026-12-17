/// <reference lib="webworker" />
import { fetchResource } from '../data/client'
import { filterIds, matches } from '../data/query'
import type { Catalog, Favorite, Filter, Manifest, SearchRow, Summary } from '../data/types'

export type Request =
  | { type: 'init'; manifest: Manifest; base: string; catalog: Catalog; summaries: Summary[] }
  | { type: 'query'; seq: number; filter: Filter; favorites: Favorite[] }
  | { type: 'cancel'; seq: number }
export type Response =
  | { type: 'progress'; seq: number; loaded: number; total: number }
  | { type: 'result'; seq: number; ids: number[]; ms: number }
  | { type: 'error'; seq: number; message: string }

let manifest: Manifest, base: string, catalog: Catalog, summaries: Summary[]
let newest = 0
let corpus: SearchRow[] | undefined
let preparing: Promise<SearchRow[]> | undefined
const send = (response: Response) => self.postMessage(response)
const yieldTask = () => new Promise<void>((resolve) => setTimeout(resolve, 0))

function prepare() {
  if (corpus) return Promise.resolve(corpus)
  if (!preparing) {
    preparing = (async () => {
      const rows: SearchRow[] = []
      const total = manifest.search.reduce((n, r) => n + r.bytes, 0)
      let loaded = 0
      for (const ref of manifest.search) {
        const chunk = await fetchResource<SearchRow[]>(base, ref)
        if (!Array.isArray(chunk) || !chunk.every((r) => Number.isSafeInteger(r.id) &&
          [r.name, r.author, r.content].every((value) => typeof value === 'string'))) throw new Error('搜索语料格式损坏')
        rows.push(...chunk)
        loaded += ref.bytes
        send({ type: 'progress', seq: newest, loaded, total })
      }
      if (rows.length !== manifest.count || new Set(rows.map((r) => r.id)).size !== manifest.count) throw new Error('搜索语料不完整')
      corpus = rows
      return rows
    })().finally(() => { preparing = undefined })
  }
  return preparing
}

self.onmessage = async ({ data }: MessageEvent<Request>) => {
  if (data.type === 'init') {
    ;({ manifest, base, catalog, summaries } = data)
    return
  }
  newest = data.seq
  if (data.type === 'cancel') return
  const { seq, filter, favorites } = data
  const start = performance.now()
  try {
    let matching: Set<number> | undefined
    if (filter.query.trim()) {
      const rows = await prepare()
      if (seq !== newest) return
      matching = new Set()
      for (let i = 0; i < rows.length; i += 128) {
        if (seq !== newest) return
        for (const row of rows.slice(i, i + 128)) if (matches(row, filter.query)) matching.add(row.id)
        await yieldTask()
      }
    }
    if (seq !== newest) return
    send({ type: 'result', seq, ids: filterIds(summaries, catalog, filter, favorites, matching), ms: performance.now() - start })
  } catch (error) {
    if (seq === newest) send({ type: 'error', seq, message: error instanceof Error ? error.message : '搜索失败，请重试' })
  }
}
