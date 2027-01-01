import { useRef, type ReactNode } from 'react'
import type { MethodId, Result } from '../api'
import { num, pct } from '../api'
import { useWidth } from './bits'

/** Score against list length for all methods. Drag along it to change the length. */
export function Ruler({ r, method, size, onSize, onMethod, height = 150 }: { r: Result; method: MethodId; size: number; onSize?: (k: number) => void; onMethod?: (m: MethodId) => void; height?: number }) {
  const [ref, w] = useWidth<HTMLDivElement>(900), L = 50, top0 = Math.max(...r.methods.flatMap((m) => m.score), r.full.score), R = w < 620 ? 18 : top0 - r.full.score < 0.005 ? 26 : 100, T = 12, B = 26, W = w - L - R, H = height - T - B, hold = useRef(false)
  const top = r.sizes.at(-1)!, x = (k: number) => L + (Math.log(k) / Math.log(top)) * W, all = r.methods.flatMap((m) => m.score), lo = Math.min(...all, r.full.score), hi = Math.max(...all, r.full.score), y = (v: number) => T + ((hi - v) / (hi - lo || 1)) * H
  const at = r.sizes.indexOf(size), mine = r.methods.find((m) => m.id === method)!, floor = y(r.full.score)
  const pick = (e: React.PointerEvent) => { const b = ref.current!.getBoundingClientRect(), k = Math.exp(((e.clientX - b.left - L) / W) * Math.log(top)); onSize?.(r.sizes.reduce((a, c) => (Math.abs(Math.log(c / k)) < Math.abs(Math.log(a / k)) ? c : a))) }
  const line = (v: number[]) => v.map((s, i) => `${i ? 'L' : 'M'}${x(r.sizes[i]).toFixed(1)} ${y(s).toFixed(1)}`).join('')
  const ends = [...r.methods].map((m) => ({ id: m.id, name: m.name, y: y(m.score.at(-1)!) }))
  return (
    <div className="ruler" ref={ref}>
      <svg width={w} height={height} role={onSize ? 'slider' : 'img'} tabIndex={onSize ? 0 : undefined} aria-label={onSize ? 'Number of features' : 'Balanced accuracy against the number of features'} aria-valuemin={onSize ? 1 : undefined} aria-valuemax={onSize ? top : undefined} aria-valuenow={onSize ? size : undefined} aria-valuetext={onSize ? `${size} features, ${pct(mine.score[at])}` : undefined}
        onKeyDown={(e) => { const d = { ArrowRight: 1, ArrowUp: 1, ArrowLeft: -1, ArrowDown: -1 }[e.key]; if (d && onSize) { e.preventDefault(); onSize(r.sizes[Math.max(0, Math.min(r.sizes.length - 1, at + d))]) } }}
        onPointerDown={(e) => { if (!onSize) return; hold.current = true; e.currentTarget.setPointerCapture(e.pointerId); pick(e) }} onPointerMove={(e) => { if (hold.current) pick(e) }} onPointerUp={() => { hold.current = false }} onPointerCancel={() => { hold.current = false }}>
        {[hi, (hi + lo) / 2, lo].map((v) => <g key={v}><line x1={L} x2={L + W} y1={y(v)} y2={y(v)} className="grid" /><text x={L - 9} y={y(v) + 4} textAnchor="end">{pct(v, 0)}</text></g>)}
        <line x1={L} x2={L + W} y1={floor} y2={floor} className="full" /><text x={L + W + 9} y={floor < 30 ? 12 : floor + 4} className="end">{floor < 30 || w < 620 ? '' : `all ${num(r.features)}`}</text>
        {r.methods.filter((m) => m.id !== method).map((m) => <path key={m.id} d={line(m.score)} className="other" />)}
        <path d={`${mine.score.map((s, i) => `${i ? 'L' : 'M'}${x(r.sizes[i])} ${y(Math.min(hi, s + mine.error[i]))}`).join('')}${[...mine.score].reverse().map((s, i) => { const j = r.sizes.length - 1 - i; return `L${x(r.sizes[j])} ${y(Math.max(lo, s - mine.error[j]))}` }).join('')}Z`} className="range" /><path d={line(mine.score)} className="mine" />
        {r.sizes.map((k) => <g key={k}><line x1={x(k)} x2={x(k)} y1={T + H} y2={T + H + 5} className="tickmark" />{(w > 620 || ![2, 5, 12, 30, 80].includes(k)) && <text x={x(k)} y={height - 6} textAnchor="middle" className={k === size ? 'on' : ''}>{k}</text>}</g>)}
        {at >= 0 && <g className="hand"><line x1={x(size)} x2={x(size)} y1={4} y2={T + H} /><circle cx={x(size)} cy={y(mine.score[at])} r={7} /></g>}
        {onMethod && ends.filter((e) => e.id !== method).length > 0 && r.methods.filter((m) => m.id !== method).map((m) => <path key={m.id} d={line(m.score)} className="catch" onPointerDown={(e) => { e.stopPropagation(); onMethod(m.id) }}><title>{m.name}</title></path>)}
      </svg>
    </div>
  )
}

/** Stability against score at one list length. */
export function Balance({ r, size, method, onMethod }: { r: Result; size: number; method: MethodId; onMethod?: (m: MethodId) => void }) {
  const [ref, w] = useWidth<HTMLDivElement>(380), h = 240, L = 46, R = 18, T = 14, B = 40, j = r.sizes.indexOf(size), s = r.methods.map((m) => m.score[j]), e = Math.max(...r.methods.map((m) => m.error[j])), lo = Math.min(...s) - e * 0.6, hi = Math.max(...s) + Math.max(e * 0.8, 0.004), x = (v: number) => L + Math.max(0, v) * (w - L - R), y = (v: number) => T + ((hi - v) / (hi - lo)) * (h - T - B)
  const spots = r.methods.map((m) => ({ m, px: x(m.stable[j][0]), py: y(m.score[j]) })), taken: [number, number, number][] = []
  // The chosen method is named first. Every name takes the nearest place where it covers nothing.
  const named = [...spots].sort((a, b) => Number(b.m.id === method) - Number(a.m.id === method) || a.py - b.py).map((s) => {
    const wide = s.m.name.length * 6.9, c = wide / 2, at: [number, number][] = [[s.px + 12 + c, s.py + 4], [s.px - 12 - c, s.py + 4], [s.px, s.py - 12], [s.px, s.py + 20], [s.px + 8 + c, s.py - 11], [s.px - 8 - c, s.py - 11], [s.px + 8 + c, s.py + 19], [s.px - 8 - c, s.py + 19], [s.px, s.py - 27], [s.px, s.py + 35], [s.px + c, s.py + 50]]
    const free = ([a, b]: [number, number]) => a - c > L - 4 && a + c < w - 2 && b > 10 && b < h - B - 2 && taken.every(([p, q, k]) => Math.abs(p - a) > k + c + 3 || Math.abs(q - b) > 13) && spots.every((o) => Math.abs(o.px - a) > c + 7 || Math.abs(o.py - (b - 4)) > 11)
    const [tx, ty] = at.find(free) ?? at[10]; taken.push([tx, ty, c]); return { ...s, tx, ty }
  })
  return (
    <div ref={ref} className="balance"><svg width={w} height={h} role="img" aria-label={`Stability and score with ${size} features. ${r.methods.map((m) => `${m.name}: ${pct(m.score[j])}, stability ${m.stable[j][0].toFixed(2)}`).join('. ')}`}>
      {[0, 0.25, 0.5, 0.75, 1].map((v) => <g key={v}><line x1={x(v)} x2={x(v)} y1={T} y2={h - B} className="grid" /><text x={x(v)} y={h - B + 17} textAnchor="middle">{v}</text></g>)}{[lo + (hi - lo) * 0.1, (lo + hi) / 2, hi - (hi - lo) * 0.1].map((v) => <text key={v} x={L - 9} y={y(v) + 4} textAnchor="end">{pct(v, 0)}</text>)}
      <text x={(L + w - R) / 2} y={h - 4} textAnchor="middle" className="title">Stability</text>
      {named.map(({ m, px, py, tx, ty }) => <g key={m.id} className={`spot ${m.id === method ? 'on' : ''}`} onClick={() => onMethod?.(m.id)}><line x1={x(m.stable[j][1])} x2={x(m.stable[j][2])} y1={py} y2={py} /><circle cx={px} cy={py} r={6} /><text x={tx} y={ty} textAnchor="middle">{m.name}</text></g>)}</svg></div>
  )
}

/** Random lists of the same length, and the chosen list. */
export function Luck({ scores, own, chance }: { scores: number[]; own: number; chance: number }) {
  const [ref, w] = useWidth<HTMLDivElement>(380), h = 120, lo = Math.min(...scores, chance), hi = Math.max(...scores, own), n = 32, x = (v: number) => 6 + ((v - lo) / (hi - lo || 1)) * (w - 12), bins = Array<number>(n).fill(0); scores.forEach((s) => bins[Math.min(n - 1, Math.floor(((s - lo) / (hi - lo || 1)) * n))]++); const top = Math.max(...bins)
  return <div ref={ref} className="luck"><svg width={w} height={h} role="img" aria-label={`300 random lists score between ${pct(Math.min(...scores))} and ${pct(Math.max(...scores))}. The chosen list scores ${pct(own)}.`}>{bins.map((b, i) => b > 0 && <rect key={i} x={6 + ((w - 12) / n) * i + 1} width={(w - 12) / n - 2} y={88 - (b / top) * 62} height={(b / top) * 62} rx={1.5} />)}<line x1={6} x2={w - 6} y1={88.5} y2={88.5} className="grid" /><g className="own"><line x1={x(own)} x2={x(own)} y1={20} y2={88} /><text x={x(own)} y={13} textAnchor={own > (lo + hi) / 2 ? 'end' : 'start'}>this list, {pct(own)}</text></g><text x={6} y={106}>{pct(lo, 0)}</text><text x={w - 6} y={106} textAnchor="end">{pct(hi, 0)}</text></svg></div>
}

/** Real and shuffled labels, each measured in the right and in the wrong way. */
export function Trap({ r, height = 320 }: { r: Result; height?: number }) {
  const [ref, w] = useWidth<HTMLDivElement>(640), L = 46, R = 14, T = 12, B = 44, top = r.sizes.at(-1)!, x = (k: number) => L + (Math.log(k) / Math.log(top)) * (w - L - R), y = (v: number) => T + ((1 - v) / (1 - r.trap.chance + 0.06)) * (height - T - B), line = (v: number[]) => v.map((s, i) => `${i ? 'L' : 'M'}${x(r.sizes[i])} ${y(s)}`).join('')
  return (
    <div ref={ref} className="trap"><svg width={w} height={height} role="img" aria-label={`With shuffled labels, selection on all samples reports up to ${pct(Math.max(...r.trap.null_wrong))}. Selection inside the splits reports ${pct(r.trap.null_honest.at(-1)!)}.`}>
      {[1, 0.9, 0.8, 0.7, 0.6, 0.5, 0.4, 0.3, 0.2].filter((v) => v >= r.trap.chance - 0.01).map((v) => <g key={v}><line x1={L} x2={w - R} y1={y(v)} y2={y(v)} className="grid" /><text x={L - 9} y={y(v) + 4} textAnchor="end">{pct(v, 0)}</text></g>)}{r.sizes.filter((k) => w > 480 || ![2, 5, 12, 30, 80].includes(k)).map((k) => <text key={k} x={x(k)} y={height - B + 19} textAnchor="middle">{k}</text>)}<text x={(L + w - R) / 2} y={height - 5} textAnchor="middle" className="title">Features kept</text>
      <path d={`${line(r.trap.null_wrong)}${[...r.trap.null_honest].reverse().map((s, i) => `L${x(r.sizes[r.sizes.length - 1 - i])} ${y(s)}`).join('')}Z`} className="lie" /><path d={line(r.trap.null_honest)} className="honest" /><path d={line(r.trap.null_wrong)} className="wrong" /></svg>
      <p className="key"><span><i className="bar wrong" />Features chosen on all samples first</span><span><i className="bar honest" />Features chosen inside every split</span></p></div>
  )
}

/** One feature in every sample, class by class. */
export function Strips({ y, v, classes }: { y: number[]; v: number[]; classes: string[] }) {
  const [ref, w] = useWidth<HTMLDivElement>(380), L = 84, rh = 34, lo = Math.min(...v), hi = Math.max(...v), x = (k: number) => L + ((k - lo) / (hi - lo || 1)) * (w - L - 12), h = rh * classes.length + 24
  return <div ref={ref} className="strips"><svg width={w} height={h} role="img" aria-label="Values in every sample, by class">{classes.map((c, k) => { const mine = v.filter((_, i) => y[i] === k).sort((a, b) => a - b), mid = mine[Math.floor(mine.length / 2)]; return <g key={c} transform={`translate(0 ${k * rh + rh / 2})`}><text x={L - 12} y={4} textAnchor="end">{c.length > 10 ? `${c.slice(0, 9)}…` : c}</text>{mine.map((a, i) => <circle key={i} cx={x(a)} cy={((i * 0.618) % 1 - 0.5) * 19} r={2.1} className={`c${k}`} />)}<line x1={x(mid)} x2={x(mid)} y1={-13} y2={13} /></g> })}<text x={L} y={h - 4}>{lo.toFixed(1)}</text><text x={w - 12} y={h - 4} textAnchor="end">{hi.toFixed(1)}</text></svg></div>
}

export const Range = ({ low, mid, high, from, to, zero, unit = '' }: { low: number; mid: number; high: number; from: number; to: number; zero?: number; unit?: string }) => { const x = (v: number) => `${Math.max(0, Math.min(100, ((v - from) / (to - from)) * 100))}%`; return <div className="range-bar" title={`${low.toFixed(3)} to ${high.toFixed(3)}${unit}`}>{zero !== undefined && <u style={{ left: x(zero) }} />}<i style={{ left: x(low), right: `calc(100% - ${x(high)})` }} /><b style={{ left: x(mid) }} /></div> }

export function Confusion({ table, classes }: { table: number[][]; classes: string[] }) { return <div className="table-box"><table className="confusion"><thead><tr><th>Real</th>{classes.map((c) => <th key={c}>{c}</th>)}</tr></thead><tbody>{table.map((row, i) => <tr key={classes[i]}><th scope="row">{classes[i]}</th>{row.map((v, j) => <td key={j} className={i === j ? 'hit' : v ? 'miss' : 'nil'}>{v || ''}</td>)}</tr>)}</tbody></table></div> }
export const Fact = ({ big, children }: { big: ReactNode; children: ReactNode }) => <div><dt>{big}</dt><dd>{children}</dd></div>
