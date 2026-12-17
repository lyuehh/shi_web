import type { Catalog, Favorite, Filter, SearchRow, Summary } from './types'

export const PAGE_SIZE = 50
const foldASCII = (s: string) => s.replace(/[A-Z]/g, (char) => char.toLowerCase())
export function matches(row: SearchRow, query: string) {
  const needle = foldASCII(query.trim())
  return [row.name, row.author, row.content].some((field) => foldASCII(field).includes(needle))
}

export function filterIds(rows: Summary[], catalog: Catalog, filter: Filter, favorites: Favorite[], matching?: Set<number>) {
  const favoriteTimes = new Map(favorites.map((f) => [f.id, f.createdAt]))
  const groups = Object.values(filter.groups).filter((names) => names.length)
  const sets = groups.map((names) => new Set(names.flatMap((name) => (catalog.links[name] || []).map(([id]) => id))))
  const selected = rows.filter((row) =>
    (!filter.authorId || row.authorId === filter.authorId) &&
    (!filter.dynasty || row.dynasty === filter.dynasty) &&
    (!filter.type || row.type === filter.type) &&
    (!filter.favorites || favoriteTimes.has(row.id)) &&
    (!matching || matching.has(row.id)) &&
    sets.every((set) => set.has(row.id)),
  ).map((row) => row.id)
  const names = groups.flat()
  const ranks = new Map(names.length === 1 ? catalog.links[names[0]] : [])
  selected.sort((a, b) => {
    if (filter.favorites) return (favoriteTimes.get(b)! - favoriteTimes.get(a)!) || a - b
    if (names.length === 1) {
      const x = ranks.get(a), y = ranks.get(b)
      if (x == null && y != null) return -1
      if (y == null && x != null) return 1
      return ((x ?? 0) - (y ?? 0)) || a - b
    }
    return a - b
  })
  return selected
}

export function paginate(ids: number[], requestedPage: number) {
  const pages = Math.max(1, Math.ceil(ids.length / PAGE_SIZE))
  const page = Math.min(pages - 1, Math.max(0, Math.floor(requestedPage) || 0))
  return { page, pages, total: ids.length, items: ids.slice(page * PAGE_SIZE, (page + 1) * PAGE_SIZE) }
}
