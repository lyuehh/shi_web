import 'fake-indexeddb/auto'
import { beforeEach, describe, expect, it } from 'vitest'
import { deleteDB } from 'idb'
import { defaultPreferences, listFavorites, mergeBackup, parseBackup, setFavorite, validatePreferences } from '../src/storage/personal'

const library = 'xiaoshi-original-v1'
const ids = new Set([10020, 10024])
const backup = () => ({ schema: 1, library, exportedAt: new Date().toISOString(), favorites: [{ id: 10020, library, createdAt: 10 }], preferences: defaultPreferences })
beforeEach(async () => { await deleteDB('shi-personal') })

describe('本地收藏和备份', () => {
  it('幂等收藏不重置时间，关闭重开数据库仍持久化', async () => {
    await setFavorite(library, 10020, true, ids)
    const first = await listFavorites(library)
    await setFavorite(library, 10020, true, ids)
    expect(await listFavorites(library)).toEqual(first)
    await expect(setFavorite(library, -1, true, ids)).rejects.toThrow('未知作品')
    await setFavorite(library, 10020, false, ids)
    expect(await listFavorites(library)).toEqual([])
  })
  it('不同内容库收藏隔离，合并不会删除现有项或重置已有时间', async () => {
    await setFavorite(library, 10024, true, ids)
    const input = parseBackup(JSON.stringify(backup()), library, ids)
    await mergeBackup(input)
    const first = await listFavorites(library)
    await mergeBackup({ ...input, favorites: [{ id: 10020, library, createdAt: 20 }] })
    expect(await listFavorites(library)).toEqual(first)
    expect(first).toHaveLength(2)
    expect(await listFavorites('other-library')).toEqual([])
  })
  it.each([
    ['无效 JSON', '{'],
    ['空对象', 'null'],
    ['版本', JSON.stringify({ ...backup(), schema: 2 })],
    ['来源', JSON.stringify({ ...backup(), library: 'other' })],
    ['无效作品', JSON.stringify({ ...backup(), favorites: [{ id: -1, library, createdAt: 10 }] })],
    ['无效时间', JSON.stringify({ ...backup(), favorites: [{ id: 10020, library, createdAt: '10' }] })],
    ['设置越界', JSON.stringify({ ...backup(), preferences: { ...defaultPreferences, fontSize: 1000 } })],
    ['过大文件', ' '.repeat(2 * 1024 * 1024 + 1)],
  ])('拒绝%s，已有收藏不受影响', async (_name, text) => {
    await setFavorite(library, 10024, true, ids)
    expect(() => parseBackup(text, library, ids)).toThrow()
    expect((await listFavorites(library)).map((f) => f.id)).toEqual([10024])
  })
  it('仅返回经过校验的阅读设置', () => {
    expect(validatePreferences({ ...defaultPreferences, extra: 'ignored' })).toEqual(defaultPreferences)
    expect(() => validatePreferences({ ...defaultPreferences, lineHeight: NaN })).toThrow()
  })
})
