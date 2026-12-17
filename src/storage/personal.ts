import { openDB, type DBSchema } from 'idb'
import type { Favorite, Preferences } from '../data/types'

interface PersonalDB extends DBSchema {
  favorites: { key: [string, number]; value: Favorite; indexes: { library: string } }
}
const database = () => openDB<PersonalDB>('shi-personal', 1, {
  upgrade(db) {
    const store = db.createObjectStore('favorites', { keyPath: ['library', 'id'] })
    store.createIndex('library', 'library')
  },
  blocking(_current, _blocked, event) { (event.target as IDBDatabase).close() },
})
export const defaultPreferences: Preferences = { schema: 1, theme: 'system', fontSize: 24, lineHeight: 2.1, showPinyin: false }
export function validatePreferences(value: unknown): Preferences {
  if (!value || typeof value !== 'object') throw new Error('阅读设置格式无效')
  const p = value as Preferences
  if (p.schema !== 1 || !['light', 'dark', 'system'].includes(p.theme) ||
    !Number.isFinite(p.fontSize) || p.fontSize < 16 || p.fontSize > 36 ||
    !Number.isFinite(p.lineHeight) || p.lineHeight < 1.4 || p.lineHeight > 3 ||
    (p.showPinyin !== undefined && typeof p.showPinyin !== 'boolean')) throw new Error('阅读设置版本或范围无效')
  // Schema 1 backups made before phonetic annotations default to plain text.
  return { schema: 1, theme: p.theme, fontSize: p.fontSize, lineHeight: p.lineHeight, showPinyin: p.showPinyin ?? false }
}
export function readPreferences(): Preferences {
  const raw = localStorage.getItem('shi-reading')
  return raw ? validatePreferences(JSON.parse(raw)) : { ...defaultPreferences }
}
export function savePreferences(preferences: Preferences) {
  localStorage.setItem('shi-reading', JSON.stringify(validatePreferences(preferences)))
}
export async function listFavorites(library: string) {
  const db = await database()
  try { return await db.getAllFromIndex('favorites', 'library', library) }
  finally { db.close() }
}
export async function setFavorite(library: string, id: number, enabled: boolean, knownIds: Set<number>) {
  if (!knownIds.has(id)) throw new Error('无法收藏未知作品')
  const db = await database()
  const tx = db.transaction('favorites', 'readwrite')
  try {
    const key: [string, number] = [library, id]
    if (!enabled) await tx.store.delete(key)
    else if (!await tx.store.get(key)) await tx.store.add({ library, id, createdAt: Date.now() })
    await tx.done
  } catch (error) {
    await tx.done.catch(() => {})
    throw error
  } finally { db.close() }
}
export interface Backup { schema: 1; library: string; exportedAt: string; favorites: Favorite[]; preferences: Preferences }
export const MAX_BACKUP_BYTES = 2 * 1024 * 1024
export function parseBackup(text: string, library: string, knownIds: Set<number>): Backup {
  if (new TextEncoder().encode(text).length > MAX_BACKUP_BYTES) throw new Error('备份文件不能超过 2 MB')
  let data: Backup
  try { data = JSON.parse(text) } catch { throw new Error('备份不是有效的 JSON 文件') }
  if (!data || data.schema !== 1 || data.library !== library || !Array.isArray(data.favorites)) throw new Error('备份版本或内容库身份不匹配')
  const preferences = validatePreferences(data.preferences)
  const unique = new Map<number, Favorite>()
  for (const row of data.favorites) {
    if (!row || row.library !== library || !Number.isSafeInteger(row.id) || !knownIds.has(row.id) ||
      !Number.isSafeInteger(row.createdAt) || row.createdAt < 0 || row.createdAt > Date.now() + 86400000) throw new Error('备份含未知作品或无效收藏时间，未导入')
    const previous = unique.get(row.id)
    if (!previous || row.createdAt < previous.createdAt) unique.set(row.id, { library, id: row.id, createdAt: row.createdAt })
  }
  return { schema: 1, library, exportedAt: data.exportedAt, favorites: [...unique.values()], preferences }
}
export async function mergeBackup(backup: Backup) {
  const db = await database()
  const tx = db.transaction('favorites', 'readwrite')
  try {
    for (const row of backup.favorites) {
      if (!await tx.store.get([row.library, row.id])) await tx.store.add(row)
    }
    await tx.done
  } catch (error) {
    try { tx.abort() } catch { /* The failed transaction may already be inactive. */ }
    await tx.done.catch(() => {})
    throw error
  } finally { db.close() }
}
