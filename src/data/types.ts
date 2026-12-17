export interface Resource { path: string; sha256: string; bytes: number }
export interface Shards { resources: Resource[]; index: Record<string, number> }
export interface Manifest {
  schema: 1
  library: string
  version: string
  sourceHash: string
  count: number
  catalog: Resource
  summaries: Resource
  works: Shards
  authors: Shards
  search: Resource[]
}
export interface Category {
  id: number; name: string; library: string; press: string
  slogan: string; intro: string; count: number
}
export interface Author { id: number; name: string; dynasty: string; count: number }
export interface Catalog {
  categories: Category[]
  authors: Author[]
  links: Record<string, [number, number | null][]>
  dynasties: string[]
  types: string[]
  total: number
}
export interface Summary {
  id: number; authorId: number; name: string; author: string
  dynasty: string; type: string; preview: string
}
export interface Detail {
  id: number; foreword: string; content: string; intro: string
  annotation: string; translation: string; appreciation: string
  reviews: string; layout: string; categories: string[]
}
export interface AuthorDetail { id: number; intro: string }
export interface SearchRow { id: number; name: string; author: string; content: string }
export interface Filter {
  query: string
  groups: Record<string, string[]>
  authorId: number
  dynasty: string
  type: string
  favorites: boolean
}
export interface Favorite { library: string; id: number; createdAt: number }
export interface Preferences { schema: 1; theme: 'light' | 'dark' | 'system'; fontSize: number; lineHeight: number; showPinyin: boolean }
export const libraryOrder = ['分类', '教材', '诗集', '节日', '节气', '词牌', '未归类集合']
export const emptyFilter = (): Filter => ({ query: '', groups: {}, authorId: 0, dynasty: '', type: '', favorites: false })
export const typeName = (type: string) => ({ shi: '诗', ci: '词', qu: '曲', fu: '赋', wen: '文' }[type] || type || '未标注')
export const categoryLabel = (c: Category) => c.library === '教材' ? `${c.name.trim()} · ${c.press || '未标注版本'}` : c.name.trim()
