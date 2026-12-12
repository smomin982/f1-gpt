'use client'

import { useHydrated } from './useHydrated'
import Link from 'next/link'
import { usePathname } from 'next/navigation'
import { useEffect, useState, type ReactNode } from 'react'
import { Menu, Moon, Sun, X } from 'lucide-react'

const navigation = [
  ['Ask', '/'],
  ['Standings', '/season/overview'],
  ['Drivers', '/season/drivers'],
  ['Teams', '/season/teams'],
  ['Calendar', '/season/races'],
  ['Weekend', '/season/weekend'],
  ['Simulator', '/season/simulator'],
]

export default function Masthead({children}:{children?: ReactNode}) {
  const path = usePathname()
  const [open,setOpen] = useState(false)
  const hydrated = useHydrated()
  const [preference,setDark] = useState(() => {
    if (typeof window === 'undefined') return false
    try { return localStorage.getItem('f1gpt-theme') === 'dark' } catch { return false }
  })
  const dark = hydrated && preference
  useEffect(() => {
    document.documentElement.dataset.theme = dark ? 'dark' : 'light'
  },[dark])
  function changeTheme() {
    setDark(!dark)
    try { localStorage.setItem('f1gpt-theme', dark ? 'light' : 'dark') } catch {}
  }
  return <header className="mast" onKeyDown={e=>{if(e.key==='Escape') setOpen(false)}}>
    <div className="mast-inner">
      <Link className="brand" href="/" aria-label="F1GPT home">
        <svg viewBox="0 0 48 28" width="42" height="26" aria-hidden="true">
          <path fill="currentColor" d="M0 26 17 2h8L8 26zm13 0L30 2h18l-6 8H31l-3 4h10l-5 7H23l-4 5z"/>
        </svg>F1GPT
      </Link>
      <nav id="site-nav" aria-label="Main" className={open?'expanded':''}>
        {navigation.map(([label,url])=><Link key={url} href={url} onClick={()=>setOpen(false)}
          aria-current={path===url || path.startsWith(url+'/')?'page':undefined}>{label}</Link>)}
      </nav>
      <div className="utilities">
        {children}
        <button className="theme" onClick={changeTheme} aria-label={dark?'Use light theme':'Use dark theme'}>
          {dark?<Sun size={18}/>:<Moon size={18}/>}
        </button>
        <button className="menu" aria-label="Main menu" aria-controls="site-nav" aria-expanded={open} onClick={()=>setOpen(!open)}>
          {open?<X size={22}/>:<Menu size={22}/>}
        </button>
      </div>
    </div>
  </header>
}
