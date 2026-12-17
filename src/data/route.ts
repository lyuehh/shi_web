import { emptyFilter, type Filter } from './types'

export interface Route { filter: Filter; page: number; workId: number; context: boolean }
function positive(value: string | null) {
  const n = Number(value)
  return Number.isSafeInteger(n) && n > 0 ? n : 0
}
export function decodeRoute(search: URLSearchParams): Route {
  const filter = emptyFilter()
  filter.query = (search.get('q') || '').slice(0, 500)
  filter.authorId = positive(search.get('author'))
  filter.dynasty = search.get('dynasty') || ''
  filter.type = search.get('type') || ''
  filter.favorites = search.get('favorites') === '1'
  filter.groups = Object.create(null)
  for (const entry of search.getAll('group').slice(0, 100)) {
    try {
      const [group, name] = JSON.parse(entry)
      if (typeof group === 'string' && typeof name === 'string') {
        const names = filter.groups[group] ??= []
        if (!names.includes(name)) names.push(name)
      }
    } catch { /* Ignore malformed optional URL filters. */ }
  }
  return { filter, page: positive(search.get('page')), workId: positive(search.get('work')), context: search.get('context') === '1' }
}
export function encodeRoute(route: Route) {
  const p = new URLSearchParams()
  const f = route.filter
  if (f.query) p.set('q', f.query)
  if (f.authorId) p.set('author', String(f.authorId))
  if (f.dynasty) p.set('dynasty', f.dynasty)
  if (f.type) p.set('type', f.type)
  if (f.favorites) p.set('favorites', '1')
  for (const [group, names] of Object.entries(f.groups)) for (const name of names) p.append('group', JSON.stringify([group, name]))
  if (route.page) p.set('page', String(route.page))
  if (route.workId) p.set('work', String(route.workId))
  if (route.context) p.set('context', '1')
  return p
}
