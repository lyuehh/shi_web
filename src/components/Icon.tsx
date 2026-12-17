import type { CSSProperties } from 'react'

export type IconName = 'book' | 'search' | 'bookmark' | 'sliders' | 'arrow' | 'close' | 'sun' | 'moon' | 'copy' | 'check' | 'filter' | 'download' | 'upload' | 'leaf' | 'chevron'
const paths: Record<IconName, React.ReactNode> = {
  book: <><path d="M12 6c-3-3-7-3-10-2v15c3-1 7-1 10 2 3-3 7-3 10-2V4c-3-1-7-1-10 2Z"/><path d="M12 6v15"/></>,
  search: <><circle cx="10.5" cy="10.5" r="6.5"/><path d="m16 16 5 5"/></>,
  bookmark: <path d="M6 3h12v19l-6-4-6 4V3Z"/>,
  sliders: <><path d="M4 7h5m4 0h7M4 17h9m4 0h3"/><circle cx="11" cy="7" r="2"/><circle cx="15" cy="17" r="2"/></>,
  arrow: <path d="m14 5-7 7 7 7M7 12h14"/>,
  close: <path d="m6 6 12 12M6 18 18 6"/>,
  sun: <><circle cx="12" cy="12" r="4"/><path d="M12 1v2m0 18v2M1 12h2m18 0h2M4 4l2 2m12 12 2 2M4 20l2-2M18 6l2-2"/></>,
  moon: <path d="M21 14A9 9 0 0 1 10 3a9 9 0 1 0 11 11Z"/>,
  copy: <><rect x="8" y="8" width="12" height="13" rx="2"/><path d="M16 8V3H3v13h5"/></>,
  check: <path d="m4 12 5 5L20 6"/>,
  filter: <><path d="M3 5h18M6 12h12M9 19h6"/></>,
  download: <><path d="M12 3v12m-5-5 5 5 5-5M4 16v5h16v-5"/></>,
  upload: <><path d="M12 16V4m-5 5 5-5 5 5M4 16v5h16v-5"/></>,
  leaf: <><path d="M20 3C10 2 3 6 4 14c1 8 14 9 16-11Z"/><path d="M3 22 15 9"/></>,
  chevron: <path d="m9 5 7 7-7 7"/>,
}
export function Icon({ name, size = 18, style }: { name: IconName; size?: number; style?: CSSProperties }) {
  return <svg aria-hidden="true" width={size} height={size} style={style} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round">{paths[name]}</svg>
}
