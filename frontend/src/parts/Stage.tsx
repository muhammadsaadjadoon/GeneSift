import { useEffect, useMemo, useRef, useState } from 'react'
import { api, type MethodId, type Result } from '../api'
import { byStrength, draw, returns, spreadOut, type Drawn, type View } from './scenes'
import { Swarm } from './swarm'

interface Props { id: string; r: Result; view: View; method: MethodId; size: number; dark: boolean; picked?: number | null; onPick?: (i: number | null) => void; pad?: [number, number, number, number]; unit: string; quiet?: boolean; label: string }

/** All features as dots. The same dots show every view, so the eye can follow a gene from one figure to the next. */
export default function Stage({ id, r, view, method, size, dark, picked = null, onPick, pad, unit, quiet = false, label }: Props) {
  const box = useRef<HTMLDivElement>(null), canvas = useRef<HTMLCanvasElement>(null), swarm = useRef<Swarm | null>(null), last = useRef({ w: 0, view: '' as string, r: null as Result | null })
  const [dim, setDim] = useState({ w: 0, h: 0 }), [hover, setHover] = useState<number | null>(null), [values, setValues] = useState<{ key: string; y: number[]; values: number[][] } | null>(null)
  const order = useMemo(() => byStrength(r), [r]), cols = useMemo(() => r.methods.find((m) => m.id === method)!.order.slice(0, Math.min(size, 26)), [r, method, size]), key = `${id}:${cols.join()}`
  useEffect(() => {
    const s = new Swarm(canvas.current!); swarm.current = s; last.current.w = 0
    if (typeof ResizeObserver === 'undefined') return () => s.stop()
    const o = new ResizeObserver(([e]) => setDim({ w: Math.round(e.contentRect.width), h: Math.round(e.contentRect.height) })); o.observe(box.current!)
    return () => { o.disconnect(); s.stop() }
  }, [])
  useEffect(() => { if (view !== 'values' || values?.key === key) return; const stop = new AbortController(); api.values(id, cols, stop.signal).then((v) => setValues({ key, ...v }), () => undefined); return () => stop.abort() }, [view, key, id, cols, values])
  const scene = useMemo<Drawn | null>(() => (dim.w > 50 && dim.h > 50 ? draw(r, { view, ...dim, method, size, dark, picked, values: values?.key === key ? values : null, pad, unit }, order) : null), [r, view, dim, method, size, dark, picked, values, key, pad, unit, order])
  useEffect(() => {
    const s = swarm.current; if (!s || !scene) return
    const p = last.current, sized = p.w !== dim.w * 10000 + dim.h; if (sized) s.size(dim.w, dim.h)
    s.go(scene, p.r !== r ? 1500 : p.view !== view ? 1300 : sized ? 0 : 420); last.current = { w: dim.w * 10000 + dim.h, view, r }
  }, [scene, dim, view, r])
  const find = (e: React.PointerEvent | React.MouseEvent) => {
    if (!scene || view === 'values') return null
    const b = box.current!.getBoundingClientRect(), x = e.clientX - b.left, y = e.clientY - b.top; let best = 11 ** 2, at: number | null = null
    for (let i = 0; i < r.features; i++) { const dx = scene.pos[i * 2] - x, dy = scene.pos[i * 2 + 1] - y, d = dx * dx + dy * dy - scene.size[i] * scene.size[i] * 1.5; if (d < best) { best = d; at = i } }
    return at
  }
  const back = useMemo(() => returns(r, method, size), [r, method, size]), tags = scene ? spreadOut(scene.labels) : [], h = hover !== null && scene ? hover : null, [L, T, W, H] = scene?.box ?? [0, 0, 0, 0]
  return (
    <div className={`stage ${quiet ? 'quiet' : ''}`} ref={box} role="img" aria-label={label} onPointerMove={(e) => { if (!quiet && e.pointerType === 'mouse') setHover(find(e)) }} onPointerLeave={() => setHover(null)} onClick={(e) => { if (!quiet) onPick?.(find(e)) }} style={{ cursor: h !== null ? 'pointer' : undefined }}>
      <svg width={dim.w} height={dim.h} aria-hidden className={`axes ${view}`}>{scene && <>
        {scene.ys.map((t) => <g key={t.text}><line x1={L} x2={L + W} y1={t.at} y2={t.at} /><text x={L - 12} y={t.at + 4} textAnchor="end">{t.text}</text></g>)}
        {scene.xs.map((t) => <g key={t.text}>{view !== 'signal' || <line y1={T} y2={T + H} x1={t.at} x2={t.at} className="faint" />}<text x={t.at} y={T + H + 22} textAnchor="middle">{t.text}</text></g>)}
        {scene.xName && <text x={L + W / 2} y={T + H + 44} textAnchor="middle" className="title">{scene.xName}</text>}{scene.yName && <text x={L} y={T - 11} className="title">{scene.yName}</text>}
        {scene.line !== undefined && <line x1={L} x2={L + W} y1={scene.line} y2={scene.line} className="mark" />}
        {scene.line !== undefined && view === 'signal' && <text x={L + W} y={scene.line - 7} textAnchor="end" className="title">5% false discovery rate</text>}</>}</svg>
      <canvas ref={canvas} aria-hidden />
      {scene && <svg width={dim.w} height={dim.h} aria-hidden className="tags" key={`${view}${quiet ? size : ''}`}>{scene.notes.map((t) => <g key={t.text} textAnchor="middle"><text x={t.x} y={t.y} className="note">{t.text}</text><text x={t.x} y={t.y + 19}>{t.sub}</text></g>)}
        {tags.map((t) => t.side === 'row' ? <text key={t.at} x={t.x} y={t.y + 4.5} textAnchor="end" className="name">{t.text.length > 11 && L < 110 ? `${t.text.slice(0, 10)}…` : t.text}</text> : <g key={t.at} className={picked === t.at ? 'on' : ''}><path d={`M${t.x + (t.side === 'left' ? -6 : 6)} ${t.y}L${t.x + (t.side === 'left' ? -15 : 15)} ${t.ty}`} /><text x={t.x + (t.side === 'left' ? -19 : 19)} y={t.ty + 4.5} textAnchor={t.side === 'left' ? 'end' : 'start'} className="name">{t.text}</text></g>)}</svg>}
      {h !== null && scene && <div className={`tip ${scene.pos[h * 2] > dim.w - 190 ? 'flip' : ''}`} style={{ left: scene.pos[h * 2], top: scene.pos[h * 2 + 1] }}><b>{r.names[h]}</b><span><i className={`cls c${r.high[h]}`} />highest in {r.classes[r.high[h]][0]}</span><span>returned in {Math.round(back[h] * 100)}% of splits</span></div>}
    </div>
  )
}
