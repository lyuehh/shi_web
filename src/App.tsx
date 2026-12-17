import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import { loadLibrary, type Library } from './data/client'
import { decodeRoute, encodeRoute, type Route } from './data/route'
import { emptyFilter, type Favorite, type Filter, type Preferences, typeName } from './data/types'
import { paginate, PAGE_SIZE } from './data/query'
import { defaultPreferences, listFavorites, MAX_BACKUP_BYTES, mergeBackup, parseBackup, readPreferences, savePreferences, setFavorite } from './storage/personal'
import { useSearch } from './workers/useSearch'
import { Filters } from './components/Filters'
import { Reader } from './components/Reader'
import { Settings } from './components/Settings'
import { Icon } from './components/Icon'
import s from './App.module.css'

export default function App() {
  const [library, setLibrary] = useState<Library>()
  const [error, setError] = useState('')
  const [attempt, setAttempt] = useState(0)
  useEffect(() => {
    let alive = true
    setError('')
    loadLibrary().then((data) => { if (alive) setLibrary(data) }).catch((e: Error) => { if (alive) setError(e.message) })
    return () => { alive = false }
  }, [attempt])
  if (!library) return <main className={s.boot}><div className={s.brandSeal}>拾</div><h1>拾诗</h1><p>{error || '一卷诗书，片刻清闲。正在准备书房…'}</p>{error && <button onClick={() => setAttempt((n) => n + 1)}>重新加载</button>}<small>静态诗词库 · 无账号 · 无云同步</small></main>
  return <Bookroom library={library}/>
}

function Bookroom({ library }: { library: Library }) {
  const [params, setParams] = useSearchParams()
  const route = useMemo(() => decodeRoute(params), [params])
  const [favorites, setFavorites] = useState<Favorite[]>([])
  const [storageReady, setStorageReady] = useState(false)
  const [favoriteBusy, setFavoriteBusy] = useState(false)
  const [message, setMessage] = useState('')
  const [preferences, setPreferences] = useState<Preferences>(defaultPreferences)
  const [settingsOpen, setSettingsOpen] = useState(false)
  const [drawerOpen, setDrawerOpen] = useState(false)
  const channel = useRef<BroadcastChannel | null>(null)
  const drawer = useRef<HTMLDialogElement>(null)
  const list = useRef<HTMLDivElement>(null)
  const knownIds = useMemo(() => new Set(library.byId.keys()), [library])
  const favoriteIds = useMemo(() => new Set(favorites.map((f) => f.id)), [favorites])
  const search = useSearch(library, route.filter, favorites)
  const page = paginate(search.ids, route.page)
  const selectedIndex = search.ids.indexOf(route.workId)
  const moveAllowed = route.context && selectedIndex >= 0 && !search.busy && !search.error
  const navigate = (next: Route, replace = false) => setParams(encodeRoute(next), { replace })
  const changeFilter = (filter: Filter, replace = false) => navigate({
    ...route, filter, page: 0, context: false,
    workId: matchMedia('(max-width: 640px)').matches ? 0 : route.workId,
  }, replace)
  const refreshFavorites = useCallback(async () => {
    try {
      const rows = await listFavorites(library.manifest.library)
      setFavorites(rows)
      setStorageReady(true)
      const unknown = rows.filter((row) => !knownIds.has(row.id)).length
      if (unknown) setMessage(`有 ${unknown} 篇旧收藏不在当前内容库中，已保留在备份中，未删除。`)
    } catch {
      setStorageReady(false)
      setMessage('无法访问浏览器收藏存储，阅读仍可使用；请检查隐私模式或存储权限后重试。')
    }
  }, [library, knownIds])
  useEffect(() => {
    void refreshFavorites()
    try { setPreferences(readPreferences()) } catch { setMessage('阅读设置无法读取，已使用默认设置。') }
    if ('BroadcastChannel' in window) {
      channel.current = new BroadcastChannel('shi-personal')
      channel.current.onmessage = () => { void refreshFavorites() }
    }
    const focus = () => { void refreshFavorites() }
    window.addEventListener('focus', focus)
    window.addEventListener('storage', focus)
    return () => { channel.current?.close(); window.removeEventListener('focus', focus); window.removeEventListener('storage', focus) }
  }, [refreshFavorites])
  useEffect(() => {
    const media = matchMedia('(prefers-color-scheme: dark)')
    const update = () => { document.documentElement.dataset.theme = preferences.theme === 'system' ? media.matches ? 'dark' : 'light' : preferences.theme }
    update()
    media.addEventListener('change', update)
    return () => media.removeEventListener('change', update)
  }, [preferences.theme])
  useEffect(() => {
    if (params.size === 0) setParams(encodeRoute({ filter: emptyFilter(), page: 0, workId: 10020, context: true }), { replace: true })
  }, [params, setParams])
  useEffect(() => {
    if (!search.busy && !search.error && route.page !== page.page) setParams((previous) => {
      const next = decodeRoute(previous)
      return encodeRoute({ ...next, page: page.page })
    }, { replace: true })
  }, [search.busy, search.error, route.page, page.page, setParams])
  useEffect(() => { list.current?.scrollTo(0, 0) }, [page.page, JSON.stringify(route.filter)])
  useEffect(() => {
    if (drawerOpen) {
      const previous = document.activeElement as HTMLElement | null
      drawer.current?.showModal()
      return () => { previous?.focus() }
    }
  }, [drawerOpen])
  useEffect(() => {
    const title = library.byId.get(route.workId)?.name
    document.title = title ? `${title} · 拾诗` : '拾诗 · 诗有千年，读来如新'
  }, [library, route.workId])

  const notifyTabs = () => {
    channel.current?.postMessage('favorites-changed')
    try { localStorage.setItem('shi-favorites-event', String(Date.now())) } catch { /* BroadcastChannel and focus refresh remain available. */ }
  }
  const toggleFavorite = async () => {
    if (favoriteBusy || !storageReady) return
    setFavoriteBusy(true)
    try {
      await setFavorite(library.manifest.library, route.workId, !favoriteIds.has(route.workId), knownIds)
      await refreshFavorites()
      notifyTabs()
      setMessage(favoriteIds.has(route.workId) ? '已取消收藏' : '已收藏，保存在当前浏览器中')
    } catch { setMessage('收藏保存失败，原收藏状态未改变。请检查存储权限或可用空间后重试。') }
    finally { setFavoriteBusy(false) }
  }
  const changePreferences = (next: Preferences) => {
    setPreferences(next)
    try { savePreferences(next) } catch { setMessage('设置已临时应用，但浏览器不允许持久保存。') }
  }
  const exportBackup = async () => {
    try {
      const current = await listFavorites(library.manifest.library)
      const data = { schema: 1, library: library.manifest.library, exportedAt: new Date().toISOString(), favorites: current, preferences }
      const url = URL.createObjectURL(new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' }))
      const a = document.createElement('a')
      a.href = url
      a.download = `拾诗备份-${new Date().toISOString().slice(0, 10)}.json`
      a.click()
      setTimeout(() => URL.revokeObjectURL(url), 1000)
      setMessage('收藏与设置备份已导出，请妥善保管。')
    } catch { setMessage('无法读取收藏，未导出备份，请重试。') }
  }
  const importBackup = async (file: File) => {
    try {
      if (file.size > MAX_BACKUP_BYTES) throw new Error('备份文件不能超过 2 MB')
      const backup = parseBackup(await file.text(), library.manifest.library, knownIds)
      await mergeBackup(backup)
      await refreshFavorites()
      notifyTabs()
      setPreferences(backup.preferences)
      try { savePreferences(backup.preferences); setMessage('备份已合并导入，现有收藏已保留。') }
      catch { setMessage('收藏已合并导入；阅读设置仅临时应用，无法持久保存。') }
    } catch (e) { setMessage(e instanceof Error ? e.message : '导入失败，未修改现有收藏') }
  }
  const pick = (id: number) => navigate({ ...route, workId: id, context: true })
  const move = (delta: number) => {
    if (!moveAllowed) return
    const index = selectedIndex + delta
    if (index < 0 || index >= search.ids.length) return
    navigate({ ...route, workId: search.ids[index], page: Math.floor(index / PAGE_SIZE) })
  }
  const toggleCategory = (group: string, name: string) => {
    const current = route.filter.groups[group] || []
    changeFilter({ ...route.filter, groups: { ...route.filter.groups, [group]: current.includes(name) ? current.filter((v) => v !== name) : [...current, name] } })
  }
  const chips: { label: string; remove: () => void }[] = Object.entries(route.filter.groups).flatMap(([group, names]) => names.map((name) => ({ label: `${group} · ${name.trim()}`, remove: () => toggleCategory(group, name) })))
  if (route.filter.authorId) chips.push({ label: library.catalog.authors.find((a) => a.id === route.filter.authorId)?.name || '未知作者', remove: () => changeFilter({ ...route.filter, authorId: 0 }) })
  if (route.filter.dynasty) chips.push({ label: route.filter.dynasty, remove: () => changeFilter({ ...route.filter, dynasty: '' }) })
  if (route.filter.type) chips.push({ label: typeName(route.filter.type), remove: () => changeFilter({ ...route.filter, type: '' }) })
  const filterProps = { catalog: library.catalog, filter: route.filter, onChange: changeFilter, favoriteCount: favorites.filter((f) => knownIds.has(f.id)).length, onClose: () => setDrawerOpen(false) }
  return <div className={s.app}>
    <header className={s.header}>
      <a className={s.brand} href="#/" aria-label="拾诗首页"><span className={s.brandSeal}>拾</span><span className={s.brandName}>拾诗<small>一卷诗书，一方天地</small></span></a>
      <label className={s.mainSearch}><Icon name="search" size={20}/><input aria-label="搜索诗文" placeholder="寻一句诗，一位故人…" value={route.filter.query} onChange={(e) => changeFilter({ ...route.filter, query: e.target.value.slice(0, 500) }, true)}/>{route.filter.query ? <button aria-label="清除搜索" onClick={() => changeFilter({ ...route.filter, query: '' })}><Icon name="close" size={16}/></button> : <span>标题 · 作者 · 正文</span>}</label>
      <div className={s.headerActions}><span className={s.headerMotto}>诗有千年，读来如新</span><button className={s.settingsButton} onClick={() => setSettingsOpen(true)} aria-label="阅读设置"><Icon name="sliders"/><span>阅读设置</span></button></div>
    </header>
    <div className={`${s.workspace} ${route.workId ? s.hasSelection : ''}`}>
      <aside className={s.sidebar} aria-label="书房筛选"><Filters {...filterProps}/></aside>
      <section className={s.results} aria-label="作品列表">
        <div className={s.resultsHeader}><div><span className={s.eyebrow}>字里行间，自有天地</span><h2>{route.filter.favorites ? '我的收藏' : '诗文集'}<span data-testid="result-count">{search.busy ? '检索中' : search.error ? '暂不可用' : `${page.total.toLocaleString()} 篇`}</span></h2></div><button className={s.filterButton} onClick={() => setDrawerOpen(true)} aria-label="打开筛选"><Icon name="filter"/>筛选</button></div>
        {(chips.length > 0 || route.filter.query) && <div className={s.chips}>{chips.map((chip) => <button key={chip.label} onClick={chip.remove}>{chip.label}<Icon name="close" size={12}/></button>)}<button className={s.clearFilters} onClick={() => changeFilter({ ...emptyFilter(), favorites: route.filter.favorites })}>清空条件</button></div>}
        <div className={s.resultSubline}><span>{route.filter.favorites ? '把喜欢的诗，留在身边' : '总有一句，恰好读懂此刻'}</span><span>每页 50 篇</span></div>
        <div className={s.workList} ref={list} aria-busy={search.busy}>
          {search.busy ? <div className={s.searchState} role="status"><Icon name="search" size={24}/><p>{route.filter.query ? '正在检索诗词…' : '正在整理书页…'}</p>{route.filter.query && <><small>首次全文搜索需准备约 19.4 MB 语料，<br/>完成前不会显示不完整结果。</small><progress max="1" value={search.progress}/><small>{Math.round(search.progress * 100)}%</small></>}</div> :
          search.error ? <div className={s.searchState} role="alert"><p>{search.error}</p><button onClick={search.retry}>重试搜索</button></div> :
          page.total === 0 ? <div className={s.searchState}><Icon name={route.filter.favorites ? 'bookmark' : 'search'} size={28}/><h3>{route.filter.favorites ? '还没有遇见收藏的诗' : '暂未找到这句诗'}</h3><p>{route.filter.favorites ? '在阅读页点击收藏，喜欢的诗就会留在这里。' : '试试更短的关键词，或减少一些筛选条件。'}</p><button onClick={() => changeFilter(emptyFilter())}>浏览全部作品</button></div> :
          page.items.map((id, index) => {
            const row = library.byId.get(id)!
            return <button className={`${s.workItem} ${route.workId === id ? s.workSelected : ''}`} key={id} onClick={() => pick(id)} aria-current={route.workId === id ? 'true' : undefined} data-testid={`work-${id}`}>
              <div className={s.workTitle}><h3>{row.name}</h3>{favoriteIds.has(id) && <Icon name="bookmark" size={14}/>}<span className={s.workNumber}>{String(page.page * PAGE_SIZE + index + 1).padStart(2, '0')}</span></div><div className={s.workMeta}>{row.dynasty} <span>·</span> {row.author}<small>{typeName(row.type)}</small></div><p>{row.preview}</p>
            </button>
          })}
        </div>
        <nav className={s.pagination} aria-label="作品分页"><button disabled={search.busy || !!search.error || page.page === 0} aria-label="上一页" onClick={() => navigate({ ...route, page: page.page - 1 })}><Icon name="chevron" style={{ transform: 'rotate(180deg)' }}/></button><span>{page.page + 1} <i>/</i> {search.busy || search.error ? '…' : page.pages}</span><button disabled={search.busy || !!search.error || page.page + 1 >= page.pages} aria-label="下一页" onClick={() => navigate({ ...route, page: page.page + 1 })}><Icon name="chevron"/></button></nav>
      </section>
      <main className={s.reader} aria-label="诗文阅读">
        <div className={s.readerToolbar}><button className={s.backToList} onClick={() => navigate({ ...route, workId: 0, context: true })}><Icon name="arrow"/>作品列表</button><span className={s.readerCaption}><Icon name="book" size={15}/>慢读一首诗</span><div><button aria-label="上一篇" disabled={!moveAllowed || selectedIndex === 0} onClick={() => move(-1)}><Icon name="chevron" size={14} style={{ transform: 'rotate(180deg)' }}/><span>上一篇</span></button><button aria-label="下一篇" disabled={!moveAllowed || selectedIndex === search.ids.length - 1} onClick={() => move(1)}><span>下一篇</span><Icon name="chevron" size={14}/></button></div></div>
        {route.workId ? <Reader library={library} id={route.workId} preferences={preferences} favorite={favoriteIds.has(route.workId)} favoriteBusy={favoriteBusy} storageReady={storageReady} onFavorite={toggleFavorite} onAuthor={(authorId) => changeFilter({ ...route.filter, authorId })} onCategory={toggleCategory} onMessage={setMessage}/> : <div className={s.centerState}><span className={s.welcomeSeal}>诗</span><h1>诗有千年，读来如新</h1><p>从左侧选择一篇作品，<br/>留一点时间，给字里行间的美好。</p><button onClick={() => pick(10020)}>读一首《问刘十九》<Icon name="arrow" style={{ transform: 'rotate(180deg)' }}/></button></div>}
      </main>
    </div>
    <footer className={s.footer}><span><i/>浏览器里的诗词书房<span className={s.footerStats}> · {library.catalog.total.toLocaleString()} 篇作品 / {library.catalog.authors.length.toLocaleString()} 位作者</span></span><span>本地收藏 · 不上传个人数据</span></footer>
    {message && !settingsOpen && <div className={s.toast} role="status" aria-label="通知"><span>{message}</span>{!storageReady && <button onClick={refreshFavorites}>重试存储</button>}<button aria-label="关闭提示" onClick={() => setMessage('')}><Icon name="close" size={16}/></button></div>}
    {settingsOpen && <Settings preferences={preferences} onChange={changePreferences} onClose={() => setSettingsOpen(false)} onExport={exportBackup} onImport={importBackup} storageReady={storageReady} message={message}/>}
    {drawerOpen && <dialog ref={drawer} className={s.filterDrawer} aria-label="筛选作品" onCancel={() => setDrawerOpen(false)} onClick={(e) => { if (e.target === e.currentTarget) setDrawerOpen(false) }}><div className={s.drawerContent}><Filters {...filterProps}/><button className={s.drawerDone} onClick={() => setDrawerOpen(false)}>查看筛选结果</button></div></dialog>}
  </div>
}
