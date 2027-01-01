import { useCallback, useEffect, useMemo, useState } from 'react'
import { Navigate, Route, Routes, useLocation } from 'react-router-dom'
import { Ctx } from './ctx'
import Front from './screens/Front'
import New from './screens/New'
import Report from './screens/Report'
import Study from './screens/Study'

export default function App() {
  const [dark, setD] = useState(() => document.documentElement.dataset.theme === 'dark'), [notes, setNotes] = useState<{ id: number; text: string }[]>([]), { pathname, hash } = useLocation()
  const setDark = useCallback((d: boolean) => { document.documentElement.dataset.theme = d ? 'dark' : 'light'; try { localStorage.setItem('genesift-theme', d ? 'dark' : 'light') } catch { /* storage can be blocked */ } setD(d) }, [])
  const say = useCallback((text: string) => { const id = Math.random(); setNotes((n) => [...n.slice(-2), { id, text }]); setTimeout(() => setNotes((n) => n.filter((x) => x.id !== id)), 4200) }, [])
  useEffect(() => { if (!hash) window.scrollTo(0, 0); else document.getElementById(hash.slice(1))?.scrollIntoView() }, [pathname, hash])
  const v = useMemo(() => ({ dark, setDark, say }), [dark, setDark, say])
  return (
    <Ctx.Provider value={v}>
      <Routes><Route path="/" element={<Front />} /><Route path="/new" element={<New />} /><Route path="/s/:id" element={<Study />} /><Route path="/s/:id/report" element={<Report />} /><Route path="*" element={<Navigate to="/" replace />} /></Routes>
      <div className="toasts" aria-live="polite">{notes.map((n) => <p key={n.id}>{n.text}</p>)}</div>
    </Ctx.Provider>
  )
}
