import type { MethodId, Result } from '../api'
import { num } from '../api'
import type { Scene } from './swarm'

export type View = 'all' | 'signal' | 'stable' | 'agree' | 'values'
export const LIGHT = ['#257de0', '#f47230', '#00b894', '#6a4ce2', '#ee7fac', '#f2a600', '#008a17', '#ec4647']
export const DARK = ['#338ced', '#e76624', '#00a888', '#9887ef', '#e24d8b', '#d28e05', '#0aac23', '#eb6263']
const rgb = (h: string) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16) / 255)
export interface Tick { at: number; text: string }
export interface Label { at: number; x: number; y: number; text: string; cls: number; side?: 'left' | 'right' | 'row' }
export interface Drawn extends Scene { xs: Tick[]; ys: Tick[]; xName: string; yName: string; labels: Label[]; notes: { x: number; y: number; text: string; sub?: string }[]; line?: number; box: [number, number, number, number] }
export interface Ask { view: View; w: number; h: number; method: MethodId; size: number; dark: boolean; picked: number | null; values: { y: number[]; values: number[][] } | null; pad?: [number, number, number, number]; unit: string }

/** In how many of the splits does each feature come back? */
export function returns(r: Result, method: MethodId, size: number): Float32Array {
  const m = r.methods.find((x) => x.id === method)!, out = new Float32Array(r.features)
  for (const run of m.runs) for (let i = 0; i < size; i++) out[run[i]] += 1 / m.runs.length
  return out
}
const jit = (i: number, s = 0.754877) => (i * s) % 1
function nice(lo: number, hi: number, n: number): number[] { const raw = (hi - lo) / n, t = 10 ** Math.floor(Math.log10(raw)), s = [1, 2, 5, 10].map((k) => k * t).find((k) => k >= raw)!; const o: number[] = []; for (let v = Math.ceil(lo / s) * s; v <= hi + 1e-9; v += s) o.push(Number(v.toPrecision(10))); return o }
export function byStrength(r: Result): Int32Array { return Int32Array.from({ length: r.features }, (_, i) => i).sort((a, b) => r.log_p[b] - r.log_p[a] || Math.abs(r.effect[b]) - Math.abs(r.effect[a])) }

export function draw(r: Result, q: Ask, order: Int32Array): Drawn {
  const n = r.features, { w, h } = q, [T, R, B, L] = q.pad ?? [28, 28, 54, 64], W = w - L - R, H = h - T - B, pal = (q.dark ? DARK : LIGHT).map(rgb), small = w < 620
  const out: Drawn = { pos: new Float32Array(n * 2), rgba: new Float32Array(n * 4), size: new Float32Array(n), xs: [], ys: [], xName: '', yName: '', labels: [], notes: [], box: [L, T, W, H] }
  const method = r.methods.find((m) => m.id === q.method)!, chosen = method.order.slice(0, q.size), mine = new Set(chosen)
  const put = (i: number, x: number, y: number, c: number[], a: number, s: number) => { out.pos[i * 2] = x; out.pos[i * 2 + 1] = y; out.rgba.set([c[0], c[1], c[2], a], i * 4); out.size[i] = s }
  const grey = q.dark ? [0.52, 0.57, 0.62] : [0.60, 0.65, 0.70], tag = (i: number, side: Label['side'] = 'right') => out.labels.push({ at: i, x: out.pos[i * 2], y: out.pos[i * 2 + 1], text: r.names[i], cls: r.high[i], side })
  if (q.view === 'all') {
    // A sunflower. Towards the centre, where the strongest features sit, the seeds grow.
    const rad = Math.min(W, H) / 2, cx = L + W / 2, cy = T + H / 2, e = 0.385, c = rad / n ** e, top = r.log_p[order[0]] || 1
    order.forEach((f, i) => { const k = i + 0.6, d = c * k ** e, a = i * 2.399963, room = c * Math.sqrt(2 * Math.PI * e) * k ** (e - 0.5), on = mine.has(f), s = Math.sqrt(Math.min(1, r.log_p[f] / top)); put(f, cx + d * Math.cos(a), cy + d * Math.sin(a), pal[r.high[f]], on ? 1 : (q.dark ? 0.5 : 0.46) + 0.5 * s, Math.max(1.6, Math.min(on ? 28 : 22, room * (on ? 0.82 : 0.74 + 0.06 * s)))) })
    if (q.size <= 12 && !small) chosen.forEach((i) => tag(i, out.pos[i * 2] < cx ? 'left' : 'right'))
  } else if (q.view === 'signal') {
    const two = r.classes.length === 2, e = Float32Array.from(r.effect).sort(), lo = two ? e[0] : Math.min(0, e[0]), hi = e[n - 1], top = Math.max(r.log_p[order[0]], 1) * 1.04, x = (v: number) => L + ((v - lo) / (hi - lo || 1)) * W, y = (v: number) => T + (1 - v / top) * H
    for (let i = 0; i < n; i++) { const on = mine.has(i), sig = r.line !== null && r.log_p[i] >= r.line; put(i, x(r.effect[i]), y(r.log_p[i]), sig || on ? pal[r.high[i]] : grey, on ? 1 : sig ? 0.42 : 0.3, on ? 8 : 3) }
    out.xs = nice(lo, hi, small ? 4 : 8).map((v) => ({ at: x(v), text: String(v).replace('-', '−') })); out.ys = nice(0, top, 5).map((v) => ({ at: y(v), text: String(v) })); out.xName = two ? `Difference between ${r.classes[0][0]} and ${r.classes[1][0]}, in standard deviations` : 'How far the highest class stands out, in standard deviations'; out.yName = '−log₁₀ p'; if (r.line) out.line = y(r.line)
    chosen.slice(0, 14).forEach((i) => tag(i, x(r.effect[i]) > L + W * 0.8 ? 'left' : 'right'))
  } else if (q.view === 'stable') {
    const back = returns(r, q.method, q.size), last = Math.log10(n), runs = method.runs.length, x = (k: number) => L + (Math.log10(k + 1) / last) * W, band = 34, y = (v: number) => T + (1 - v) * (H - band)
    order.forEach((f, k) => { const v = back[f], on = mine.has(f); put(f, x(k) + (v ? 0 : (jit(f) - 0.5) * 3), v ? y(v) + (jit(f, 0.5698) - 0.5) * 9 : T + H - band * 0.55 + (jit(f) - 0.5) * band * 0.8, v || on ? pal[r.high[f]] : grey, on ? 1 : v ? 0.75 : 0.28, on ? 8.5 : v ? 5 : 2) })
    out.xs = [1, 10, 100, 1000, 10000].filter((v) => v <= n).map((v) => ({ at: x(v - 1), text: num(v) })); out.ys = [1, 0.75, 0.5, 0.25].map((v) => ({ at: y(v), text: `${v * 100}%` })); out.ys.push({ at: T + H - band * 0.55, text: 'never' }); out.xName = 'Rank by p-value, strongest first'; out.yName = `Returned in ${runs} splits`; out.line = y(0.5)
    chosen.filter((i) => back[i] < 0.999).slice(0, 12).forEach((i) => tag(i))
  } else if (q.view === 'agree') {
    const six = r.methods.filter((m) => m.id !== 'vote'), count = new Uint8Array(n); for (const m of six) { const b = returns(r, m.id, q.size); for (let i = 0; i < n; i++) if (b[i] >= 0.5) count[i]++ }
    const groups: number[][] = Array.from({ length: 7 }, () => []); order.forEach((f) => groups[count[f]].push(f))
    // The crowd without any vote needs the most room.
    const wide = small ? [1, 1, 1, 1, 1, 1, 1] : [2.5, 1.5, 1.1, 1, 1, 1, 1.15], sum = wide.reduce((a, v) => a + v, 0), left = wide.map((_, i) => wide.slice(0, i).reduce((a, v) => a + v, 0) / sum), rowH = small ? H / 2 : H
    groups.forEach((g, c) => {
      const cx = small ? L + (W / 4) * ((c % 4) + 0.5) : L + W * (left[c] + wide[c] / sum / 2), cy = small ? T + H * (c < 4 ? 0.25 : 0.72) : T + H * 0.46, cap = Math.min((small ? W / 4 : (W * wide[c]) / sum) * 0.45, rowH * 0.4), step = Math.min(13, cap / Math.sqrt(g.length + 0.5))
      g.forEach((f, i) => { const d = step * Math.sqrt(i + 0.3), a = i * 2.399963, on = mine.has(f); put(f, cx + d * Math.cos(a), cy + d * Math.sin(a), c || on ? pal[r.high[f]] : grey, c || on ? 1 : 0.62, c === 0 ? (on ? 8 : Math.max(1.3, step * 1.15)) : Math.min(18, step * 1.5)) })
      out.notes.push({ x: cx, y: cy + (small ? cap : Math.min((W * wide[0]) / sum * 0.45, rowH * 0.4)) + 30, text: c === 6 ? 'All six' : c === 0 ? 'No method' : `${c} of 6`, sub: num(g.length) })
    })
    groups[6].slice(0, 1).forEach((i) => tag(i))
  } else {
    const v = q.values, rows = v ? Math.min(chosen.length, v.values.length, small ? 14 : 26) : 0
    for (let i = 0; i < n; i++) put(i, L + W * jit(i), T + H * jit(i, 0.5698), grey, 0, 1)
    if (v && rows) {
      const all = v.values.slice(0, rows).flat(), lo = all.reduce((a, b) => Math.min(a, b), Infinity), hi = all.reduce((a, b) => Math.max(a, b), -Infinity), rh = H / rows, x = (k: number) => L + ((k - lo) / (hi - lo || 1)) * W, per = Math.min(v.y.length, Math.floor(n / rows)), skip = v.y.length / per, s = Math.max(2.4, Math.min(5, rh * 0.16)); let i = 0
      // The dots of the chosen features themselves lead the way.
      for (let k = 0; k < rows; k++) { const cy = T + rh * (k + 0.5); for (let j = 0; j < per; j++) { const at = Math.floor(j * skip), c = v.y[at]; put(i++, x(v.values[k][at]), cy + (jit(at * 7 + k, 0.5698) - 0.5) * rh * 0.62, pal[c], 0.62, s) } out.labels.push({ at: chosen[k], x: L - 14, y: cy, text: r.names[chosen[k]], cls: r.high[chosen[k]], side: 'row' }) }
      out.xs = nice(lo, hi, small ? 4 : 8).map((k) => ({ at: x(k), text: String(k).replace('-', '−') })); out.xName = q.unit === 'genes' ? 'Gene activity (log₂), one dot per patient' : 'Value, one dot per sample'
    }
  }
  if (q.picked !== null && q.view !== 'values') { out.size[q.picked] = Math.max(11, out.size[q.picked]); out.rgba[q.picked * 4 + 3] = 1; if (!out.labels.some((l) => l.at === q.picked)) tag(q.picked) }
  return out
}

/** Move labels apart so that none covers another. */
export function spreadOut(labels: Label[], gap = 17): (Label & { ty: number })[] {
  const out = labels.map((l) => { const w = l.text.length * 8.4 + 19; return { ...l, ty: l.y, x0: l.side === 'left' ? l.x - w : l.x, x1: l.side === 'left' ? l.x : l.x + w } }), g = out.filter((l) => l.side !== 'row').sort((a, b) => a.y - b.y || a.x - b.x)
  for (let t = 0; t < 60; t++) {
    let moved = false
    for (let i = 0; i < g.length; i++) for (let j = i + 1; j < g.length; j++) { const a = g[i], b = g[j], d = b.ty - a.ty; if (a.x0 < b.x1 && b.x0 < a.x1 && Math.abs(d) < gap - 0.5) { const m = (gap - Math.abs(d)) / 2; if (d >= 0) { a.ty -= m; b.ty += m } else { a.ty += m; b.ty -= m } moved = true } }
    if (!moved) break
  }
  return out
}
