import { useEffect, useRef } from 'react'
import type { Preferences } from '../data/types'
import { Icon } from './Icon'
import { PinyinStatus, PinyinText, usePinyin } from './PinyinText'
import s from '../App.module.css'

export function Settings({ preferences, onChange, onClose, onExport, onImport, storageReady, message }: {
  preferences: Preferences; onChange: (p: Preferences) => void; onClose: () => void
  onExport: () => void; onImport: (file: File) => void; storageReady: boolean; message: string
}) {
  const dialog = useRef<HTMLDialogElement>(null)
  const file = useRef<HTMLInputElement>(null)
  const pinyin = usePinyin(preferences.showPinyin)
  useEffect(() => {
    const previous = document.activeElement as HTMLElement | null
    dialog.current?.showModal()
    return () => { previous?.focus() }
  }, [])
  return <dialog ref={dialog} className={s.settings} onCancel={onClose} onClick={(e) => { if (e.target === e.currentTarget) onClose() }} aria-labelledby="settings-title">
    <div className={s.settingsHeader}><div><span className={s.eyebrow}>让阅读更自在</span><h2 id="settings-title">阅读设置</h2></div><button aria-label="关闭设置" onClick={onClose}><Icon name="close"/></button></div>
    {message && <p role="status" aria-label="通知" className={s.settingsNotice}>{message}</p>}
    <label className={s.settingLabel}>页面外观</label>
    <div className={s.themeOptions}>{(['light', 'dark', 'system'] as const).map((theme, i) => <button key={theme} aria-pressed={preferences.theme === theme} className={preferences.theme === theme ? s.themeActive : ''} onClick={() => onChange({ ...preferences, theme })}><Icon name={theme === 'dark' ? 'moon' : 'sun'}/>{['浅色', '深色', '跟随系统'][i]}</button>)}</div>
    <label className={s.settingLabel} htmlFor="font-size">正文字号 <span>{preferences.fontSize} px</span></label>
    <input id="font-size" type="range" min="16" max="36" step="1" value={preferences.fontSize} onChange={(e) => onChange({ ...preferences, fontSize: Number(e.target.value) })}/>
    <label className={s.settingLabel} htmlFor="line-height">行间距 <span>{preferences.lineHeight.toFixed(1)}</span></label>
    <input id="line-height" type="range" min="1.4" max="3" step="0.1" value={preferences.lineHeight} onChange={(e) => onChange({ ...preferences, lineHeight: Number(e.target.value) })}/>
    <label className={s.pinyinSetting} htmlFor="show-pinyin"><span>显示拼音</span><input id="show-pinyin" type="checkbox" role="switch" checked={preferences.showPinyin} onChange={(e) => onChange({ ...preferences, showPinyin: e.target.checked })} aria-describedby="pinyin-note"/></label>
    <p id="pinyin-note" className={s.dataNote}>为标题、小序和原文标注带声调的普通话拼音。自动注音仅供辅助，多音字、古音请结合注释校读。</p>
    <PinyinStatus loading={pinyin.loading} error={pinyin.error}/>
    <div className={s.readingPreview} data-testid="reading-preview" style={{ fontSize: preferences.fontSize, lineHeight: preferences.lineHeight }}><PinyinText text="晚来天欲雪，" convert={pinyin.convert}/><br/><PinyinText text="能饮一杯无？" convert={pinyin.convert}/></div>
    <div className={s.backupSection}><h3>把喜欢的诗，好好留下</h3><p>收藏只存于当前浏览器，不会上传。清除站点数据或浏览器回收存储可能导致丢失，请定期备份。</p><div className={s.backupActions}><button disabled={!storageReady} onClick={onExport}><Icon name="download"/>导出备份</button><button disabled={!storageReady} onClick={() => file.current?.click()}><Icon name="upload"/>合并导入</button></div><input ref={file} type="file" accept=".json,application/json" aria-label="导入备份文件" hidden onChange={(e) => { const f = e.target.files?.[0]; if (f) onImport(f); e.target.value = '' }}/><p>导入会合并收藏并应用备份中的阅读设置，不删除现有收藏。不同设备、浏览器或域名不会自动同步。</p></div>
    <p className={s.dataNote}>内容来自原“晓诗”数据库，仅作本地学习研究。公开分发前须确认授权。本版不保证离线访问。</p>
  </dialog>
}
