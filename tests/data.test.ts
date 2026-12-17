import { describe, expect, it, afterAll } from 'vitest'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { createHash } from 'node:crypto'
import { DatabaseSync } from 'node:sqlite'
import { emptyFilter, type Catalog, type Filter, type Manifest, type SearchRow, type Summary, type Detail } from '../src/data/types'
import { filterIds, matches, paginate } from '../src/data/query'
import { decodeRoute, encodeRoute } from '../src/data/route'
import { fetchResource, Library } from '../src/data/client'

const dir = resolve('public/data')
const json = <T>(path: string): T => JSON.parse(readFileSync(resolve(dir, path), 'utf8'))
const manifest = json<Manifest>('manifest.json')
const catalog = json<Catalog>(manifest.catalog.path)
const summaries = json<Summary[]>(manifest.summaries.path)
const corpus = manifest.search.flatMap((ref) => json<SearchRow[]>(ref.path))
const db = new DatabaseSync(process.env.SHI_DB || '../shi/db.sqlite3', { readOnly: true })
afterAll(() => db.close())

function sqlIds(f: Filter) {
  const clauses = ['1=1']
  const values: (string | number)[] = []
  if (f.query.trim()) {
    clauses.push("(name LIKE ? ESCAPE '\\' OR author_name LIKE ? ESCAPE '\\' OR content LIKE ? ESCAPE '\\')")
    const pattern = '%' + f.query.trim().replace(/[\\%_]/g, '\\$&') + '%'
    values.push(pattern, pattern, pattern)
  }
  if (f.authorId) { clauses.push('author_id=?'); values.push(f.authorId) }
  if (f.dynasty) { clauses.push('dynasty=?'); values.push(f.dynasty) }
  if (f.type) { clauses.push('type=?'); values.push(f.type) }
  const names: string[] = []
  for (const group of Object.values(f.groups)) {
    if (!group.length) continue
    clauses.push(`id IN (SELECT work_id FROM category_works WHERE category IN (${group.map(() => '?').join(',')}))`)
    values.push(...group)
    names.push(...group)
  }
  let order = 'id'
  if (names.length === 1) {
    order = '(SELECT MIN(ordernumber) FROM category_works WHERE category=? AND work_id=works.id), id'
    values.push(names[0])
  }
  return db.prepare(`SELECT id FROM works WHERE ${clauses.join(' AND ')} ORDER BY ${order}`).all(...values).map((r) => r.id)
}

describe('真实数据与原 SQL 对照', () => {
  it('作品、作者、分类、只读源库与所有分片完整', () => {
    expect(summaries).toHaveLength(10273)
    expect(catalog.authors).toHaveLength(1621)
    expect(catalog.categories).toHaveLength(364)
    expect(catalog.categories.filter((c) => c.library === '未归类集合')).toHaveLength(17)
    const source = readFileSync(process.env.SHI_DB || '../shi/db.sqlite3')
    expect(createHash('sha256').update(source).digest('hex')).toBe(manifest.sourceHash)
    for (const ref of [manifest.catalog, manifest.summaries, ...manifest.works.resources, ...manifest.authors.resources, ...manifest.search]) {
      const bytes = readFileSync(resolve(dir, ref.path))
      expect(bytes.length).toBe(ref.bytes)
      expect(createHash('sha256').update(bytes).digest('hex')).toBe(ref.sha256)
    }
    const shards = manifest.works.resources.map((ref) => json<Detail[]>(ref.path))
    const works = shards.flat()
    expect(works.map((w) => w.id)).toEqual(summaries.map((w) => w.id))
    for (const w of works) expect(shards[manifest.works.index[w.id]].some((r) => r.id === w.id)).toBe(true)
    expect(Math.max(...manifest.works.resources.map((r) => r.bytes))).toBeLessThanOrEqual(524288)
    expect(works.find((w) => w.id === 10020)).toMatchObject({ layout: 'center' })
  })
  const cases: [string, Partial<Filter>, number | undefined][] = [
    ['全部', {}, 10273], ['李白', { authorId: 10041 }, 144],
    ['清明节日', { groups: { 节日: ['清明'] } }, 12],
    ['清明节气', { groups: { 节气: ['清明'] } }, 12],
    ['重叠清明', { groups: { 节日: ['清明'], 节气: ['清明'] } }, 12],
    ['组合筛选', { authorId: 10041, dynasty: '唐', type: 'shi', groups: { 分类: ['月', '思乡'], 诗集: ['唐诗三百首'] } }, undefined],
    ['关键词', { query: '明月' }, undefined],
    ['百分号', { query: '%' }, 0], ['下划线', { query: '_' }, 2],
    ['反斜杠', { query: '\\' }, undefined], ['SQL 字符串', { query: "' OR 1=1 --" }, 0],
    ['ASCII 大小写', { query: 'A' }, undefined],
    ['简繁保留', { query: '明月幾時有' }, undefined],
  ]
  it.each(cases)('%s 与原 SQL 的完整顺序一致', (_name, partial, count) => {
    const filter = { ...emptyFilter(), ...partial }
    const matching = filter.query.trim() ? new Set(corpus.filter((r) => matches(r, filter.query)).map((r) => r.id)) : undefined
    const actual = filterIds(summaries, catalog, filter, [], matching)
    expect(actual).toEqual(sqlIds(filter))
    if (count !== undefined) expect(actual).toHaveLength(count)
  })
  it('所有分类的去重与单分类排序一致', () => {
    for (const c of catalog.categories) {
      const filter = { ...emptyFilter(), groups: { [c.library]: [c.name] } }
      expect(filterIds(summaries, catalog, filter, [])).toEqual(sqlIds(filter))
    }
  })
  it('边界分页、稳定排序及跨页连续性', () => {
    const ids = filterIds(summaries, catalog, { ...emptyFilter(), authorId: 10041 }, [])
    expect(paginate(ids, 999)).toMatchObject({ page: 2, total: 144, pages: 3 })
    expect(paginate(ids, 999).items).toHaveLength(44)
    expect(new Set([...paginate(ids, 0).items, ...paginate(ids, 1).items, ...paginate(ids, 2).items]).size).toBe(144)
    expect(paginate([], -1)).toEqual({ page: 0, pages: 1, total: 0, items: [] })
    const favorites = [{ id: 10020, createdAt: 1, library: manifest.library }, { id: 10024, createdAt: 2, library: manifest.library }]
    expect(filterIds(summaries, catalog, { ...emptyFilter(), favorites: true }, favorites)).toEqual([10024, 10020])
  })
})
describe('边界与数据安全', () => {
  it('不跨字段匹配、不折叠非 ASCII 字符、不把通配符当模式', () => {
    const row = { id: 1, name: 'ab', author: 'CD', content: 'É_100%\\' }
    expect(matches(row, 'bC')).toBe(false)
    expect(matches(row, 'cd')).toBe(true)
    expect(matches(row, 'é')).toBe(false)
    expect(matches(row, '100%\\')).toBe(true)
    expect(matches(row, '_')).toBe(true)
  })
  it('Hash 参数完整往返与恶意格式处理', () => {
    const route = { filter: { ...emptyFilter(), groups: { 教材: ['小学一册'], 节日: ['清明'] }, query: '_%\\', authorId: 10041 }, page: 2, workId: 10020, context: true }
    expect(decodeRoute(encodeRoute(route))).toEqual(route)
    expect(decodeRoute(new URLSearchParams('page=-2&group=broken&work=NaN')).workId).toBe(0)
    expect(decodeRoute(new URLSearchParams('work=10020')).context).toBe(false)
  })
  it('损坏数据、未知 ID 不默默混用版本', async () => {
    await expect(fetchResource('http://localhost/', { path: '../manifest.json', bytes: 0, sha256: '' })).rejects.toThrow('路径')
    const library = new Library(manifest, catalog, summaries, 'http://localhost/')
    await expect(library.work(-1)).rejects.toThrow('未找到')
  })
})
