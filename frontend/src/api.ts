export type MethodId = 'ftest' | 'rank' | 'mrmr' | 'rfe' | 'lasso' | 'forest' | 'vote'
export interface Method { id: MethodId; name: string; score: number[]; error: number[]; stable: [number, number, number][]; order: number[]; runs: number[][] }
export interface Picked { at: number; name: string; runs: number; halves: number; q: number; high: number; means: number[]; found_by: MethodId[]; like: [string, number][] }
export interface Gap { gain: number; low: number; high: number; p: number }
export interface Result {
  samples: number; features: number; classes: [string, number][]; work: number; locked: number; splits: number; share: number; notes: string[]; names: string[]; high: number[]; effect: number[]; log_p: number[]
  significant: number; line: number | null; sizes: number[]; methods: Method[]; full: { score: number; error: number }; advice: { method: MethodId; size: number; name: string }; final: Picked[]
  proof: {
    halves: number; bounds: [number, number, number][]; versus_full: Gap; versus_best: Gap & { method: MethodId; size_at: number }; pairs: (number | null)[][]; random: { scores: number[]; times: number }; own: number[]
    locked: { score: number; low: number; high: number; full: number; p: number; right: number; samples: number; table: number[][] }
  }
  trap: { honest: number[]; wrong: number[]; null_honest: number[]; null_wrong: number[]; chance: number }; truth: { real: number[]; found: Record<MethodId, number[]>; final: number } | null
}
export interface Summary { samples: number; features: number; classes: string[]; method: string; size: number; score: number; stable: number; locked: number; first: string[]; curve: number[] }
export interface Study { id: string; ready: boolean; state: 'running' | 'done' | 'failed'; name: string; about: string; source: string; label: string; unit: string; progress?: number; step?: string; created?: string; summary?: Summary }
export interface Upload { table: string; file: string; samples: number; columns: number; numbers: number; labels: { name: string; classes: [string, number][]; sure: boolean }[] }

export class ApiError extends Error { status: number; constructor(m: string, s: number) { super(m); this.status = s } }
async function send<T>(path: string, init: RequestInit = {}): Promise<T> {
  let r: Response
  try { r = await fetch(`/api${path}`, { ...init, headers: { 'X-GeneSift': '1', ...(typeof init.body === 'string' ? { 'Content-Type': 'application/json' } : {}), ...init.headers } }) } catch (e) {
    if (e instanceof DOMException && e.name === 'AbortError') throw e
    throw new ApiError('The GeneSift server is not answering. Start it with "python run.py" and try again.', 0)
  }
  if (!r.ok) { const b = await r.json().catch(() => null); throw new ApiError(typeof b?.detail === 'string' ? b.detail : Array.isArray(b?.detail) ? 'Check the form and try again.' : `The server could not finish this request (code ${r.status}).`, r.status) }
  return (r.status === 204 ? undefined : await r.json()) as T
}
const kept = new Map<string, Promise<Result>>()
export const api = {
  studies: () => send<Study[]>('/studies'),
  study: (id: string, signal?: AbortSignal) => send<Study>(`/studies/${id}`, { signal }),
  result: (id: string) => { let p = kept.get(id); if (!p) { p = send<Result>(`/studies/${id}/result`); kept.set(id, p); p.catch(() => kept.delete(id)) } return p },
  values: (id: string, cols: number[], signal?: AbortSignal) => send<{ y: number[]; values: number[][] }>(`/studies/${id}/values?f=${cols.join(',')}`, { signal }),
  upload: (file: File) => { const f = new FormData(); f.append('file', file); return send<Upload>('/tables', { method: 'POST', body: f }) },
  start: (b: { table: string; label: string; name: string; file: string }) => send<Study>('/studies', { method: 'POST', body: JSON.stringify(b) }),
  rename: (id: string, name: string) => send<Study>(`/studies/${id}`, { method: 'PATCH', body: JSON.stringify({ name }) }),
  remove: (id: string) => send<void>(`/studies/${id}`, { method: 'DELETE' }),
}

export const num = (n: number) => n.toLocaleString('en-US')
export const many = (n: number, one: string, more = `${one}s`) => `${num(n)} ${n === 1 ? one : more}`
export const pct = (v: number, d = 1) => `${(v * 100).toFixed(d)}%`
export const sign = (v: number, d = 1) => `${v > 0 ? '+' : v < 0 ? '−' : ''}${Math.abs(v).toFixed(d)}`
export const pText = (p: number) => (p < 0.001 ? 'p < 0.001' : `p = ${p.toFixed(p < 0.1 ? 3 : 2)}`)
export const words = ['zero', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten', 'eleven', 'twelve']
export const word = (n: number, big = false) => { const w = words[n] ?? num(n); return big ? w[0].toUpperCase() + w.slice(1) : w }
