import { DatabaseSync } from 'node:sqlite'
import { createHash } from 'node:crypto'
import { readFile, mkdir, writeFile, rename } from 'node:fs/promises'
import { resolve, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'
import { gzipSync, brotliCompressSync, constants } from 'node:zlib'

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const source = resolve(process.env.SHI_DB || resolve(root, '../shi/db.sqlite3'))
const output = resolve(root, 'public/data')
const hash = (bytes) => createHash('sha256').update(bytes).digest('hex')
const before = hash(await readFile(source))
const db = new DatabaseSync(source, { readOnly: true })
const all = (sql) => db.prepare(sql).all()
const text = (value) => value ?? ''
const resources = []

await mkdir(output, { recursive: true })

async function resource(kind, data) {
  const bytes = Buffer.from(JSON.stringify(data))
  const sha256 = hash(bytes)
  const path = `${kind}.${sha256.slice(0, 16)}.json`
  await writeFile(resolve(output, path), bytes)
  const result = { path, sha256, bytes: bytes.length }
  resources.push({
    ...result,
    gzip: gzipSync(bytes).length,
    brotli: brotliCompressSync(bytes, { params: { [constants.BROTLI_PARAM_QUALITY]: 5 } }).length,
  })
  return result
}

async function shards(kind, records, budget = 512 * 1024) {
  const result = []
  const index = {}
  let chunk = [], size = 2
  async function flush() {
    if (!chunk.length) return
    const ref = await resource(kind, chunk)
    const position = result.push(ref) - 1
    for (const row of chunk) index[row.id] = position
    chunk = []
    size = 2
  }
  for (const row of records) {
    const length = Buffer.byteLength(JSON.stringify(row)) + 1
    if (size + length > budget) await flush()
    chunk.push(row)
    size += length
  }
  await flush()
  return { resources: result, index }
}

try {
  const rawWorks = all('SELECT * FROM works ORDER BY id')
  const ids = new Set(rawWorks.map((w) => w.id))
  const links = Object.create(null)
  for (const row of all('SELECT category, work_id, MIN(ordernumber) AS rank FROM category_works GROUP BY category, work_id ORDER BY category, rank, work_id')) {
    if (!ids.has(row.work_id)) throw new Error(`无效关联作品 ${row.work_id}`)
    ;(links[row.category] ??= []).push([row.work_id, row.rank])
  }
  const categories = all('SELECT * FROM categories ORDER BY ordernumber, id').map((c) => ({
    id: c.id, name: text(c.name), library: text(c.library), press: text(c.press),
    slogan: text(c.slogan), intro: text(c.intro), count: links[c.name]?.length ?? 0,
  }))
  const registered = new Set(categories.map((c) => c.name))
  for (const name of Object.keys(links).filter((name) => !registered.has(name))) {
    categories.push({ id: -(categories.length + 1), name, library: '未归类集合', press: '', slogan: '', intro: '', count: links[name].length })
  }
  const authors = all(`SELECT a.id, a.name, a.dynasty, a.intro, COUNT(w.id) AS count
    FROM authors a LEFT JOIN works w ON w.author_id=a.id GROUP BY a.id ORDER BY count DESC, a.id`)
    .map((a) => ({ id: a.id, name: text(a.name), dynasty: text(a.dynasty), intro: text(a.intro), count: a.count }))
  const summaries = rawWorks.map((w) => ({
    id: w.id, authorId: w.author_id ?? 0, name: text(w.name), author: text(w.author_name),
    dynasty: text(w.dynasty), type: text(w.type),
    preview: [...text(w.content)].slice(0, 90).join('').replace(/\s+/gu, ' ').trim(),
  }))
  const works = rawWorks.map((w) => ({
    id: w.id, foreword: text(w.foreword), content: text(w.content), intro: text(w.intro),
    annotation: text(w.annotation), translation: text(w.translation), appreciation: text(w.appreciation),
    reviews: text(w.famous_reviews), layout: text(w.layout),
    categories: Object.keys(links).filter((name) => links[name].some(([id]) => id === w.id)),
  }))
  const search = rawWorks.map((w) => ({
    id: w.id, name: text(w.name), author: text(w.author_name), content: text(w.content),
  }))
  const catalog = await resource('catalog', {
    categories, authors: authors.map(({ intro, ...a }) => a), links,
    dynasties: all("SELECT DISTINCT dynasty FROM works WHERE dynasty IS NOT NULL ORDER BY dynasty").map((r) => r.dynasty),
    types: all("SELECT DISTINCT type FROM works WHERE type IS NOT NULL ORDER BY type").map((r) => r.type),
    total: works.length,
  })
  const summaryRef = await resource('summaries', summaries)
  const workShards = await shards('works', works)
  const authorShards = await shards('authors', authors.map(({ id, intro }) => ({ id, intro })), 128 * 1024)
  const searchShards = await shards('search', search)
  if (Object.keys(workShards.index).length !== ids.size) throw new Error('作品分片不完整')
  const after = hash(await readFile(source))
  if (before !== after) throw new Error('源数据库在导出期间发生变化')
  const manifest = {
    schema: 1, library: 'xiaoshi-original-v1', version: before.slice(0, 16), sourceHash: before,
    count: works.length, catalog, summaries: summaryRef, works: workShards, authors: authorShards,
    search: searchShards.resources,
  }
  // Publish the manifest last; content-addressed resources from earlier versions remain valid.
  await writeFile(resolve(output, 'manifest.tmp'), JSON.stringify(manifest))
  await rename(resolve(output, 'manifest.tmp'), resolve(output, 'manifest.json'))
  const totals = {}
  for (const r of resources) {
    const kind = r.path.split('.')[0]
    const total = totals[kind] ??= { files: 0, bytes: 0, gzip: 0, brotli: 0, maxShard: 0 }
    total.files++
    for (const key of ['bytes', 'gzip', 'brotli']) total[key] += r[key]
    total.maxShard = Math.max(total.maxShard, r.bytes)
  }
  await writeFile(resolve(output, 'export-report.json'), JSON.stringify({ sourceHash: before, totals }, null, 2))
  console.log(JSON.stringify({ works: works.length, authors: authors.length, categories: categories.length, sourceHash: before, totals }, null, 2))
} finally {
  db.close()
}
