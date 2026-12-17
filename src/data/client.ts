import type { AuthorDetail, Catalog, Detail, Manifest, Resource, Summary } from './types'

export async function fetchResource<T>(base: string, ref: Resource, signal?: AbortSignal): Promise<T> {
  if (!/^[a-z]+\.[a-f0-9]{16}\.json$/.test(ref.path)) throw new Error('无效的分片路径')
  const response = await fetch(new URL(ref.path, base), { signal })
  if (!response.ok) throw new Error(`分片加载失败（${response.status}），请重试；若版本已更新，请刷新页面。`)
  const bytes = await response.arrayBuffer()
  if (bytes.byteLength !== ref.bytes) throw new Error('分片不完整，请重试')
  const digest = await crypto.subtle.digest('SHA-256', bytes)
  const hash = [...new Uint8Array(digest)].map((v) => v.toString(16).padStart(2, '0')).join('')
  if (hash !== ref.sha256) throw new Error('分片校验失败，请刷新页面或重试')
  try { return JSON.parse(new TextDecoder().decode(bytes)) as T }
  catch { throw new Error('分片格式损坏，请重试') }
}

export class Library {
  readonly base: string
  readonly byId: Map<number, Summary>
  private cache = new Map<string, Detail[] | AuthorDetail[]>()
  private pending = new Map<string, Promise<Detail[] | AuthorDetail[]>>()
  constructor(readonly manifest: Manifest, readonly catalog: Catalog, readonly summaries: Summary[], base: string) {
    this.base = base
    this.byId = new Map(summaries.map((row) => [row.id, row]))
  }
  private async shard<T extends Detail | AuthorDetail>(ref: Resource): Promise<T[]> {
    const cached = this.cache.get(ref.path)
    if (cached) {
      this.cache.delete(ref.path)
      this.cache.set(ref.path, cached)
      return cached as T[]
    }
    let request = this.pending.get(ref.path)
    if (!request) {
      request = fetchResource<T[]>(this.base, ref).then((rows) => {
        if (!Array.isArray(rows) || !rows.every((r) => Number.isSafeInteger(r.id))) throw new Error('分片结构损坏')
        this.cache.set(ref.path, rows)
        // At most eight byte-budgeted shards are retained.
        while (this.cache.size > 8) this.cache.delete(this.cache.keys().next().value!)
        return rows
      }).finally(() => this.pending.delete(ref.path))
      this.pending.set(ref.path, request)
    }
    return await request as T[]
  }
  async work(id: number) {
    const ref = this.manifest.works.resources[this.manifest.works.index[id]]
    if (!ref) throw new Error('未找到这篇作品，请从作品列表重新选择')
    const rows = await this.shard<Detail>(ref)
    const row = rows.find((row) => row.id === id)
    if (!row || typeof row.content !== 'string') throw new Error('作品分片损坏，请重试')
    return row
  }
  async author(id: number) {
    const ref = this.manifest.authors.resources[this.manifest.authors.index[id]]
    if (!ref) return ''
    const rows = await this.shard<AuthorDetail>(ref)
    const row = rows.find((row) => row.id === id)
    if (!row || typeof row.intro !== 'string') throw new Error('作者资料损坏，请重试')
    return row.intro
  }
}

export async function loadLibrary() {
  if (!window.isSecureContext || !crypto.subtle) throw new Error('请通过 HTTPS 或 localhost 打开书房，以便校验静态数据。')
  const base = new URL(`${import.meta.env.BASE_URL}data/`, document.baseURI).href
  const response = await fetch(new URL('manifest.json', base), { cache: 'no-cache' })
  if (!response.ok) throw new Error('无法加载诗词库，请检查网络后重试')
  const manifest = await response.json() as Manifest
  if (manifest.schema !== 1 || !manifest.library || !manifest.works?.index || !manifest.search?.length) {
    throw new Error('数据版本不兼容，请刷新页面')
  }
  const [catalog, summaries] = await Promise.all([
    fetchResource<Catalog>(base, manifest.catalog),
    fetchResource<Summary[]>(base, manifest.summaries),
  ])
  if (!Array.isArray(summaries) || summaries.length !== manifest.count || catalog.total !== manifest.count ||
      !Array.isArray(catalog.categories) || !Array.isArray(catalog.authors)) throw new Error('诗词库结构不完整')
  return new Library(manifest, catalog, summaries, base)
}
