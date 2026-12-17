import { useEffect, useRef, useState, type CSSProperties } from 'react'
import type { Library } from '../data/client'
import { categoryLabel, typeName, type Detail, type Preferences } from '../data/types'
import { Icon } from './Icon'
import { PinyinStatus, PinyinText, usePinyin } from './PinyinText'
import s from '../App.module.css'

export function Reader({ library, id, favorite, favoriteBusy, storageReady, preferences, onFavorite, onAuthor, onCategory, onMessage }: {
  library: Library; id: number; favorite: boolean; favoriteBusy: boolean; storageReady: boolean; preferences: Preferences
  onFavorite: () => void; onAuthor: (id: number) => void; onCategory: (group: string, name: string) => void; onMessage: (message: string) => void
}) {
  const [detail, setDetail] = useState<Detail>()
  const [authorIntro, setAuthorIntro] = useState('')
  const [authorError, setAuthorError] = useState('')
  const [error, setError] = useState('')
  const [retry, setRetry] = useState(0)
  const body = useRef<HTMLDivElement>(null)
  const summary = library.byId.get(id)
  const pinyin = usePinyin(preferences.showPinyin)
  useEffect(() => {
    let alive = true
    setDetail(undefined)
    setError('')
    setAuthorIntro('')
    setAuthorError('')
    body.current?.scrollTo(0, 0)
    library.work(id).then((work) => { if (alive) setDetail(work) }).catch((e: Error) => { if (alive) setError(e.message) })
    if (summary) library.author(summary.authorId).then((intro) => { if (alive) setAuthorIntro(intro) }).catch((e: Error) => { if (alive) setAuthorError(e.message) })
    return () => { alive = false }
  }, [library, id, summary, retry])
  const copy = async () => {
    if (!summary || !detail) return
    try {
      await navigator.clipboard.writeText(`${summary.name}\n${summary.dynasty} · ${summary.author}\n\n${detail.foreword ? detail.foreword + '\n\n' : ''}${detail.content}`)
      onMessage('原文已复制')
    } catch { onMessage('无法访问剪贴板，请手动选择原文复制。') }
  }
  if (error) return <div className={s.centerState} role="alert"><Icon name="book" size={32}/><h2>这一页暂时未能翻开</h2><p>{error}</p><button onClick={() => setRetry((n) => n + 1)}>重试</button></div>
  if (!detail || detail.id !== id || !summary) return <div className={s.centerState} role="status"><span className={s.loadingMark}>诗</span><p>正在翻开这一页…</p></div>
  const categories = library.catalog.categories.filter((c) => detail.categories.includes(c.name))
  const author = library.catalog.authors.find((a) => a.id === summary.authorId)
  const sections = [
    ['作品简介', detail.intro], ['注释', detail.annotation], ['译文', detail.translation],
    ['赏析', detail.appreciation], ['历代评析', detail.reviews], ['作者简介', authorIntro],
  ].filter(([, value]) => value.trim())
  return <div className={s.readerScroll} ref={body} data-testid="reader-scroll" style={{ '--reading-size': `${preferences.fontSize}px`, '--reading-height': preferences.lineHeight } as CSSProperties}>
    <article className={s.article} key={id}>
      <div className={s.articleMeta}><span>{summary.dynasty || '朝代未标注'} <i/> {typeName(summary.type)}</span><div className={s.articleActions}><button onClick={copy} title="复制原文"><Icon name="copy"/><span>复制</span></button><button className={favorite ? s.saved : ''} disabled={favoriteBusy || !storageReady} onClick={onFavorite} aria-label={favorite ? '取消收藏' : '收藏作品'} aria-pressed={favorite}><Icon name={favorite ? 'check' : 'bookmark'}/><span>{favorite ? '已收藏' : '收藏'}</span></button></div></div>
      <header className={s.poemHeading}><div className={s.smallRule}/><h1 aria-label={summary.name}><PinyinText text={summary.name} convert={pinyin.convert}/></h1><button onClick={() => onAuthor(summary.authorId)}>{summary.author || '佚名'}<span>〔{summary.dynasty || '未标注'}〕</span></button></header>
      <PinyinStatus loading={pinyin.loading} error={pinyin.error}/>
      {detail.foreword.trim() && <p className={s.foreword}><PinyinText text={detail.foreword} convert={pinyin.convert}/></p>}
      <div className={`${s.poem} ${detail.layout === 'center' ? s.poemCentered : ''} ${detail.layout === 'indent' ? s.poemIndented : ''}`} data-testid="poem">
        {detail.content.replace(/\r\n/g, '\n').split('\n').map((line, i) => <p key={i}><PinyinText text={detail.layout === 'indent' ? line.trimStart() || '\u00a0' : line || '\u00a0'} convert={pinyin.convert}/></p>)}
      </div>
      <div className={s.poemEnd}><span/><Icon name="leaf" size={17}/><span/></div>
      {!!categories.length && <div className={s.articleTags}>{categories.map((c) => <button key={c.id} onClick={() => onCategory(c.library, c.name)}>{categoryLabel(c)}</button>)}</div>}
      {detail.categories.includes('清明') && <p className={s.dataNote}>数据说明：原库未区分“清明”的节日与节气归属，两个入口展示同一组 12 篇去重作品。</p>}
      <section className={s.annotations} aria-label="阅读资料">
        {sections.map(([title, value]) => <details key={title}><summary>{title}<Icon name="chevron" size={16}/></summary><div className={s.sectionText}>{value}</div></details>)}
        {authorError && <div className={s.dataNote} role="alert">作者资料：{authorError}<button onClick={() => setRetry((n) => n + 1)}>重试</button></div>}
      </section>
      {author && <button className={s.authorMore} onClick={() => onAuthor(author.id)}><span className={s.authorSeal}>{author.name.slice(0, 1)}</span><span><strong>{author.name}</strong><small>本库收录 {author.count} 篇作品</small></span><Icon name="arrow" style={{ transform: 'rotate(180deg)' }}/></button>}
      <p className={s.articleFoot}>原文与资料保留数据库版本，未自动改写简繁与异体字。<br/>诗有千年，读来如新。</p>
    </article>
  </div>
}
