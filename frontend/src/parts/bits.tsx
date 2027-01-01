import { useEffect, useRef, useState, type ReactNode } from 'react'
import { Link } from 'react-router-dom'
import { Moon, Sun, X } from 'lucide-react'
import { useApp } from '../ctx'

export const Name = ({ size = 30 }: { size?: number }) => <Link to="/" className="brand"><img src="/logo.svg" alt="" width={size} height={size} />GeneSift</Link>
export function Theme() { const { dark, setDark } = useApp(); return <button type="button" className="icon" onClick={() => setDark(!dark)} aria-label={dark ? 'Use light colours' : 'Use dark colours'}>{dark ? <Sun size={18} /> : <Moon size={18} />}</button> }
export function Switch<T extends string>({ label, value, options, onChange }: { label: string; value: T; options: [T, string][]; onChange: (v: T) => void }) { return <div className="switch" role="group" aria-label={label}>{options.map(([v, t]) => <button type="button" key={v} aria-pressed={v === value} onClick={() => onChange(v)}>{t}</button>)}</div> }
/** Built on the browser's own dialog, so focus and Escape work. */
export function Box({ title, onClose, children }: { title: string; onClose: () => void; children: ReactNode }) {
  const ref = useRef<HTMLDialogElement>(null)
  useEffect(() => { const d = ref.current; if (d && !d.open) { if (d.showModal) d.showModal(); else d.setAttribute('open', '') } }, [])
  const close = () => { if (ref.current?.close) ref.current.close(); else onClose() }
  return <dialog ref={ref} aria-label={title} onClose={onClose} onClick={(e) => { if (e.target === ref.current) close() }}><div className="box"><header><h2>{title}</h2><button type="button" className="icon" onClick={close} aria-label="Close"><X size={18} /></button></header>{children}</div></dialog>
}
export function useWidth<T extends HTMLElement>(start = 700): [React.RefObject<T | null>, number] {
  const ref = useRef<T>(null), [w, setW] = useState(start)
  useEffect(() => { if (!ref.current || typeof ResizeObserver === 'undefined') return; const o = new ResizeObserver(([e]) => setW(Math.max(160, Math.round(e.contentRect.width)))); o.observe(ref.current); return () => o.disconnect() }, [])
  return [ref, w]
}
export const Key = ({ classes }: { classes: string[] }) => <p className="key">{classes.map((c, i) => <span key={c}><i className={`cls c${i}`} />{c}</span>)}</p>
/** Very small numbers, with a real exponent. */
export function Small({ v }: { v: number }) { if (v === 0) return <>0</>; if (v >= 0.001) return <>{v.toPrecision(2)}</>; let e = Math.floor(Math.log10(v)), m = Math.round(v / 10 ** e); if (m === 10) { m = 1; e++ } return <>{m} × 10<sup>−{Math.abs(e)}</sup></> }
