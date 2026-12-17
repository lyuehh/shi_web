import { useState } from 'react'
import { categoryLabel, libraryOrder, typeName, type Catalog, type Filter } from '../data/types'
import { Icon } from './Icon'
import s from '../App.module.css'

export function Filters({ catalog, filter, onChange, favoriteCount, onClose }: {
  catalog: Catalog; filter: Filter; onChange: (filter: Filter) => void; favoriteCount: number; onClose: () => void
}) {
  const [tab, setTab] = useState('分类')
  const [find, setFind] = useState('')
  const [press, setPress] = useState('')
  const [stage, setStage] = useState('')
  const categories = catalog.categories.filter((c) => c.library === tab && c.name.includes(find) &&
    (!press || (c.press || '未标注版本') === press) && (!stage || c.name.startsWith(stage === '初中' ? '初' : stage === '高中' ? '高' : stage)))
  const authors = catalog.authors.filter((a) => a.name.includes(find))
  const toggle = (name: string) => {
    const previous = filter.groups[tab] || []
    onChange({ ...filter, groups: { ...filter.groups, [tab]: previous.includes(name) ? previous.filter((n) => n !== name) : [...previous, name] } })
  }
  return <>
    <div className={s.sidebarHeading}><span>我的书房</span><button className={s.drawerClose} aria-label="关闭筛选" onClick={onClose}><Icon name="close"/></button></div>
    <nav className={s.scope} aria-label="阅读范围">
      <button className={!filter.favorites ? s.scopeActive : ''} onClick={() => onChange({ ...filter, favorites: false })}><Icon name="book"/><span>全部作品</span><small>{catalog.total.toLocaleString()}</small></button>
      <button className={filter.favorites ? s.scopeActive : ''} onClick={() => onChange({ ...filter, favorites: true })}><Icon name="bookmark"/><span>我的收藏</span><small>{favoriteCount}</small></button>
    </nav>
    <div className={s.sidebarLabel}>循着兴趣，遇见一首诗</div>
    <div className={s.libraryTabs} role="tablist" aria-label="浏览维度">
      {[...libraryOrder, '作者'].map((name) => <button key={name} role="tab" aria-selected={tab === name} className={tab === name ? s.tabActive : ''} onClick={() => { setTab(name); setFind(''); setPress(''); setStage('') }}>{name === '未归类集合' ? '其他' : name}</button>)}
    </div>
    {(tab === '作者' || tab === '词牌' || categories.length > 15 || find) && <label className={s.sideSearch}><Icon name="search" size={15}/><input aria-label={`查找${tab}`} placeholder={`查找${tab === '作者' ? '诗人' : tab}…`} value={find} onChange={(e) => setFind(e.target.value)}/></label>}
    {tab === '教材' && <div className={s.textbookFilters}>
      <select aria-label="教材版本" value={press} onChange={(e) => setPress(e.target.value)}><option value="">全部版本</option>{[...new Set(catalog.categories.filter((c) => c.library === '教材').map((c) => c.press || '未标注版本'))].map((p) => <option key={p}>{p}</option>)}</select>
      <select aria-label="教材学段" value={stage} onChange={(e) => setStage(e.target.value)}><option value="">全部学段</option>{['小学', '初中', '高中'].map((p) => <option key={p}>{p}</option>)}</select>
    </div>}
    <div className={s.categoryList}>
      {tab === '作者' ? authors.map((a) => <button key={a.id} className={filter.authorId === a.id ? s.categoryActive : ''} aria-pressed={filter.authorId === a.id} onClick={() => onChange({ ...filter, authorId: filter.authorId === a.id ? 0 : a.id })}><span>{a.name}<em>{a.dynasty}</em></span><small>{a.count}</small></button>) :
        categories.map((c) => <button key={c.id} title={c.intro || c.slogan || categoryLabel(c)} aria-pressed={(filter.groups[tab] || []).includes(c.name)} className={(filter.groups[tab] || []).includes(c.name) ? s.categoryActive : ''} onClick={() => toggle(c.name)}><span>{categoryLabel(c)}</span><small>{c.count}</small></button>)}
      {(tab === '作者' ? authors.length : categories.length) === 0 && <p className={s.muted}>没有匹配的条目</p>}
    </div>
    <div className={s.extraFilters}>
      <label>朝代<select aria-label="朝代" value={filter.dynasty} onChange={(e) => onChange({ ...filter, dynasty: e.target.value })}><option value="">不限朝代</option>{catalog.dynasties.map((d) => <option key={d}>{d}</option>)}</select></label>
      <label>体裁<select aria-label="体裁" value={filter.type} onChange={(e) => onChange({ ...filter, type: e.target.value })}><option value="">不限体裁</option>{catalog.types.map((t) => <option key={t} value={t}>{typeName(t)}</option>)}</select></label>
    </div>
    <p className={s.sidebarNote}>{tab === '未归类集合' ? '原库的 17 个未登记分类，保留原名，不推断归属。' : tab === '教材' ? '部分教材未标注版本，不推断年份。' : '同类多选取并集，不同条件取交集。'}</p>
  </>
}
