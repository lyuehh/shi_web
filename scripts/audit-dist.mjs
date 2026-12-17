import { readdir, readFile } from 'node:fs/promises'
import { resolve, extname, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'
import { createHash } from 'node:crypto'

const root = resolve(dirname(fileURLToPath(import.meta.url)), '../dist')
async function scan(directory) {
  for (const entry of await readdir(directory, { withFileTypes: true })) {
    const path = resolve(directory, entry.name)
    if (entry.name.startsWith('.') || entry.isSymbolicLink()) throw new Error(`产物含隐藏文件或符号链接：${path}`)
    if (entry.isDirectory()) await scan(path)
    else if (!['.html', '.css', '.js', '.json'].includes(extname(path))) throw new Error(`非静态产物：${path}`)
  }
}
await scan(root)
const manifest = JSON.parse(await readFile(resolve(root, 'data/manifest.json'), 'utf8'))
for (const ref of [manifest.catalog, manifest.summaries, ...manifest.search, ...manifest.works.resources, ...manifest.authors.resources]) {
  const bytes = await readFile(resolve(root, 'data', ref.path))
  if (bytes.length !== ref.bytes || createHash('sha256').update(bytes).digest('hex') !== ref.sha256) throw new Error(`产物分片校验失败：${ref.path}`)
}
console.log(`静态产物审计通过：${manifest.count} 篇作品；无原数据库、SQL、服务端程序或隐藏文件。`)
